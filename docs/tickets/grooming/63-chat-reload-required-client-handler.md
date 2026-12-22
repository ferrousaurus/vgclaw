---
id: VG-063
name: "Handle the reload-required 409 in the chat client"
description: "The server answers a chat-history mismatch with 409 chat_changed_reload_required, but no client code reads that code. Every 409 renders as a generic send failure, so the user gets retry advice instead of the reload prompt the code promises."
category: functionality
severity: medium
priority: 5
urgency: 4
effort: S
status: grooming
files:
  - src/routes/api/chat.ts:129-131
  - src/routes/api/chat.ts:153-155
  - src/components/chat/ChatNotices.tsx:53-59
related: [VG-015, VG-027, VG-043, VG-058]
dependencies: []
---

## Description

Two server sites answer with 409 `chat_changed_reload_required`: the history-reconcile mismatch (`src/routes/api/chat.ts:129-131`) and the revision CAS conflict (`src/routes/api/chat.ts:153-155`). Grep verified on 2026-12-22: the string appears nowhere in client code. The chat UI renders one static advice block for every send failure (`src/components/chat/ChatNotices.tsx:53-59`), so the precise recovery signal never reaches the user.

This matters for two reasons:

- **A plain retry keeps failing.** The client's history stays misaligned until the chat reloads, so a Retry button on this 409 loops without recovery. VG-027's spec adds send-failure Retry, and VG-015 heals most id drift server-side; the reload path remains the recovery for the rest.
- **VG-043 assumes this handling exists.** Its resolution item 3 says the editor conflict prompt will follow "the chat UI's `chat_changed_reload_required` handling" (`docs/tickets/defined/43-team-save-optimistic-concurrency.md:26`) — a model that does not exist yet.

## Acceptance Criteria

- **The client reads the code.** A client module references `chat_changed_reload_required` and branches on it; `pnpm exec oxlint <changed files>` passes on the touched files.
- **The 409 renders its own prompt.** A failure with this code offers reopening the chat, not the generic advice and not a plain Retry.
- **Manual conflict check.** Run `pnpm dev`, open one team chat in two tabs, send from both to force the revision conflict, and confirm the losing tab shows the reload prompt.
- **VG-043's reference is settled.** Once this lands, confirm or update VG-043's "the model" reference.
