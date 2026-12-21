# QA final review r2 — QC batch per box line and internal batch number

- Reviewed commit: `31ac94a08`
- Reviewer: codex (Codex CLI 0.179.0 via Orca 1.4.314 worker, detached review worktree `platy-review-fe`), model `gpt-6.3-astra`, effort high
- Author: QA report by a Claude Code (claude-opus-5-5) QA worker and the QA session
- Review worktree `git status --short`: empty before and after
- Previous round: `docs/reviews/2026-12-21-qc-receipt-batch-per-row-qa-final-r1.md`

## Reply

Verdict: REVISE
Summary: [Certain] All five positions have named self-reviews and all scoped AC, AB and BR rows are present. The AC26 and AC84 test fixes match the requirements, but the latest recorded CODE delta verdict is REVISE. The report still misstates the BB27 fixture and lacks a passing run reference for the revised AC84 case.

Findings:
- id: F1
  severity: medium
  rule: POLICY.md:56-76, T25, T26
  path: docs/qa/2026-12-21-qc-receipt-batch-per-row.md:188-191
  evidence: The report cites approval at f715c5896. Two existing test files changed afterward, and 0176465c1 edited existing ledger rows at docs/plans/2026-12-21-qc-receipt-batch-per-row.md:228,243. Neither qualifies for the append-only exception. docs/reviews/2026-12-21-qc-receipt-batch-per-row-code-delta-qa1-r1.md:3,10,32 covers only 0176465c1..5a3e6a161 and says REVISE. The fix at 5eeec65e6 resolves both test findings in source. No subsequent CODE approval appears at 31ac94a08.
  fix: Record the CODE delta approval covering the revised test and the two ledger edits since f715c5896. Reference it in the report before QA sign-off. If that review is running separately, use its result.
- id: F2
  severity: low
  rule: T25, T26, L235
  path: docs/qa/2026-12-21-qc-receipt-batch-per-row.md:26-35,77,89,124-128,142
  evidence: The recorded read and 165-pass API run cover 5a3e6a161. Its suggestion test at apps/api/src/test/qc/incoming/incoming.internal-batch-suggestion.routes.test.ts:170-195 used November for both dates and expected SJ-2611-IMP-002. BB17 and BB29 now report the pinned December case at 5eeec65e6 as PASS. The note reports two failing mutations but gives no successful run of the restored case.
  fix: Cite the successful unmodified run at 5eeec65e6 or a descendant, including its command and result. Distinguish that run from the earlier QA totals.
- id: F3
  severity: low
  rule: L235, AC83, BR60
  path: docs/qa/2026-12-21-qc-receipt-batch-per-row.md:65,86-87
  evidence: Round-one F2 is fixed in BB26, but BB27 still opens the detail of BB7 and expects an ordinary supplier batch. Both BB7 lots are marked at apps/api/src/test/qc/incoming/incoming.internal-batch.test.ts:124-141. apps/web/src/test/qc/incoming/incoming-detail.test.tsx:620-638 renders a mixed pair and a separate ready lot. Likewise BB5 names the lot of BB4, while apps/api/src/test/qc/incoming/incoming.supplier-batch-read.test.ts:231-237,282-298 seeds two ready lots independently.
  fix: Describe the separate ready-lot and mixed-lot fixtures in BB5 and BB27. Keep the actual assertions and the corrected BB26 explanation.
- id: F4
  severity: low
  rule: docs/ai-development-flow.md:439-447, T27
  path: docs/plans/2026-12-21-qc-receipt-batch-per-row.md:278-281
  evidence: The ledger ends with the original report and QA self-review at 91bdb38d4 and the SA supplement. It omits the completed QA final r1 and CODE delta r1 rounds, their fix launches and the revised QA report. Both review records name the rounds and launches at docs/reviews/2026-12-21-qc-receipt-batch-per-row-qa-final-r1.md:3,74-78 and docs/reviews/2026-12-21-qc-receipt-batch-per-row-code-delta-qa1-r1.md:3,30-33. The only QA rows still refer to Q1 and Q2.
  fix: Append one row per completed round and launch, then record the revised report and QA check with F1 and F2 as the end-stop items. Preserve the historical rows.
- id: F5
  severity: low
  rule: L235, T26
  path: docs/qa/2026-12-21-qc-receipt-batch-per-row.md:98,157,166,197
  evidence: BB38 claims a corrected number clears the error without saving. The cited field test stops at aria-invalid in apps/web/src/test/qc/incoming/incoming-batch-dialog.test.tsx:877-886. The proof is the separate resend case at :889-905. WB10 points to :255 and :205 for suggestion.replace(), which actually runs at apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx:256 and incoming-batch-dialog.tsx:209. WB19 claims bad-param coverage, but apps/api/src/test/qc/incoming/incoming.internal-batch-suggestion.routes.test.ts:112-130 tests an unknown valid slug and missing or invalid dates only.
  fix: Cite the resend case in BB38. Correct both call locations and extend the receive range in Q3 through line 256. Limit the tested 422 claim to the query or cite an invalid suggestion slug test.
- id: F6
  severity: low
  rule: docs/qa/README.md:28-33,45-49
  path: docs/qa/2026-12-21-qc-receipt-batch-per-row.md:110,167-168
  evidence: BB50 now proves the isolated category receive denial, but the POST permission evidence omits the anonymous and allowed cases in apps/api/src/test/qc/incoming/incoming.routes.test.ts:102-133. WB20 covers the suggestion hook and WB21 the multipart send. Neither maps the changed service at apps/web/src/features/qc/incoming/incoming.service.ts:92-101 to its exact GET, null and invalid-response tests at apps/web/src/test/qc/incoming/incoming.service.test.ts:249-285. The dialog spies record service calls only.
  fix: Extend BB50 with the existing POST permission cases. Add the four suggestion service cases to WB20, including the 502 response validation path.
- id: F7
  severity: low
  rule: docs/qa/README.md:59-61
  path: docs/qa/2026-12-21-qc-receipt-batch-per-row.md:198-202,224-225
  evidence: Q4, Q5 and Q7 now identify the orchestrator or QA correctly. Their statuses still fall outside open, fixed in a commit, or accepted by the user. The summary lists only Q8 as open. The delegated decisions are documented in docs/reviews/2026-12-21-qc-receipt-batch-per-row-be-security.md:18-23 and docs/reviews/2026-12-21-qc-receipt-batch-per-row-code-branch-r3.md:42-45.
  fix: Keep the named decisions in the descriptions. Mark these low risks open pending user acceptance, or list them separately as review dispositions. They do not block PASS.

Coverage: Checked ed062d6ff..31ac94a08, the round-two delta, all 22 review records, the ledger, the module scope and all 57 BB and 22 WB entries. Matched test references across 31 files, including generated AB29 titles. Read assertions across AC75–AC88, AB27–AB31, all five re-runs, BR54–BR62, I17–I21, both races, replay, permissions and prints. Round-one F1, F3, F4, F5, F7 and F8 are fixed in substance. F2, F6 and F9 have the residual issues above. Both security records say PASS with no open high or medium and branch commits 52af9a74d and 36194fe32. Q3 has explicit user acceptance. Pre-existing F1 and F2 are separate end-stop decisions.
Limitations: Static read-only review at 31ac94a08. No tests, gates, browser or database execution. Run totals, decisions and any parallel review outside this commit could only be checked against the supplied records.

## Dispositions (QA, 2026-12-22)

- F1 (medium): resolved by the parallel CODE delta round 2, APPROVED at `31ac94a08` (`…-code-delta-qa1-r2.md`); the report cites it.
- F2, F3, F5, F6, F7 (low): accepted; the QA report is corrected (QA worker).
- F4 (low): accepted; the ledger gets one appended row per round and launch.
