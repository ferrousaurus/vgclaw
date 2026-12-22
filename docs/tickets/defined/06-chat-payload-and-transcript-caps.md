---
id: VG-006
name: "Cap chat request payloads and stored transcript size"
description: "The chat endpoint accepts unbounded message bodies and team_chat.messages grows without a ceiling, with each save rewriting the whole jsonb row."
category: security
severity: medium
priority: 7
urgency: 5
effort: M
status: defined
files:
  - src/routes/api/chat.ts:45-49
  - src/lib/db/schema.ts:128
  - src/lib/chats/storage.ts:137-201
related: [VG-001, VG-004]
dependencies: []
---

## Problem

`chatParamsFromRequest` catches only malformed input; there is no app-level cap on message count, part count, or total body size, and in the non-persisted path the client-supplied full history goes straight to the model. On the persisted path, `team_chat.messages` jsonb has no size ceiling — a user can grow the transcript row without bound, and every save rewrites the entire row.

## Evidence

- `src/routes/api/chat.ts:44-49` — try/catch around parse with no size limits.
- `src/lib/db/schema.ts:128` — `messages: jsonb(...).notNull().default([])`.

## Resolution

1. Enforce a max body size and max message/part count in the chat handler (400 on breach).
2. Enforce a max transcript size in `saveOwnedTeamChat` — reject or trim oldest content beyond the cap.

## Verification

- POST a chat request with an oversized history and confirm a clean 400 rather than an unbounded model call.
- Grow a chat past the cap and confirm the save trims or rejects without a 500.
