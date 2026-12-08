import asyncio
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
from app.provider_credentials import (
    credentials_for_tenant,
    missing_api_keys,
    use_provider_credentials,
)
from app.provider_errors import (
    is_provider_error,
    log_provider_error,
    provider_error_message,
)
from app.generation.faithfulness import check_faithfulness
from app.retrieval.multihop import multi_hop_search
from app.retrieval.plan import plan_queries, should_plan
from app.retrieval.rewrite import rewrite_query
from app.retrieval.search import result_trace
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


def _status(stage: str, label: str) -> str:
    """A live progress beat, so the UI can narrate the pipeline instead of hanging."""
    return _sse({"type": "status", "stage": stage, "label": label})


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
                rating=m.rating,  # type: ignore[arg-type]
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

    tenant = await repo.session.get(Tenant, tenant_id)
    assert tenant is not None
    credentials = credentials_for_tenant(tenant)
    missing = missing_api_keys(credentials)
    if missing:
        missing_labels = " and ".join(f"{key} API key" for key in missing)
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            f"Configure the {missing_labels} in Settings before asking questions.",
        )

    async def event_stream() -> AsyncIterator[str]:
        with use_provider_credentials(credentials):
            async for event in _event_stream():
                yield event

    async def _event_stream() -> AsyncIterator[str]:
        # A fresh session, deliberately: the request's session is torn down when the
        # handler returns, which happens BEFORE this body is consumed. Using it here
        # is the classic streaming-endpoint bug -- it works locally and then fails
        # under load with "operation on closed connection".
        async with SessionLocal() as session:
            try:
                # Immediately, before any database round trip -- otherwise the first
                # thing the user sees is a few seconds of silence while we persist the
                # question and load context (each a round trip to a possibly-distant DB).
                yield _status("processing", "Processing your request")

                tenant = await session.get(Tenant, tenant_id)
                assert tenant is not None

                session.add(
                    Message(conversation_id=conversation_id, role="user", content=question)
                )
                await session.commit()

                # History is built BEFORE retrieval now, because the query rewriter needs
                # it to resolve a follow-up. prior[0] is the question we just stored; drop
                # it, and reverse into chronological order.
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
                    for m in reversed(prior[1:])
                ]

                generator = get_generator()
                yield _sse(
                    {
                        "type": "meta",
                        "provider": generator.name,
                        "model": generator.model,
                        "verified_citations": generator.supports_verified_citations,
                    }
                )

                # Plan the retrieval -- for SEARCH ONLY. The generator still gets the
                # user's original words plus the real history.
                #
                #   multi-hop on : one planning call resolves references AND decomposes a
                #                  multi-part question into standalone sub-queries. Gated
                #                  by should_plan() so a simple first question skips the
                #                  ~1s planner round trip entirely.
                #   multi-hop off: fall back to the simpler follow-up rewriter.
                if settings.multihop_enabled and should_plan(question, history):
                    yield _status("planning", "Understanding your question")
                    queries = await plan_queries(question, history)
                elif settings.query_rewrite_enabled and history:
                    queries = [await rewrite_query(question, history)]
                else:
                    queries = [question]

                yield _status("searching", "Searching the knowledge base")

                # Run the search as a task and drain its stage updates (the "reranking"
                # beat happens inside it) onto the stream, so the UI narrates progress
                # instead of hanging on a single spinner. multi_hop_search opens its own
                # sessions per hop, so it never touches the request session.
                stage_q: asyncio.Queue[tuple[str, str]] = asyncio.Queue()

                async def _emit(stage: str, label: str) -> None:
                    await stage_q.put((stage, label))

                search_task = asyncio.create_task(
                    multi_hop_search(
                        tenant_id=tenant_id,
                        queries=queries,
                        category_id=category_id,
                        on_status=_emit,
                    )
                )
                last_stage = "searching"
                while not search_task.done():
                    try:
                        stage, label = await asyncio.wait_for(stage_q.get(), timeout=0.15)
                    except TimeoutError:
                        continue
                    if stage != last_stage:  # collapse duplicate beats from parallel hops
                        last_stage = stage
                        yield _status(stage, label)
                result, hops = search_task.result()

                # "Show your work": the retrieval trace, sent before the answer. It is
                # the evidence behind the answer -- what was retrieved, each passage's
                # scores, whether the reranker ran, and why we did or didn't abstain.
                trace = result_trace(result)
                if len(hops) > 1:
                    # A genuine multi-hop question: show each sub-search.
                    trace["hops"] = hops
                elif queries and queries[0] != question:
                    # A single rewritten follow-up: show "you asked X, I searched Y".
                    trace["search_query"] = queries[0]
                yield _sse({"type": "retrieval", **trace})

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

                yield _status("writing", "Writing the answer")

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

                # Faithfulness runs AFTER the answer has fully streamed, so it delays no
                # tokens -- the user has already read the answer. A moment later the
                # grounding verdict arrives and the UI marks the answer accordingly.
                yield _status("verifying", "Verifying the sources")
                faith = await check_faithfulness(text, [c.content for c in result.chunks])
                if faith is not None:
                    yield _sse(
                        {
                            "type": "faithfulness",
                            "grounded": faith.grounded,
                            "unsupported": faith.unsupported,
                        }
                    )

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
                if is_provider_error(exc):
                    log_provider_error(logger, "Generation failed", exc)
                else:
                    logger.exception("Generation failed")
                yield _sse(
                    {
                        "type": "error",
                        "message": provider_error_message(
                            exc, provider=credentials.provider
                        ),
                    }
                )

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
