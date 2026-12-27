
"""Provider-independent AI layer. Two adapters cover most providers:
  anthropic          Anthropic Messages API
  openai_compatible  OpenAI-style /chat/completions
Nothing here ever logs prompts or responses, and provider error bodies
are never surfaced (they can echo user text).
"""

from dataclasses import dataclass
from urllib.parse import urlparse

import httpx

from app.core.config import Settings


class ProviderError(Exception):
    """code: auth | rate_limited | timeout | unavailable | bad_response"""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


@dataclass
class ChatMessage:
    role: str
    content: str


class AIProvider:
    name = "base"

    def complete(
        self, system: str, messages: list[ChatMessage]
    ) -> str:
        raise NotImplementedError


def _raise_for(status: int) -> None:
    if status in (401, 403):
        raise ProviderError("auth")
    if status == 429:
        raise ProviderError("rate_limited")
    if status >= 500 or status in (408, 409):
        raise ProviderError("unavailable")
    if status >= 400:
        raise ProviderError("bad_response")


class _HttpProvider(AIProvider):
    def __init__(
        self,
        s: Settings,
        transport: httpx.BaseTransport | None = None,
    ):
        self.s = s
        self.client = httpx.Client(
            timeout=s.ai_timeout_seconds,
            transport=transport,
            follow_redirects=False,
        )

    def _post(self, url: str, headers: dict, body: dict) -> dict:
        try:
            response = self.client.post(
                url,
                headers=headers,
                json=body,
            )
        except httpx.TimeoutException as e:
            raise ProviderError("timeout") from e
        except httpx.HTTPError as e:
            raise ProviderError("unavailable") from e

        _raise_for(response.status_code)

        try:
            return response.json()
        except ValueError as e:
            raise ProviderError("bad_response") from e


class AnthropicProvider(_HttpProvider):
    name = "anthropic"

    def complete(
        self,
        system: str,
        messages: list[ChatMessage],
    ) -> str:
        base = "https://api.anthropic.com"

        data = self._post(
            f"{base}/v1/messages",
            {
                "x-api-key": self.s.ai_api_key,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
            },
            {
                "model": self.s.ai_model,
                "max_tokens": self.s.ai_max_tokens,
                "system": system,
                "messages": [
                    {
                        "role": message.role,
                        "content": message.content,
                    }
                    for message in messages
                ],
            },
        )

        text = "".join(
            block.get("text", "")
            for block in data.get("content", [])
            if isinstance(block, dict)
            and block.get("type") == "text"
        ).strip()

        if not text:
            raise ProviderError("bad_response")

        return text


class OpenAICompatibleProvider(_HttpProvider):
    name = "openai_compatible"

    def complete(
        self,
        system: str,
        messages: list[ChatMessage],
    ) -> str:
        base = (
            self.s.ai_base_url or "https://api.openai.com/v1"
        ).rstrip("/")

        headers = {
            "content-type": "application/json",
        }

        if self.s.ai_api_key:
            headers["authorization"] = (
                f"Bearer {self.s.ai_api_key}"
            )

        body = {
            "model": self.s.ai_model,
            "max_completion_tokens": self.s.ai_max_tokens,
            "messages": [
                    {
                        "role": "system",
                        "content": system,
                    },
                    *[
                        {
                            "role": message.role,
                            "content": message.content,
                        }
                        for message in messages
                    ],
                ],
        }
        # Shorter reasoning -> faster replies. Only sent when configured; gateways that don't
        # support it can leave AI_REASONING_EFFORT empty.
        if self.s.ai_reasoning_effort:
            body["reasoning_effort"] = self.s.ai_reasoning_effort

        data = self._post(f"{base}/chat/completions", headers, body)

        try:
            text = (
                data["choices"][0]["message"]["content"] or ""
            ).strip()
        except (
            KeyError,
            IndexError,
            TypeError,
            AttributeError,
        ) as e:
            raise ProviderError("bad_response") from e

        if not text:
            raise ProviderError("bad_response")

        return text


def _is_local(url: str) -> bool:
    return (urlparse(url).hostname or "") in (
        "localhost",
        "127.0.0.1",
        "::1",
    )


def configuration_problem(s: Settings) -> str | None:
    """Check configuration without exposing secret values."""

    if not s.ai_provider:
        return "no AI provider is configured (set AI_PROVIDER)"

    if s.ai_provider not in (
        "anthropic",
        "openai_compatible",
    ):
        return (
            "AI_PROVIDER must be 'anthropic' "
            "or 'openai_compatible'"
        )

    if not s.ai_model:
        return "AI_MODEL is not set"

    if not s.ai_api_key and not (
        s.ai_provider == "openai_compatible"
        and s.ai_base_url
        and _is_local(s.ai_base_url)
    ):
        return "AI_API_KEY is not set"

    return None


def build_provider(
    s: Settings,
    transport: httpx.BaseTransport | None = None,
) -> AIProvider | None:
    if configuration_problem(s):
        return None

    provider_class = (
        AnthropicProvider
        if s.ai_provider == "anthropic"
        else OpenAICompatibleProvider
    )

    return provider_class(s, transport)
