---
id: VG-064
name: "Preserve a chat's title when transcript trimming removes its first message"
description: "Every chat save re-derives the title from the first surviving user message. If VG-006's transcript cap trims the oldest messages, an old chat can rename itself to a later message's text or to 'New chat'. VG-006's spec carries title stability as a constraint; this ticket tracks the work if that constraint needs its own enforcement."
category: functionality
severity: low
priority: 3
urgency: 2
effort: S
status: grooming
files:
  - src/lib/chats/storage.ts:37-53
  - src/lib/chats/storage.ts:186-193
related: [VG-006, VG-004]
dependencies: []
---

## Description

`deriveTeamChatTitle` walks the transcript and returns the first user text it finds, falling back to `"New chat"` when none survives (`src/lib/chats/storage.ts:37-53`). Every save writes that re-derived title (`src/lib/chats/storage.ts:189`). VG-006's committed trim design drops the oldest messages first, so a long chat whose first user message falls outside the kept window would take its title from a later message — or lose it entirely.

VG-006's spec already carries this as a constraint: trimming must not silently rename an old chat to "New chat" (`docs/specs/VG-006-chat-payload-and-transcript-caps.md:123-126`). This ticket exists for the case where that constraint needs its own enforcement — for example, keeping the stored title when the first user message no longer survives.

## Acceptance Criteria

- **Trimming never renames an old chat.** A unit test in `src/lib/chats/storage.test.ts` saves a transcript whose first user message sits outside the kept window and asserts the stored title is unchanged.
- **The constraint stays satisfied.** VG-006's verification still proves title stability, or this ticket's test proves it instead.
- **Supersession is recorded, not assumed.** If VG-006's implementation already guarantees title stability, link both tickets through `related` and tell the developer instead of doing the work twice.
