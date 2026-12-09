# DESIGN review r3 — SOP architecture refactor (stock module and cross-module rules)

Stage: DESIGN · Round: 3 · Reviewed commit: `06b340b23` · Delta: `067304cac..06b340b23`
Reviewer: codex:gpt-6-luna, effort high · Transport: `cli` row (`codex exec -s read-only`), spec `/tmp/sop-audit/specs/doc-r3-design.txt`

## Reviewer reply (verbatim)

Verdict: REVISE
Summary: D2-F1 and D2-F2 are fixed. The ADR delta introduces one contradiction about which S1 file holds the temporary lane L rows.
Findings:
- id: D3-F1
  severity: medium
  rule: -
  path: docs/architecture/0030-cross-feature-imports-two-lanes.md:69
  evidence: The sentence says `s1-allowed-edges.ts` holds seven lane L rows between T7 and T18. ADR 0030:33 and plan N3 at line 546 say those rows stay in `s1-baseline.ts`; the allowed-edges file holds the five lane E edges.
  fix: Change the parenthetical to say `s1-baseline.ts` temporarily holds the seven lane L rows, which the lifts delete.
Coverage: Checked both accepted r2 findings, ADR numbering and index, the plan against ADR 0029 and `slices-todo.md`, the Warehouse PRD row, and sample source references including `rm.controller.ts:7`, `builder.service.ts:16`, and `fg-sheet.queue.ts:6-13`. The delta adds no BR or AC rows.
Limitations: Did not run Git commands or tests, or independently recompute import and closure totals.

## Dispositions

- D3-F1 (medium): accepted; fix dispatched to the doc author (ADR 0030:69: `s1-baseline.ts` temporarily holds the seven lane L rows; `s1-allowed-edges.ts` holds only the five lane E edges).

Candidate lessons: none.
