---
id: VG-032
name: "Make the theme modal radios truly inert while saving"
description: "aria-disabled radios remain keyboard-focusable and arrow keys still move the checked state natively, so keyboard users perceive a broken control during saves."
category: ui-ux
severity: medium
priority: 4
urgency: 3
effort: S
status: completed
files:
  - src/components/utils/ThemeModal.tsx:100-109
related: [VG-022]
dependencies: []
---

## Problem

`aria-disabled={selectionDisabled || undefined}` with a no-op `onChange`: native radio-group behavior still lets arrow keys move focus and selection attempt — the visual selection stays put, reading as unresponsive.

## Resolution

Use native `disabled` on the inputs during `isSaving` (still styleable via `:disabled` + the existing `.srOnly` label pattern), or intercept `ArrowLeft/Right/Up/Down` on the group and prevent default while saving.

## Verification

- Keyboard-only: open the theme modal, trigger a save, and confirm arrow keys neither move selection nor focus oddly; Tab order is preserved.
