---
id: VG-055
name: "Resolve the Aspire pin TODO in mise.toml"
description: "mise.toml pins the Aspire preview behind a TODO to move the pin into package.json devDependencies once version 17.1 is released. The dependency the apphost imports is recorded in tool configuration with an untracked comment, not in the package manifest."
category: infrastructure
severity: low
priority: 2
urgency: 1
effort: S
status: grooming
files:
  - mise.toml:4
related: [VG-046]
dependencies: []
---

## Description

`mise.toml:4` pins the Aspire preview with the comment
`#TODO: Replace with package.json devDependencies entry once 17.1 is
released`. Two problems follow:

1. The pin lives in tool configuration, so `package.json` does not record
   the Aspire dependency that `apphost.mts` imports.
2. The TODO has no owner or date. Nothing checks whether 17.1 has shipped.

VG-046 adds an Aspire-free development path. It scopes this pin as
untouched, so the TODO stays open either way.

## Acceptance Criteria

- `mise.toml` contains no TODO comment.
- The Aspire version pin lives in `package.json` devDependencies, or the
  TODO text records why the move is still blocked and links this ticket.
- `pnpm dev` still starts the apphost and Vite after the change.
