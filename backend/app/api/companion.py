import json
import logging
import uuid
from datetime import timedelta
from functools import lru_cache

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.api.deps import PURPOSE_AI, current_user, has_consent
from app.core import clock
from app.core.config import get_settings
from app.database.session import get_db
from app.models import Conversation, Message, User
from app.modules.ai_companion import safety
from app.modules.ai_companion.context import cycle_context
from app.modules.ai_companion.providers import ChatMessage, ProviderError, build_provider, configuration_problem
from app.schemas import ChatIn

router = APIRouter(prefix="/companion", tags=["companion"])
# Token budget: 12 messages / 6000 characters of history is plenty for a supportive chat and keeps
# every request (and its cost) small; only the newest turns that fit are sent.
MAX_CONVERSATIONS, MAX_MESSAGES, HISTORY_MESSAGES, HISTORY_CHARS = 50, 200, 12, 6_000
log = logging.getLogger("periodqueen.companion")

ERRORS = {  # friendly text only; provider bodies are never forwarded
    "auth": (502, "the ai service rejected the app's credentials. the person who runs the app needs to check the api key."),
    "rate_limited": (503, "the ai service is busy right now. please try again in a minute."),
    "timeout": (504, "the ai service took too long to answer. your message wasn't saved; please try again."),
    "unavailable": (503, "the ai service isn't reachable right now. your message wasn't saved; please try again."),
    "bad_response": (502, "the ai service sent something unexpected. your message wasn't saved; please try again."),
}


@lru_cache(maxsize=4)
def _cached_provider(provider, api_key, model, base_url, timeout_seconds, max_tokens, reasoning_effort):
    # One shared provider per configuration: its httpx.Client keeps the TLS connection to the
    # provider alive between messages instead of handshaking again on every reply.
    s = get_settings().model_copy(update={
        "ai_provider": provider, "ai_api_key": api_key, "ai_model": model, "ai_base_url": base_url,
        "ai_timeout_seconds": timeout_seconds, "ai_max_tokens": max_tokens, "ai_reasoning_effort": reasoning_effort,
    })
    return build_provider(s)


def get_provider():  # a function so tests can replace it
    s = get_settings()
    return _cached_provider(s.ai_provider, s.ai_api_key, s.ai_model, s.ai_base_url, s.ai_timeout_seconds,
                            s.ai_max_tokens, s.ai_reasoning_effort)


def _msg(m: Message) -> dict:
    return {"id": str(m.id), "role": m.role, "content": m.content, "safety": m.safety, "created_at": m.created_at.isoformat()}


def _conv(db: Session, user: User, cid: str) -> Conversation:
    try:
        c = db.get(Conversation, uuid.UUID(cid))
    except ValueError:
        c = None
    if not c or c.user_id != user.id:
        raise HTTPException(404, "not found")
    return c


@router.get("/status")
def status(user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = get_settings()
    problem = configuration_problem(s)
    consent = has_consent(db, user.id, PURPOSE_AI)
    return {
        "configured": problem is None, "provider": s.ai_provider or None,
        "setup_hint": problem,  # tells the operator what to set; never contains a secret
        "consent": consent, "share_context": bool(user.preferences.ai_share_context), "messages_per_hour": s.ai_messages_per_hour,
        "ready": problem is None and consent,
    }


@router.get("/conversations")
def list_conversations(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Conversation).where(Conversation.user_id == user.id).order_by(Conversation.updated_at.desc()).limit(MAX_CONVERSATIONS)).all()
    return [{"id": str(c.id), "title": c.title or "new chat", "updated_at": c.updated_at.isoformat()} for c in rows]


@router.post("/conversations", status_code=201)
def create_conversation(user: User = Depends(current_user), db: Session = Depends(get_db)):
    n = db.scalar(select(func.count()).select_from(Conversation).where(Conversation.user_id == user.id)) or 0
    if n >= MAX_CONVERSATIONS:
        raise HTTPException(422, f"you can keep up to {MAX_CONVERSATIONS} chats. delete an old one first.")
    c = Conversation(user_id=user.id)
    db.add(c); db.commit()
    return {"id": str(c.id), "title": "new chat", "updated_at": c.updated_at.isoformat()}


@router.get("/conversations/{cid}")
def get_conversation(cid: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    c = _conv(db, user, cid)
    msgs = db.scalars(select(Message).where(Message.conversation_id == c.id).order_by(Message.created_at, Message.id)).all()
    return {"id": str(c.id), "title": c.title or "new chat", "messages": [_msg(m) for m in msgs]}


@router.delete("/conversations/{cid}", status_code=204)
def delete_conversation(cid: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    c = _conv(db, user, cid)
    db.execute(delete(Message).where(Message.conversation_id == c.id))
    db.delete(c); db.commit()


@router.delete("/conversations", status_code=204)
def delete_all(user: User = Depends(current_user), db: Session = Depends(get_db)):
    db.execute(delete(Message).where(Message.user_id == user.id))
    db.execute(delete(Conversation).where(Conversation.user_id == user.id))
    db.commit()


def _store(db: Session, c: Conversation, user: User, role: str, text: str, level: str = "none", at=None) -> Message:
    m = Message(conversation_id=c.id, user_id=user.id, role=role, content=text, safety=level)
    if at is not None:
        m.created_at = at
    db.add(m)
    return m


def _finish(db: Session, c: Conversation, user: User, user_text: str, reply: str, level: str, flag: str | None) -> dict:
    # Explicit timestamps 1ms apart: messages are ordered by created_at, and two rows
    # flushed in the same instant can tie (falling back to random UUID order).
    now = clock.now()
    um = _store(db, c, user, "user", user_text, level, at=now)
    db.flush()
    am = _store(db, c, user, "assistant", reply, level, at=now + timedelta(milliseconds=1))
    if not c.title:
        c.title = user_text[:40]
    c.updated_at = clock.now()
    db.commit()
    return {"user_message": _msg(um), "assistant_message": _msg(am), "escalation": flag}


def _http_from_provider(e: ProviderError) -> HTTPException:
    code, msg = ERRORS.get(e.code, ERRORS["unavailable"])
    return HTTPException(code, msg)


def _prepare_ai(db: Session, user: User, c: Conversation, text: str, screen) -> tuple:
    """Everything both the normal and the streaming endpoint need before calling the provider.
    Raises HTTPException for configuration/consent/rate-limit problems (plain JSON responses)."""
    s = get_settings()
    provider = get_provider()
    if provider is None:
        raise HTTPException(503, "ai_not_configured")
    if not has_consent(db, user.id, PURPOSE_AI):
        raise HTTPException(403, "ai_consent_required")
    hour_ago = clock.now() - timedelta(hours=1)
    recent = db.scalar(select(func.count()).select_from(Message).where(Message.user_id == user.id, Message.role == "user", Message.created_at > hour_ago)) or 0
    if recent >= s.ai_messages_per_hour:
        raise HTTPException(429, "you've reached the hourly message limit for the companion. please try again a bit later.", headers={"Retry-After": "600"})

    history = db.scalars(select(Message).where(Message.conversation_id == c.id).order_by(Message.created_at.desc(), Message.id.desc()).limit(HISTORY_MESSAGES)).all()[::-1]
    chat: list[ChatMessage] = []
    total = len(text)
    for m in reversed(history):  # keep the most recent turns that fit the budget
        total += len(m.content)
        if total > HISTORY_CHARS:
            break
        chat.insert(0, ChatMessage(m.role, m.content))
    while chat and chat[0].role != "user":
        chat.pop(0)
    chat.append(ChatMessage("user", text))

    system = safety.SYSTEM_PROMPT
    if user.preferences.ai_share_context:
        system += "\n\n" + cycle_context(db, user)
    else:
        system += "\n\nno personal or cycle data has been shared with you. if it would help, ask her."
    if screen.level == "concern":
        system += "\n\nnote: her message mentions a possible warning sign. clearly recommend professional assessment in your reply, without diagnosing or alarming her."
    flag = "see_clinician" if screen.level == "concern" else None
    return provider, chat, system, flag


@router.post("/conversations/{cid}/messages")
def send(cid: str, body: ChatIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    c = _conv(db, user, cid)
    count = db.scalar(select(func.count()).select_from(Message).where(Message.conversation_id == c.id)) or 0
    if count >= MAX_MESSAGES:
        raise HTTPException(422, "this chat is full. please start a new one.")
    text = body.content
    screen = safety.screen(text)

    if screen.level in ("urgent", "crisis"):  # fixed human-written reply; nothing leaves the server
        return _finish(db, c, user, text, screen.reply, screen.level, screen.level)

    provider, chat, system, flag = _prepare_ai(db, user, c, text, screen)
    try:
        reply = provider.complete(system, chat)
    except ProviderError as e:
        raise _http_from_provider(e)
    return _finish(db, c, user, text, reply, screen.level, flag)


def _sse(event: str, payload: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"


@router.post("/conversations/{cid}/messages/stream")
def send_stream(cid: str, body: ChatIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Same rules as /messages, but the reply is streamed token by token as Server-Sent Events:
    `delta` {text}, then `done` {user_message, assistant_message, escalation}, or `error` {status, detail}.
    Nothing is saved unless the reply completes (same guarantee as the non-streaming endpoint)."""
    c = _conv(db, user, cid)
    count = db.scalar(select(func.count()).select_from(Message).where(Message.conversation_id == c.id)) or 0
    if count >= MAX_MESSAGES:
        raise HTTPException(422, "this chat is full. please start a new one.")
    text = body.content
    screen = safety.screen(text)
    headers = {"Cache-Control": "no-store", "X-Accel-Buffering": "no"}

    if screen.level in ("urgent", "crisis"):  # fixed reply: sent whole, never to the provider
        result = _finish(db, c, user, text, screen.reply, screen.level, screen.level)

        def fixed():
            yield _sse("delta", {"text": result["assistant_message"]["content"]})
            yield _sse("done", result)

        return StreamingResponse(fixed(), media_type="text/event-stream", headers=headers)

    # Config / consent / rate limit errors are raised before streaming starts -> normal JSON HTTP errors.
    provider, chat, system, flag = _prepare_ai(db, user, c, text, screen)

    def gen():
        parts: list[str] = []
        try:
            for chunk in provider.stream(system, chat):
                if chunk:
                    parts.append(chunk)
                    yield _sse("delta", {"text": chunk})
            reply = "".join(parts).strip()
            if not reply:
                raise ProviderError("bad_response")
            yield _sse("done", _finish(db, c, user, text, reply, screen.level, flag))
        except ProviderError as e:
            code, msg = ERRORS.get(e.code, ERRORS["unavailable"])
            yield _sse("error", {"status": code, "detail": msg})
        except Exception as e:  # noqa: BLE001 - class name only, never content
            log.error("companion stream failed: %s", type(e).__name__)
            db.rollback()
            yield _sse("error", {"status": 502, "detail": ERRORS["bad_response"][1]})

    return StreamingResponse(gen(), media_type="text/event-stream", headers=headers)
