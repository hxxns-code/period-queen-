# AI companion: setup, privacy, safety

## What it is
A chat inside the app (Companion tab). The server calls an AI provider you configure. No provider is bundled and no key is shipped. Without configuration the screen says it isn't connected, nothing is sent anywhere, and the composer is hidden.

## Environment variables (`backend/.env`)
| Variable | Meaning |
|---|---|
| `AI_PROVIDER` | `anthropic` or `openai_compatible` (empty = disabled) |
| `AI_API_KEY` | provider key. Server-side only; never sent to the browser or logged. Optional only for a local OpenAI-compatible server on localhost |
| `AI_MODEL` | model name. **Required, no default** because model names change. Use a current one from your provider's docs |
| `AI_BASE_URL` | optional. Defaults: `https://api.anthropic.com`, `https://api.openai.com/v1`. Set it for OpenRouter, gateways, or a local server (Ollama/LM Studio: `http://localhost:11434/v1`) |
| `AI_TIMEOUT_SECONDS` / `AI_MAX_TOKENS` / `AI_MESSAGES_PER_HOUR` | 30 / 700 / 30 |
`python -m app.tools.check_env` reports what's missing without printing secrets. Providers charge money; check pricing before enabling.

## Privacy by design
- **Consent first:** nothing is sent until the user turns on "allow the outside ai service" (consent `external_ai`, versioned, withdrawable; withdrawing stops calls immediately).
- **Minimal data:** only the user's messages in the current chat (last 20 turns, up to 12 000 characters) go to the provider. By default **no** personal context. A separate switch ("include my cycle summary", off by default) adds only: cycle day, estimated phase, average logged cycle length, estimated next-period range. Never name, email, notes, symptoms, check-ins, health answers, medications or routines (tested).
- **Storage:** chats are saved in your database, encrypted (same key as notes), included in export, deleted on account deletion, and deletable one by one or all at once. Nothing is stored if the provider call fails.
- **Logging:** no prompts, replies or provider error bodies are logged; provider errors are mapped to friendly messages.
- What you type can itself be sensitive: the UI says so before consent.

## Safety layer (runs before any provider call)
- **urgent** (e.g. soaking a pad every hour, fainting with bleeding, chest pain, possible ectopic pregnancy) and **crisis** (self-harm or suicide language) get a fixed, human-written reply with 112 / German resources (116 117, Telefonseelsorge 0800 111 0 111 / 0800 111 0 222), and **nothing is sent to the provider** (tested, even without AI consent).
- **concern** (late/missed period, heavy or long bleeding, severe pain, pregnancy mentions, fever, dizziness...) still uses the AI, but the model is told to recommend professional assessment and the UI always shows a "see a doctor" note.
- The system prompt forbids diagnosis, blaming lifestyle, medication doses, and presenting estimates as contraception; asks the model to listen first when she is upset, to mention pregnancy for a late period, and to say when it doesn't know.
- **Limits:** keyword screening is blunt: it misses phrasings and over-triggers. The model can still say wrong things. This is not a medical device. Rate limit: 30 messages per hour.

## What was and wasn't tested
Tested: request/response shapes for both adapters with mock HTTP transports; every error mapping; consent gate; safety overrides; data minimisation; rate limit; encryption at rest; export/deletion; the full browser flow (consent → reply → clinician note → urgent banner → cycle-summary switch) against a **stand-in server that returns canned text**.
**Not tested: any real provider.** Verify with your own key and model before relying on it.
