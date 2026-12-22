---
id: VG-058
name: "Stop the chat ownership mismatch from confirming a chat exists"
description: "/api/chat returns 403 forbidden when a team chat id belongs to another user. A 403 confirms the chat exists; a 404 would not. The same 403 also covers pending accounts, so the two cases cannot be told apart."
category: security
severity: medium
priority: 4
urgency: 3
effort: S
status: grooming
files:
  - src/routes/api/chat.ts:112-116
related: [VG-015]
dependencies: []
---

## Description

`src/routes/api/chat.ts:112-116` checks
`storedChat === null || params.threadId !== teamChat.chatId` and returns
`jsonError(403, "forbidden")`. For an ownership mismatch, the 403 tells the
caller that a chat with that id exists and belongs to someone else. A
404 "not_found" would hide the existence.

The route also returns 403 for pending accounts, which is correct there:
the caller is authenticated and refused for who they are, not for what
they addressed. The two cases need distinct responses.

## Acceptance Criteria

- A request for a chat id owned by another user returns 404 with an error
  code that does not confirm existence.
- A pending account still receives 403 with its current error code.
- A test covers the mismatch path and the pending path, and the focused
  chat route suite passes:
  `pnpm exec tsx --test --tsconfig tsconfig.app.json <test files>`.
