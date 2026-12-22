# PLAN review r4, with the DESIGN delta — QC form templates

- Reviewed commit: `7484e081b` (delta from `30907587c`)
- Author: Claude Code `claude-opus-5-6`
- Reviewer: Codex CLI 0.179.0, `gpt-6.3-astra`, effort high (user 2026-12-22), `cli` transport, read-only sandbox, detached checkout
- Result: APPROVED, 2 low findings, both accepted and fixed after the review

## Reply and dispositions

Verdict: APPROVED
Summary: [Certain] All five earlier findings are fixed. Two low-severity clarifications remain in the DESIGN wording and test assignment. No high or medium finding remains open.

Findings:
- id: F22
  severity: low
  rule: special-test BR16, BR20
  path: docs/modules/qc/form-templates/flow.md:86
  evidence: The new paragraph says a later decision has “no sample, plan, or special test of its own”. The merged implementation copies the visual sampling plan from the sample owner (`apps/api/src/modules/application/qc/incoming/internal/incoming-decision-rules.shared.ts:218–222`) and persists that copy (`incoming-decision-posting.shared.ts:99`). The existing fixture at `apps/web/src/test/qc/incoming/quality-report-print.test.ts:102` includes both `sampling_plan` and an empty `special_tests` array on the later decision.
  fix: Clarify that the later decision takes no new sample, retains a copy of the visual plan when available, and references the owner's special tests. Keep the owner as the inspection form's source.
  disposition: accepted. `flow.md` names the copied visual plan; the owner stays the source.

- id: F23
  severity: low
  rule: L102
  path: docs/plans/2026-12-22-qc-form-templates.md:55
  evidence: T20 assigns all N11 cases to `test:logic`. N11 at lines 119–120 also requires the menu to offer the inspection form after destructive sampling. The menu test is `lot-documents-menu.test.tsx`. `apps/web/vitest.logic.config.ts:7–10` excludes ordinary component tests, while `apps/web/vitest.ui.config.ts:7–12` includes them. T20 already runs both commands, so the verification remains achievable.
  fix: Assign N11's print assertions to `test:logic` and its menu-availability assertion to `test:ui`.
  disposition: accepted. N11 names the project of each assertion.

Coverage: Reviewed the complete supplied delta at `7484e081b` and all round 3 dispositions. Checked the changed README and flow rules, T8–T10, T12, T20–T21, N1, N9, N11, Execution Context, and ledger entry against the relevant orchestration, feature-plan, API, shared calculation, frontend serialization, print rendering, and Vitest rules. Earlier finding status — F1 fixed, F18 fixed, F19 fixed, F20 fixed, F21 fixed.

Limitations: Static delta review only. Unchanged plan and design sections were excluded as requested. No Git commands, tests, gates, database operations, or browser checks were run. Runtime behavior remains unverified.
