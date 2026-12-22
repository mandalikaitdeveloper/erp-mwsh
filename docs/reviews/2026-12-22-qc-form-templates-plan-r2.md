# PLAN review r2 — QC form templates

- Reviewed commit: `5b1c7a6a8` (delta from `9ed00f49b`)
- Author: Claude Code `claude-opus-5-6`
- Reviewer: Codex CLI 0.179.0, `gpt-6.3-astra`, effort high (user 2026-12-22), `cli` transport, read-only sandbox, detached checkout
- Result: 7 findings (0 high, 6 medium, 1 low), all accepted
- The fix commit also takes the back-merge of `staging` (#1049), so round 3 reviews the changed design claims too

## Reply and dispositions

Verdict: REVISE
Summary: [Certain] The delta fixes most round 1 findings, including the missing dialog guards, upload tests, history assertions, and separate ledgers. The fork SHA, integration dependencies, and verification requirements still need correction.

Findings:
- id: F1
  severity: medium
  rule: Flow §6.1–6.2, orchestrator O5
  path: docs/plans/2026-12-22-qc-form-templates.md:43
  evidence: T8 correctly assigns `setup.ts` to ARC. However, T8 and line 136 designate its separate commit as the Fork SHA. `orchestrator/SKILL.md:143–149` requires the Fork SHA to equal the contract SHA when O4 ran. T7 remains the contract commit.
  fix: Keep T7 as the contract and Fork SHA. Add an explicit synchronization step that brings T8 into the BE worktree before its baseline and reset tests.
  disposition: accepted. The Fork SHA is the contract SHA of T7. T10 merges the sync commit T8 into the `be` worktree before its baseline.

- id: F6
  severity: medium
  rule: BR15, BR16, L268
  path: docs/plans/2026-12-22-qc-form-templates.md:96
  evidence: N8 tests rejection at Re but omits rejection above Re. It also says a test that was not at Re prints “✓”. The approved flow uses “at or above” and requires “-” for an unperformed test. A renderer using equality instead of `>=` could pass the named rejection cases.
  fix: Add above-Re rejection cases for visual and special tests. Limit “✓” to performed tests below Re in the applicable branches. Assert “-” for unperformed tests.
  disposition: accepted. N8 has exactly at Re and above Re for the visual and the special test, and "-" for a test that was not done.

- id: F8
  severity: medium
  rule: T01, T02, H02, L268
  path: docs/plans/2026-12-22-qc-form-templates.md:49
  evidence: T14 requires every `api.md` refusal in a service test before T15 implements the routes. Missing keys, unknown keys, and malformed text are request-validation failures. `apps/api/src/lib/validator.ts:10–15` raises these before the service runs. T15 omits the unknown-key case and does not explicitly assert the validation code.
  fix: Assign service business errors to T14. Assign all request-validation failures to T15, including unknown keys. Assert `422 VALIDATION_ERROR`, unchanged persistence, and no activity log through both PATCH routes.
  disposition: accepted. T14 has the business refusals. T15 has every request-validation failure on both routes, with the unchanged data and no activity log.

- id: F12
  severity: medium
  rule: Flow §6.1, feature-plan Task rules 0–1, L477
  path: docs/plans/2026-12-22-qc-form-templates.md:63
  evidence: T9 says ARC stops until T17 and T27. T28 depends only on T17, and T29 depends only on T27. T28 assumes another position remains open, while T29 allows either merge to occur last. If FE finishes first, the dependency graph permits T29 before the stated ARC boundary.
  fix: Make the integration order explicit. Require both hand-offs before the first ARC merge, then make the second merge depend on the first. Assign the remaining-track status and final `built` status to those respective rows.
  disposition: accepted. T28 needs both hand-offs, T29 needs T28, and T29 sets `built`.

- id: F14
  severity: low
  rule: L331, L406
  path: docs/plans/2026-12-22-qc-form-templates.md:55
  evidence: T20 still specifies unfiltered `test:logic`, although N7 limits track verification to the feature folder. T24 changes a visible upload refusal message without naming a visual check.
  fix: Specify `bun run --cwd apps/web test:logic src/test/qc/incoming` in T20. Add a visual check of the stale-upload message on both screens in T24.
  disposition: accepted. T20 names the folder. T24 has the visual check on both screens.

- id: F15
  severity: medium
  rule: Flow §7, orchestrator O7, docs/team.md Hand-offs
  path: docs/plans/2026-12-22-qc-form-templates.md:67
  evidence: T32 correctly precedes the QA cases. However, it allows an unavailable baseline step to be recorded with its CI job. N7 defers full suites to PR CI. `orchestrator/SKILL.md:181–192` requires the full integrated baseline before branch CODE review. Recording a future CI job supplies no passing evidence.
  fix: Require passing baseline evidence before branch CODE review and QA cases. Mark unavailable required checks as blocking until an authorized environment completes them. Keep the API package gate in T15, which `orchestrator/references/worker-spec.md:115` explicitly requires.
  disposition: accepted. T32 blocks without a passing output of every step; N7 and Execution Context hold the place of the full suites. The API gate stays in T15.

- id: F17
  severity: medium
  rule: docs/team.md Hand-offs, L477
  path: docs/plans/2026-12-22-qc-form-templates.md:52
  evidence: T17 and T27 newly allow a local track branch when Finish is “stop before push”. T28–T29 then proceed to merge without requiring track PRs. `docs/team.md:384,433` requires one PR per track, and `docs/prd/README.md:27` defines `built` as every track PR merged.
  fix: Distinguish the final integration PR preference from the mandatory team track PRs. If pushing track branches lacks authorization, stop before those PRs and keep integration and `built` pending.
  disposition: accepted. New note N10: the track PRs are mandatory, and without the push permission T28 and T29 wait.

Coverage: Reviewed the complete supplied delta against all 16 round 1 dispositions at commit `5b1c7a6a8`. Checked renumbered task dependencies, N1–N9, acceptance-criterion mappings, ownership, execution context, ledger separation, and the changed caller references. Confirmed the six print caller references and the Penyerahan upload opener against source. Earlier finding status — F1 partially fixed, F2 fixed, F3 fixed, F4 fixed, F5 fixed, F6 partially fixed, F7 fixed, F8 partially fixed, F9 fixed, F10 fixed, F11 fixed, F12 partially fixed, F13 fixed, F14 partially fixed, F15 partially fixed, F16 fixed. F17 is new in the delta.

Limitations: Delta-only review. Unchanged target sections and unrelated implementation files were not reread. The accepted back-merge remains outside this checkout. No Git commands, tests, gates, browser checks, or file modifications were performed.
