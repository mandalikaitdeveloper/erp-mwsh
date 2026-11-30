# CODE review r4 (fix-only) — item filter dialog in two columns

scope: fix-only · Reviewed commit: 8851865c3 (diff 0839e9cec..8851865c3 -- apps) · Reviewer: codex gpt-6-luna, effort medium, `codex exec -s read-only`

Verdict: REVISE
Summary: [Certain] The dialog adds two-column layout at the Tailwind `@md` container threshold. That threshold does not match DS-L07’s documented `md` breakpoint of 768px.

Findings:
- id: F1
  severity: medium
  rule: DS-L07
  path: apps/web/src/features/item/components/item-filter-dialog.tsx:139
  evidence: `@md:grid-cols-2` applies at the container query’s `@md` threshold, before the documented 768px `md` breakpoint. At intermediate widths, the dialog can show two columns where DS-L07 specifies one column below 768px.
  fix: Use a container-query threshold aligned with the documented 768px breakpoint, or update DS-L07 through an approved design change.

Coverage: Reviewed the specified diff, `item-filter-dialog.tsx` lines 1–150, the added test section in `item-filter-dialog.test.tsx`, DS-O01, DS-L07, DS-C02, DS-S01, and relevant frontend review rules.
Limitations: Did not run tests or gates, as instructed. `team:whoami` could not verify team mode because `origin/staging` was unreachable.

## Disposition

- F1 (medium): rejected as a code defect; resolved in the rule. The two columns at a narrow width are the user's explicit decision of 2026-11-30, made after seeing the one-column dialog in a 536 px Orca pane (ui-revisions ui.md, README Clarifications). DS-L07 now carries the ERP note for a filter dialog (container query @md, 28rem; one column on a phone), in docs/DESIGN.md and docs/design.rules.json in the same change. The code stays.
