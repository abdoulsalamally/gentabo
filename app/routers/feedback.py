import uuid

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from app.deps import CurrentUser, SessionDep
from app.models import Conversation, Message
from app.schemas import FeedbackRequest

router = APIRouter(prefix="/api/messages", tags=["feedback"])


@router.post("/{message_id}/feedback", status_code=status.HTTP_204_NO_CONTENT)
async def set_feedback(
    message_id: uuid.UUID, body: FeedbackRequest, user: CurrentUser, session: SessionDep
) -> None:
    """Rate an answer up/down, or clear it (rating: null).

    Only the owner of the conversation can rate its answers -- it is their judgement of
    the answer they received, so the scope is the conversation's user, not just the
    tenant. And only assistant messages are rated; a thumbs-down on your own question
    would be meaningless.
    """
    row = (
        await session.execute(
            select(Message, Conversation.user_id)
            .join(Conversation, Message.conversation_id == Conversation.id)
            .where(Message.id == message_id, Conversation.tenant_id == user.tenant_id)
        )
    ).first()

    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Message not found.")

    message, owner_id = row
    if owner_id != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You can only rate your own answers.")
    if message.role != "assistant":
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Only answers can be rated.")

    message.rating = body.rating  # None clears it
    await session.commit()
