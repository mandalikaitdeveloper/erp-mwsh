# DESIGN review r2 — SOP architecture refactor (stock module and cross-module rules)

Stage: DESIGN · Round: 2 · Reviewed commit: `067304cac` · Delta: `9d24f2daf..067304cac` (plus `c5c9a41c7` slices-todo)
Reviewer: codex:gpt-6-luna, effort high · Transport: `cli` row (`codex exec -s read-only`), spec `/tmp/sop-audit/specs/doc-r2-design.txt`

## Reviewer reply (verbatim)

Verdict: REVISE
Summary: The six accepted r1 findings are fixed. The delta still leaves the backend S1 target inconsistent, and one refreshed estimate is stale.
Findings:
- id: D2-F1
  severity: medium
  rule: -
  path: docs/plans/2026-12-08-stock-module-refactor.md:507,546
  evidence: T7 and N3 say seven lane L imports remain in `s1-baseline.ts`. The plan’s scope addendum says the baseline is empty, and ADR 0030:69 says “S1 has no baseline.”
  fix: Update T7 and N3 to say the baseline is empty after lane L lifts; keep the five declared edges in `s1-allowed-edges.ts`.
- id: D2-F2
  severity: low
  rule: -
  path: docs/plans/2026-12-08-stock-module-refactor.md:414
  evidence: The updated count is 400 imports in 208 files, but the same option still estimates a rewrite across 215 files.
  fix: Change the estimated rewrite size to 208 files, or label 215 as the pre-merge estimate.
Coverage: Checked all six accepted r1 dispositions against the delta; reviewed the ADR 0030 renumbering and S8/ADR 0029 updates against the plan, ADR index, and `docs/modules/item/slices-todo.md`; reviewed the forecast and purchase tracking SOP updates and the Warehouse PRD row. Sampled refreshed code references: sidebar lines 162, 169, 572, 675, 719, 722; builder import lines 16–17; and FG sort set line 41.
Limitations: Did not run tests or Git commands. Did not independently recompute the reported closure or import totals.

## Dispositions

- D2-F1 (medium): accepted, fixed in `d70f7d5e1`: T7 keeps the 7 lane L rows; T16, T17, T18 delete 4+1+2 rows; T22 proves `s1-baseline.ts` empty or deleted; only `s1-allowed-edges.ts` holds the five lane E edges; ADR 0030 states the same end state.
- D2-F2 (low): accepted, fixed in `d70f7d5e1` (QF1 estimate 208 files).

Candidate lessons: none.
