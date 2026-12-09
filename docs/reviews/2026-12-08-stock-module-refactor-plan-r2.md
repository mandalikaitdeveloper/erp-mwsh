# PLAN review r2 — SOP architecture refactor (stock module and cross-module rules)

Stage: PLAN · Round: 2 · Reviewed commit: `067304cac` · Delta: `9d24f2daf..067304cac` (plus `c5c9a41c7` slices-todo)
Reviewer: codex:gpt-6-luna, effort high · Transport: `cli` row (`codex exec -s read-only`), spec `/tmp/sop-audit/specs/doc-r2-plan.txt`

## Reviewer reply (verbatim)

Verdict: REVISE  
Summary: The r1 acceptance-range finding is fixed, and the sampled refreshed path claims match the code. Three delta issues remain: the DESIGN review is still unresolved, ADR 0030 points to the wrong ADR, and one frontend count is stale.

Findings:
- id: P2-F1
  severity: medium
  rule: Flow §5, §7
  path: docs/plans/2026-12-08-stock-module-refactor.md:505,616
  evidence: T4 requires approved DESIGN and plan reviews, but the ledger says “DESIGN review pending.” The only DESIGN review record, [2026-12-08-stock-module-refactor-design-r1.md](docs/reviews/2026-12-08-stock-module-refactor-design-r1.md), says REVISE; no later DESIGN review record is present.
  fix: Complete and record an approved DESIGN review, then update the ledger to match.
- id: P2-F2
  severity: medium
  rule: -
  path: docs/architecture/0030-cross-feature-imports-two-lanes.md:32
  evidence: The A02 rule text says declared provider edges are defined by ADR 0029. ADR 0029 is now “Item key on legacy FG and RM tables”; this plan’s provider-edge decision is ADR 0030.
  fix: Change the reference from ADR 0029 to ADR 0030.
- id: P2-F3
  severity: low
  rule: -
  path: docs/plans/2026-12-08-stock-module-refactor.md:414
  evidence: QF1 reports 400 imports in 208 files after the S8 merge, but its rewrite-cost estimate still says 215 files. The plan identifies 215 as the pre-merge count.
  fix: Update the estimate to 208 files or explain a distinct scope for the 215-file figure.

Coverage: Checked r1 findings and dispositions, BR-to-AC coverage, the refreshed counts and paths in the delta, ADR 0030 against staging ADR 0029, and the slice-todo decision. Sampled sidebar line references, the supplier queue import, and the Warehouse slug probe against code.  
Limitations: Did not run tests, gates, scripts, or Git commands, as requested.

## Dispositions

- P2-F1 (medium): procedural; closed by the DESIGN loop records and the ledger rows.
- P2-F2 (medium): accepted, fixed in `d70f7d5e1` (ADR 0030 A02 text cites ADR 0030; the two plan mentions of ADR 0029 mean the staging ADR and stay).
- P2-F3 (low): accepted, fixed in `d70f7d5e1` (208 files).

Candidate lessons: renumbering after a merge missed a self-citation inside the renumbered ADR; covered by L118 ("update every citation"), no new lesson.
