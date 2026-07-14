import json
import logging
import uuid
from collections.abc import AsyncIterator

from fastapi import APIRouter, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select

from app.config import settings
from app.db import SessionLocal
from app.deps import CurrentUser, Repo
from app.generation.base import CitationEvent, TextDelta, Turn, Usage
from app.generation.factory import citation_instructions, get_generator
from app.generation.prompting import compose_system_prompt
from app.models import Chunk, Conversation, Message, MessageCitation, Tenant
from app.retrieval.search import hybrid_search
from app.schemas import (
    AskRequest,
    ConversationCreate,
    ConversationDetail,
    ConversationOut,
    MessageOut,
    CitationOut,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/conversations", tags=["chat"])

HISTORY_TURNS = 8  # trailing turns replayed to the model


def _sse(event: dict) -> str:
    return f"data: {json.dumps(event)}\n\n"


@router.post("", response_model=ConversationOut, status_code=status.HTTP_201_CREATED)
async def create_conversation(
    body: ConversationCreate, user: CurrentUser, repo: Repo
) -> Conversation:
    conversation = Conversation(
        tenant_id=repo.tenant_id,
        user_id=user.id,
        category_id=body.category_id,
        title=body.title or "New conversation",
    )
    repo.session.add(conversation)
    await repo.session.commit()
    await repo.session.refresh(conversation)
    return conversation


@router.get("", response_model=list[ConversationOut])
async def list_conversations(user: CurrentUser, repo: Repo) -> list[Conversation]:
    # Tenant-scoped AND user-scoped: colleagues share documents, not each other's chats.
    result = await repo.session.execute(
        repo.select(Conversation)
        .where(Conversation.user_id == user.id)
        .order_by(Conversation.created_at.desc())
    )
    return list(result.scalars())


@router.get("/{conversation_id}", response_model=ConversationDetail)
async def get_conversation(
    conversation_id: uuid.UUID, user: CurrentUser, repo: Repo
) -> ConversationDetail:
    conversation = await repo.get(Conversation, conversation_id)
    if conversation is None or conversation.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversation not found.")

    messages = (
        await repo.session.execute(
            select(Message)
            .where(Message.conversation_id == conversation_id)
            .order_by(Message.created_at)
        )
    ).scalars().all()

    citations = (
        await repo.session.execute(
            select(MessageCitation)
            .join(Message, MessageCitation.message_id == Message.id)
            .where(Message.conversation_id == conversation_id)
        )
    ).scalars().all()

    by_message: dict[uuid.UUID, list[MessageCitation]] = {}
    for citation in citations:
        by_message.setdefault(citation.message_id, []).append(citation)

    return ConversationDetail(
        id=conversation.id,
        title=conversation.title,
        category_id=conversation.category_id,
        created_at=conversation.created_at,
        messages=[
            MessageOut(
                id=m.id,
                role=m.role,  # type: ignore[arg-type]
                content=m.content,
                abstained=m.abstained,
                created_at=m.created_at,
                citations=[
                    CitationOut.model_validate(c) for c in by_message.get(m.id, [])
                ],
            )
            for m in messages
        ],
    )


@router.delete("/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_conversation(
    conversation_id: uuid.UUID, user: CurrentUser, repo: Repo
) -> None:
    conversation = await repo.get(Conversation, conversation_id)
    if conversation is None or conversation.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversation not found.")
    await repo.session.delete(conversation)
    await repo.session.commit()


@router.post("/{conversation_id}/messages")
async def ask(
    conversation_id: uuid.UUID, body: AskRequest, user: CurrentUser, repo: Repo
) -> StreamingResponse:
    """Ask a question. Streams the answer over SSE.

    Event types:
        meta      -- provider, model, whether its citations are verified
        abstained -- retrieval found nothing above the floor; NO model was called
        token     -- a text delta
        citation  -- a source, resolved back to file and page
        done      -- persisted; carries the assistant message id
        error     -- generation failed
    """
    conversation = await repo.get(Conversation, conversation_id)
    if conversation is None or conversation.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversation not found.")

    tenant_id = repo.tenant_id
    category_id = conversation.category_id
    question = body.question.strip()
    if not question:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Question is empty.")

    async def event_stream() -> AsyncIterator[str]:
        # A fresh session, deliberately: the request's session is torn down when the
        # handler returns, which happens BEFORE this body is consumed. Using it here
        # is the classic streaming-endpoint bug -- it works locally and then fails
        # under load with "operation on closed connection".
        async with SessionLocal() as session:
            try:
                tenant = await session.get(Tenant, tenant_id)
                assert tenant is not None

                session.add(
                    Message(conversation_id=conversation_id, role="user", content=question)
                )
                await session.commit()

                result = await hybrid_search(
                    session,
                    tenant_id=tenant_id,
                    query=question,
                    category_id=category_id,
                )

                generator = get_generator()
                yield _sse(
                    {
                        "type": "meta",
                        "provider": generator.name,
                        "model": generator.model,
                        "verified_citations": generator.supports_verified_citations,
                    }
                )

                # --- the honesty guarantee: refuse WITHOUT calling any model ---
                if result.abstain:
                    text = tenant.abstention_message
                    message = Message(
                        conversation_id=conversation_id,
                        role="assistant",
                        content=text,
                        abstained=True,
                    )
                    session.add(message)
                    await session.commit()
                    await session.refresh(message)

                    logger.info(
                        "Abstained on %r for tenant %s: %s", question, tenant_id, result.reason
                    )
                    yield _sse({"type": "abstained", "reason": result.reason})
                    yield _sse({"type": "token", "text": text})
                    yield _sse({"type": "done", "message_id": str(message.id), "abstained": True})
                    return

                # --- history ---
                prior = (
                    await session.execute(
                        select(Message)
                        .where(Message.conversation_id == conversation_id)
                        .order_by(Message.created_at.desc())
                        .limit(HISTORY_TURNS + 1)
                    )
                ).scalars().all()
                history = [
                    Turn(role=m.role, content=m.content)  # type: ignore[arg-type]
                    for m in reversed(prior[1:])  # drop the question we just stored
                ]

                system = compose_system_prompt(
                    tenant.voice_prompt, citation_instructions=citation_instructions()
                )

                answer: list[str] = []
                citations: list[MessageCitation] = []
                seen: set[tuple[int, int | None, int | None]] = set()

                async for event in generator.stream(
                    system=system,
                    history=history,
                    question=question,
                    chunks=result.chunks,
                ):
                    if isinstance(event, TextDelta):
                        answer.append(event.text)
                        yield _sse({"type": "token", "text": event.text})

                    elif isinstance(event, CitationEvent):
                        c = event.citation
                        chunk = result.chunks[c.chunk_index]
                        key = (c.chunk_index, c.start_char, c.end_char)
                        if key in seen:
                            continue
                        seen.add(key)

                        citations.append(
                            MessageCitation(
                                chunk_id=chunk.chunk_id,
                                document_id=chunk.document_id,
                                source_filename=chunk.filename,
                                page_no=chunk.page_no,
                                cited_text=c.cited_text,
                                start_char=c.start_char,
                                end_char=c.end_char,
                            )
                        )
                        yield _sse(
                            {
                                "type": "citation",
                                "index": c.chunk_index + 1,
                                "filename": chunk.filename,
                                "page_no": chunk.page_no,
                                "cited_text": c.cited_text,
                                "verified": c.verified,
                                "document_id": str(chunk.document_id),
                            }
                        )

                    elif isinstance(event, Usage):
                        logger.info(
                            "usage in=%s out=%s", event.input_tokens, event.output_tokens
                        )

                text = "".join(answer).strip()
                message = Message(
                    conversation_id=conversation_id,
                    role="assistant",
                    content=text or "(no answer produced)",
                )
                session.add(message)
                await session.flush()
                for citation in citations:
                    citation.message_id = message.id
                    session.add(citation)

                # First question becomes the conversation title.
                convo = await session.get(Conversation, conversation_id)
                if convo is not None and convo.title == "New conversation":
                    convo.title = question[:80]

                await session.commit()

                yield _sse(
                    {
                        "type": "done",
                        "message_id": str(message.id),
                        "abstained": False,
                        "citation_count": len(citations),
                    }
                )

            except Exception as exc:  # noqa: BLE001
                await session.rollback()
                logger.exception("Generation failed")
                yield _sse({"type": "error", "message": str(exc)[:300]})

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
