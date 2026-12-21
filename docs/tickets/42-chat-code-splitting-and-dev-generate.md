---
id: VG-042
name: "Code-split the advisor chat UI and make dev-time drizzle generate opt-in"
description: "The chat UI (react-markdown, TeamChats, ChatSession) ships eagerly with the team editor and the mobile dialog is keepMounted, so it is never split; separately, drizzle-kit generate runs on every pnpm dev boot, inviting snapshot-drift migration churn."
category: performance
severity: low
priority: 3
urgency: 2
effort: M
status: defined
files:
  - src/components/chat/index.tsx:18
  - src/routes/teams/$teamId.tsx:1
  - src/routes/teams/$teamId.tsx:699
  - apphost.mts:15-25
related: [VG-005, VG-036]
dependencies: []
---

## Problem

1. No `lazy()`/`Suspense` exists anywhere in `src/` (grep-verified). `TeamChats` is statically imported by the team route, and the mobile Dialog uses `keepMounted`, so the markdown renderer plus AI SDK bundle ship with the editor even though the advisor is behind a FAB on mobile.
2. `apphost.mts` runs the `drizzle-generate` executable unconditionally before migrate and Vite. This is documented in AGENTS.md as intended, but generate-on-boot risks generating a new timestamped migration folder from snapshot drift on every dev start.

## Resolution

1. `lazy(() => import("#vgclaw/components/chat/TeamChats.tsx"))` mounted under the desktop aside / mobile dialog only when visible (`advisorOpen || !isMobile`).
2. Make generate opt-in (a `pnpm db:generate` invocation or a schema-changed check), keeping `migrate` on boot.

## Verification

- Build and confirm the team route chunk shrinks and a separate chat chunk loads on first advisor open.
- `pnpm dev` with an unchanged schema produces no new `drizzle/` folder.
