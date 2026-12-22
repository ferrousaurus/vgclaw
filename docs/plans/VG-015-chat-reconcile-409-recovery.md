---
ticket: VG-015
title: "Recover chats that deadlock at 409 on tool-call-id drift"
---

## Goal

When this plan is done, an id mismatch between stored and submitted chat
history reconciles on the common id prefix — stored content past the
divergence is pruned and only user messages are accepted past it — instead
of returning null and permanently 409ing the chat.

## Current behavior

- **Any id misalignment bails to null.** `reconcileChatHistory` filters
  both lists through `hasContent` (`src/lib/chats/history.ts:9-10`) and
  then returns null unless the stored ids are a prefix of the submitted
  ids (`src/lib/chats/history.ts:11-13`). The ticket cited
  `src/lib/chats/history.ts:11`; the bail spans `:11-13` (minor drift,
  same statement).
- **Empty assistant placeholders already self-heal.** `hasContent` drops
  empty assistant messages from both sides
  (`src/lib/chats/history.ts:59-66`), so error placeholders never block a
  retry (`src/lib/chats/history.test.ts:107-123`).
- **Tool-call-only assistant messages survive the filter.** `hasContent`
  counts any non-text part as content
  (`src/lib/chats/history.ts:62-65`), so an assistant message holding
  only tool-call parts stays in the stored history. Mid-run persistence
  can put one in the row before the run finishes: `persistChatStream`
  saves at part and tool boundaries
  (`src/lib/chats/stream.ts:7-13`, `:44-57`).
- **The mismatch becomes HTTP 409.** The route round-trips the submitted
  messages, calls `reconcileChatHistory`, and answers a null result with
  409 `chat_changed_reload_required`
  (`src/routes/api/chat.ts:123-131`; round-trip at :123-125, reconcile at
  :126-128, 409 at :129-131). A second, distinct 409 sits at
  `src/routes/api/chat.ts:153-155` for revision CAS conflicts; VG-045
  owns the mid-stream version of that failure.
- **The merge is index-aligned, and additions must be user-role.** The
  merge loop reads `submitted[index]` for each stored message
  (`src/lib/chats/history.ts:20-21`), and anything beyond the stored
  length must be a user message (`src/lib/chats/history.ts:15-18`),
  enforced by `src/lib/chats/history.test.ts:112` (the client cannot
  inject assistant history).
- **No client handler for the 409 exists.** Grep verified 2026-12-22:
  `chat_changed_reload_required` appears only at the two server emit
  sites (`src/routes/api/chat.ts:130`, `:154`). A 409 surfaces as a
  failed request; the retry UX is VG-027's
  (`docs/tickets/defined/27-chat-send-retry-and-draft-restore.md:21,25-26`).
- **Premise note.** The deadlock premise — the client re-mints ids after
  an error retry — is SDK behavior asserted by the ticket
  (`docs/tickets/defined/15-chat-reconcile-409-recovery.md:20`), not
  observable in `src/`: the client is `@tanstack/ai-react`'s `useChat`
  (`src/components/chat/ChatSession.tsx:113-119`), which submits its full
  message list on every send. What `src/` does show is the consequence:
  persisted tool-call-only messages survive the filter, and any resulting
  id mismatch returns null with no pruning path
  (`src/lib/chats/history.ts:11-13`).
- **Tests cover the happy paths only.** The suite covers aligned merges,
  server-tool output protection, and metadata retention
  (`src/lib/chats/history.test.ts:18-26`, `:28-72`, `:74-105`,
  `:125-181`) plus the empty-placeholder heal (`:107-123`). No test
  exercises id drift on a tool-call-only message.

## Implementation steps

**Decisions this plan commits (the developer can veto any of them at plan
review):**

- **Prune scope: all non-user messages after the divergence** — the
  spec's default (ticket :28). The narrower alternative — prune only
  messages without text content, keeping the 409 for lost-text
  divergence — retains stored reply text but leaves text-bearing
  divergences deadlocked; it stays available as a veto at plan review.
- **Scope: common-prefix reconcile only.** VG-015 changes nothing about
  the trim–reconcile coupling; VG-006's plan resolves it (reload
  recovery after a trim, with VG-063 tracking the dedicated client
  prompt).
- **The deliberate test flip at `src/lib/chats/history.test.ts:108-111`
  is an explicit step** (step 2), not a side effect.

1. **Replace the bail with common-prefix reconcile in
   `src/lib/chats/history.ts`** (the bail at `:11-13`):
   - Compute `k`, the longest common id prefix of the two
     `hasContent`-filtered lists (`src/lib/chats/history.ts:9-10`).
   - Prune the stored messages after `k` — they are unmatched non-user
     content by definition of a prefix (the committed prune scope).
   - Run the existing index-aligned merge over `[0..k)` unchanged
     (`src/lib/chats/history.ts:20-21`), so pending client-tool result
     merging, server-tool output protection, and metadata retention stay
     exactly as tested (`src/lib/chats/history.test.ts:28-72`,
     `:74-105`, `:125-181`).
   - Accept `submitted.slice(k)` only under the existing user-role
     additions rule (`src/lib/chats/history.ts:15-18`) — the client still
     cannot inject assistant history (`src/lib/chats/history.test.ts:112`
     stays true).
   - If the pruned stored prefix still misaligns against the submitted
     list — a stored user message after the divergence that the client no
     longer holds — return null. Reload stays the recovery there, because
     a reloaded tab hydrates the stored row as `initialMessages`
     (`src/components/chat/TeamChatsDetailView.tsx:80-96`, the prop at
     :83; `src/components/chat/ChatSession.tsx:113-119`) and its next
     send aligns.
   The return type stays `UIMessage[] | null` (`src/lib/chats/history.ts:4-8`);
   the 409 emit sites (`src/routes/api/chat.ts:129-131`, `:153-155`) and
   the stream (`src/lib/chats/stream.ts`) are untouched. Why: the spec's
   committed variant — neither pure common-prefix nor pure stored-side
   pruning fixes the deadlock alone, because the additions rule rejects
   the re-minted assistant message either way
   (`src/lib/chats/history.ts:15-18`).
2. **Flip the deliberate assertion** in `src/lib/chats/history.test.ts:108-111`:
   `reconcileChatHistory([question, answer], [question, followUp])` now
   returns `[question, followUp]` — the unmatched reply text after the
   divergence is dropped by design. Update the assertion and retitle the
   test to state the heal. The adjacent rejection at
   `src/lib/chats/history.test.ts:112` stays as-is.
3. **Add the drift tests** in `src/lib/chats/history.test.ts`:
   - Both client shapes: stored `[question, tool-call-only assistant]`
     against submitted `[question, re-minted assistant, followUp]` (the
     client resubmits) and `[question, followUp]` (the client rolls the
     turn back). Each asserts a non-null result that keeps the aligned
     prefix, drops the unmatched non-user messages, and keeps the new
     user message.
   - The reload-required case stays null: a stored user message after the
     divergence that the client does not hold.
   Why both shapes: the deadlock survives either client behavior only
   under the combined rule (the spec's Required end state).
   No step touches `src/lib/db/schema.ts` — no schema change, no
   migration.

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/chats/history.test.ts src/lib/chats/stream.test.ts src/lib/chats/storage.test.ts`
  — the `--tsconfig` flag is mandatory; without it JSX suites fail with
  "React is not defined".
- `pnpm lint` — source files changed.
- `pnpm build` — reconcile feeds the SSE path, where generator types
  break silently; the spec's Verification includes it.
- Runtime check (developer-run; needs the Aspire stack per `AGENTS.md`),
  mirroring the spec's Verification: in a team chat, trigger the
  `get_current_team` tool call, close the connection mid-run after the
  tool-call boundary has been persisted, retry the send in the same tab,
  and confirm the send succeeds (no 409) and the reopened history
  converges. The client-side re-mint premise is ticket-asserted (see
  Current behavior), so the unit tests above are the primary proof.

## Rollback and risks

- **What could go wrong.** The heal drops stored assistant content after
  a divergence by design: a stale tab that lost replies now continues
  with the pruned history instead of erroring. The deadlock premise is
  ticket-asserted SDK behavior — if the client does not actually re-mint
  ids after an error retry, the heal is broader than the bug requires,
  and the narrower tool-call-only prune is the veto option. The flipped
  assertion is a real loss of stored reply text in the lost-text case;
  plan review must accept that trade explicitly.
- **What to revert.** A single-file revert: restore the bail at
  `src/lib/chats/history.ts:11-13`, restore the flipped assertion at
  `src/lib/chats/history.test.ts:108-111`, and drop the new tests. No
  other file changes.
- **Follow-up work worth new tickets (never folded into this plan).**
  The narrower prune (tool-call-only messages only) if review prefers it.
  A suffix-tolerant `reconcileChatHistory` if VG-006's trim-recovery
  friction shows up — the same follow-up named in VG-006's plan.
