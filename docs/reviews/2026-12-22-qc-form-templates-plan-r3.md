# PLAN review r3, with the DESIGN delta — QC form templates

- Reviewed commit: `30907587c` (delta from `5b1c7a6a8`, checked against the merged code of `staging` `92821e287`)
- Author: Claude Code `claude-opus-5-6`
- Reviewer: Codex CLI 0.179.0, `gpt-6.3-astra`, effort high (user 2026-12-22), `cli` transport, read-only sandbox, detached checkout
- Result: 5 findings (1 high, 3 medium, 1 low), all accepted

## Reply and dispositions

Verdict: REVISE
Summary: [Certain] Six earlier findings are fixed. F1 remains partially fixed, and the merged special-test implementation contradicts the sample-reuse contract in both the plan and the design. Three additional regression cases need explicit coverage.

Findings:
- id: F1
  severity: medium
  rule: Flow §6.2, orchestrator O5, L056, feature-plan Task rule 1
  path: docs/plans/2026-12-22-qc-form-templates.md:45
  evidence: T7 is now the correct Fork SHA. However, T10 assigns `git merge --no-ff` to BE before its baseline. `.agents/skills/orchestrator/references/worker-spec.md:7–8` reserves merges and fast-forwards for the orchestrator before worker launch. The merge also creates a second commit in T10, contrary to `.agents/skills/feature-plan/SKILL.md:156–158`.
  fix: Keep T7 as the Fork SHA. Assign the orchestrator the synchronization with T8 before launching BE. Use a fast-forward from T7 to T8 and retain one test commit in T10. Update the Execution Context accordingly.
  disposition: accepted. T9 has the fast-forward by the orchestrator from T7 to T8, before the BE launch. T10 is one test commit.

- id: F18
  severity: high
  rule: BR15, BR16, special-test BR16, BR20
  path: docs/plans/2026-12-22-qc-form-templates.md:78
  evidence: N1 says a decision with `sample_decision_slug` “carries the same tests”. `docs/modules/qc/form-templates/README.md:45–47` repeats this claim. `docs/modules/qc/special-test/api.md:135–136` specifies an empty `special_tests` array on that decision. `apps/api/src/modules/application/qc/incoming/internal/incoming-decision-view.shared.ts:279,288` returns the reference and each decision's own tests. The existing BA resolves the owner in `apps/web/src/features/qc/incoming/prints/ba-hold-print.ts:18–38`. Consider a Hold with visual defects below Re and a special test above Re, followed by rejection of the whole lot. Reading only the later decision loses the special test and can put the failure mark on the visual test.
  fix: Correct N1 and the design README. Require T20 to resolve the active sample owner through `sample_decision_slug`. Add a fixture with tests only on the owner and an empty array on the later decision. Assert the correct marks, sampling quantities, names, plans, and single occurrence of each test.
  disposition: accepted. Verified at `docs/modules/qc/special-test/api.md:135` and `incoming-decision-view.shared.ts:288`. The author read it wrong. README, `flow.md`, and N1 name the sample owner; N11 has the fixture.

- id: F19
  severity: medium
  rule: special-test BR22, AC41, L268
  path: docs/plans/2026-12-22-qc-form-templates.md:55
  evidence: `docs/modules/qc/form-templates/flow.md:89–90` explicitly prohibits subtracting destroyed units again. T20, N8, and N9 have no inspection-form case with destroyed units. T19 covers the BA only. `docs/modules/qc/special-test/README.md:238` gives the relevant case with 1,000 received, 13 destroyed, and 987 rejected. An inspection renderer that compares 987 directly with 1,000 could pass the named cases.
  fix: Add a T20 menu and inspection-print case using special-test AC41. Assert availability, the original received quantity, header ISSUE, Status “x”, and the correct individual test marks without another subtraction.
  disposition: accepted. N11 has the case of special-test AC41.

- id: F20
  severity: medium
  rule: BR2, special-test BR24, AC43, L268
  path: docs/plans/2026-12-22-qc-form-templates.md:56
  evidence: T21 covers Hold fields and outcome changes without naming the newly merged special-test-only issue path. `apps/web/src/features/qc/incoming/components/incoming-decision-lot.tsx:128,192` uses `entryResult` and `hasDecisionIssue`. `apps/web/src/features/qc/incoming/incoming-decision-forms.ts:269–272` includes special-test issues in that calculation. `docs/modules/qc/special-test/README.md:240` explicitly permits Hold with visual Total Issue 0 and one special-test defect. A field visibility or serialization condition based solely on the visual quantity would lose the Hold texts.
  fix: Add a T21 case with visual Total Issue 0 and a failing special test. Select Hold, enter the texts, and assert that the multipart payload retains both `special_tests` and `hold_action`. Assert that changing to Release removes `hold_action`. Cover the combined save in T12.
  disposition: accepted. T21 and T12 have the Hold with only a special-test issue.

- id: F21
  severity: low
  rule: final-decision BR60, L268, L471
  path: docs/plans/2026-12-22-qc-form-templates.md:112
  evidence: The changed Identity row in `docs/modules/qc/form-templates/ui.md:130` requires preservation of supplier-batch spaces. N9 explicitly checks the internal-batch mark but omits a whitespace-sensitive example. `apps/web/src/features/qc/incoming/prints/lot-document.ts:24–25` distinguishes `B 1` from `B  1` through `keepSpaces`. `apps/web/src/lib/utils/print-report.ts:421,468` implements that distinction through the `keep-spaces` class and `white-space: pre-wrap`. An assertion on the raw text alone can pass while the printed values look identical.
  fix: Add a T20 HTML assertion using a supplier batch with consecutive spaces. Verify the exact value and the whitespace-preserving rendering class or equivalent styling.
  disposition: accepted. N9 has the batch "B  1" with the class `keep-spaces`.

Coverage: Reviewed the supplied delta at `30907587c`, the round 2 dispositions, the changed README, flow and UI rules, task dependencies, ownership, verification, execution context, and N1–N10 changes. Checked merged Incoming shared schemas and calculations, API decision validation, persistence and response mapping, frontend decision forms, components and print helpers, relevant print and decision fixtures, reset lists, migration ordering, and special-test documentation. Checked the applicable feature-plan, orchestration, team hand-off and PRD rules. Earlier finding status — F1 partially fixed, F6 fixed, F8 fixed, F12 fixed, F14 fixed, F15 fixed, F17 fixed.

Limitations: Static review only. No Git commands, tests, gates, database operations, or browser checks were run. Unchanged plan sections and unrelated source files were excluded under the round 3 scope. The proposed implementation and its runtime behavior remain unverified.
