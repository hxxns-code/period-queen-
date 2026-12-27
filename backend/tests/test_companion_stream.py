"""Token-by-token streaming for the companion: SSE endpoint + provider stream parsers."""
import json

import httpx
import pytest

from app.api import companion
from app.modules.ai_companion.providers import AnthropicProvider, ChatMessage, OpenAICompatibleProvider, ProviderError
from tests.test_companion import _settings


class FakeStream:
    name = "fake"

    def __init__(self, chunks=("hey ", "eman, ", "im here :))"), fail_at=None):
        self.chunks, self.fail_at, self.calls = list(chunks), fail_at, []

    def complete(self, system, messages):
        return "".join(self.chunks)

    def stream(self, system, messages):
        self.calls.append((system, list(messages)))
        for i, c in enumerate(self.chunks):
            if self.fail_at is not None and i == self.fail_at:
                raise ProviderError("timeout")
            yield c


@pytest.fixture()
def streamer(monkeypatch):
    f = FakeStream()
    monkeypatch.setattr(companion, "get_provider", lambda: f)
    return f


def new_chat(c):
    return c.post("/api/companion/conversations").json()["id"]


def allow_ai(c, on=True):
    c.post("/api/consent", json={"purpose": "external_ai", "granted": on})


def events(text: str) -> list[tuple[str, dict]]:
    out = []
    for block in text.split("\n\n"):
        if not block.strip():
            continue
        ev, data = "message", ""
        for line in block.splitlines():
            if line.startswith("event:"):
                ev = line[6:].strip()
            elif line.startswith("data:"):
                data += line[5:].strip()
        out.append((ev, json.loads(data) if data else {}))
    return out


def test_stream_delivers_deltas_then_done_and_saves(authed, streamer, db):
    from sqlalchemy import text as sql
    allow_ai(authed)
    cid = new_chat(authed)
    r = authed.post(f"/api/companion/conversations/{cid}/messages/stream", json={"content": "i feel low"})
    assert r.status_code == 200 and "text/event-stream" in r.headers["content-type"]
    evs = events(r.text)
    assert [e for e, _ in evs] == ["delta", "delta", "delta", "done"]
    assert "".join(p["text"] for e, p in evs if e == "delta") == "hey eman, im here :))"
    done = evs[-1][1]
    assert done["assistant_message"]["content"] == "hey eman, im here :))" and done["user_message"]["content"] == "i feel low"
    assert done["escalation"] is None
    stored = [row[0] for row in db.execute(sql("select content from messages"))]
    assert len(stored) == 2 and all(x.startswith("enc:v1:") for x in stored)


def test_stream_requires_consent_before_anything_streams(authed, streamer):
    cid = new_chat(authed)
    r = authed.post(f"/api/companion/conversations/{cid}/messages/stream", json={"content": "hello"})
    assert r.status_code == 403 and r.json()["detail"] == "ai_consent_required" and streamer.calls == []


def test_stream_urgent_fixed_reply_never_calls_provider(authed, streamer):
    cid = new_chat(authed)
    r = authed.post(f"/api/companion/conversations/{cid}/messages/stream", json={"content": "I'm soaking through a pad every hour and feel faint"})
    assert r.status_code == 200
    evs = events(r.text)
    assert [e for e, _ in evs] == ["delta", "done"] and "112" in evs[0][1]["text"] and evs[-1][1]["escalation"] == "urgent"
    assert streamer.calls == []


def test_stream_provider_failure_emits_error_and_saves_nothing(authed, monkeypatch):
    monkeypatch.setattr(companion, "get_provider", lambda: FakeStream(fail_at=1))
    allow_ai(authed)
    cid = new_chat(authed)
    r = authed.post(f"/api/companion/conversations/{cid}/messages/stream", json={"content": "hello"})
    assert r.status_code == 200
    evs = events(r.text)
    assert [e for e, _ in evs] == ["delta", "error"] and evs[-1][1]["status"] == 504 and "took too long" in evs[-1][1]["detail"]
    assert authed.get(f"/api/companion/conversations/{cid}").json()["messages"] == []


def test_stream_empty_reply_is_an_error(authed, monkeypatch):
    monkeypatch.setattr(companion, "get_provider", lambda: FakeStream(chunks=()))
    allow_ai(authed)
    cid = new_chat(authed)
    evs = events(authed.post(f"/api/companion/conversations/{cid}/messages/stream", json={"content": "hello"}).text)
    assert evs[-1][0] == "error" and evs[-1][1]["status"] == 502


def test_stream_history_is_trimmed_to_token_budget(authed, streamer):
    allow_ai(authed)
    cid = new_chat(authed)
    for i in range(12):
        authed.post(f"/api/companion/conversations/{cid}/messages/stream", json={"content": f"message number {i}"})
    msgs = streamer.calls[-1][1]
    assert len(msgs) <= companion.HISTORY_MESSAGES + 1 and msgs[-1].content == "message number 11"
    assert sum(len(m.content) for m in msgs) <= companion.HISTORY_CHARS + 200  # bounded prompt size (tokens/cost)


def _sse(chunks):
    def handler(req):
        handler.seen = json.loads(req.content)
        return httpx.Response(200, content=iter(chunks), headers={"content-type": "text/event-stream"})
    return handler


def test_openai_stream_parses_sse_deltas_and_requests_streaming():
    h = _sse([
        b'data: {"choices":[{"delta":{"role":"assistant"}}]}\n\n',
        b'data: {"choices":[{"delta":{"content":"hey "}}]}\n\n',
        b'data: {"choices":[{"delta":{"content":"eman"}}]}\n\n',
        b"data: [DONE]\n\n",
    ])
    p = OpenAICompatibleProvider(_settings(ai_provider="openai_compatible"), httpx.MockTransport(h))
    assert "".join(p.stream("SYS", [ChatMessage("user", "hi")])) == "hey eman"
    assert h.seen["stream"] is True and h.seen["reasoning_effort"] == "low"


def test_anthropic_stream_parses_text_deltas():
    h = _sse([
        b'event: message_start\ndata: {"type":"message_start"}\n\n',
        b'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"hey "}}\n\n',
        b'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"there"}}\n\n',
        b'event: message_stop\ndata: {"type":"message_stop"}\n\n',
    ])
    p = AnthropicProvider(_settings(), httpx.MockTransport(h))
    assert "".join(p.stream("SYS", [ChatMessage("user", "hi")])) == "hey there"
    assert h.seen["stream"] is True


def test_stream_http_error_maps_to_safe_code():
    with pytest.raises(ProviderError) as e:
        list(OpenAICompatibleProvider(_settings(ai_provider="openai_compatible"), httpx.MockTransport(lambda r: httpx.Response(401, content=b"{}"))).stream("SYS", [ChatMessage("user", "hi")]))
    assert e.value.code == "auth"
