# Review: large-data benchmark phase 2, CODE (whole branch), round 1

- Reviewed commit: `7b9ec5762` (base `78446c4c7`)
- Reviewer: Codex CLI via Orca worker (`codex`), model `gpt-6-luna`, effort `medium`
- Dispatches: slice A `ctx_f6cd8ac7c662` (harness source), slice B `ctx_f2ededbf6fb9` (tests, docs, skills); run `run_ce083a57cb53`

## Slice A reply

Verdict: BLOCKED
Summary: [Certain] HEAD matches the required commit; the review is incomplete.

Findings:
- id: F1
  severity: medium
  rule: -
  path: apps/api/scripts/benchmark/
  evidence: Full review not completed; no defect evidence established.
  fix: Re-dispatch review.

Coverage: AGENTS.md and partial excerpts.
Limitations: Most required files and dependencies not reviewed; no tests run.

## Slice B reply

Verdict: REVISE
Summary: Identified a mismatch between the plan acceptance criteria and the report evidence. Some test coverage claims require follow-up against the task mappings.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/benchmarks/2026-11-28-phase-2/2026-11-28-large-data.md: Integrity and boundary checks
  evidence: The report states AC5 rekap page 501 returns 400, matching plan AC5, but another AC6-window reports page 501 returns 422; plan Discovery mappings and harness assertion mismatch are unresolved from this slice review.
  fix: Align test/report labels and status expectations with the plan AC5/AC6 criteria.

Coverage: AGENTS.md, plan discovery and rows, listed tests/docs/security evidence and generated report skimmed; diff requested files inspected incompletely due output limits.
Limitations: Could not complete all full-file and diff inspection within this turn; no tests or gates run.

## Dispositions

- Slice A: unread (L004). Author-side cause: a slice of 10 files with three long ones (`runner.ts`,
  `report.ts`, the plan) is too large for effort `medium`. Re-run as smaller slices at the same
  commit; this attempt does not count as a review round.
- Slice B F1: rejected. The two checks cover two routes with two validation statuses, and both
  match the code and the plan. `AC6-window` is the phase 1 check of the activity log list, whose
  route validates the query with the default status 422
  (`apps/api/src/modules/application/activity-log/activity-log.route.ts:20`; phase 1 plan AC6).
  `AC5-rekap-window` is the phase 2 check of the FG issuance rekap, whose route validates with
  status 400 (`apps/api/src/modules/application/inventory/issuance/fg/issuance.route.ts:66`; plan
  AC5). Slice B coverage is partial by its own statement: re-run as smaller slices.

## Candidate lessons

- Size a CODE review slice by lines, not by file count: three files over 300 lines filled a
  medium-effort Codex turn (candidate; confirm after the re-run).
