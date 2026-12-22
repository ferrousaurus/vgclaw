---
kind: spec
ticket: VG-033
verified: 2026-12-21
---

# Give stale suggestions an 'ask again' path instead of a dead end

**Purpose:** review and plan the change that gives a stale or unavailable suggestion
card a recovery action — "Ask again" — instead of leaving the trainer to re-prompt by
hand.
**Reader:** the developer reviewing this spec, and the session that plans and executes
the ticket. **Verified:** 2026-12-21.

## Current behavior

- **Citation drift:** the ticket cites `SuggestionButtons.tsx:230` and
  `SuggestionButtons.tsx:246`; the file is now 143 lines long. The cited semantics
  survive at new locations, cited below.
- **Terminal states exist and explain themselves:** `evaluateSuggestion` yields a
  `SuggestionState` of `ready | already-matches | stale | unavailable`
  ([advisor-suggest.ts:185](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/teams/advisor-suggest.ts#L185)).
  A stale option shows its specific reason, falling back to "Team changed since this
  suggestion."
  ([SuggestionButtons.tsx:38-40](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/components/chat/SuggestionButtons.tsx#L38-L40));
  an unavailable one shows "Unavailable (read-only)"
  ([SuggestionButtons.tsx:41-43](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/components/chat/SuggestionButtons.tsx#L41-L43)).
- **Disabled buttons, no recovery:** `isActionable` requires `state === "ready"` and a
  non-disabled prop
  ([SuggestionButtons.tsx:92](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/components/chat/SuggestionButtons.tsx#L92)),
  so stale and unavailable options render as disabled buttons with the state label
  ([SuggestionButtons.tsx:98-117](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/components/chat/SuggestionButtons.tsx#L98-L117)).
  The guard at
  [SuggestionButtons.tsx:103-108](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/components/chat/SuggestionButtons.tsx#L103-L108)
  swallows clicks on non-actionable options, and `onAttemptApply` is the component's
  only callback
  ([SuggestionButtons.tsx:19-28](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/components/chat/SuggestionButtons.tsx#L19-L28)).
- **The card sits under a live recommendation:** the advisor message above the card
  still presents the suggestion as current, so the trainer must scroll up and re-prompt
  manually — the ticket's Problem.
- **Chat owns the input:** the `Chat` component holds `input` state
  ([index.tsx:279](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/components/chat/index.tsx#L279))
  and hands `setInput` to the composer
  ([index.tsx:405-413](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/components/chat/index.tsx#L405-L413)).
  Nothing today seeds that input from a suggestion card.

## Required end state

- **An Ask-again action on dead ends:** stale and unavailable suggestion groups gain a
  small "Ask again" action (mirrors the ticket's Resolution section).
- **It seeds and focuses:** activating Ask again seeds the chat input with a re-request
  prompt — for example `Re-suggest {option label} for slot {n}` — and focuses the input
  (mirrors the ticket's Resolution section).
- **Fresh suggestions flow from it:** the manual check is the ticket's Verification
  section — apply a different species to the slot a suggestion targeted, confirm the
  stale card shows its reason plus Ask again, and that Ask again produces a fresh
  suggestion for the new team state.

## Constraints

- **Scope is the dead states:** the action appears only on stale and unavailable
  groups. `ready` and `already-matches` keep their current buttons, and `isActionable`
  ([SuggestionButtons.tsx:92](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/components/chat/SuggestionButtons.tsx#L92))
  is unchanged. Settle at spec review whether the unavailable state — which also covers
  read-only views without suggestion controls
  ([SuggestionButtons.tsx:86](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/components/chat/SuggestionButtons.tsx#L86)) —
  gets the action or only `stale` does.
- **Seed, never send:** Ask again only writes the prompt into the input and focuses it.
  It does not call `sendMessage` and does not start a model request; the trainer still
  presses Send.
- **Apply semantics untouched:** thread the new callback from `Chat`
  ([index.tsx:279](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/components/chat/index.tsx#L279),
  [405-413](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/components/chat/index.tsx#L405-L413))
  through `ChatMessage`
  ([index.tsx:46-63](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/components/chat/index.tsx#L46-L63))
  to `SuggestionButtons` without touching `handleAttemptApply`
  ([index.tsx:316-335](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/components/chat/index.tsx#L316-L335))
  or state evaluation in `advisor-suggest.ts`. VG-030 (apply-ack tied to save status)
  owns that neighbouring behavior and remains a separate open ticket.
- **Out of scope:** version-1 groups and the pending, error, rejected, and malformed
  notices
  ([index.tsx:108-151](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/components/chat/index.tsx#L108-L151))
  keep their current rendering.
- **Accessibility holds:** the action needs a name a screen reader can use on its own —
  no meaning carried by position or styling alone, matching the existing group's
  labelled structure
  ([SuggestionButtons.tsx:73-82](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/components/chat/SuggestionButtons.tsx#L73-L82)).

## Verification

- **Focused component suite:**
  `pnpm exec tsx --test --tsconfig tsconfig.app.json src/components/chat/SuggestionButtons.test.tsx`
  — add a case asserting a stale (or unavailable, per the spec-review decision) group
  renders the Ask again action and fires the callback carrying the seeded prompt text.
- **Lint and format:** run `pnpm exec oxlint` and `pnpm exec oxfmt` on the changed
  files only.
- **Full suite:** `pnpm test` before claiming done.
- **Manual runtime check** (mirrors the ticket's Verification section): open an advisor
  chat, request a suggestion for a slot, then apply a different species to that slot in
  the editor. Confirm the card shows the stale reason plus Ask again; activate Ask
  again and confirm the input is seeded with the re-request prompt and focused; send
  it, and confirm a fresh suggestion arrives for the new team state.
