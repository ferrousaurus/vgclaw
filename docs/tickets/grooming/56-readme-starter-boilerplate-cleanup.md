---
id: VG-056
name: "Remove the Vite starter boilerplate from README.md"
description: "README.md still carries the Vite starter template's React Compiler and Oxlint sections. They describe template defaults, not this project, so a reader following them configures the wrong things."
category: infrastructure
severity: low
priority: 2
urgency: 1
effort: S
status: grooming
files:
  - README.md:19-54
related: [VG-046]
dependencies: []
---

## Description

`README.md:19-54` is unedited Vite starter template: the "React +
TypeScript + Vite" section, its plugin list, and the Oxlint rules
boilerplate. None of it describes this project's setup.

VG-046 rewrites the README's development-flow section. It does not touch
this boilerplate, so the cleanup needs its own ticket.

## Acceptance Criteria

- README.md describes only this project: Discord OAuth setup, environment
  variables, and the development flow.
- No Vite starter template sections remain.
- Every command the README shows matches a script in `package.json`.
