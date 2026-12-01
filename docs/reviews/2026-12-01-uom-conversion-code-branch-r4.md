# CODE review r4 — unit conversion, whole branch (QA Q1 fix)

Reviewed SHA: e4f3c6356 (delta 2913d79c6..e4f3c6356: `unit-conversion-level-rows.tsx`, `unit-conversion-sheet.test.tsx`) · Reviewer: agy gemini-4-neon-high (Orca antigravity worker ctx_c6e9fa308252, detached review worktree, clean after) · Builder: codex:gpt-6.1-terra · Date: 2026-12-02
Previous round: [r3](2026-12-01-uom-conversion-code-branch-r3.md). Trigger: QA finding Q1 (high), `docs/qa/2026-12-01-uom-conversion.md`.

## Reply (verbatim)

Verdict: APPROVED
Summary: QA finding Q1 (high) is cleanly closed in commit e4f3c6356. UnitSelect now ignores empty-string onValueChange("") emissions from Radix Select while options are unloaded, preserving base_unit_id and levels[0].parent_unit_id without breaking explicit selections or programmatic clears, and the regression test in unit-conversion-sheet.test.tsx verifies both display recovery and the saved payload with no defects introduced.

Findings: none

Coverage: Verified HEAD matches e4f3c6356, inspected the delta and commit f4f4c545f, read full unit-conversion-level-rows.tsx and unit-conversion-sheet.test.tsx, checked all UnitSelect/Select usages in unit-conversion-sheet.tsx, unit-conversion-check.tsx, item-unit-conversion-field.tsx, and components/ui/select.tsx, and checked against the frontend rule catalog.
Limitations: Read-only static review only; tests, typecheck, browser checks, and gates were not executed per review instructions.

## Result

APPROVED, 0 high or medium open. The CODE review now covers the head code e4f3c6356.
