# CODE review fe r3: QC supplier batch

- Stage: CODE track `fe` (Full), round 3 (delta)
- Reviewed commit: `b97d3e698` (delta `c7f11d6aa..b97d3e698`, and the conflict resolutions of the sync merge `c7f11d6aa` through `git show --cc`)
- Reviewer: codex `gpt-6.3-astra`, effort high, Orca worker `ctx_f2b30bef0f7c` in a detached review worktree (read only)
- Previous round: `docs/reviews/2026-12-19-qc-supplier-batch-code-fe-r2.md`
- Verdict: **APPROVED**, with one low finding. The reply was in Indonesian; this is a faithful English record.

## Reviewer confirmation

- r2 F1 closed: `incoming-supplier-batch-form.schema.ts:56-66` and `incoming-batch-dialog.tsx:88-124` match by slug, drop closed lots, and keep the value and start batch of an edited row.
- r2 F2 closed: `incoming-detail.tsx:129-134` holds the automatic "Keputusan Akhir" while the batch dialog is open or a write is unknown.
- r2 F3 and F4 closed: `incoming-batch-part.tsx:25,57-69` keeps the dialog through a temporary read failure and clears the stale warning at a hide. `use.incoming-decision-recovery.ts:52-55,93-101` and `incoming-errors.ts:3-5` give `hideDetail` priority on 403 and 404.
- r2 F5 and F6 closed: `lot-dialog-frame.tsx:56-60,82-85,111-114` lets Radix pick the focus when the input is locked, and renders the reference slot outside the locked fieldset. "Lihat" stays behind `canPreview`.
- The merge keeps BR43: the buttons and the Enter submit check the batch, also for a restored `REJECT_LOT` draft. "Keputusan Akhir" has "Simpan" and "Tutup"; "Cek Kuantitas" and "Cek Kualitas" have "Simpan" and "Batal"; no extra save.

## Findings and dispositions

### FE3-01 (low) A corrected field keeps its message after a rematch

- Rules: DS-M06, FU10.
- Path: `apps/web/src/features/qc/incoming/components/incoming-batch-dialog.tsx:95-99`.
- Evidence: enter 101 characters in the empty lot D and press "Simpan". After the limit message shows, a new read closes lot A. The rematch calls `form.reset(next)` and sets the message of D again. React Hook Form 7.85 clears `isSubmitted` at a reset by default, so with mode `onSubmit` a correction to 100 characters is not validated again. The message and `aria-invalid` stay.
- Fix: `form.reset(next, { keepIsSubmitted: true })`, with a test that closes A after the check of D and then corrects D.
- Disposition: **accepted**, fixed after the verdict in `3040ec717` by the orchestrator. RED: the new case failed with `aria-invalid` still `"true"` (`/tmp/qc-supplier-batch/fe/r3-red.txt`). GREEN: `vitest.ui.config.ts src/test/qc` 987 passed; web gate exit 0; verify-greps no hit.

## Track status

The `fe` track loop is closed (r1 REVISE, r2 REVISE, r3 APPROVED). FE1-14 stays rejected (r1 record). The security evidence of the track gained a re-review of the fix deltas in `c47b799f7`.
