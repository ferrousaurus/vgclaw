---
id: VG-028
name: "Add rehype-sanitize and safe link rendering to chat markdown"
description: "Assistant markdown renders with skipHtml (blocking raw-HTML injection) but no rehype-sanitize and no target/rel on generated links. Defense-in-depth for model-generated or poisoned output."
category: ui-ux
severity: medium
priority: 5
urgency: 4
effort: S
status: completed
files:
  - src/components/chat/Markdown.tsx:66-77
  - src/components/chat/index.tsx:97-99
related: [VG-007]
dependencies: []
---

## Problem

`<Markdown remarkPlugins={[remarkGfm]} skipHtml>` handles the main raw-HTML vector, but there is no schema-level sanitization, and auto-linked URLs render as plain `<a href>` without `target`/`rel`, so a surprising target (including non-http schemes) is clickable in-place.

## Resolution

Add `rehype-sanitize` with a tight schema (allow the GFM tag set the design uses; drop everything else), and override the link component to render `target="_blank" rel="noopener noreferrer"` (or suppress non-http(s) schemes).

## Verification

- Render a test message containing `<script>`, `[x](javascript:alert(1))`, and a bare URL; confirm no script runs, the scheme link is neutralized, and the bare URL opens safely in a new tab.
