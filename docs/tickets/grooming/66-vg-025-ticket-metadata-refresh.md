---
id: VG-066
name: "Refresh VG-025's stale citations and non-UUID claim"
description: "VG-025's Evidence cites drifted lines, and one behavioral claim is stale: a non-UUID /teams/{anything} already renders the themed 'ACCESS DENIED' dialogue, not the generic not-found. The spec records the drift; the ticket should match current code so future planning starts accurate."
category: infrastructure
severity: low
priority: 2
urgency: 3
effort: S
status: grooming
files:
  - docs/tickets/defined/25-route-error-and-notfound-boundaries.md:19-37
  - src/lib/teams/server.ts:68-75
  - src/routes/teams/$teamId.tsx:71-83
related: [VG-025]
dependencies: []
---

## Description

The spec work on 2026-12-22 verified VG-025's core problems but found its metadata stale:

- **Drifted citations.** The ticket cites `src/routes/__root.tsx:9-28`; the root options now sit at `:10-30`. It cites `TeamChats.tsx:35`; the `JSON.parse` moved into `toTeamChatDetail` at `src/components/chat/TeamChats.tsx:46-53`, still called during render via the memo at `:327-330`. It cites `src/routes/teams/$teamId.tsx:921-925`; that file is 261 lines and the route definition sits at `:254-261`.
- **A stale claim.** The Problem says a non-UUID `/teams/{anything}` renders the generic not-found. It renders the themed "ACCESS DENIED" dialogue today: `getTeam` guards malformed ids (`src/lib/teams/server.ts:68-75`) and returns forbidden (`:151-153`), which `TeamPage` renders themed (`src/routes/teams/$teamId.tsx:71-83`).

The spec records every drift (`docs/specs/VG-025-route-error-and-notfound-boundaries.md:14-18`). This ticket aligns the ticket file itself, so a future session planning VG-025 starts from accurate metadata.

This is metadata work only: VG-025's status and scope stay unchanged, and its legacy section names (`Problem`, `Resolution`, `Verification`) stay as they are — update their content, not their titles.

## Acceptance Criteria

- **Citations match current code.** VG-025's frontmatter `files` and Evidence cite `src/routes/__root.tsx:10-30`, `src/components/chat/TeamChats.tsx:46-53` with the memo at `:327-330`, and `src/routes/teams/$teamId.tsx:254-261`.
- **The claim matches current behavior.** The Problem's non-UUID sentence states that malformed ids already render the themed "ACCESS DENIED" dialogue.
- **The verification step reads correctly.** The `/teams/not-a-uuid` check is annotated or rewritten so it no longer reads as new work, because it passes today.
- **Scope stays put.** VG-025's status remains `defined`, and no section is retitled.
