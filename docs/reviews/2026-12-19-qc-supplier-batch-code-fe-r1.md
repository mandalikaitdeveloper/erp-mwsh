# CODE review fe r1: QC supplier batch

- Stage: CODE track `fe` (Full), round 1
- Reviewed commit: `418217631` (diff `d40eb5d7b..418217631`, saved as `/tmp/qc-supplier-batch/review-fe-418217631.diff`)
- Reviewer: codex `gpt-6.3-astra`, effort high, three Orca workers in detached review worktrees (read only; `git status` clean before and after)
  - slice 1 `ctx_582419b5e73f`: service, hooks, and their logic tests (8 files)
  - slice 2 `ctx_2195caf3e50d`: batch dialog, detail page, lot cell, history, and their tests (8 files)
  - slice 3 `ctx_7602fbba4c49`: final dialog, hold follow-up, step box, alert, and their tests (13 files)
- Author: Claude Code (`claude-opus-5-5` workers)
- Verdict: REVISE (all three slices). The replies were written in Indonesian; the findings below are a faithful English record.

## Findings and dispositions

Duplicates across slices are merged; the slice IDs stay in brackets.

### FE1-01 (medium) [S1-F1, S3-F2] A restored REJECT_LOT draft submits after a count correction

- Path: `apps/web/src/features/qc/incoming/use.incoming-decision-form.ts:97-99,283`; `components/incoming-decision-dialog.tsx:109,119,129,138`.
- Evidence: a count correction can keep HOLD and clear `counted_at` (`qc.shared.ts:374-376`, `incoming-count-posting.shared.ts:354`). With `accepted_qty = hold_qty = 1000` and a HOLD recommendation, `canRejectLot` stays true, `context.counted` is false, so `batchMissing` and `rejectBlocked` are false. `incoming-decision-forms.ts:202-207` still accepts REJECT_LOT; the radio is hidden (`incoming-decision-lot.tsx:120,132`). Save or Enter sends the hidden choice without the Alert. The server refuses it (`internal/incoming-decision-rules.shared.ts:55`).
- Fix: separate "show the option" from "validate a restored choice". Block a restored REJECT_LOT while the count is not done or the batch is missing; show the Alert for that draft; Save and Enter call no service. Keep Release and "Mulai Cek N". Add a `counted_at` null case to the draft tests.
- Disposition: **accepted**.

### FE1-02 (medium) [S1-F2, S3-F1] The 422 refusal marker stays after a reload that shows the batch

- Path: `use.incoming-decision-form.ts:98,259-263`; `components/incoming-final-dialog.tsx:100-101,125-130,185`.
- Evidence: after 422 `QC_SUPPLIER_BATCH_REQUIRED` the marker stores the lot slug and version. The batch PATCH raises no lot or Incoming version (`api.md:93-94`), so after a reload that shows `B-2412` at the same version the Alert and the blocked save stay until the dialog reopens. `use.incoming-decision-form.test.tsx:110-116` raises both versions and misses the case; `incoming-final-dialog.test.tsx:213-228` and `incoming-decision-hold.test.tsx:289-307` stop before the new data; the reload mock in `decision.render.tsx:22,31` only returns true.
- Fix: bind the refusal to the detail read that was refused. Keep the Alert while the reload runs or fails; once a newer read succeeds, decide from the latest `supplier_batch`. Test 422, then null, then `B-2412` at the same version without closing either dialog: entries stay and save is on again.
- Disposition: **accepted**.

### FE1-03 (medium) [S2-F1] A closed lot row comes back editable after a sure refusal; the uncertain view can show another batch

- Path: `components/incoming-batch-dialog.tsx:37-41,86-90,169-181`.
- Evidence: send lot A, lose the answer, "Periksa Data" without closing. If A is now closed, the reset effect is skipped because an attempt exists. After "Kirim Ulang" is refused with `QC_STATE_INVALID`, the attempt ends but row A stays (`index >= 0`), so `changedLines` sends A again with lot B and the server refuses the whole request. On reopen, `openLots` drops A from the attempt view, so for a sent `B2` and a stored `B3` the screen shows only `B3` while "Kirim Ulang" sends `B2`.
- Fix: separate the attempt view from the editable rows. Show the sent values while the outcome is uncertain. After a sure refusal, match the rows again by slug and `isLotBatchOpen`. Test both paths with different stored values and one other open lot.
- Disposition: **accepted**.

### FE1-04 (medium) [S2-F2] The 409 reload can drop typed values; a transient read failure closes the dialog

- Path: `components/incoming-batch-dialog.tsx:82-90,143-145,155,195`; `incoming-detail.tsx:375-376,413-420`; `use.incoming-decision-recovery.ts:88-96`.
- Evidence: "Muat Ulang" after 409 clears the Alert and enables the resync at once; during a slow GET the fields and Simpan stay on and new typing is lost at `form.reset`. When the GET fails, `batch.pending` is already false and the dialog closes with all entries. `incoming-batch-dialog.test.tsx:254-265` only counts reload calls.
- Fix: keep the dialog through the 409 recovery and a transient read failure. Disable the fields while the read runs; reset only after it succeeds. Keep the terminal 403/404 handling. Test a slow, a failed, and a successful GET.
- Disposition: **accepted**.

### FE1-05 (medium) [S2-F3] No focus on the first field or on the first error

- Path: `components/incoming-batch-dialog.tsx:93-113,132-135,152-153`.
- Evidence: `applyQCIssues` and `showQCApiError` call `setError` without `shouldFocus`; validation runs inside the success callback of `handleSubmit`. A 101-character or duplicate error can sit far above Simpan. The controlled dialog has no trigger focus return (FU05, DS-O04, `final-decision/ui.md:98`, `lot-inspection/ui.md:359-360`).
- Fix: focus the first field on open and the first invalid field after a local or server refusal; on close use the `focusOpenerOrTitle` pattern. Test `document.activeElement`, also when the opener is gone.
- Disposition: **accepted**.

### FE1-06 (medium) [S2-F4] Internal whitespace of a batch collapses in the display

- Path: `components/incoming-count-history.tsx:68-70`; `incoming-lot-quantities.tsx:72`; `incoming-batch-dialog.tsx:180`.
- Evidence: I17 allows inner spaces. A change from `B  1` to `B 1` is valid, but HTML collapses spaces, so the history reads `B 1 → B 1`.
- Fix: render batch values with `whitespace-pre-wrap` (or `break-spaces`) and wrapping. Test two batches that differ only in inner spaces.
- Disposition: **accepted**.

### FE1-07 (medium) [S2-F5] The dialog form skips `zodResolver` and renames the DTO fields

- Path: `components/incoming-batch-dialog.tsx:29-46,74,96-112,176`.
- Evidence: `useForm` takes only `defaultValues`; the values rename `lot_slug`, `expected_supplier_batch`, `supplier_batch` to `slug`, `shown`, `batch`; a manual `safeParse` after `handleSubmit` needs two copies of the error path mapping (FF01, FF02, FF03, FQ01).
- Fix: derive the form schema from the shared schema with the DTO names (`.extend()` in a feature schema file); allow an empty value for a lot that never had a batch; use `zodResolver` and one position map for the changed rows. Test the conversion and a refusal at `lots.0.supplier_batch` when the first row is unchanged.
- Disposition: **accepted**.

### FE1-08 (medium) [S2-F6] The dialog scrolls its title and buttons; touch sizes on phones

- Path: `components/incoming-batch-dialog.tsx:133-135,176,191-196`.
- Evidence: `overflow-y-auto max-h-[90vh]` sits on `DialogContent`, so the title and the buttons scroll away with many lots. On phones `InputForm` is `h-9 text-sm` and `Button size="sm"` is `h-8`; the QC references ask for a full-screen dialog, a scrolling body, 44 px targets, and 16 px input text (DS-L07, FU10, `final-decision/ui.md:3,98`, `lot-inspection/ui.md:120,365`).
- Fix: use the `LotDialogFrame` layout (used by `incoming-final-dialog.tsx`, `count-lot-dialog.tsx`, `incoming-decision-dialog.tsx`): fixed header and footer, scrolling body, `max-sm:h-11 max-sm:text-base`; apply the touch size to "Lihat" and the opener.
- Disposition: **accepted**.

### FE1-09 (low) [S1-F3, S2-F7, S3-F3] The command key survives a sure refusal and a new dialog open

- Path: `use.incoming-supplier-batch.ts:22-29`; `components/incoming-batch-dialog.tsx:83,93,192`; `components/incoming-final-dialog.tsx:39-42,111-113,125-130`.
- Evidence: after a sure refusal (`QC_SUPPLIER_BATCH_DUPLICATE`, or the final dialog's 422), `acknowledge` adopts the key again (`hooks/use-command-outcome.ts:315-320`) and `use-command-key.ts:13-18` returns it on the next open with the same body. FS10 asks for a new key per dialog open. No double effect: the refused request committed nothing.
- Fix: when a new dialog session starts (batch dialog open or "Buang"; final dialog open) and no attempt is active or uncertain, call `command.discard()`. Keep the key while the outcome is uncertain. Test a new UUID after a sure refusal and reopen, and the same UUID after "Tutup" on an uncertain outcome.
- Disposition: **accepted** (cheap; fixed with this batch).

### FE1-10 (medium) [S2-F9] `incoming-detail.tsx` grew past the advisory limit

- Path: `components/incoming-detail.tsx:1` (417 → 434 lines; F003 counts 435).
- Fix: move the batch wiring of N12 (button, notice, dialog, attempt) into its own component so the file does not grow. The attempt owner stays on `ScopedIncomingDetail`.
- Disposition: **accepted in part**: the net growth of this change must be zero (move the new wiring out). A split of the older receive panel is outside this change (Coding guidelines 6); recorded as an accepted risk below.

### FE1-11 (low) [S1-F4] The replay test never returns a replay

- Path: `apps/web/src/test/qc/incoming/use.incoming-supplier-batch.test.tsx:82-98` (mocks at lines 25 and 38 return `wireIncoming` with `replayed: false`, `qc.fixtures.ts:47`).
- Fix: return the detail with `replayed: true` on the second send; check the answer, the end of the attempt, and one success toast.
- Disposition: **accepted**.

### FE1-12 (low) [S1-F5] The REJECT_LOT fixture sends a sampling plan key

- Path: `apps/web/src/test/qc/incoming/use.incoming-decide.test.tsx:297-305`. A real HOLD follow-up sends no plan key (`incoming-decision-forms.ts:277-285`); the server would refuse it with `SAMPLING_PLAN_CHANGED` (`incoming-decision-rules.shared.ts:88-90`).
- Fix: drop `sampling_plan_key` from the fixture; assert both calls send the same follow-up item without plan key, totals, or defect lines.
- Disposition: **accepted**.

### FE1-13 (low) [S2-F10, S3-F4] Inline prop types and a callback without the `on` prefix

- Path: `components/incoming-batch-dialog.tsx:54,63-71,213-221`; `components/supplier-batch-alert.tsx:8` (FT06).
- Fix: named prop types per component; rename `reload` to `onReload`.
- Disposition: **accepted**.

### FE1-14 (medium) [S2-F8] The batch controls do not use `<Can>`

- Path: `components/incoming-detail.tsx:89-92,179,261-263,315`.
- Disposition: **rejected**. The opener, the dialog, and "Kirim Ulang" are hidden by `receiveAllowed` (`incoming-detail.tsx:89`: `qc:incoming:receive` + category read + receive), the same computed gate as the "Terima Fisik" button (`incoming-detail.tsx:256`). The FS01 anti-pattern is a read-only user who sees a button that always answers 403 (`frontend-dev-flow/references/anti-patterns.md:40`); that user sees no batch control here. The reviewer found no bypass. The backend `requirePerm` and the service category check stay the authority (T10).

## Accepted risks

- `incoming-detail.tsx` was already above the F003 advisory limit before this change (417 lines). A split of the older receive panel waits for its own refactor.

## Candidate lessons

- A client marker keyed on an entity version breaks when a related write raises no version (FE1-02). Guard: key a refusal marker on the read that was refused, and test a recovery at the same version.
