# QA final review r1 — QC batch per box line and internal batch number

- Reviewed commit: `91f264fba` (branch `ed062d6ff..91f264fba`, QA report commit `91bdb38d4`)
- Reviewer: codex (Codex CLI 0.179.0 via Orca 1.4.314 worker, detached review worktree `platy-review`), model `gpt-6.3-astra`, effort high
- Author: QA report by a Claude Code (claude-opus-5-5) QA worker
- Review worktree `git status --short`: empty before and after
- Coordinator: QA (Kujangga)

## Reply

Verdict: REVISE
Summary: [Certain] All scoped AC, AB and BR identifiers have rows, and both security records pass at branch commits. Several PASS claims exceed their evidence, including the AC26 re-run, the AC83 detail and the receive permission check. The report and ledger need corrections before sign-off.

Findings:
- id: F1
  severity: medium
  rule: L235, AC26, BR54, T16
  path: docs/qa/2026-12-21-qc-receipt-batch-per-row.md:105
  evidence: BB51 claims two lines with one batch. The test at apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx:540-553 sets neither batch and expects a row without supplier_batch. The API case at apps/api/src/test/qc/incoming/incoming.receive.test.ts:37-49,54-61 and shared case at packages/shared/src/qc/incoming/incoming.schema.test.ts:211-218 also omit it. This exercises NONE instead of BATCH in apps/web/src/features/qc/incoming/incoming-forms.ts:183-186. The replacement assertion at docs/modules/qc/final-decision/README.md:357 requires the same batch on both lines.
  fix: Enter the same nonempty batch on both AC26 lines. Assert that one row carries it, both packing lines and 3,100 Pcs. Keep the two-batch case and cite the corrected run.
- id: F2
  severity: medium
  rule: L235, AC83, BR60
  path: docs/qa/2026-12-21-qc-receipt-batch-per-row.md:80-81
  evidence: BB26 expects the other lot of BB7 to be unmarked. BB7 and apps/api/src/test/qc/incoming/incoming.internal-batch.test.ts:124-141 explicitly mark both lots. The cited detail case uses a direct service read on one marked lot and one B-2411 lot at apps/api/src/test/qc/incoming/incoming.supplier-batch-read.test.ts:35-37,241-251. The final decision uses a separate fixture at lines 282-298. BB27 also renders mixed lots at apps/web/src/test/qc/incoming/incoming-detail.test.tsx:620-629. No cited test makes that GET after BB7.
  fix: Describe the mixed detail and separate decision fixtures accurately. For a GET after BB7, assert both marks are true and cite the corresponding route evidence.
- id: F3
  severity: medium
  rule: L235, S05, docs/qa/README.md:28-33
  path: docs/qa/2026-12-21-qc-receipt-batch-per-row.md:104
  evidence: BB50 claims an isolated missing category receive key and no receipt. At apps/api/src/test/qc/incoming/incoming.receive.test.ts:281-286 a LOCAL-only actor accesses a FRAGRANCE PO and asserts only 403. Both category grants are missing. The read check runs first at apps/api/src/modules/application/qc/internal/qc.shared.ts:75-79. This test would pass if the receive grant check disappeared.
  fix: Use the existing AB4 route case at apps/api/src/test/qc/incoming/incoming.routes.test.ts:208-225. It grants category read, omits receive and checks 403, no upload and AWAITING_RECEIPT. Record its run separately from the seven files at line 29.
- id: F4
  severity: medium
  rule: L235, AC84, BR58, BR61
  path: docs/qa/2026-12-21-qc-receipt-batch-per-row.md:118-120
  evidence: BB29 relies on BB17 to prove the stored receipt month. The receive helper sets received_on to jakartaDate() at apps/api/src/test/qc/incoming/incoming.internal-batch-suggestion.routes.test.ts:45-52. Lines 155-165 then expect that same current month for LOCAL. The AC84 case at apps/api/src/test/qc/incoming/incoming.supplier-batch.test.ts:294-300 supplies the IMP head and number directly. A service using today's month after receipt would pass both. Neither exercises the 18 December receipt in docs/modules/qc/final-decision/README.md:454 against a different current month.
  fix: Seed a received IMPORT Incoming dated 2026-12-18 and a different current month. Store SJ-2612-IMP-001 elsewhere. Read without received_on and assert SJ-2612-IMP-002 before the change and history checks.
- id: F5
  severity: low
  rule: L235, BR57, AC88
  path: docs/qa/2026-12-21-qc-receipt-batch-per-row.md:64,94
  evidence: BB10 attributes 422 and no writes to both invalid receive shapes. The unused number has only a schema assertion at packages/shared/src/qc/incoming/incoming.schema.test.ts:869-872. The direct call at apps/api/src/test/qc/incoming/incoming.internal-batch.test.ts:175-184 covers only the missing number. BB40 reports an Alert and zero sends for 101 lots. The 101 case checks only the helper message at apps/web/src/test/qc/incoming/incoming-forms.test.ts:291-294. The dialog tests at apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx:1408-1427 exercise 102 and 100.
  fix: Separate schema and helper results from observed HTTP and UI results. Add route or dialog evidence if retaining those stronger claims.
- id: F6
  severity: low
  rule: T26, docs/qa/README.md:45-55
  path: docs/qa/2026-12-21-qc-receipt-batch-per-row.md:139,141,148,179
  evidence: WB19 places all 401, 403, 404 and 422 outcomes before the service. The service itself handles unknown slugs, category grants and missing dates at apps/api/src/modules/application/qc/incoming/incoming.service.ts:226-236. WB10 and Q3 attribute both replacement reads to useQCRefusal. Receive calls replace in its own effect at apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx:249-256. Only PATCH uses useQCRefusal at incoming-batch-dialog.tsx:200-209. WB12 lists the receive 422 path but cites only batch-change tests.
  fix: Split middleware and service refusals. Name both effects as the FE security record does at lines 46-50. Cross-reference BB25 for the receive 422 in WB12.
- id: F7
  severity: low
  rule: docs/qa/README.md:57-61
  path: docs/qa/2026-12-21-qc-receipt-batch-per-row.md:162-167
  evidence: The report and docs/plans/2026-12-21-qc-receipt-batch-per-row.md:243 count five medium BE r1 findings. docs/reviews/2026-12-21-qc-receipt-batch-per-row-code-be-r1.md:14-57 lists four medium findings, F1, F2, F3 and F5. The FE summary says every r1-r6 finding except F9 was fixed. The r7 record at docs/reviews/2026-12-21-qc-receipt-batch-per-row-code-fe-r7.md:12-19,45 identifies the same r6 F1 as an accepted risk.
  fix: Record one high, four medium and two low for BE r1 in both places. Trace FT05 through r5-r7 as accepted by the user.
- id: F8
  severity: low
  rule: .agents/prompt-review.md:222, T2, T5
  path: docs/plans/2026-12-21-qc-receipt-batch-per-row.md:221,228
  evidence: All five self-review rows exist. ARC names the initial plan 914da9e9f and leaves the final SHA as “(this commit)”. Git history shows 0968f9f48 added that row. T2 at line 43 requires AC88. The SA row ends at 9067473f5 and its hand-off at docs/modules/qc/final-decision/README.md:743-746 stops at AC87. AC88 first appears in d63e84c90.
  fix: Append the resolved ARC SHA and a supplemental SA check for AC88 at a named commit containing it. Preserve the original hand-off.
- id: F9
  severity: low
  rule: docs/qa/README.md:59-61
  path: docs/qa/2026-12-21-qc-receipt-batch-per-row.md:177-187
  evidence: Q1 and Q2 are medium entries with status “pre-existing, reported to the user”. Lines 186-187 exclude them from this change and defer the user decision. Reporting is not a listed QA finding status. The cited precedent separates CODE dispositions as F rows at docs/qa/2026-12-19-qc-supplier-batch.md:227-236. Q3 has explicit user acceptance. The BE risk decisions for Q4 and Q5 and the QA decision for Q7 are recorded separately from user acceptance.
  fix: Separate the rejected pre-existing CODE dispositions from active Q findings and retain the end-stop decision note. Identify who accepted each low risk. If either medium remains an active QA finding, withhold PASS pending a fix or explicit user acceptance.

Coverage: Checked ed062d6ff..91f264fba, all 20 review records, the ledger and the 57 BB and 22 WB rows. Matched cited test titles including the generated AB29 cases. Inspected assertions across AC75-AC88, AB27-AB31, AC26, AC27, AC51, AC52, AC57 and every BR54-BR62, including I17-I21, replay, both race paths, permission failures and prints. Both security records show PASS with zero open high or medium findings. Re-review commits 52af9a74d and 36194fe32 are on the branch. Only review, report and ledger files changed after f715c5896.
Limitations: Static read-only review at 91f264fba. No tests, gates, browser or database execution. Run totals and user decisions were checked against repository records only.

## Dispositions (QA, 2026-12-21)

- F1 (medium): accepted; FE adds the same-batch AC26 dialog test (Orca ctx_70630ffd5d1a), then the report cites it.
- F4 (medium): accepted; BE adds the stored receipt month test (Orca ctx_1182abbe1f32), then the report cites it.
- F2, F3 (medium), F5, F6, F7 report part, F9 (low): accepted; the QA report is corrected (F3 cites the existing AB4 route case).
- F7 plan part, F8 (low): accepted and fixed in the plan ledger by the ARC session (BE r1 count; the resolved ARC SHA; a supplemental SA check for AC88 at `d63e84c90`).
