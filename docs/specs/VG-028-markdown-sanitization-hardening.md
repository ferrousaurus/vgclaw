---
kind: spec
ticket: VG-028
verified: 2026-12-21
---

# Add rehype-sanitize and safe link rendering to chat markdown

**Purpose:** decide how assistant markdown gets schema-level sanitization and safe links, so the developer can approve the approach before planning.
**Reader:** the developer reviewing this spec, and the session that plans and executes VG-028. **Verified:** 2026-12-21.

## Current behavior

- **The render point has drifted.** The ticket cites `src/components/chat/index.tsx:150`; assistant markdown now renders at `src/components/chat/index.tsx:98-103`, with `<Markdown remarkPlugins={[remarkGfm]} skipHtml>` at line 99.
- **`skipHtml` is the only raw-HTML defense.** Raw HTML in the model's text is dropped rather than rendered (`src/components/chat/index.tsx:99`). There is no schema-level sanitizer and no rehype plugin at all.
- **Links render with no target or rel.** With no `components` override, GFM auto-links and `[text](url)` produce a plain `<a href>` with default behavior, so a surprising target — including non-http(s) schemes — is clickable in place.
- **The dependency is not installed.** `package.json` lists `react-markdown` `^10.1.0` (line 46) and `remark-gfm` `^4.0.1` (line 47); `rehype-sanitize` appears nowhere in the manifest, so the plan adds it.
- **User messages bypass markdown.** User text renders as plain `<p>` elements (`src/components/chat/index.tsx:90-96`), so sanitization only shapes assistant output.

## Required end state

- **Schema-level sanitization.** `rehype-sanitize` runs on assistant markdown with a tight schema that allows the GFM tag set the design uses and drops everything else. (Mirrors the ticket's Resolution.)
- **Safe link rendering.** Links render with `target="_blank" rel="noopener noreferrer"`, or non-http(s) schemes are suppressed. (Mirrors the ticket's Resolution.)
- **The three payloads are neutralized** (mirrors the ticket's Verification): a message containing `<script>` renders with no script running; `[x](javascript:alert(1))` renders without a working `javascript:` link; a bare URL renders as a link that opens safely in a new tab.

## Constraints

- **This is defense-in-depth, not the injection fix.** VG-007 owns advisor-context injection hardening; this ticket owns the render side only. Keep `skipHtml` alongside the sanitizer — one does not replace the other.
- **The schema must not break GFM features in use.** Enumerate what the chat actually renders through remark-gfm (headings, emphasis, lists, tables, strikethrough, task lists, autolinks) and allow exactly those tags; do not allow raw HTML back in through the schema.
- **Render-only change.** No SSE contract, persistence, or `ChatSession` changes (`vgclaw-chat-streaming` invariants). The pipeline files stay untouched.
- **Adding `rehype-sanitize` is part of the ticket.** Record the new dependency in `package.json` and lockfile as part of the implementation; do not vendor or substitute a custom sanitizer.
- **One problem.** Do not restyle the markdown output or change user-message rendering in the same change.

## Verification

- **Focused suite.** Add a component test rendering `Markdown` with the ticket's three payloads (script tag, `javascript:` link, bare URL) and asserting the neutralized output. Run it with the exact command form `pnpm exec tsx --test --tsconfig tsconfig.app.json src/components/chat/Markdown.test.tsx` (the `--tsconfig` flag is mandatory; name the file to match where the plan puts it).
- **Lint and format changed files.** `pnpm exec oxlint <changed files>` and `pnpm exec oxfmt <changed files>`.
- **Typecheck and build.** `pnpm build`.
- **Manual runtime check** (mirrors the ticket's Verification): render a test message containing `<script>`, `[x](javascript:alert(1))`, and a bare URL; confirm no script runs, the scheme link is neutralized, and the bare URL opens safely in a new tab.
