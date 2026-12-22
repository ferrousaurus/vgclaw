---
ticket: VG-028
title: "Add rehype-sanitize and safe link rendering to chat markdown"
---

## Goal

Assistant markdown is sanitized at the schema level with `rehype-sanitize`
against a tight GFM schema, links open safely in a new tab with
`target="_blank" rel="noopener noreferrer"`, and non-http(s) schemes are
suppressed. The ticket's three payloads — a `<script>` tag, a
`[x](javascript:alert(1))` link, and a bare URL — are neutralized. Mirrors the
approved spec `docs/specs/VG-028-markdown-sanitization-hardening.md`.

## Current behavior

Carried from the spec, verified 2026-12-21: assistant markdown renders at
`src/components/chat/index.tsx:98-103` with `<Markdown remarkPlugins={[remarkGfm]}
skipHtml>` at line 99 (the ticket's `:150` citation predates this). `skipHtml`
is the only raw-HTML defense — raw HTML is dropped, not rendered — and there
is no rehype plugin at all. Links render as plain `<a href>` with no target or
rel, so a surprising target, including non-http(s) schemes, is clickable in
place. `package.json` lists `react-markdown` `^10.1.0` (line 46) and
`remark-gfm` `^4.0.1` (line 47); `rehype-sanitize` appears nowhere in the
manifest. User text renders as plain `<p>` elements
(`src/components/chat/index.tsx:90-96`), so sanitization only shapes assistant
output.

## Implementation steps

1. **Add the dependency** (`package.json`, lockfile). `pnpm add rehype-sanitize`
   — a runtime dependency, used in the app's render path. Why: the spec makes
   adding the real dependency part of the ticket and forbids vendoring or a
   custom substitute sanitizer.

2. **Extract a `Markdown` component** (`src/components/chat/Markdown.tsx`,
   new file; used at `src/components/chat/index.tsx:98-103`). Move the
   `react-markdown` invocation out of `ChatMessage` into an exported
   `Markdown` component that owns the full configuration: `remark-gfm`,
   `skipHtml`, the `rehype-sanitize` schema, and the link override. `index.tsx`
   imports it and passes only the text. Why: the ticket's verification renders
   `Markdown` directly, and keeping the configuration in one place stops the
   schema and the render site from drifting. This is a render-only change — no
   SSE contract, persistence, or `ChatSession` changes (`vgclaw-chat-streaming`
   invariants; the pipeline files stay untouched).

3. **Build the schema from the GitHub default, extended for GFM**
   (`src/components/chat/Markdown.tsx`). Import `defaultSchema` from
   `rehype-sanitize` (it re-exports `hast-util-sanitize`'s schema) and extend
   it with exactly what the chat renders through remark-gfm: `tagNames` gains
   the GFM table set (`table`, `thead`, `tbody`, `tr`, `th`, `td`),
   strikethrough (`del`), and `input` for task-list checkboxes with attribute
   allowances `input[type=checkbox][disabled checked]`; allow `className` on
   `code` so fenced code language hints survive. Do not re-allow raw HTML —
   the schema drops it just as `skipHtml` does today. Why this enumeration:
   the constraint requires allowing exactly the GFM tag set in use (headings,
   emphasis, lists, tables, strikethrough, task lists, autolinks) and nothing
   more.

4. **Render links safely** (`src/components/chat/Markdown.tsx`). Add a
   `components: { a }` override. For an `http:` or `https:` href (and
   same-document relative or fragment hrefs), render `<a>` with
   `target="_blank"` and `rel="noopener noreferrer"`. Settled decision: for
   every other scheme (`javascript:`, `data:`, `vbscript:`, unknown
   protocols), suppress the anchor — render the link text as a plain `<span>`
   with no href. The spec offers either rendering-with-safe-attrs or
   suppression; suppression removes the attack surface entirely rather than
   trusting scheme parsing to stay right, and it satisfies the ticket's
   "renders without a working `javascript:` link".

5. **Keep `skipHtml` alongside the sanitizer** (`src/components/chat/Markdown.tsx`).
   This is defense-in-depth for the render side only; VG-007 owns
   advisor-context injection hardening, and one layer does not replace the
   other.

6. **Leave user messages alone** (`src/components/chat/index.tsx:90-96`).
   User text keeps its plain `<p>` rendering. Do not restyle markdown output
   or change user-message rendering in this change (one-problem constraint).

7. **Tests.** New `src/components/chat/Markdown.test.tsx`, run statically
   with `renderToStaticMarkup` (no DOM needed — the payloads are pure markup):
   - A message containing `<script>alert(1)</script>` renders with no
     `script` element and no executable content.
   - `[x](javascript:alert(1))` renders the text with no anchor and no href.
   - A bare `https://example.com` URL renders as an anchor with
     `target="_blank"` and `rel="noopener noreferrer"`.
   - A GFM fixture (a table and a task list) still renders its table cells
     and checkboxes — proving the schema extension did not over-trim.

8. **Status flips and completion log** per vgclaw-executing-plan.

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/components/chat/Markdown.test.tsx`
  — the `--tsconfig` flag is mandatory; without it JSX suites fail with
  "React is not defined".
- `pnpm lint` — source files changed and a dependency was added.
- `pnpm build` — the change affects the build graph (new dependency).
- `pnpm exec oxlint <changed files>` and `pnpm exec oxfmt <changed files>`.
- Manual runtime check (mirrors the ticket's Verification): render a test
  message containing `<script>`, `[x](javascript:alert(1))`, and a bare URL;
  confirm no script runs, the scheme link is neutralized, and the bare URL
  opens safely in a new tab.

## Rollback and risks

- **Revert** is restoring `src/components/chat/index.tsx`, deleting
  `src/components/chat/Markdown.tsx` and its test, and removing
  `rehype-sanitize` from `package.json` and the lockfile. No schema, no
  migrations, no pipeline changes.
- **`defaultSchema` re-export:** if the installed `rehype-sanitize` version
  does not re-export `defaultSchema`, the smallest grounded fallback is adding
  `hast-util-sanitize` as a direct dependency and importing the schema from
  there — not writing a custom schema by hand.
- **Schema drift vs. model output:** the schema is as tight as the constraint
  allows; if advisor text starts using other safe GFM-adjacent tags, extending
  the allowlist is a deliberate follow-up ticket, never a silent widen.
- **Suppression of unknown schemes** also suppresses `mailto:` links. That is
  the chosen reading of the spec's Resolution; if mailto matters later, it is
  an explicit allowlist addition in a new ticket.
- **Follow-ups:** none folded in; discoveries become new tickets.

## Completion log (2026-12-21)

**What changed**

1. Added `rehype-sanitize` `^6.0.0` as a runtime dependency in `package.json` and `pnpm-lock.yaml` with `pnpm add rehype-sanitize`.
2. Created `src/components/chat/Markdown.tsx`. The `Markdown` component now owns the full render configuration: `remark-gfm`, `skipHtml`, the sanitizer schema, and the link override.
3. Updated `src/components/chat/index.tsx` so `ChatMessage` imports the local `Markdown` component and passes only the text. User messages still render as plain `<p>` elements. The SSE pipeline and `ChatSession` files were not touched.
4. Built the sanitizer schema from `defaultSchema`. The schema explicitly lists the GFM tags `table`, `thead`, `tbody`, `tr`, `th`, `td`, `del`, and `input`. It allows `className` on `code` for `language-*` hints and allows `type=checkbox`, `disabled`, and `checked` on `input`.
5. Added an `a` component override. Links with an `http:` or `https:` href, or with a same-document relative or fragment href, render with `target="_blank"` and `rel="noopener noreferrer"`. All other links, including `javascript:`, `data:`, `vbscript:`, `mailto:`, and links whose href was removed by the sanitizer, render as a plain `<span>` with no href. Protocol-relative `//` links are also suppressed.
6. Added `src/components/chat/Markdown.test.tsx` with four static-render tests: script tag, `javascript:` link, bare URL, and a GFM table plus task list.

**Deviations and notes**

- The plan says to import the schema type as `Schema` from `rehype-sanitize`. The package root exports that type as `Options`, so the code imports it as `type Options as SanitizeSchema`. This is a naming change only.
- The GitHub default schema already contains the GFM tags and allows any `className` on `code`. The new schema still lists those tags explicitly. It narrows `code` `className` to `language-*`, which matches the plan's stated purpose of keeping fenced code language hints.
- The `input` attribute list is written out explicitly with `type=checkbox`, `disabled`, and `checked`. This matches the plan's `input[type=checkbox][disabled checked]` allowance.
- The ticket's `files` frontmatter now points to the new render locations: `src/components/chat/Markdown.tsx:66-77` and `src/components/chat/index.tsx:97-99`.
- `pnpm build` first failed because the required varlock variables were missing. Following the execution instructions, a gitignored `.env.local` with fake placeholder values was created in the worktree. It was not committed and contains no real secrets. `pnpm build` then passed.
- Sibling overlap note for the merge reviewer: this lane branches from `main`, so the chat changes from VG-023, VG-026, VG-033, and VG-034 are not present here. The change touches the assistant markdown render site in `src/components/chat/index.tsx`, so the merge should combine that site with those sibling changes.

**Verification evidence**

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/components/chat/Markdown.test.tsx` — exit 0. All 4 tests passed.
- `pnpm exec oxlint src/components/chat/Markdown.tsx src/components/chat/Markdown.test.tsx src/components/chat/index.tsx` — exit 0. The first run failed on a duplicate import and a `javascript:` string literal in the test; both were fixed and the rerun passed.
- `pnpm exec oxfmt src/components/chat/Markdown.tsx src/components/chat/Markdown.test.tsx src/components/chat/index.tsx` — exit 0.
- `pnpm lint` — exit 0. `oxlint` and `react-doctor` reported no issues.
- `pnpm build` — exit 0 after the placeholder `.env.local` was added. The first run, with no env file, exited 1 on missing required varlock variables.
- Manual runtime check (render `<script>`, `[x](javascript:alert(1))`, and a bare URL in a live chat) — pending the developer's accept review.

**Ticket status:** `completed` (all automated verification commands passed; the manual runtime check and acceptance are left for the developer's review).
