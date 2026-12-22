---
id: VG-023
name: "Anchor chat auto-scroll to the bottom instead of forcing it"
description: "The chat log jumps to the bottom on every message change. A user scrolling up mid-stream is yanked back down on each delta, making it impossible to re-read earlier content while the advisor replies."
category: ui-ux
severity: high
priority: 8
urgency: 8
effort: S
status: completed
files:
  - src/components/chat/index.tsx:452-457
related: [VG-034]
dependencies: []
---

## Problem

The effect runs `logRef.current.scrollTop = logRef.current.scrollHeight` unconditionally on `[messages, isLoading]`. During streaming, `messages` changes per delta, so the log force-scrolls on essentially every token.

## Evidence

- `src/components/chat/index.tsx:102-106` — the unconditional auto-scroll effect.

## Resolution

Track whether the user is "anchored" (e.g., `scrollTop + clientHeight >= scrollHeight − threshold` on scroll events, also treating programmatic scrolls as anchoring). Auto-scroll only when anchored; when unanchored, show a "Jump to latest ↓" affordance that re-anchors on click.

## Verification

- Start a stream, scroll up, and confirm the view stays put with the jump affordance visible; click it and confirm it returns to the bottom and resumes following.
