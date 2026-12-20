# CODE review fe r2: QC supplier batch

- Stage: CODE track `fe` (Full), round 2 (delta)
- Reviewed commit: `92022a04c` (delta `418217631..92022a04c`, saved as `/tmp/qc-supplier-batch/review-fe-delta-92022a04c.diff`)
- Reviewer: codex `gpt-6.3-astra`, effort high, Orca worker `ctx_22b8a7c12097` in a detached review worktree (read only)
- Previous round: `docs/reviews/2026-12-19-qc-supplier-batch-code-fe-r1.md`
- Verdict: REVISE. The reviewer confirmed FE1-01, 02, 06–09, and 11–13 as fixed, and FE1-10 as within the approved growth limit. FE1-14 stays rejected. FE1-03, 04, and 05 leave F1, F3, F4, and F5. The reply was in Indonesian; the findings below are a faithful English record.
- Line numbers refer to `92022a04c`. The sync merge `c7f11d6aa` (user decisions of 2026-12-19 from the plan branch) moved some lines of `incoming-detail.tsx` and `incoming-final-dialog.tsx`.

## Findings and dispositions

### F1 (medium) A lot that closes during an unknown save stays a field

- Rules: FE1-03, BR44, AC56, I15, FS12.
- Path: `apps/web/src/features/qc/incoming/components/incoming-batch-dialog.tsx:87-105,145-152,177-184`.
- Evidence: the user picks "Periksa Data" and then "Kirim Ulang" before the GET ends. `QC_STATE_INVALID` arrives first, and `rematchSupplierBatchRows` still sees lot A open. When the GET then shows A closed, the condition `!attempt && !resync && changed` skips the sync. A stays a field and is sent again when B changes, so the server refuses the whole request. The `STALE_VERSION` branch also returns before the rows are matched again. The test at `incoming-batch-dialog.test.tsx:363-380` ends the read before the resend.
- Fix: match the rows by slug and `isLotBatchOpen` each time the detail changes without an active attempt, also after each sure refusal. Keep the entries and the start values of open lots. Keep the original payload while the result is unknown. Test a GET that ends after the refusal, and a 409 with another lot that closed.
- Disposition: **accepted**. The effect at lines 87-91 reads the detail only when nothing is typed, and the refusal handler at 96-104 matches against the detail of its own render.

### F2 (medium) The automatic "Keputusan Akhir" can open over "Ubah Terima Fisik"

- Rules: FS12, DS-M07, BR28, `lot-inspection/ui.md` → Uncertain save.
- Path: `apps/web/src/features/qc/incoming/components/incoming-detail.tsx:94,130-133,251,414-415`; `use.incoming-count.ts:90-98`.
- Evidence: before the split the dialog state held the batch dialog, so `dialog === null` failed. `incoming-batch-part.tsx:19-22` now keeps `dialogOpen` apart. Finish the last count of a lot whose quality is released and whose batch is set, hold the GET after the save, then open "Ubah Terima Fisik". When the GET ends, `useAfterLastCount` calls `decision.show` without a check of `batch.dialogOpen` or `locked`. "Keputusan Akhir" can cover the batch dialog, also when the batch PATCH has an unknown result. The manual buttons check that lock.
- Fix: add `!batch.dialogOpen` and `!locked` to the automatic open. Test a held GET while the user fills a batch, and while the PATCH result is unknown.
- Disposition: **accepted**. `incoming-detail.tsx:132` checks only `dialog` and `correction`.

### F3 (medium) A sure refusal after a failed read removes the batch dialog and its entries

- Rules: FE1-04, AC57, DS-O04, L472.
- Path: `apps/web/src/features/qc/incoming/components/incoming-batch-dialog.tsx:99-113,123-130`; `use.incoming-decision-recovery.ts:93-101`.
- Evidence: after a 409 on lot A, "Muat Ulang" fails for a moment. The user sets A back and changes B to a duplicate batch. "Simpan" clears `stale`. The server refuses the duplicate, `useQCRefusal` releases the attempt, and `batch.pending` turns false (`use.incoming-supplier-batch.ts:36`). The GET is still in error, so `showDetail` turns false, and `incoming-detail.tsx:363,414` removes the dialog with B's entries and its field message. The test at `incoming-detail.test.tsx:661-675` stops after the failed GET.
- Fix: keep the open dialog through a temporary read failure, apart from the attempt state and the 409 message. Still hide the detail on 403 and 404. Test a duplicate refusal after a failed GET, and check that the entries and the message stay.
- Disposition: **accepted**.

### F4 (low) The 409 warning survives a terminal hide

- Rules: FE1-04, AC55, L472.
- Path: `apps/web/src/features/qc/incoming/components/incoming-batch-part.tsx:51-59`.
- Evidence: after a 409, "Muat Ulang" gets 403. The hidden effect calls `clearSaved` and `setDialogOpen(false)`, so `close` of `incoming-batch-dialog.tsx:77-80` does not run, and `stale` stays true in the page owner. When "Periksa Akses" or "Coba Lagi" later gets 200 in the same session, the new dialog still shows the old 409 warning. `batch.pending` also stays true.
- Fix: clear `stale` when the detail hides terminally, without dropping an attempt whose result is unknown. Test 409, 403, 200, then open the dialog again.
- Disposition: **accepted**.

### F5 (low) A reopened unknown attempt gets no focus

- Rules: FE1-05, FU05, `lot-inspection/ui.md` → Accessibility.
- Path: `incoming-batch-dialog.tsx:137-152,182-184`; `lot-dialog-frame.tsx:11,53-56,71,79-82`.
- Evidence: `LotDialogFrame` disables the fieldset, but `FIRST_FIELD` still selects the disabled input. `focusFirstField` returns `Boolean(field)` although `focus()` failed, and `onOpenAutoFocus` then prevents the default focus. The reopen test at `incoming-batch-dialog.test.tsx:346-361` checks only the values and the disabled state.
- Fix: select an element that can take the focus, or allow the default focus while the input is locked. Test that `document.activeElement` is an enabled control inside the dialog at the reopen.
- Disposition: **accepted**. The defect is in the shared frame, so every lot dialog with a kept unknown attempt gains from the fix.

### F6 (low) "Lihat" of the stored documents is off while the batch input is locked

- Rules: AC51, `final-decision/ui.md:116`.
- Path: `incoming-batch-dialog.tsx:139,154-161`; `lot-dialog-frame.tsx:71,109-110`; `receive-documents.tsx:87`.
- Evidence: at `418217631` the stored documents were outside the fieldset. `LotDialogFrame` now wraps all children in a fieldset that is disabled while the result is unknown, so "Lihat" is off too. A user with the read keys cannot check the Packing List or the Surat Jalan while they confirm the save.
- Fix: put the document section outside the locked fieldset, inside the dialog body. Test that "Lihat" opens the preview while the batch input is locked.
- Disposition: **accepted**.

## Next step

Fix dispatch to the fe track for F1–F6, then a delta review r3.
