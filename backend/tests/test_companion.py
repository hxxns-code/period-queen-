import json
from datetime import date, timedelta

import httpx
import pytest

from app.api import companion
from app.core.config import Settings
from app.models import Message
from app.modules.ai_companion import safety
from app.modules.ai_companion.providers import (AnthropicProvider, ChatMessage, OpenAICompatibleProvider, ProviderError, build_provider,
                                                configuration_problem)

T = date.today()


class Fake:
    name = "fake"

    def __init__(self, reply="hey, that sounds tiring. what's been the hardest part?", raise_code=None):
        self.reply, self.raise_code, self.calls = reply, raise_code, []

    def complete(self, system, messages):
        self.calls.append((system, list(messages)))
        if self.raise_code:
            raise ProviderError(self.raise_code)
        return self.reply


@pytest.fixture()
def fake(monkeypatch):
    f = Fake()
    monkeypatch.setattr(companion, "get_provider", lambda: f)
    return f


def new_chat(c):
    return c.post("/api/companion/conversations").json()["id"]


def allow_ai(c, on=True):
    c.post("/api/consent", json={"purpose": "external_ai", "granted": on})


# ---------------- provider adapters (HTTP shape verified with a mock transport; NOT against a real provider) ----------------
def _settings(**kw):
    base = dict(secret_key="x" * 40, ai_provider="anthropic", ai_api_key="test-key-not-real", ai_model="test-model")
    return Settings(**{**base, **kw})


def test_anthropic_request_and_response_shape():
    seen = {}

    def handler(req: httpx.Request):
        seen["url"], seen["headers"], seen["body"] = str(req.url), req.headers, json.loads(req.content)
        return httpx.Response(200, json={"content": [{"type": "text", "text": "hello "}, {"type": "text", "text": "there"}]})

    p = AnthropicProvider(_settings(), httpx.MockTransport(handler))
    assert p.complete("SYS", [ChatMessage("user", "hi")]) == "hello there"
    assert seen["url"] == "https://api.anthropic.com/v1/messages"
    assert seen["headers"]["x-api-key"] == "test-key-not-real" and seen["headers"]["anthropic-version"]
    assert seen["body"]["system"] == "SYS" and seen["body"]["model"] == "test-model" and seen["body"]["messages"] == [{"role": "user", "content": "hi"}]


def test_openai_compatible_request_and_response_shape():
    seen = {}

    def handler(req):
        seen["url"], seen["auth"], seen["body"] = str(req.url), req.headers.get("authorization"), json.loads(req.content)
        return httpx.Response(200, json={"choices": [{"message": {"content": " ok "}}]})

    p = OpenAICompatibleProvider(_settings(ai_provider="openai_compatible", ai_base_url="https://gw.example/v1"), httpx.MockTransport(handler))
    assert p.complete("SYS", [ChatMessage("user", "hi")]) == "ok"
    assert seen["url"] == "https://gw.example/v1/chat/completions" and seen["auth"] == "Bearer test-key-not-real"
    assert seen["body"]["messages"][0] == {"role": "system", "content": "SYS"}


def test_openai_compatible_sends_reasoning_effort_only_when_configured():
    seen = {}

    def handler(req):
        seen["body"] = json.loads(req.content)
        return httpx.Response(200, json={"choices": [{"message": {"content": "ok"}}]})

    OpenAICompatibleProvider(_settings(ai_provider="openai_compatible", ai_reasoning_effort="none"), httpx.MockTransport(handler)).complete("SYS", [ChatMessage("user", "hi")])
    assert seen["body"]["reasoning_effort"] == "none"  # faster replies: no long hidden reasoning pass

    OpenAICompatibleProvider(_settings(ai_provider="openai_compatible", ai_reasoning_effort=""), httpx.MockTransport(handler)).complete("SYS", [ChatMessage("user", "hi")])
    assert "reasoning_effort" not in seen["body"]  # gateways without support can turn it off


def test_provider_client_is_reused_between_messages(monkeypatch):
    # One shared provider means the TLS connection to the provider is kept alive between replies.
    from app.core import config
    s = config.get_settings()
    monkeypatch.setattr(s, "ai_provider", "openai_compatible")
    monkeypatch.setattr(s, "ai_api_key", "test-key-not-real")
    monkeypatch.setattr(s, "ai_model", "test-model")
    companion._cached_provider.cache_clear()
    try:
        a = companion.get_provider()
        b = companion.get_provider()
        assert a is not None and a is b
    finally:
        companion._cached_provider.cache_clear()


@pytest.mark.parametrize("status,code", [(401, "auth"), (403, "auth"), (429, "rate_limited"), (500, "unavailable"), (503, "unavailable"), (400, "bad_response")])
def test_http_errors_map_to_safe_codes(status, code):
    p = AnthropicProvider(_settings(), httpx.MockTransport(lambda r: httpx.Response(status, json={"error": "SECRET USER TEXT"})))
    with pytest.raises(ProviderError) as e:
        p.complete("s", [ChatMessage("user", "x")])
    assert e.value.code == code and "SECRET" not in str(e.value)


def test_timeout_and_garbage_responses():
    def boom(r):
        raise httpx.ReadTimeout("t")
    with pytest.raises(ProviderError) as e:
        AnthropicProvider(_settings(), httpx.MockTransport(boom)).complete("s", [ChatMessage("user", "x")])
    assert e.value.code == "timeout"
    with pytest.raises(ProviderError) as e:
        AnthropicProvider(_settings(), httpx.MockTransport(lambda r: httpx.Response(200, text="<html>"))).complete("s", [ChatMessage("user", "x")])
    assert e.value.code == "bad_response"
    with pytest.raises(ProviderError):
        OpenAICompatibleProvider(_settings(ai_provider="openai_compatible"), httpx.MockTransport(lambda r: httpx.Response(200, json={"choices": []}))).complete("s", [ChatMessage("user", "x")])


def test_configuration_checks_never_leak_the_key():
    assert "AI_PROVIDER" in configuration_problem(Settings(secret_key="x" * 40))
    assert "AI_MODEL" in configuration_problem(_settings(ai_model=""))
    assert "AI_API_KEY" in configuration_problem(_settings(ai_api_key=""))
    assert configuration_problem(_settings(ai_provider="openai_compatible", ai_api_key="", ai_base_url="http://localhost:11434/v1")) is None  # local model, no key
    assert configuration_problem(_settings(ai_provider="nope")) is not None
    assert build_provider(_settings(ai_api_key="")) is None
    assert "test-key-not-real" not in str(configuration_problem(_settings(ai_model="")))


# ---------------- safety layer ----------------
@pytest.mark.parametrize("text", ["I'm soaking through a pad every hour", "i fainted this morning and i'm bleeding", "I have chest pain", "i think it might be ectopic",
                                  "my bleeding won't stop", "sudden unbearable pelvic pain"])
def test_urgent_phrases_detected(text):
    assert safety.screen(text).level == "urgent"


@pytest.mark.parametrize("text", ["i want to die", "I've been thinking about suicide", "i want to hurt myself", "i might kill myself"])
def test_crisis_phrases_detected(text):
    assert safety.screen(text).level == "crisis"


@pytest.mark.parametrize("text", ["my period is late", "i have really bad cramps that won't go away", "bleeding between periods", "could i be pregnant"])
def test_concern_phrases_detected(text):
    assert safety.screen(text).level == "concern"


@pytest.mark.parametrize("text", ["what is the luteal phase?", "i feel a bit sad today", "how much water should i drink", "tell me about iron-rich foods"])
def test_ordinary_messages_not_flagged(text):
    assert safety.screen(text).level == "none"


# ---------------- chat flow ----------------
def test_status_reports_unconfigured_honestly(authed):
    s = authed.get("/api/companion/status").json()
    assert s["configured"] is False and s["ready"] is False and "AI_PROVIDER" in s["setup_hint"] and "key" not in json.dumps(s).replace("setup_hint", "").lower().replace("api_key", "")


def test_unconfigured_returns_503_not_a_fake_reply(authed, monkeypatch):
    monkeypatch.setattr(companion, "get_provider", lambda: None)
    r = authed.post(f"/api/companion/conversations/{new_chat(authed)}/messages", json={"content": "hello"})
    assert r.status_code == 503 and r.json()["detail"] == "ai_not_configured"


def test_consent_is_required_before_anything_is_sent(authed, fake):
    cid = new_chat(authed)
    r = authed.post(f"/api/companion/conversations/{cid}/messages", json={"content": "how are cycles measured?"})
    assert r.status_code == 403 and r.json()["detail"] == "ai_consent_required" and fake.calls == []
    allow_ai(authed)
    assert authed.post(f"/api/companion/conversations/{cid}/messages", json={"content": "how are cycles measured?"}).status_code == 200 and len(fake.calls) == 1


def test_withdrawing_consent_stops_calls_again(authed, fake):
    allow_ai(authed); cid = new_chat(authed)
    assert authed.post(f"/api/companion/conversations/{cid}/messages", json={"content": "hi"}).status_code == 200
    allow_ai(authed, False)
    assert authed.post(f"/api/companion/conversations/{cid}/messages", json={"content": "hi again"}).status_code == 403


def test_normal_conversation_is_saved_encrypted_and_returned(authed, fake, db):
    allow_ai(authed); cid = new_chat(authed)
    r = authed.post(f"/api/companion/conversations/{cid}/messages", json={"content": "SYNTHETIC-PRIVATE-TEXT i feel low today"}).json()
    assert r["assistant_message"]["content"].startswith("hey") and r["escalation"] is None
    raw = [m.content for m in db.query(Message).all()]
    from sqlalchemy import text as sql
    stored = [row[0] for row in db.execute(sql("select content from messages"))]
    assert all(x.startswith("enc:v1:") for x in stored) and not any("SYNTHETIC-PRIVATE-TEXT" in x for x in stored) and raw
    conv = authed.get(f"/api/companion/conversations/{cid}").json()
    assert [m["role"] for m in conv["messages"]] == ["user", "assistant"] and "SYNTHETIC-PRIVATE-TEXT" in conv["messages"][0]["content"]
    assert authed.get("/api/companion/conversations").json()[0]["title"].startswith("SYNTHETIC-PRIVATE-TEXT")


def test_history_is_sent_and_trimmed(authed, fake):
    allow_ai(authed); cid = new_chat(authed)
    for i in range(30):
        authed.post(f"/api/companion/conversations/{cid}/messages", json={"content": f"message number {i}"})
    msgs = fake.calls[-1][1]
    assert msgs[-1].content == "message number 29" and msgs[0].role == "user" and len(msgs) <= companion.HISTORY_MESSAGES + 1


def test_urgent_message_gets_fixed_reply_and_nothing_is_sent(authed, fake):
    cid = new_chat(authed)  # note: no AI consent given at all
    r = authed.post(f"/api/companion/conversations/{cid}/messages", json={"content": "I'm soaking through a pad every hour and feel faint"})
    d = r.json()
    assert r.status_code == 200 and d["escalation"] == "urgent" and "112" in d["assistant_message"]["content"] and fake.calls == []
    assert d["assistant_message"]["safety"] == "urgent"


def test_crisis_message_gets_support_resources_and_nothing_is_sent(authed, fake):
    d = authed.post(f"/api/companion/conversations/{new_chat(authed)}/messages", json={"content": "i want to die"}).json()
    assert d["escalation"] == "crisis" and "0800 111 0 111" in d["assistant_message"]["content"] and "112" in d["assistant_message"]["content"] and fake.calls == []


def test_concern_still_uses_ai_but_flags_and_instructs(authed, fake):
    allow_ai(authed)
    d = authed.post(f"/api/companion/conversations/{new_chat(authed)}/messages", json={"content": "my period is late again"}).json()
    assert d["escalation"] == "see_clinician" and "recommend professional assessment" in fake.calls[0][0]


def test_system_prompt_contains_safety_rules(authed, fake):
    allow_ai(authed)
    authed.post(f"/api/companion/conversations/{new_chat(authed)}/messages", json={"content": "hello"})
    sp = fake.calls[0][0]
    for needle in ("never diagnose", "112", "pregnancy", "not a real person and not a doctor", "no emojis", "contraception"):
        assert needle in sp


def test_no_personal_data_is_sent_by_default(authed, fake):
    authed.put("/api/profile", json={"display_name": "SYNTHETIC-NAME", "typical_cycle_length": 28})
    authed.post("/api/periods", json={"start_date": (T - timedelta(days=5)).isoformat(), "notes": "SYNTHETIC-NOTE"})
    authed.patch(f"/api/checkins/{T.isoformat()}", json={"symptoms": ["SYNTHETIC-SYMPTOM"], "mood": 2})
    authed.put("/api/health-profile", json={"conditions_status": "reported", "conditions_text": "SYNTHETIC-CONDITION"})
    allow_ai(authed)
    authed.post(f"/api/companion/conversations/{new_chat(authed)}/messages", json={"content": "hello"})
    blob = json.dumps([fake.calls[0][0], [m.content for m in fake.calls[0][1]]])
    for secret in ("SYNTHETIC", "synthetic@example.com", "cycle day"):
        assert secret not in blob


def test_shared_context_contains_only_the_cycle_summary(authed, fake):
    for i in range(3):
        s = T - timedelta(days=60 - 28 * i)
        authed.post("/api/periods", json={"start_date": s.isoformat(), "end_date": (s + timedelta(days=4)).isoformat(), "notes": "SYNTHETIC-NOTE"})
    authed.put("/api/profile", json={"display_name": "SYNTHETIC-NAME", "typical_cycle_length": None, "typical_period_length": None})
    authed.patch(f"/api/checkins/{T.isoformat()}", json={"symptoms": ["SYNTHETIC-SYMPTOM"]})
    allow_ai(authed)
    assert authed.patch("/api/preferences", json={"ai_share_context": True}).json()["ai_share_context"] is True
    authed.post(f"/api/companion/conversations/{new_chat(authed)}/messages", json={"content": "hello"})
    sys_prompt = fake.calls[0][0]
    assert "cycle day" in sys_prompt and "estimated phase" in sys_prompt
    for secret in ("SYNTHETIC", "synthetic@example.com"):
        assert secret not in sys_prompt


@pytest.mark.parametrize("code,http", [("auth", 502), ("rate_limited", 503), ("timeout", 504), ("unavailable", 503), ("bad_response", 502)])
def test_provider_failures_become_friendly_errors_and_nothing_is_saved(authed, monkeypatch, code, http):
    monkeypatch.setattr(companion, "get_provider", lambda: Fake(raise_code=code))
    allow_ai(authed); cid = new_chat(authed)
    r = authed.post(f"/api/companion/conversations/{cid}/messages", json={"content": "hello"})
    assert r.status_code == http and "traceback" not in r.text.lower()
    assert authed.get(f"/api/companion/conversations/{cid}").json()["messages"] == []


def test_hourly_rate_limit(authed, fake, monkeypatch):
    from app.core import config
    monkeypatch.setattr(config.get_settings(), "ai_messages_per_hour", 3)
    allow_ai(authed); cid = new_chat(authed)
    codes = [authed.post(f"/api/companion/conversations/{cid}/messages", json={"content": f"m{i}"}).status_code for i in range(5)]
    assert codes == [200, 200, 200, 429, 429]


def test_input_validation(authed, fake):
    allow_ai(authed); cid = new_chat(authed)
    assert authed.post(f"/api/companion/conversations/{cid}/messages", json={"content": "   "}).status_code == 422
    assert authed.post(f"/api/companion/conversations/{cid}/messages", json={"content": "x" * 2001}).status_code == 422
    assert authed.post(f"/api/companion/conversations/{cid}/messages", json={}).status_code == 422


def test_conversations_are_private_and_deletable(authed, fake):
    from tests.conftest import new_client, login
    allow_ai(authed); cid = new_chat(authed)
    authed.post(f"/api/companion/conversations/{cid}/messages", json={"content": "hello"})
    assert authed.get("/api/companion/conversations/not-a-uuid").status_code == 404
    assert authed.delete(f"/api/companion/conversations/{cid}").status_code == 204
    assert authed.get(f"/api/companion/conversations/{cid}").status_code == 404
    cid2 = new_chat(authed)
    authed.post(f"/api/companion/conversations/{cid2}/messages", json={"content": "again"})
    assert authed.delete("/api/companion/conversations").status_code == 204 and authed.get("/api/companion/conversations").json() == []


def test_conversations_in_export_and_removed_on_account_deletion(authed, fake, db):
    from sqlalchemy import text as sql
    allow_ai(authed); cid = new_chat(authed)
    authed.post(f"/api/companion/conversations/{cid}/messages", json={"content": "SYNTHETIC export me"})
    exp = authed.get("/api/account/export").json()
    assert exp["conversations"][0]["messages"][0]["content"] == "SYNTHETIC export me"
    assert authed.post("/api/account/delete", json={"confirm": "DELETE"}).status_code == 200
    for t in ("messages", "conversations"):
        assert db.execute(sql(f"select count(*) from {t}")).scalar() == 0


def test_api_key_never_appears_in_any_response(authed, monkeypatch):
    from app.core import config
    s = config.get_settings(); monkeypatch.setattr(s, "ai_api_key", "sk-SYNTHETIC-KEY-1234567890"); monkeypatch.setattr(s, "ai_provider", "anthropic"); monkeypatch.setattr(s, "ai_model", "m")
    assert "SYNTHETIC-KEY" not in authed.get("/api/companion/status").text
    assert "SYNTHETIC-KEY" not in authed.get("/api/auth/me").text
