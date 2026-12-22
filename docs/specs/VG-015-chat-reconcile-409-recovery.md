---
kind: spec
ticket: VG-015
verified: 2026-12-22
---

# Recover chats that deadlock at 409 on tool-call-id drift

**Purpose:** define what VG-015 changes in `reconcileChatHistory` —
self-healing reconciliation on id mismatch instead of a permanent 409 —
for review before the plan is written.
**Reader:** the developer reviewing this spec, and the session that writes
VG-015's plan and executes it. **Verified:** 2026-12-22.

## Current behavior

- **Any id misalignment bails to null.** `reconcileChatHistory` filters
  both lists through `hasContent` (`src/lib/chats/history.ts:9-10`) and
  then returns null unless the stored ids are a prefix of the submitted
  ids (`src/lib/chats/history.ts:11-13`). The ticket cited
  `src/lib/chats/history.ts:11`; the bail now spans `:11-13` (minor
  drift, same statement).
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
  :126-128, 409 at :129-131). The ticket cited
  `src/routes/api/chat.ts:70-78`; that region is now the approval gate in
  `authorizeChatRequest` (403 `pending`, `:70-72`) — drifted. A second,
  distinct 409 sits at `:153-155` for revision CAS conflicts; VG-045 owns
  the mid-stream version of that failure.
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

## Required end state

Mirrors `docs/tickets/defined/15-chat-reconcile-409-recovery.md:26-28`.
The ticket offers two variants; this spec commits to one, grounded in the
merge structure:

- **Reconcile on the common id prefix; keep only user-role messages
  beyond it.** On id mismatch, compute the longest common id prefix of
  the two filtered lists, run the existing index-aligned merge over it
  unchanged (`src/lib/chats/history.ts:20-21`), prune the stored messages
  after the divergence (they are unmatched non-user content by
  definition), and accept submitted messages after the divergence only
  under the existing user-role additions rule
  (`src/lib/chats/history.ts:15-18`). This is the ticket's "common id
  prefix" variant with "prune trailing unmatched non-user messages"
  folded in (ticket :28). Neither variant fixes the deadlock alone: pure
  common-prefix, and pure stored-side pruning, both still return null
  when the client resubmits the re-minted assistant message, because the
  additions rule rejects it (`src/lib/chats/history.ts:15-18`).
- **Invariants kept.** Stored history stays authoritative for the
  aligned prefix (`src/lib/chats/history.test.ts:18-26`, `:74-105`,
  `:125-181`), and the client still cannot inject assistant history
  (`src/lib/chats/history.test.ts:112` — the additions rule stays).
- **Remaining 409s recover by reload.** If the stored list after the
  divergence holds a user message the client no longer has, alignment
  cannot be restored without discarding user content — return null
  there. Reload recovers, because a reloaded chat tab hydrates the stored
  row as `initialMessages`
  (`src/components/chat/TeamChatsDetailView.tsx:80-96`, the prop at :83;
  `src/components/chat/ChatSession.tsx:113-119`), and its next send
  aligns.
- **Deliberate invariant change, stated.**
  `src/lib/chats/history.test.ts:108-111` asserts null for stored
  `[question, answer]` against submitted `[question, followUp]`; under
  the heal it returns `[question, followUp]` — the unmatched reply text
  after the divergence is dropped. The plan updates that assertion on
  purpose.
- **Decision needed (developer review): prune scope.** The ticket's
  wording prunes all non-user messages after the divergence (ticket
  :28). A narrower rule — prune only messages without text content,
  keeping the 409 for lost-text divergence — would retain stored reply
  text but leave text-bearing divergences deadlocked. This spec defaults
  to the ticket's wording.

## Constraints

- **One ticket, one problem.** Only `reconcileChatHistory`'s mismatch
  handling changes, plus its tests. The 409 emit sites
  (`src/routes/api/chat.ts:129-131`, `:153-155`), the stream and its
  save-failure behavior (VG-045,
  `docs/tickets/defined/45-structured-stream-save-errors.md:27-29`), and
  the client retry UI (VG-027) stay untouched.
- **Chat-pipeline invariants must not break.** The route still answers
  with server-sent events (`src/routes/api/chat.ts:274`); transcripts
  still persist per changed chunk within the 500 ms window plus a final
  flush, with `RUN_FINISHED` never delivered before storage
  (`src/lib/chats/stream.ts:15-34`, `:59-63`); saves still go through
  revision CAS (`src/routes/api/chat.ts:143-152`, `:205-220`;
  `src/lib/chats/storage.ts:186-201`). This ticket touches none of them;
  the change is confined to the reconcile contract
  (`UIMessage[] | null`, `src/lib/chats/history.ts:4-8`).
- **Aligned-message merge semantics unchanged.** Pending client-tool
  result merging, server-tool output protection, and metadata retention
  stay exactly as tested
  (`src/lib/chats/history.test.ts:28-72`, `:74-105`, `:125-181`).
- **Empty-placeholder heal keeps working.**
  `src/lib/chats/history.test.ts:107-123` must pass unchanged.
- **Cross-ticket coupling with VG-006.** If VG-006's transcript cap
  trims the oldest messages first, the stored row becomes a suffix of
  the client's history, which a common-prefix reconcile does not align
  (the common prefix collapses to zero). Whichever ticket lands second
  must account for the other; a suffix-tolerant reconcile is beyond this
  ticket's wording and is recorded as an open decision in VG-006's spec.

## Verification

Mirrors `docs/tickets/defined/15-chat-reconcile-409-recovery.md:30-32`:

- **New unit tests** in `src/lib/chats/history.test.ts` covering:
  - stored history with a trailing tool-call-only assistant message
    whose ids differ from the submitted list, in both shapes — the
    client resubmits the re-minted assistant message
    (`[question, assistant', followUp]`) and rolls it back
    (`[question, followUp]`); each asserts a non-null result that keeps
    the aligned prefix, drops the unmatched non-user messages, and keeps
    the new user message;
  - the reload-required case stays null: a stored user message after the
    divergence that the client does not hold;
  - the updated assertion for the deliberate change
    (`src/lib/chats/history.test.ts:108-111`, healed expectation).
- **Focused suites (the `--tsconfig` flag is mandatory — tsx skips the
  root tsconfig without it, per `AGENTS.md`):**
  `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/chats/history.test.ts src/lib/chats/stream.test.ts src/lib/chats/storage.test.ts`
- **Lint and format.**
  `pnpm exec oxlint src/lib/chats/history.ts src/lib/chats/history.test.ts`;
  `pnpm exec oxfmt <changed files>`.
- **Build.** `pnpm build` — pipeline files change and SSE generator
  types break silently.
- **Runtime check (developer-run; needs the Aspire stack per
  `AGENTS.md`).** In a team chat, trigger the `get_current_team` tool
  call, close the connection mid-run after the tool-call boundary has
  been persisted, retry the send in the same tab, and confirm the send
  succeeds (no 409) and the reopened history converges. The client-side
  re-mint premise is ticket-asserted (see Current behavior), so the unit
  tests above are the primary proof.
