---
name: vgclaw-executing-plan
description: Read an implementation plan from docs/plans/ and carry it out for VGClaw, each plan in its own OpenCode worktree so several plans can run at once. Use when asked to execute, implement, or work a plan or ticket, alone or in parallel. Covers worktree setup, precondition checks, ordered step execution, running the plan's verification commands exactly, the completion log, and the rule that only the developer may set accepted.
---

# Executing a VGClaw Plan

## Preconditions

1. A plan exists at `docs/plans/VG-NNN-slug.md` for the ticket. If not, write the spec first with vgclaw-ticket-to-spec, then the plan with vgclaw-spec-to-plan.
2. The ticket's status is `defined` (the file sits at `docs/tickets/defined/NN-slug.md`; a legacy `open` ticket counts as `defined`). If the ticket is already `in-progress`, resume its existing plan and worktree; do not restart.
3. Every ticket in the plan's dependencies is `completed` or `accepted`.

## One worktree per plan

Every plan executes inside its own OpenCode worktree, named after the ticket (`VG-NNN-slug`, same as the plan file). Worktrees are what make parallel execution safe: two plans never share a checkout.

- Create your lane with the `opencode.worktree_create` tool and move your session into it with `opencode.session.move`. The move takes effect at a safe boundary, so start destination-dependent work in the next call. If you cannot move the session, run everything with the worktree directory as your working directory instead.
- If you are resuming an in-progress plan, call `opencode.worktree_list` first and reuse the existing `VG-NNN-slug` worktree; never create a second worktree for the same ticket.
- While executing, work only inside your worktree. Reads, edits, tests, builds, the plan's completion log, and the ticket status edit all happen there. Never touch the main checkout.
- Leave the worktree in place when you finish. Merging the lane into the main branch is part of the developer's accept review; do not merge, rebase, prune, or remove worktrees on your own. `opencode.worktree_remove` only ever follows an explicit request, and never with `force`.

## Process

1. Set up your worktree as described above. On a fresh worktree, run `pnpm install` inside it before any pnpm command — a new checkout has no `node_modules`, and a per-project worktree startup script may have done it for you (running it twice is harmless). Then put the lane on a named branch with `git switch -c VG-NNN-slug` before any commit: OpenCode creates worktrees with a detached HEAD, and completed work left on a detached HEAD is easy to lose.
2. Re-check the plan against the code: open each cited `path:line-range` and confirm the Current behavior section still matches. If the code has drifted, stop and send the spec back through vgclaw-ticket-to-spec.
3. Set the ticket's status to `in-progress` and `git mv` the file to `docs/tickets/in-progress/` (see vgclaw-managing-tickets for the rules).
4. Execute the steps in order. Do not skip ahead: each step builds on the one before it.
5. Run the plan's Verification commands exactly as written, inside the worktree. For `tsx --test`, the `--tsconfig tsconfig.app.json` flag is mandatory. Record each command and its exit status.
6. If a check fails, fix the failure in the same working session and re-run. Nothing is done until it passes.
7. Append a completion log to the plan file: what changed, any deviations from the plan and why, and the verification evidence (commands with exit statuses). If you deviated materially, update the plan body so it describes what was actually done.
8. Set the ticket's status to `completed` — and `git mv` the file to `docs/tickets/completed/` — only when every verification command has passed.
9. Report the worktree directory, the branch it produced, and a short diff summary, then stop. The developer reviews and integrates the lane as part of accepting the ticket.

## Running plans in parallel

- One lane per plan: dispatch each plan into its own worktree and keep the lanes separate.
- Before running two plans at once, compare their tickets' `files` lists. Plans that touch the same files run one after the other (respecting `dependencies`); plans with disjoint file scopes can run at the same time.
- Parallel lanes still share one repository. Never edit outside your own worktree, and if two lanes discover the same out-of-scope problem, file it as one ticket, not two.

## Hard rules

- Never set a ticket to `accepted`. Completed-to-accepted is the developer's manual review, run through vgclaw-reviewing-lanes; an executing lane never accepts its own work.
- Stay inside the plan's scope and your own worktree. A problem you find along the way becomes a new ticket in `grooming`, not a drive-by fix.
- If the plan is wrong mid-execution, stop and revise it through vgclaw-spec-to-plan. Do not improvise around a broken plan.
- The documentation you write — the completion log and any plan-body update — must use the ISO 24495-* plain-language format. Load `iso-24495-3` before writing it.
- Report evidence, not claims: exact commands, exit statuses, and file paths.
