# L121 — Align split menu triggers

Date: 2026-11-11 · Area: frontend · Source: user · Status: active
Keywords: split button, dropdown, report, trigger alignment, arrow, export

## Symptom

The RM report controls left blank space after each arrow. The dividers landed at different positions.

## Cause

The popover stretched each control to its width. The action segment retained its intrinsic width.

## Rule

Give a stretched split menu button a flexible action area and a fixed-width trigger.

## Guard

Use `SplitMenuButton` from `apps/web/src/components/ui/split-menu-button.tsx`. See the split menu guidance in `.agents/skills/frontend-design/references/actions-and-messages.md`.

## Evidence

The local browser showed the CSV and PDF dividers aligned in both RM and FG. The arrow reached the outer border.
