---
id: VG-002
name: "Validate the X-Model header against a server-side allowlist"
description: "The client-controlled X-Model header selects any OpenRouter model on the account without validation. An approved user can bill an arbitrarily expensive model to the shared key."
category: security
severity: high
priority: 10
urgency: 9
effort: S
status: completed
files:
  - src/routes/api/chat.ts:89-93
  - src/components/chat/ChatSession.tsx:113-118
related: [VG-001, VG-048]
dependencies: []
---

## Problem

The server reads `request.headers.get("X-Model")` and passes it to `openRouterText(model)` after only an `as` cast. The shipped client always sends `ENV.OPENROUTER_DEFAULT_MODEL`, but any approved user can POST directly with a different header (e.g. a frontier model) and the server will use it on the project's OpenRouter key. Rate limiting (VG-001) bounds count, not unit cost.

## Evidence

- `src/routes/api/chat.ts:89-93` — `resolveChatModel` validates `X-Model` against `APPROVED_CHAT_MODELS` (`src/lib/chats/model.ts`) and returns HTTP 400 `invalid_model` for unlisted values, before the transcript save at :95.

## Resolution

Either drop the header entirely and always use `ENV.OPENROUTER_DEFAULT_MODEL`, or validate it against a zod enum of approved model IDs and return HTTP 400 for anything else.

## Verification

- POST `/api/chat` with `X-Model: some-expensive-model` and confirm the request is rejected or falls back to the default model.
