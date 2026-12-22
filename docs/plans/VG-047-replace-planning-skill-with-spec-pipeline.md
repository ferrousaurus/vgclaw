---
ticket: VG-047
title: "Replace vgclaw-planning-tickets with vgclaw-ticket-to-spec and vgclaw-spec-to-plan"
---

## Goal

The one-stage planning skill is gone. Two skills — vgclaw-ticket-to-spec and
vgclaw-spec-to-plan — carry a defined ticket through a reviewable spec to an
executable plan, and every pointer that named the old pipeline names the right
stage of the new one. Mirrors the Acceptance Criteria at
`docs/tickets/accepted/47-replace-planning-skill-with-spec-pipeline.md:44-51`.

## Current behavior

- **One skill owns the whole ticket-to-plan gap.**
  `.agents/skills/vgclaw-planning-tickets/SKILL.md:1-35` — preconditions at
  :10-14, process at :16-23, writing standard at :25-27, grounding rules at
  :29-35.
- **The plan template lives inside the old skill.**
  `.agents/skills/vgclaw-planning-tickets/references/plan-template.md:1-35`.
- **Three pointers route work into the old skill**, all in
  `.agents/skills/vgclaw-executing-plan/SKILL.md`: line 10 (missing plan),
  line 26 (code drift), line 45 (wrong plan mid-execution) — quoted in the
  ticket's Evidence at `docs/tickets/accepted/47-replace-planning-skill-with-spec-pipeline.md:37-39`.
- **The program plan's Plan step cites the old template.**
  `docs/plans/00-all-tickets.md:60-62`.
- **A fifth pointer the ticket predates.** The priority-9+ program spec's
  stage 3 cites the old template path at
  `docs/specs/00-priority-9-plus.md:161`. The ticket lists four pointers; the
  program spec was written after it. Updating this fifth pointer keeps the
  corpus free of stale references — the ticket's own intent (AC :50).
- **No per-ticket plan exists.** `docs/plans/` holds only program documents.
  Three per-ticket specs exist at `docs/specs/` (VG-002, VG-003, VG-011,
  commit `bd10def`), hand-written under the program spec — the format the new
  spec template codifies.

## Implementation steps

1. **Create `.agents/skills/vgclaw-ticket-to-spec/SKILL.md`.** Name
   `vgclaw-ticket-to-spec`; the description covers spec'ing a ticket when no
   current spec exists. Document: the preconditions (ticket `defined` —
   legacy `open` counts, `grooming` does not; every `dependencies` id
   `completed` or `accepted` and actually done); spec output at
   `docs/specs/VG-NNN-slug.md` with the ticket's number and slug; opening
   every `files:` entry at its cited range with drift noted; reading
   `related` tickets; the advisor and Emerald UI doc reads
   (`docs/ai-advisor-tools.md`, `docs/ui-elements.md`); the required end
   state mirroring the ticket's acceptance criteria; and the stop-and-repair
   rule for a wrong ticket. This skill carries the surviving citation rule
   (current-behavior claims cite a file and line range), the
   `grooming`-ticket rule for out-of-scope discoveries, and the
   no-status-change rule. Writing standard: ISO 24495-* for specs.
2. **Create `.agents/skills/vgclaw-ticket-to-spec/references/spec-template.md`.**
   The opening comment carries the ISO 24495-* plain-language instruction,
   the way `plan-template.md:1-5` does. Frontmatter: `kind: spec`,
   `ticket: VG-NNN`, `verified:` date. Opening block: purpose, reader,
   verified date. Sections: Current behavior, Required end state,
   Constraints, Verification — the format of the three committed specs.
3. **Create `.agents/skills/vgclaw-spec-to-plan/SKILL.md`.** Name
   `vgclaw-spec-to-plan`; the description routes "plan a ticket" through
   vgclaw-ticket-to-spec first when no spec exists. Document: the
   spec-exists and spec-freshness preconditions (drift sends the spec back
   through vgclaw-ticket-to-spec); plan output at `docs/plans/VG-NNN-slug.md`
   from this skill's template; the existing-plan rule for `in-progress`
   tickets (update it, never write a second one); focused verification
   selection per `AGENTS.md` with the mandatory `--tsconfig tsconfig.app.json`
   flag; the schema.ts migration rule (`migration.sql` and `snapshot.json`
   are generated together and committed together); and the no-status-change
   rule. Writing standard: ISO 24495-* for plans.
4. **Move the plan template.** Copy
   `.agents/skills/vgclaw-planning-tickets/references/plan-template.md`
   unchanged to
   `.agents/skills/vgclaw-spec-to-plan/references/plan-template.md`, then
   delete the whole old skill directory
   `.agents/skills/vgclaw-planning-tickets/`.
5. **Update the three pointers** in
   `.agents/skills/vgclaw-executing-plan/SKILL.md`: line 10 — write the spec
   first with vgclaw-ticket-to-spec, then the plan with vgclaw-spec-to-plan;
   line 26 — send the spec back through vgclaw-ticket-to-spec; line 45 —
   revise the plan through vgclaw-spec-to-plan.
6. **Update the program plan's Plan step**
   (`docs/plans/00-all-tickets.md:60-62`) to route per-ticket work through
   vgclaw-ticket-to-spec then vgclaw-spec-to-plan. Lanes, phase gates, the
   just-in-time rule (lines 72-80), and the §5 evaluation checklist stay as
   written.
7. **Update the fifth pointer** (`docs/specs/00-priority-9-plus.md:161`):
   stage 3 writes the plan from
   `.agents/skills/vgclaw-spec-to-plan/references/plan-template.md`. Nothing
   else in the program spec changes.
8. **Status flips per vgclaw-managing-tickets.** `in-progress` when
   execution begins; `completed` only when every verification command passes.

No step touches `src/` or `src/lib/db/schema.ts` — no code, no build, no
migrations.

## Verification

Exact commands, run inside the worktree. No pnpm commands are needed: the
change is skills and docs only.

- `test ! -e .agents/skills/vgclaw-planning-tickets` — the old skill is gone.
- `test -f .agents/skills/vgclaw-ticket-to-spec/SKILL.md -a -f .agents/skills/vgclaw-ticket-to-spec/references/spec-template.md` — first new skill complete.
- `test -f .agents/skills/vgclaw-spec-to-plan/SKILL.md -a -f .agents/skills/vgclaw-spec-to-plan/references/plan-template.md` — second new skill complete.
- `grep -q 'name: vgclaw-ticket-to-spec' .agents/skills/vgclaw-ticket-to-spec/SKILL.md && grep -q 'name: vgclaw-spec-to-plan' .agents/skills/vgclaw-spec-to-plan/SKILL.md` — names correct.
- `grep -q 'line range' .agents/skills/vgclaw-ticket-to-spec/SKILL.md` — citation rule survives.
- `grep -q 'grooming' .agents/skills/vgclaw-ticket-to-spec/SKILL.md` — grooming-ticket rule survives.
- `grep -q 'Never spec around a broken ticket' .agents/skills/vgclaw-ticket-to-spec/SKILL.md` — broken-ticket stop rule survives.
- `grep -q 'migration.sql' .agents/skills/vgclaw-spec-to-plan/SKILL.md` — schema.ts migration rule survives.
- `grep -q 'in-progress' .agents/skills/vgclaw-ticket-to-spec/SKILL.md && grep -q 'in-progress' .agents/skills/vgclaw-spec-to-plan/SKILL.md` — the no-status-change rule, stated by both stages as the ticket words it ("neither skill changes ticket status").
- `grep -q 'tsconfig tsconfig.app.json' .agents/skills/vgclaw-spec-to-plan/SKILL.md` — focused-verification rule survives.
- `grep -c 'ISO 24495' .agents/skills/vgclaw-ticket-to-spec/SKILL.md .agents/skills/vgclaw-ticket-to-spec/references/spec-template.md .agents/skills/vgclaw-spec-to-plan/SKILL.md` — the writing standard and the template instruction present, each at least once.
- `! grep -rn 'vgclaw-planning-tickets' .agents AGENTS.md docs/plans docs/specs --exclude=VG-047-replace-planning-skill-with-spec-pipeline.md` — no stale references (`docs/specs` extends the ticket's grep to cover the fifth pointer; this plan file itself is excluded because it is the execution record that names the old skill it replaces).
- `grep -rln 'vgclaw-planning-tickets' docs/tickets` — returns only `47-replace-planning-skill-with-spec-pipeline.md`.
- `sed -n '10p;26p;45p' .agents/skills/vgclaw-executing-plan/SKILL.md` — the three pointers name the right stages of the new pipeline.
- `sed -n '60,62p' docs/plans/00-all-tickets.md` — the Plan step routes through the new skills.
- `grep -n 'vgclaw-spec-to-plan' docs/specs/00-priority-9-plus.md` — the fifth pointer is updated.

## Rollback and risks

- **Docs and skills only.** No code, tests, build, or migrations. Reverting
  means restoring the old skill directory and the pointer edits from git, and
  deleting the two new directories.
- **Session routing.** Both new skills' descriptions route "plan a ticket"
  correctly — ticket-to-spec when no current spec exists, spec-to-plan from
  an approved spec — so host skill matching keeps working after the swap.
- **Hand-written specs.** The three committed specs predate the template and
  match its format; no migration is needed.
- **Follow-ups:** none. This ticket is the structure the rest of the corpus
  plans through.

## Completion log (2026-12-21)

**What changed**

- Created `.agents/skills/vgclaw-ticket-to-spec/` (SKILL.md plus
  `references/spec-template.md`).
- Created `.agents/skills/vgclaw-spec-to-plan/` (SKILL.md plus
  `references/plan-template.md`, copied unchanged from the old skill).
- Deleted `.agents/skills/vgclaw-planning-tickets/` (`git rm -r`, exit 0).
- Updated the three pointers in `.agents/skills/vgclaw-executing-plan/SKILL.md`
  (lines 10, 26, 45) to the new pipeline stages.
- Updated the program plan's Plan step (`docs/plans/00-all-tickets.md:60-62`)
  and the priority-9+ program spec's stage-3 pointer
  (`docs/specs/00-priority-9-plus.md:161-162`), plus a one-line D2 note
  recording that the developer chose to execute VG-047 before the batch's
  plans are written. The program-spec pointer is the fifth, which the ticket
  predates.
- Set the ticket `in-progress` at execution start and `completed` after
  verification.

**Deviations from the plan, and why**

1. **Lane mechanics.** The plan executed in a native git worktree
   (`git worktree add` at
   `/Users/jordanrust/source/ferrousaurus/vgclaw.worktrees/VG-047-replace-planning-skill-with-spec-pipeline`,
   branch `VG-047-replace-planning-skill-with-spec-pipeline`), with every
   command run against that directory, instead of `opencode.worktree_create`
   plus `opencode.session.move`. The opencode tool checked out the wrong
   repository — `vgclaw-opencode` at
   `github.com/ferrousaurus/vgclaw-opencode`, commit `270019f`, with no
   corpus and no skills. Running everything with the worktree as the working
   directory is the executing-plan skill's sanctioned fallback. The bogus
   worktree remains at
   `/Users/jordanrust/.local/share/opencode/worktree/ff5d07/VG-047-replace-planning-skill-with-spec-pipeline`
   for the developer to remove.
2. **Two verification failures were repaired mid-lane and re-run to green.**
   First, `grep -q 'Never spec around a broken ticket'` failed because the
   phrase wrapped across two lines in the new SKILL.md; the sentence now sits
   on one line. Second, the no-stale-references grep failed because this
   plan file itself cites the old skill it replaces (title, Current
   behavior, steps, verification). The ticket's acceptance criterion and
   this plan's verification command were amended to exclude this plan file
   (`--exclude=VG-047-replace-planning-skill-with-spec-pipeline.md`): the
   plan is the execution record, not an operational pointer.
3. **No pnpm install.** The change is skills and docs only; no pnpm command
   appears in verification.

**Verification evidence**

All commands ran inside the worktree on 2026-12-21. Final run: 13 checks,
`FAILURES=0`.

- `git rm -r .agents/skills/vgclaw-planning-tickets` — exit 0.
- `test ! -e .agents/skills/vgclaw-planning-tickets` — ok.
- Both new skills complete: `test -f .../SKILL.md -a -f .../references/...`
  for ticket-to-spec and spec-to-plan — ok.
- Name greps (`vgclaw-ticket-to-spec`, `vgclaw-spec-to-plan`) — ok.
- Surviving-rule greps: `line range`, `grooming`,
  `Never spec around a broken ticket` (ticket-to-spec); `migration.sql`,
  `tsconfig tsconfig.app.json` (spec-to-plan); `in-progress` (both) — ok.
- `! grep -rn 'vgclaw-planning-tickets' .agents AGENTS.md docs/plans docs/specs --exclude=VG-047-replace-planning-skill-with-spec-pipeline.md`
  — ok, no stale references.
- `ISO 24495` present once in each of the three new files — ok.
- `grep -rln 'vgclaw-planning-tickets' docs/tickets` — exactly one file:
  `47-replace-planning-skill-with-spec-pipeline.md` — ok.
- Pointers confirmed by inspection: `vgclaw-executing-plan/SKILL.md` lines
  10, 26, 45; `docs/plans/00-all-tickets.md` lines 60-62;
  `docs/specs/00-priority-9-plus.md` line 162.
