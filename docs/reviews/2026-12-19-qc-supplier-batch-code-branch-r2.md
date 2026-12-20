# CODE branch review r2: QC supplier batch

- Stage: CODE branch review (Full), round 2 (delta)
- Reviewed commit: `160d5e89e` (delta `966bbac73..160d5e89e` on `apps`, `packages`, `docs/modules`; the commit 0a4ad897e of another session is out of scope)
- Reviewer: codex `gpt-6.3-astra`, effort high, Orca worker `ctx_a0ee27154607` in a detached review worktree (read only)
- Previous round: `docs/reviews/2026-12-19-qc-supplier-batch-code-branch-r1.md`
- Verdict: REVISE. Closed: BR1-S1-01 to S1-04, S1-06 to S1-09, S2-03, the screen part of S2-04, and S2-06. S1-05 and S2-02 have the follow-up findings below. S2-01, S2-05, and the print part of S2-04 stay as decided in r1. The reply was in Indonesian; this is a faithful English record.

## Findings and dispositions

### BR2-F1 (medium) A failed read of the batch Alert looks like an empty batch

- Rules: FU04, FD03, DS-M01, AC53. Path: `apps/web/src/features/qc/incoming/components/supplier-batch-alert.tsx:22-25`.
- Evidence: the warehouse sets the batch in another session. In "Keputusan Akhir" the user presses "Muat Ulang", and the GET fails after its retries. `use.incoming-decision-recovery.ts:69-75` returns false; `readAgain` drops it and only enables the button again. The dialog still shows "Batch supplier belum diisi", and the page error is behind the modal.
- Fix: show the read failure inside the dialog with a retry, and keep the entries. Test the false result, then a successful read with the batch and "Simpan" on.
- Disposition: **accepted**.

### BR2-F2 (medium) "Muat Ulang" of Tindak Lanjut Hold leaves the plan read failed

- Rules: BR43, AC59, FU04. Path: `apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx:130`.
- Evidence: a `QC_SUPPLIER_BATCH_REQUIRED` refusal runs `refreshPlans(onRefused())` (`use.incoming-decision-form.ts:260-264`). When that GET fails, the cycle is `failed` (`use.incoming-decision-refresh.ts:53-59`). "Muat Ulang" then calls only `recovery.onRefused`: the GET succeeds and "Tolak seluruh lot" turns on, but the cycle stays failed, and "Simpan" stays blocked until a separate "Coba Lagi" (`use.incoming-decision-form.ts:115,285`).
- Fix: run "Muat Ulang" through the `refreshPlans` cycle with `onRefused`. Test 422, failed GET, successful "Muat Ulang", then "Simpan" sends `REJECT_LOT` without another read.
- Disposition: **accepted**.

### BR2-F3 (low) The detail example of Postman has lot states that the API cannot produce

- Path: `apps/api/docs/postman/erp-flamboyan.postman_collection.json` ("Detail QC Incoming").
- Evidence: a `RELEASED` decision with `good_qty` 150 breaks the CHECK of `20261217090100_qc_check_outcome` (both quantities 0 for RELEASED); two lots without a decision show `quality_status` HOLD, against `lotQualityStatus`; three counted lots with two boxes show `total_box_count` null.
- Fix: `DECIDED` for the old decision, `quality_status` null for the lots without a decision, `total_box_count` 2 for the counted lots.
- Disposition: **accepted**, fixed in `7a349f238` (branch -docs) by the orchestrator; the example still parses with `ResponseQCIncomingSchema`.

## Fix results

- BR2-F1: fixed in `0c657b4ed` (FE worker, Orca `ctx_73433bb877a5`). The Alert of "Keputusan Akhir" adds "Data terbaru gagal dimuat. Coba lagi." after a failed read, until a read succeeds. RED `/tmp/qc-supplier-batch/fe/br2-f1-red.txt` (2 failed), GREEN 24 passed.
- BR2-F2: fixed in `c4073f6fb`. "Muat Ulang" of the hold Alert runs `refreshPlans(onRefused())`. RED at `incoming-decision-hold.test.tsx:339` ("Simpan" off after a successful read), GREEN 24 passed.
- ui.md names both behaviors in `aaa42a150`. Merged into the plan branch in `33bc1d428` and `2073efdaa`.
- Worker note: the existing case AC35 of `incoming-final-dialog.test.tsx` (`findByRole` option "Gudang RM B", default timeout) failed 2 of 6 runs at host load 9 to 11 and passed on rerun. It does not run the batch path. It is not changed.
