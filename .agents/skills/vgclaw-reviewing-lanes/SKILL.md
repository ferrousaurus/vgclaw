---
name: vgclaw-reviewing-lanes
description: Assist the developer's review of completed VGClaw plan lanes — present diffs and completion logs, re-run verification, and only after the developer explicitly approves, merge the lane, set the ticket to accepted, and remove the worktree. Use when asked to review, accept, integrate, or clean up completed work.
---

# Reviewing VGClaw Lanes

Execution ends with lanes waiting for review: a worktree holding a branch, a plan file with a completion log, and a ticket at `completed`. This skill is the review bench. The judgment is the developer's; your job is evidence before the review and mechanics after it.

## Finding lanes awaiting review

- Call `opencode.worktree_list` and match each lane to its ticket by name (`VG-NNN-slug`).
- Cross-check `docs/tickets/completed/` for tickets awaiting review — including completed work without a worktree (merged earlier, or executed before the worktree flow). All of it is review backlog.
- A lane whose ticket is still `in-progress`, or that has uncommitted changes, is not ready for review — send it back to vgclaw-executing-plan.

## Presenting a lane

For each lane, give the developer:

1. The ticket's Acceptance Criteria, verbatim.
2. The diff against the lane's base branch, summarized by file — with anything outside the plan's stated scope called out first, because that is the first thing to question.
3. The plan's completion log: what changed, deviations and why, verification evidence.
4. Fresh verification: re-run the plan's Verification commands in the lane, exactly as written (including `--tsconfig tsconfig.app.json` for `tsx --test`), and report each command with its exit status.

Then stop. No merge, no status flip, no worktree removal before the developer speaks.

## After explicit approval: the mechanical steps

Only after the developer states they have reviewed the lane and approves it:

1. Merge in dependency order — a lane whose ticket lists another open lane in `dependencies` merges after that lane.
2. Merge from the main checkout, not from inside the lane, into the branch the developer names (default: the main branch). If both sides changed the same lines, ask; never pick a winner silently.
3. After the merge lands, set the ticket's status to `accepted` in the main checkout and `git mv` the file to `docs/tickets/accepted/`.
4. Remove the worktree with `opencode.worktree_remove`. Use `force` only if the developer explicitly accepts losing uncommitted changes.
5. Record in your report: acceptance was the developer's decision, made on their instruction, with the date.

## If the developer rejects a lane

Follow their direction: send the ticket back to `in-progress` (moving the file to `docs/tickets/in-progress/`) with notes for the executing lane, or back to `defined` (moving the file to `docs/tickets/defined/`) if the plan itself was wrong. Leave the worktree in place while it still holds the only copy of the work. If your verification re-run fails during review, say so — the lane is not acceptable no matter what its completion log claims.

## Rules

- You never decide acceptance. Evidence before the review; mechanics after it.
- Never accept a lane whose verification you could not re-run, or that failed on re-run.
- Report evidence, not claims: diffs, commands, exit statuses, file paths.
