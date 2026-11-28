# PLAN review r1 — warehouse ux-flow slice 1

- Reviewed commit: 6619757e6 (plan + design delta `git diff 715a1e89d..6619757e6 -- docs/modules`)
- Reviewer: codex:gpt-6-luna, effort high (Orca worker, review worktree detached at 6619757e6, run
  `run_58e2b421b1c9`, dispatch `ctx_fed38577a8f4`, message `msg_9693997fb9ef`)
- Round: 1 of cap 5 (Full)

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] The plan has strong coverage for slice 1, including ordered contract-before-frontend dependencies, explicit route security and lock-race scenarios, and valid targeted test script names. One high severity scope mismatch leaves the planned QA report inconsistent with the module’s required QA scope.

Findings:
- id: F1
  severity: high
  rule: feature-plan Checklist, QA report scope
  path: docs/plans/2026-11-28-warehouse-ux-flow-slice-1.md:120
  evidence: Execution Context describes QA scope as AC1–AC14 and BR1–BR12, while the module README states “QA scope: report needed: black box AC1–AC29 … white box BR1–BR22” at docs/modules/warehouse/ux-flow/README.md:201. The same narrowed ranges occur in tasks T19–T20 at plan lines 58–59, and T17 updates only slice 1 docs to implemented.
  fix: Align QA report scope with the module README or update the module docs through an approved scope delta, then ensure the task verification and execution context match.

Coverage: Read AGENTS.md, CLAUDE.md, workflow §§5–7, feature-plan skill task/ownership/checklist rules, the plan, module README/ui/api/data/flow docs, required warehouse backend/shared/frontend code and UI table component, package scripts, parity script, and the provided design delta. Checked BR1–BR12 and AC1–AC14 mappings, track ownership/dependencies, test command paths against package scripts, and endpoint authorization/scope, IDOR, races/deadlocks, query batching, and index rationale. The index removal matches the documented integration tie-break and test data; BR9/BR12, AC14, and AB4 are still covered by serialized Outlet row locking and full-list rewrite plans.
Limitations: Did not run tests or gates, as instructed.

## Dispositions

- F1 (high): **accepted**. The user chose one branch with two slices, each with its own plan and PR
  (README → Ready, "Delivery"). The README QA scope still named one report for AC1–AC29. Fix: the README
  QA scope names one report per slice (slice 1: AC1–AC14, BR1–BR12; slice 2: AC15–AC29, BR13–BR22), and
  the plan's `QA report` line cites it. No business rule or AC changes.

The reviewer confirmed the design delta (no `UNIQUE (outlet_id, priority)` index): BR9, BR12, AC14, and AB4
still hold through the Outlet row lock and the full-list rewrite.

Candidate lessons: when a Ready stop splits delivery into slices, write the per-slice QA scope into the
README in the same commit (covered by `feature-plan` Checklist; no new lesson unless it repeats).
