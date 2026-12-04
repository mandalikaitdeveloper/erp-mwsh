# CODE review fe r2 (delta) — item stock S7c1

Reviewed commit: 09f1f235d (delta 5e07f016c..09f1f235d -- apps/web, 21 files)
Reviewer: Claude Code, model opus (claude-opus-5-5), effort medium; Orca workers, 3 slices (each source with its tests), detached worktree item-stock-s7c-v2-review-fe; git status clean after
Author: Codex CLI gpt-6.1-terra
Verdict: APPROVED (all 3 slices; every accepted r1 finding fixed; 0 high, 0 medium; 6 low)

## Dispositions

- R2-S1-F1 low → ACCEPTED: toast only for a draft save that wrote; submit hooks own the submit toast.
- R2-S1-F2 low → ACCEPTED: on a failed version fetch keep normal labels and offer "Muat Ulang" that retries the fetch.
- R2-S1-F3 low → ACCEPTED: call stockInsufficientMessage(detail.available_qty) directly.
- R2-S2-F1 low → ACCEPTED: after the fresh fetch, close the dialog with the server message when the transfer is no longer reducible; reset lines from fresh items.
- R2-S3-F1 low → ACCEPTED: stock-columns meta.label "Reject".
- R2-S3-F2 low → ACCEPTED: tab HOLD label "Hold".

Lows are fixed on this branch before the T22 hand-off (user preference: no deferred follow-ups); the whole-branch CODE review covers that delta.

## Reply slice 1

Verdict: APPROVED
Summary: Every accepted round 1 finding of this slice is fixed in the delta, and each fix has a test. The delta adds no high or medium defect. Three low findings remain: duplicate success toasts, a stuck "Menyimpan..." state when the version reload fails, and a roundabout helper call.

Fixed check:
- S1-F1: fixed. use.transfer.ts:235, :245, :276 add [ITEM_STOCK_QUERY_ROOT] and [ITEM_STOCK_TAB_QUERY_ROOT] to onCommit of create, edit, and reduction. use.transfer.ts:215-218 invalidates both roots in useTransferAction when data.stock_domain is ITEM. Tests: use.transfer.test.tsx:524-542 (cancel, send, receive, approveReceipt, confirmReturn, approveLoss), plus the create, edit, and reduction commit-key tests at :566, :611, :631.
- S1-F2: fixed. transfer-form.tsx:161 sets the "Perubahan transfer disimpan" notification in finishSave. Test: transfer-form-screen.test.tsx "announces a confirmed save" (diff :420-426).
- S1-F3: fixed. The refresh-failure tests seed a cached detail with a rejecting queryFn (test :600-603, :662-665). A cached detail refetches to "success" (test :631-647). When the detail is not cached, edit and reduction refresh the lists (use.transfer.ts:246-248, :277-279). Test: "does not fail refresh when detail is absent".
- S1-F4: fixed. The create, edit, and reduction suites assert the exact onCommit keys. The offline-wait identity case is at test :579-591 (networkMode, identity change, zero service calls).
- S2-F1: fixed. availableFor adds the saved line's reserved_qty when entity and source match (transfer-form.tsx, availableFor after savedOptions). The option description and "Tersedia: n" both use it. The test now expects "Tersedia: 3" for an item absent from the options, and "Tersedia: 8" with no warning for option 5 + own reservation 3.
- S2-F2 (form part): fixed. MutationOutcomeNotice (Alert variant warning) sits at the top of the form body, above the fieldset. It has the DS-M07 title, the DS-M07 body, and "Periksa Data" → activeOutcome.checkData(). The old plain Alert is removed. Create and edit navigate after a commit, as the disposition says. Test: "locks the form and offers resend..." clicks "Periksa Data".
- S2-F3 (form part): fixed. showSaveError (transfer-form.tsx:118-130) handles STALE_VERSION and STOCK_TRANSFER_STATE_INVALID. It invalidates the detail, fetches the fresh version, clears the saved fingerprint, and blocks submit until the fresh version arrives (busy :198). Test: "reloads the version after a stale edit..." expects expected_version 3, then 4.
- S2-F4 (form part): fixed. New tests cover: resend → submitCreated → navigate, with exact create, resend, and submitCreated calls; a resend STOCK_INSUFFICIENT mapped to the quantity field; and an unlisted resend rejection that keeps the lock.
- S2-F5: fixed. finishSave keeps createdTransfer in edit mode too (transfer-form.tsx:159). An unchanged retry skips the PUT. Test: "retries an unchanged edit with the saved version" (edit called 1 time, submit called 2 times with version 4).
- S2-F7: fixed. useActionTransferSubmit passes inlineNothingReserved=true (use.transfer.ts:252), and onError returns before the toast for 409 STOCK_TRANSFER_NOTHING_RESERVED (:226). Test: "does not toast when nothing is reserved".
- S2-F8 (form part): fixed. An unlisted ApiClientError on resend goes to resendError, which the notice shows in place of the body text. The uncertain lock stays. Test at diff :344-357.
- S3-F1 rest: fixed. The ITEM test asserts the "Dipesan" header and cell value "4". The new LEGACY case rejects 6 ("Jumlah tidak boleh melebihi 5") and accepts 5 with exact prepare calls.
- S3-F2: fixed. transfer-prepare.tsx renders the "Dipesan" header and cell only when stock_domain is ITEM (diff :177, :186).
- S5-F3 (form part): fixed. transfer-form.tsx:140 uses stockInsufficientMessage and stockInsufficientAvailable from item-stock/stock/stock-insufficient.ts. See R2-S1-F3 for the call shape.

Findings:
- id: R2-S1-F1
  severity: low
  rule: DS-M01 (one message per situation)
  path: apps/web/src/features/warehouse/transfer/components/transfer-form.tsx:161
  evidence: finishSave always sets "Perubahan transfer disimpan" before the submit step. On "Simpan dan Ajukan", the submit hook then sets its own toast: use.transfer.ts:123 ("Perubahan transfer disimpan", edit path) or :192 ("Transfer diajukan", create path). notification.tsx toasts on every atom change, so the user gets two toasts. The S2-F5 unchanged-retry path also calls finishSave again. It shows "Perubahan transfer disimpan" although no save ran on that click.
  fix: Set the notification only for request "draft", and only when a write actually ran (not on the fingerprint shortcut). Let the submit hooks own the toast for "submit".
- id: R2-S1-F2
  severity: low
  rule: DS-W02 (an ellipsis marks wait text only), FS12 (a usable state after a confirmed failure)
  path: apps/web/src/features/warehouse/transfer/components/transfer-form.tsx:127, :198, :272
  evidence: When the fresh-version fetch fails, versionValid stays false and nothing resets it. busy stays true for the life of the form. "Simpan Draf" shows "Menyimpan..." permanently, although no request runs, and "Simpan dan Ajukan" stays disabled. The root message asks for a page reload, so the user is not stuck without a way out.
  fix: On fetch failure, keep the buttons disabled but show their normal labels. Or offer "Muat Ulang" (as in the DS-M07 refresh-failed notice) that retries the fetch and resets versionValid.
- id: R2-S1-F3
  severity: low
  rule: Coding guideline 4 (readable code)
  path: apps/web/src/features/warehouse/transfer/components/transfer-form.tsx:140
  evidence: `stockInsufficientMessage(stockInsufficientAvailable({ body: { details: [detail] } }, 0))` builds a fake error object only to read detail.available_qty again. The loop already checked that value as a number.
  fix: Call `stockInsufficientMessage(detail.available_qty)`.

Coverage: I read s1.diff in full. At 09f1f235d I also read transfer-form.tsx lines 28-275 (the whole ItemTransferForm), components/ui/mutation-outcome-notice.tsx, item-stock/stock/stock-insufficient.ts, the setup of transfer-form.test.tsx (state and afterEach reset), the TransferForm call sites (new.tsx, transfer-edit-page.tsx), the checkData and refreshQueryKeys use in hooks/use-command-outcome.ts, and lib/query-refresh.ts. I checked the round 1 dispositions for S1, S2, S3, and S5. Rules checked: FS10 (double submit: busy now includes the version reload, and implicit submit is blocked by the disabled default button), FS12, FQ07, FQ08, DS-M01, DS-M07 (title, body, "Periksa Data", position above the fieldset, button type="button" so it does not submit the form), DS-W02, Coding guidelines 3-5, and testing-policy (each fix has a test). I found no local wire schema and no new N+1.
Limitations: I ran no tests or gates, as the task required. I did not check that the new tests pass. One example: the "shows an unlisted resend rejection" test uses a field change to trigger the rerender to "uncertain". The backend is not on this branch, so I could not confirm that STOCK_INSUFFICIENT available_qty and item-options for an edit exclude the draft's own reservation. The availableFor fix assumes that, per BR50 and api.md [Likely]. The dialog and detail parts of S2-F2, S2-F3, S2-F4, and S2-F8, plus S2-F6 and S2-F9, belong to other slices. I did not review them here. Removing the transfer → form.reset effect looks safe, because the edit page renders the form only after the detail loads [Likely].
## Reply slice 2

Verdict: APPROVED
Summary: All seven accepted round-1 items of this slice are fixed in the delta: the dialog uses MutationOutcomeNotice with the DS-M07 title, text and "Periksa Data", the detail shows the refresh-failed notice with "Muat Ulang", STALE_VERSION and STOCK_TRANSFER_STATE_INVALID reload the version, and the missing UI tests are added. The delta adds one low finding and no high or medium finding.

Fixed check:
- S2-F2 (dialog and detail parts): fixed — transfer-reduce-dialog.tsx:61 (warning notice at the top of the form body, DS-M07 title and text, "Periksa Data" → action.checkData()); transfer-detail.tsx:163 ("Transfer tersimpan. Data terbaru gagal dimuat." + "Muat Ulang", set through onRefreshResult, which use-command-outcome.ts:135-137 calls from the options ref, so it still reaches the mounted detail after the dialog closes). The `!transfer` guard (transfer-detail.tsx:110) keeps the page visible when a refetch fails over cached data. Test: transfer-detail.test.tsx "shows a reload notice after reduction refresh fails".
- S2-F3 (dialog part): fixed — transfer-reduce-dialog.tsx:40-49 invalidates warehouseTransferKeys.detail(slug), fetches the detail, sets expected_version, and keeps "Simpan" disabled until the fresh version is in (line 67). Called from the submit and resend catch blocks. Test: "reloads the version after a stale reduction" (second call has expected_version 2).
- S2-F4 (dialog part): fixed — transfer-reduce-dialog.test.tsx adds firstSendFailure and postReplayRejection mapping + acknowledge (it.each), "Isi minimal satu Dipesan baru yang lebih kecil" with zero submit calls, the close confirmation "Tutup tanpa memastikan status?" with zero onOpenChange calls, and resend success (toast "Reservasi dikurangi", close [[false]], resend [[]]).
- S2-F6: fixed — transfer-detail.tsx:176 adds `items?.some((item) => (item.reserved_qty ?? 0) > item.prepared_qty)`; test "offers reduction only when a reservation exceeds prepared quantity".
- S2-F8 (dialog part): fixed — transfer-reduce-dialog.tsx:57 (resend catch) puts an unlisted ApiClientError message into the notice (resendError, line 61); fields stay disabled. Test: 429 "Terlalu banyak permintaan".
- S2-F9: fixed — the duplicate below-prepared loop is gone from the submit handler (superRefine only); step={entityType === "FG" ? 1 : 0.01} at transfer-reduce-dialog.tsx:62; detail passes entityType (transfer-detail.tsx:188). Test "uses whole units for FG reservations".
- S3-F3: fixed — transfer-list-table.tsx:16 and transfer-detail.tsx:168 wrap in `inline-flex items-center gap-2` and give the pill `border-border bg-muted text-muted-foreground` (tokens; StatusPill merges className through cn).

Findings:
- id: R2-S2-F1
  severity: low
  rule: DS-B (no action that can only fail), FS12 (confirmed failure unlocks to a usable state)
  path: apps/web/src/features/warehouse/transfer/components/transfer-reduce-dialog.tsx:46
  evidence: refreshVersion runs the same way for STOCK_TRANSFER_STATE_INVALID as for STALE_VERSION. After the fetch it sets the new version and re-enables "Simpan". If the transfer moved to a state that forbids a reduction (for example IN_TRANSIT after Send) or no line has reserved_qty > prepared_qty any more, the dialog stays open with an active "Simpan" that can only fail again. The fetchQuery also updates the detail cache, so the "Kurangi reservasi" button behind the dialog disappears while the dialog stays open. The form lines are not reset (initialized ref) while `items` changes, and superRefine matches lines by index.
  fix: After the fresh fetch, check fresh.status against the reducible set and fresh.items for some reserved_qty > prepared_qty. If not reducible, keep "Simpan" disabled or close the dialog with the server message. Otherwise reset the lines from the fresh items, or match lines by line_id in superRefine.

Coverage: Read the full s2.diff (5e07f016c..09f1f235d) and the round-1 Dispositions plus S2-F2..F9 and S3-F3 text. Checked at 09f1f235d: transfer-reduce-dialog.tsx, transfer-detail.tsx (changed lines and props), transfer-list-table.tsx:16, both test files in the delta, components/ui/mutation-outcome-notice.tsx, StatusPill, use.transfer.ts useActionReduceTransferReservation (onRefreshResult, postReplayCodes, refreshQueryKeys), hooks/use-command-outcome.ts afterCommit (lines 110-160). Rules: FS10, FS12, FQ08, DS-M07 (title, body text, "Periksa Data", "Kirim Ulang", close question, refresh-failed "<Objek> tersimpan…" + "Muat Ulang", no error toast for the refresh), DS-B, DS-G02, DS-W03, Coding guideline 3 (reuse of MutationOutcomeNotice), color tokens only.
Limitations: No tests or gates run (task rule). The S2-F2/F3/F4/F8 form parts (transfer-form.tsx) are in another slice and not checked here. The backend S7c1 is not on this branch, so the server order of STALE_VERSION versus STOCK_TRANSFER_STATE_INVALID and the real ITEM line shape are verify-after-merge. The STALE test depends on the mocked fetch resolving before the second click; it does with immediate mocks, but I did not run it.
## Reply slice 3

Verdict: APPROVED
Summary: All eight accepted round-1 findings of this slice are fixed in the delta 5e07f016c..09f1f235d. The delta adds no high or medium defect; two low casing leftovers of S4-F4 remain.

Fixed check:
- S4-F1: fixed — stock-columns.tsx:105-107 and tab-columns.tsx:114-116 set meta.label "Good Saldo", "Good Dipesan", "Good Tersedia" (the tab override of qtyColumn meta loses nothing: qtyColumn meta holds only label, tab-columns.tsx:37).
- S4-F2: fixed — tab-columns.tsx:115-116 render Dipesan and Tersedia with the qtyColumn classes "text-right font-mono tabular-nums text-sm font-medium" and mute at value <= 0 (same as tab-columns.tsx:53-57).
- S4-F3: fixed — tab-section.test.tsx:261-270 asserts "Kurang 2" with text-destructive and "–" for absent good_reserved_qty and good_available_qty (td index 3-4 matches the existing test at :257).
- S4-F4: fixed (headers), with a low leftover — stock-columns.tsx:113 header "Reject", tab-columns.tsx:123-124 "Reject", "Total"; see R2-S3-F1 and R2-S3-F2.
- S5-F1: fixed — stock-adjust-panel.tsx:263 and reject-form.tsx:33 render "Tersedia: {formatQuantity(available)}" with tabular-nums; stock-adjust-panel.test.tsx:672-680 asserts RM 1.5 → "Tersedia: 1,5".
- S5-F2: fixed — stock-adjust-panel.test.tsx:271 server message is "Stok kurang"; the expected text stays "Melebihi stok tersedia (Tersedia: 2)", so the fallback path is proven.
- S5-F3: fixed — stock/stock-insufficient.ts:3-11 holds the parse and the message; used at stock-adjust-panel.tsx:112, reject-panel.tsx:71, transfer-form.tsx:140; unit test stock-insufficient.test.ts. The transfer import of an item-stock helper is allowed by FA03 and stays acyclic.
- S5-F5: fixed — reject-form.tsx:31-34 and stock-adjust-panel.tsx:254-264 wrap InputForm and the hint in "grid gap-1.5".

Findings:
- id: R2-S3-F1
  severity: low
  rule: DS-G02 / FU04 (column labels), S4-F4 follow-through
  path: apps/web/src/features/warehouse/item-stock/stock/components/stock-columns.tsx:112
  evidence: The header changed to "Reject" (line 113) but meta.label stays "REJECT". column-settings lists leaf columns by meta.label, so the "Kolom" menu shows "Good Saldo", "Good Dipesan", "Good Tersedia", "REJECT", "Total" in two casings. The tab sets label "Reject" (tab-columns.tsx:123).
  fix: Set meta.label to "Reject" at stock-columns.tsx:112.
- id: R2-S3-F2
  severity: low
  rule: DS wording consistency (ui.md:541 "Reject, Hold (when shown), Total"), S4-F4
  path: apps/web/src/features/warehouse/item-stock/tab/components/tab-columns.tsx:120
  evidence: In the tab that this branch gave the "Good" group, the HOLD column keeps label "HOLD" while its siblings are now "Good", "Reject", "Total". When showHold is true, one header row still mixes casings.
  fix: Use label "Hold" for hold_qty, and update any test that queries the "HOLD" header.

Coverage: Diff /tmp/item-stock-s7c-v2/review/fe-r2/s3.diff in full; context at 09f1f235d for tab-columns.tsx (qtyColumn, :34-127), stock-columns.tsx (:95-135), tab-section.test.tsx (:235-270), stock-adjust-panel.tsx imports (formatQuantity still used, :18, :263), reject-panel.tsx (removed formatQuantity import is unused now), and every caller of stockInsufficient* (incl. transfer-form.tsx:27, :140). Round-1 review and dispositions; ui.md S7c1 delta rows 541, 544, 642, 652. Rules: FA03/FS1 (helper import across features), FU04, DS-G02, DS-T02, DS-N01-N04 (no native controls added), Coding guideline 3 (DRY), testing-policy (tests prove behavior, not only the implementation); FS10, FS12, FQ08, DS-M07 not touched by this delta (outcome code unchanged in these files).
Limitations: No tests or gates run, by instruction. The backend details shape of STOCK_INSUFFICIENT is verify after merge. No browser check of the grid gap-1.5 group or the header row. transfer-form.tsx:140 (synthetic { body: { details: [detail] } } wrapper) is outside this slice; I saw no defect there at high severity.