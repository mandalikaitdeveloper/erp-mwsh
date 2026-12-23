# QC full inspection on main: PLAN review, round 2

- Reviewed commit: 25e3712b6 (delta from adf67c0a7)
- Reviewer: codex:gpt-6.3-astra, effort high (Orca worker, detached review worktree, read-only)
- Author: claude:claude-opus-5-6
- Verdict: REVISE (7 medium, 1 low)

| ID | Disposition |
|---|---|
| F1 | Accepted. T5 is the contract and fork SHA; BE brings the reset in before T8 |
| F2 | Accepted. bfecab83e moves to T11 |
| F3 | Accepted. T10 keeps the choice, T11 gets the moved orders and races; the Files cells are complete |
| F4 | Accepted. The unit helpers are in the "Out" list; M1 names the fixtures and the FG error of `main` |
| F5 | Accepted. T17 has the four paths; N12 is split between T15 and T17 |
| F6 | Accepted. T18 has the correction dialog and its message helper, with logic tests |
| F7 | Accepted. M7 names the tests of FE-r3 that T19 replaces |
| F8 | Accepted. Skills added to T18 and T19; T20 records the visual evidence |

## Reply of the reviewer

```text
Verdict: REVISE
Summary: [Certain] I checked the revised task table and all ten round 1 dispositions against the approved design and the four source diffs. The BR19 and BR20 fixes are mapped, but the fork SHA, port order, file lists and several test instructions still conflict. Correct those dependencies and test assignments before execution.

Findings:
- id: F1
  severity: medium
  rule: H07, orchestrator O5, N14
  path: docs/plans/2026-12-22-qc-full-inspection-main.md:49
  evidence: T5 is the verified contract commit, but T6 and line 195 make the reset commit the fork for both tracks. docs/team.md:343–344 and orchestrator/SKILL.md:147–149 require both tracks to fork at the contract SHA. Following O5 instead leaves BE without the reset when T8 inserts orders.
  fix: Record T5 as both contract and fork SHA. Keep T6 as a separate ARC reset commit. Have BE bring in that commit before T8 and verify its ancestry. FE stays on T5.
- id: F2
  severity: medium
  rule: S26, T05, L139, feature-plan rule 3
  path: docs/plans/2026-12-22-qc-full-inspection-main.md:112
  evidence: T9 takes bfecab83e. Its incoming.full-inspection.routes.test.ts:371–373 calls move before correcting the HOLD. T11 first creates that file and the endpoint in 3d2bdcc8c. The patch cannot apply at T9, and T9 does not list incoming.controller.ts.
  fix: Port bfecab83e in T11 after 3d2bdcc8c. Require both the cancel and moved-HOLD correction tests to fail first, then verify one sanitized log and the unchanged stored reason.
- id: F3
  severity: medium
  rule: BR18, AC35, AB11, T07, G13
  path: docs/plans/2026-12-22-qc-full-inspection-main.md:53
  evidence: T10 takes 43bff5fc5. Its incoming.full-inspection-count.test.ts:9,18,374–382,490–506 imports moveToFullInspection and inOrder for moved orders and both race orders. T11 creates the service and adds inOrder in 3d2bdcc8c. T10 cannot pass its tests or typecheck. The Files cells also omit the nextCheckTime changes of ba554d8b1 and the shared offer guards of 3d2bdcc8c.
  fix: Keep the choice guard and choice tests in T10. Assign moved-order cases, replay and races to T11 and update the map. List internal/qc.shared.ts and incoming-decision-posting.shared.ts in T10. List incoming.decision.service.ts, incoming-decision-rules.shared.ts and incoming-count-posting.shared.ts in T11.
- id: F4
  severity: medium
  rule: M1, M3, L234, L268
  path: docs/plans/2026-12-22-qc-full-inspection-main.md:113
  evidence: M1 includes d6ff2735f and requires every source path to be ported or listed as Out. Its only changes to API/internal/lot-unit.shared.ts and AT/qc/incoming/incoming.sampling-plan.fixture.ts add readLotLineUnit and setLineUnit using the separate PO unit. Lines 128–133 prohibit them, but neither file is Out. The route hunk also predates its target in T11. At 131d1fa4d the count test imports incoming.item-flow.fixture and po-item-qc.fixture, absent on main. The FG result test at lines 318–333 expects QC_ITEM_UNIT_QTY_INVALID, whereas main internal/qc.shared.ts:344–352 raises QC_FG_QTY_NOT_WHOLE.
  fix: Exclude both staging-only helper diffs and the conversion-specific hunks explicitly. Retain the single-unit 500/501 KG, missing-weight and move cases in T10/T11. Name the main RM and FG fixtures, balance and movement assertions, and the FG error at checked_qty. Check added lines for staging fixture imports, itemStock and QC_ITEM_UNIT_QTY_INVALID too.
- id: F5
  severity: medium
  rule: FU07, FQ01, FQ08, FS12, L055
  path: docs/plans/2026-12-22-qc-full-inspection-main.md:60
  evidence: Four web paths from M1 fall outside T17's Files. At 7807ca501, use.incoming.ts:21 imports FULL_INSPECTION_NAME from WEB/components/qc-labels.ts. count-done-dialog.tsx:21 needs the optional description in WEB/components/qc-ui.tsx. use.lot-command-recovery.ts:5 imports removeQCDraft from WEB/use.qc-draft.ts. That hook and WT/use.qc-draft.test.ts first appear in T19's scope. T15 also claims all N12 hooks, but 3986a0d2e first adds QC_LOT_SORTED to WEB/issue/use.issue.ts in T17.
  fix: Add all four paths to T17 for the port and retain the BR20 changes in T19. Split N12 explicitly between incoming hooks in T15 and return and reversal hooks in T17. Run both sets of logic tests with their respective changes.
- id: F6
  severity: medium
  rule: FF06, DS-M01, FQ02
  path: docs/plans/2026-12-22-qc-full-inspection-main.md:61
  evidence: T18 limits production edits to incoming-count-dialog.tsx. The 4cab4d055 correction and move tests require a next step when the correction form disappears. At 7807ca501, incoming-count-correction-dialog.tsx:34–48 calls incoming-errors.ts:21–23 and shows the old instruction to check absent fields. Neither path goes through incoming-count-dialog.tsx.
  fix: Assign the correction dialog and its message helper to T18. Verify both a corrected source and a HOLD moved during correction. Keep the original field guidance while the form exists. Run test:logic for the helper as well as test:ui.
- id: F7
  severity: medium
  rule: BR20, AC45, FQ05, L234
  path: docs/plans/2026-12-22-qc-full-inspection-main.md:156
  evidence: T17 ports the FE-r3 tests. At 7807ca501, WT/incoming/incoming-lot-drafts.test.tsx:118–137 types and submits all three forms before releasing the draft read. Lines 140–173 require one final-decision call while that read is pending. T19 forbids both actions. M7 only names replacement tests for copied lines.
  fix: Map those tests to T19. Assert zero writes and submissions during the read, then restore the draft. Retest lost answers, session loss and refusal after loading. Keep the distinct recovery path for an already uncertain save.
- id: F8
  severity: low
  rule: FU10, testing-policy UI verification
  path: docs/plans/2026-12-22-qc-full-inspection-main.md:61
  evidence: T18 changes dialog messages with frontend-ui alone. T19 changes the loading UI with frontend-design but omits frontend-ui. T20 checks components against the matrix and states, but names no visual evidence for the changed dialogs.
  fix: List frontend-design before frontend-ui on both tasks. Record visual evidence for loading, refusal, focus and narrow layouts, or state what could not be inspected. Keep browser checks subject to user approval.

Coverage: PLAN r2 adf67c0a7..25e3712b6, the full T1–T28 table, M1–M7, ownership, verification commands, dependency order and execution SHA fields. Checked AGENTS.md, CLAUDE.md, product context, design r5 at b03a44701, all five module documents, Codebase findings, SOP decisions and N1–N20 only from the replaced plan. Compared BR1–20, AC1–48, AB1–12 and I1–I7 with the task map. Checked all four file manifests from 92821e287 and the four-file delta 7807ca501..4cab4d055. Inspected relevant shared, migration, API, web and test hunks, workspace scripts, test filters, team rules, both catalogs, review, auth and security checklists, DESIGN and testing policy. Round 1 F1–F3, F8 and F9 are addressed. F4–F7 and F10 remain partly open as detailed above.
### Coverage (owasp.md)
- Idempotency: found F3 and F5 in test sequencing. Checked actor scope, replay, hash conflicts, lost answers and exact resends.
- Race conditions: found F3 in the move versus correction tests. Checked I5, lock order and both Goods Issue versus RECHECK orders in M5.
- N+1: not found. Checked the one-versus-three lot query test, batched Purchasing history, fixed query counts and exact apiFetch calls.
- A01 Access control / API1 / API5 / API7: found F3 in BR18 verification. Checked release and category keys, 401/403/404, photo scope and absence of user-supplied URLs. Tenant isolation n/a under S09.
- A02 Misconfiguration / API8: not found. Checked the incoming body limit and unchanged middleware.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No cryptographic change.
- A05 Injection: found F2 in log sanitization verification. Checked tagged reads and escaped print output.
- A06 Insecure design / API6: not found. Checked AC48 on both POSTs, destructive samples and abuse-case mappings.
- A07 Authentication / API2: not found. Checked application identity and revoked access on replay.
- A08 Data integrity: found F4 and F7 in port and regression coverage. Checked I7, carried versus waiting issues, corrections, 986/1 posting and A10 boundaries.
- A09 Logging and alerting: found F2. Checked single activity logging, stored reasons and T10 preservation of posting.fgs. No alerting change.
- A10 Exceptional conditions: found F6 and F7. Checked stale versions, unavailable correction forms and draft reads.
- API3 Object properties: not found. Checked strict move fields, server quantities, actor and BA number.
- API4 Resource consumption: not found. Checked the 500-weight limit, photo and reason limits and body cap.
- API9 Inventory: not found. Checked the new application route and T23 Postman validation.
- API10 Third-party APIs: n/a. No new external API consumption.

Limitations: Static PLAN delta review only. No writes, tests, gates, database or browser runs. Used local origin/main team data because team:whoami fetches. No new design review. A10 and pending execution fields remain for the start bundle or execution.
```
