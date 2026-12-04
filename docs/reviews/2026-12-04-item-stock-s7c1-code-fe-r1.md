# CODE review fe r1 — item stock S7c1

Reviewed commit: 5e07f016c (feature/item-stock-s7c-v2-fe; diff 9688d6b34..5e07f016c -- apps/web)
Reviewer: Claude Code, model opus (claude-opus-5-5), effort medium; Orca workers, 5 slices in parallel, detached worktree item-stock-s7c-v2-review-fe
Author: Codex CLI gpt-6.1-terra
Verdict: REVISE (7 medium accepted, 0 high)

## Dispositions

## S3 (ctx_681c0e3d1c02): REVISE (1 medium, 3 low)
- S3-F1 medium → REJECTED as medium: the cap has a test, apps/web/src/test/warehouse/transfer/components/transfer-form.test.tsx:34 ("caps item preparation at Dipesan", expects "Melebihi jumlah dipesan (4)" and no prepare call). That test file sat in slice 2, so slice 3 did not see it (slicing defect: tests must travel with their source; candidate lesson). Remainder accepted as LOW: add a LEGACY case and a "Dipesan" column value assertion.
- S3-F2 low → ACCEPTED: show the "Dipesan" header and cell only for ITEM (AC100 LEGACY unchanged).
- S3-F3 low → ACCEPTED: gap between number and pill; muted token class; same in transfer-detail.tsx.
- S3-F4 low → ACCEPTED as risk, verify after merge (O7 whole-branch review checks that ITEM lines carry reserved_qty).
## S4 (ctx_d28ccfd5d9b6): APPROVED (4 low)
- S4-F1 low → ACCEPTED: meta.label "Good Saldo", "Good Dipesan", "Good Tersedia" (Kolom menu).
- S4-F2 low → ACCEPTED: same cell classes as qtyColumn for Dipesan and Tersedia in the tab.
- S4-F3 low → ACCEPTED: tab cases for "Kurang 2" (text-destructive) and "–" when the fields are absent.
- S4-F4 low → ACCEPTED: the new group header follows ui.md; align the sibling headers "Reject", "Total" in the Daftar and the tab only where this branch added the group.
## S5 (ctx_f2b80b965178): REVISE (1 medium, 4 low)
- S5-F1 medium → ACCEPTED: formatQuantity + tabular-nums for "Tersedia: n" in stock-adjust-panel.tsx and reject-form.tsx; UI test RM 1.5 → "Tersedia: 1,5".
- S5-F2 low → ACCEPTED: AC6 server message "Stok kurang", expected text unchanged.
- S5-F3 low → ACCEPTED: one helper for STOCK_INSUFFICIENT available qty + message, used in stock-adjust-panel.tsx, reject-panel.tsx, transfer-form.tsx (three uses; Coding guideline 3). Shared schema for details: ARC question after the be merge (O7).
- S5-F4 low → ACCEPTED for T23 records (ui.md rows 204, 428, 429, 454, 463 point to S7c1 Messages); not a fe fix.
- S5-F5 low → ACCEPTED: group InputForm and the hint (grid gap-1.5) in both panels.
## S1 (ctx_0d6ad92bbbe8): REVISE (2 medium, 2 low)
- S1-F1 medium → ACCEPTED (real bug): create, edit, reduction onCommit and useTransferAction for ITEM documents (cancel, send, receive, return, loss) also invalidate [ITEM_STOCK_QUERY_ROOT] and [ITEM_STOCK_TAB_QUERY_ROOT] (same constants use.reject.ts uses); hook tests assert it.
- S1-F2 medium → ACCEPTED (regression): success toast "Perubahan transfer disimpan" after a confirmed create or edit; UI test.
- S1-F3 low → ACCEPTED: seed a failing detail query; add a success case with a cached detail; refresh lists only when the detail is not cached.
- S1-F4 low → ACCEPTED: assert onCommit invalidation keys; add the offline-wait identity case.
## S2 (ctx_2adca6efcaac): REVISE (4 medium, 5 low)
- S2-F1 medium → ACCEPTED: in edit mode with the same entity and source, Tersedia per line = option good_available_qty + the saved line reserved_qty (item absent from options → own reservation only); fix the test that asserts "Tersedia: 0"; add the absent-item case. T9 server edit releases the own reservation first (transfer.item-draft.service.test.ts:27 chain 6 → 8 → 11 refused at GOOD 10).
- S2-F2 medium → ACCEPTED: reuse MutationOutcomeNotice (DS-M07 title, text, "Periksa Data"; refresh-failed "Muat Ulang") at the top of the form body and the dialog body; detail shows the reduction refresh-failed notice.
- S2-F3 medium → ACCEPTED: on STALE_VERSION or STOCK_TRANSFER_STATE_INVALID invalidate the detail, take the fresh version; UI test 409 then retry with the new version.
- S2-F4 medium → ACCEPTED: UI tests for resend → save/submit/navigate, resend STOCK_INSUFFICIENT to the qty field, dialog first-send failure and post-replay rejection mapping, "Isi minimal satu...", close confirmation while uncertain, resend success toast and close.
- S2-F5 low → ACCEPTED: keep the last saved transfer and fingerprint in edit mode; unchanged retry submits with the saved version.
- S2-F6 low → ACCEPTED: show "Kurangi reservasi" only when some line has reserved_qty > prepared_qty.
- S2-F7 low → ACCEPTED: detail submit inlineErrors=true (no toast next to the Alert for NOTHING_RESERVED).
- S2-F8 low → ACCEPTED: show an unlisted resend rejection message in the notice, keep the lock.
- S2-F9 low → ACCEPTED: one below-prepared check (superRefine); step 1 for FG in the dialog.
## Round result
Verdict REVISE: 7 medium accepted (S1-F1, S1-F2, S2-F1..F4, S5-F1), S3-F1 rejected as medium (remainder low). Fix batches to the fe owner (terra): A hooks, B item-stock screens + shared STOCK_INSUFFICIENT helper, C transfer screens.
Candidate lesson: a CODE review slice must hold each source file together with its tests (S3-F1 missed transfer-form.test.tsx:34 in slice 2).

## Reply slice 1

Verdict: REVISE
Summary: Service and hook wiring match the S7c1 contract (item_id lines, source_warehouse_slug/take, PUT with expected_version, reservation-reductions POST) and the FS12 outcome layer is adopted correctly for create, edit, and reduction. Two medium gaps remain: no write hook refreshes the item stock reads that a reservation change alters, and create/edit lost their success toast.

Findings:
- id: S1-F1
  severity: medium
  rule: BR50, BR51, BR54, BR55 (AC101, AC108, AC110); FS12 refresh targets
  path: apps/web/src/features/warehouse/transfer/use.transfer.ts:151
  evidence: onCommit of create (151), edit (164), and reduction (217) invalidates only warehouseTransferKeys.all and warehouseMyTasksKeys.all. A draft create or edit reserves GOOD stock and a reduction releases it (BR50, BR54), so Dipesan and Tersedia of item stock change. The item stock roots "warehouse.item-stock" and "warehouse.item-stock.tab" (stock.queries.ts:7, tab.queries.ts:6) are never touched; the default staleTime is 15 min (lib/query.ts:15). The same gap exists in useTransferAction (124-130): with postsStock it invalidates only the legacy ["inventory.rm.stock"] etc. keys, so Cancel (releases, BR52), Send, Receive, Confirm Return, and Approve Loss of an ITEM transfer leave the item stock cache stale. Scenario: open /warehouse/item-stock/rm (Tersedia 10), create a draft of 6, go back within 15 min: the Daftar still shows Dipesan 0, Tersedia 10.
  fix: In onCommit of the three outcome hooks, mark [ITEM_STOCK_QUERY_ROOT] and [ITEM_STOCK_TAB_QUERY_ROOT] stale (invalidate with refetchType "none" or type "all", via the item-stock queries exports, FA03 allows it). In useTransferAction, invalidate the item stock roots when data.stock_domain is ITEM (cancel needs it too, not only postsStock actions). Add a hook test that asserts these invalidations.
- id: S1-F2
  severity: medium
  rule: DS-M01; transfer ui.md "Other actions show a toast"
  path: apps/web/src/features/warehouse/transfer/use.transfer.ts:143
  evidence: The old create/edit hooks ran useTransferAction.onSuccess → setNotification({ title: "Transfer Stok", message: "Perubahan transfer disimpan" }). The new useFormTransferCreate/useFormTransferEdit have no notification, and transfer-form.tsx (finishSave) sets none either (grep: no notificationAtom in transfer-form.tsx). A saved draft now navigates to the detail without any success message. The reduction dialog shows its own toast, so only create/edit regressed.
  fix: Show the toast after a confirmed save, either in finishSave of transfer-form.tsx or in an onCommit-side callback, and cover it in the form UI test.
- id: S1-F3
  severity: low
  rule: FQ08, FQ07 (tests that only confirm the implementation)
  path: apps/web/src/test/warehouse/transfer/use.transfer.test.tsx:335
  evidence: "keeps a confirmed success when refresh fails" for reduction (335) and edit (440) never seed a failing query. They reach "refresh-failed" only because warehouseTransferKeys.detail("trf-a") is missing from the cache and refetchQueryTargetsFresh treats a missing target as not fresh (query-refresh.ts:47). The failing-refresh path is not exercised. Side effect in production: on the create path the form calls edit.submit for the just-created slug (transfer-form.tsx:157) whose detail is not cached, so every such confirmed edit ends in "refresh-failed".
  fix: Seed the detail query with a rejecting queryFn as the create test does (387-390), and add one case with a cached detail that refetches successfully → status "success". Consider refreshing lists (or nothing) when the detail is not cached.
- id: S1-F4
  severity: low
  rule: FQ08, FQ07
  path: apps/web/src/test/warehouse/transfer/use.transfer.test.tsx:276
  evidence: create and edit were removed from "calls every exported mutation service and invalidates transfer queries", and the new outcome suites assert no invalidation of warehouseTransferKeys.all or warehouseMyTasksKeys.all on commit. FQ08 also lists "a send that waited offline" for the identity-change path; the suites test only an identity change after an uncertain answer.
  fix: Spy on invalidateQueries in one success case per hook and assert the onCommit keys; add the offline-wait identity case (networkMode online, change identity before the queued send, expect zero service calls).

Coverage: Read in full at 5e07f016c: transfer.service.ts, use.transfer.ts, the three test files (via the slice diff and in-file context), hooks/use-command-outcome.ts, lib/query-refresh.ts; consumer context in transfer-form.tsx (save/resend/acknowledge) and transfer-reduce-dialog.tsx (slot hand-off); reference use.stock.ts useFormItemStockAdjust. Rules: FA02, FA03, FT02 (all DTOs from @erp/shared, no local mirror), FT05, FS10, FS12, FQ01, FQ03, FQ07, FQ08, FD06 (no per-row calls), DS-M01; docs item-stock README BR49–BR56/AC99–AC111, transfer api.md S7c1 delta, plan T16–T21, ARC lines (a)(b)(g). Integrity scenarios: idempotency (key reuse on lost answer and on confirmed first-send rejection, per-open key via slot) OK; double submit (inFlight ref + slot.claim) OK; N+1 none.
Limitations: Backend S7c1 is not on this branch, so I could not verify that each listed postReplayCodes entry is raised only after the server replay check (e.g. STALE_VERSION and STOCK_TRANSFER_STATE_INVALID cannot occur on create; STOCK_TRANSFER_DOMAIN_INVALID ordering is unknown). No tests or gates run, per the task. The author-flagged STOCK_INSUFFICIENT parsing DRY and client-side SUBMIT filtering are outside this slice; no severity disagreement.
## Reply slice 2

Verdict: REVISE
Summary: The LEGACY gate (f), the nothing-reserved gate (h), the Dipesan column, the reduction history and the uncertain lock are present. Four medium findings stay open. (1) The edit form shows Tersedia without the draft's own reservation, and a test locks that in. (2) The FS12 adoption misses parts of DS-M07 and does not reuse MutationOutcomeNotice. (3) A STALE_VERSION on edit or reduction is a dead end. (4) The UI suite does not test the resend hand-off of FQ08.

Findings:
- id: S2-F1
  severity: medium
  rule: BR50, ui.md S7c1 "Step Barang" ("Tersedia: n"; the client warns above Tersedia); FQ test-confirms-implementation
  path: apps/web/src/features/warehouse/transfer/components/transfer-form.tsx:91-94, :221, :231
  evidence: savedOptions hard-codes "good_available_qty: 0". In api.md, item-options returns only rows with good_available_qty > 0, and Tersedia already subtracts this draft's reservation (BR50: the draft reserves at create). Scenario (AC101): GOOD 10, draft T1 reserves 8, Tersedia 2. Open "Ubah": the line qty 8 shows "Tersedia: 2" and the red "Jumlah melebihi stok tersedia." The server allows 8, and up to 10. If T1 reserved all 10, the item is missing from the options, so the line shows "Tersedia: 0" plus the warning. test/warehouse/transfer/components/transfer-form-screen.test.tsx:368 asserts `"Tersedia: 0"` for a saved line, so the test locks in the defect.
  fix: In edit mode, when entity and source match the transfer, add the saved line's reserved_qty for that item to good_available_qty. Use that value for the description, "Tersedia: n", and the warning. Change the test to expect option Tersedia + own reservation, and add a case where the item is absent from the options.

- id: S2-F2
  severity: medium
  rule: DS-M07, FS12, Coding guideline 3 (reuse; components/ui/mutation-outcome-notice.tsx)
  path: apps/web/src/features/warehouse/transfer/components/transfer-form.tsx:246; apps/web/src/features/warehouse/transfer/components/transfer-reduce-dialog.tsx:48, :39
  evidence: DS-M07 requires a warning Alert at the top of the body, with the title "Status penyimpanan belum pasti", the body text, and "Periksa Data". It also requires "<Objek> tersimpan. Data terbaru gagal dimuat." with "Muat Ulang" when the refresh after a commit fails. The form shows a plain `<Alert>` below the fieldset, with no title and no "Periksa Data" (`checkData` is never used). The dialog uses `<p role="alert">` at the bottom. Neither screen handles status "refresh-failed": the dialog closes on success and unmounts, and the detail shows no notice. The repo has `MutationOutcomeNotice` (used by recipe-sheet and po-detail-page), and these screens do not reuse it. T21 says create, edit, and reduction adopt FS12, so these items are in scope.
  fix: Use MutationOutcomeNotice (variant warning) at the top of the form body and of the dialog body. Give it the DS-M07 title and text, plus "Periksa Data" → action.checkData(). After a reduction commit, show the refresh-failed notice with "Muat Ulang" on the detail page (the reduction slot already lives there). For create and edit, follow the navigate path that the reference screens use.

- id: S2-F3
  severity: medium
  rule: FS12 (confirmed failure must unlock to a usable state), BR54 / api.md 409 STALE_VERSION
  path: apps/web/src/features/warehouse/transfer/components/transfer-reduce-dialog.tsx:31-32; apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx:185; apps/web/src/features/warehouse/transfer/components/transfer-form.tsx:157
  evidence: refreshQueryKeys runs only on commit, and lib/query.ts:7 sets `refetchOnWindowFocus: false`. Scenario: the dialog is open and another user prepares the transfer, so the version goes up. "Simpan" returns 409 STALE_VERSION, and the root message shows. "Simpan" again sends the same `expected_version` (the `initialized` ref blocks the reset) and gets 409 again. Close and reopen read `version={transfer.version}` from the detail query, which never refetched, and get 409 again. Only a page reload helps. The edit form has the same loop: `expected_version: transfer?.version` comes from a prop that does not refetch after a confirmed STALE_VERSION.
  fix: When the first send or the resend fails with STALE_VERSION or STOCK_TRANSFER_STATE_INVALID, invalidate warehouseTransferKeys.detail(slug). Reset expected_version from the fresh version, or close the dialog with the message. Add a UI test: 409 STALE_VERSION, then the retry sends the new version.

- id: S2-F4
  severity: medium
  rule: FQ08 (the UI suite proves the hand-off), testing-policy (changed files need tests)
  path: apps/web/src/test/warehouse/transfer/components/transfer-form-screen.test.tsx:112-125; apps/web/src/test/warehouse/transfer/components/transfer-reduce-dialog.test.tsx:9
  evidence: The form tests render "Kirim Ulang" but never click it. No test covers resend → finishSave → submit/submitCreated → navigate. No test covers a resend rejection with STOCK_INSUFFICIENT mapped to the qty field (transfer-form.tsx:169). In the dialog tests, firstSendFailure and postReplayRejection are always null, so the mapping and acknowledge effect at transfer-reduce-dialog.tsx:32 is untested. Also untested: "Isi minimal satu Dipesan baru yang lebih kecil" (:37), the close confirmation "Tutup tanpa memastikan status?" while uncertain (:43), and resend success, which should show the toast and close.
  fix: Add UI tests for each path above, with a mocked outcome hook. Assert the exact submit, resend, and acknowledge calls.

- id: S2-F5
  severity: low
  rule: FS10 / integrity (extra write on retry)
  path: apps/web/src/features/warehouse/transfer/components/transfer-form.tsx:152-158
  evidence: The unchanged-fingerprint shortcut applies only to create (`!transfer && createdTransfer?.fingerprint === fingerprint`). In edit mode, PUT can succeed and the following submit can fail. A second "Simpan dan Ajukan" then sends another PUT with the same body, which is a new write and a reservation re-size. If the detail refetch has not returned yet, `transfer.version` is stale and the user gets STALE_VERSION.
  fix: Keep the last saved transfer and fingerprint in edit mode too. On an unchanged retry, call submit directly with the saved version.

- id: S2-F6
  severity: low
  rule: DS-B (no action that can only fail), BR54
  path: apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx:173
  evidence: "Kurangi reservasi" shows whenever the status is before Send, including when no line has reserved_qty > prepared_qty. Example: the noReservation draft of AC109, where the Alert already says nothing is reserved. In that case the dialog can only return "Isi minimal satu Dipesan baru yang lebih kecil".
  fix: Add `transfer.items?.some((i) => (i.reserved_qty ?? 0) > i.prepared_qty)` to the condition.

- id: S2-F7
  severity: low
  rule: DS-M (one message channel per situation)
  path: apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx:100, :148, :177
  evidence: `useActionTransferSubmit(slug)` has inlineErrors=false, so its onError (use.transfer.ts:137) shows the global error toast for 409 STOCK_TRANSFER_NOTHING_RESERVED. The detail also shows the Alert "Tidak ada barang yang dipesan…", so the user sees two messages for one situation.
  fix: Pass inlineErrors=true for the detail submit, or skip the toast for this code.

- id: S2-F8
  severity: low
  rule: FS12 (show the resend outcome)
  path: apps/web/src/features/warehouse/transfer/components/transfer-form.tsx:168-170; apps/web/src/features/warehouse/transfer/components/transfer-reduce-dialog.tsx:42
  evidence: The catch blocks ignore a resend rejection with an unlisted ApiClientError, for example 422 VALIDATION_ERROR or 429. The hook keeps the state uncertain with canResend true, so the user sees no reason and can keep pressing "Kirim Ulang".
  fix: Show error.message as root.server, or in the notice, for an unlisted rejection, and keep the uncertain lock.

- id: S2-F9
  severity: low
  rule: Coding guideline 5 (simplicity) / FF
  path: apps/web/src/features/warehouse/transfer/components/transfer-reduce-dialog.tsx:30, :35, :45
  evidence: The below-prepared check exists twice: in superRefine (:30) and again in the submit handler (:35). The "Dipesan baru" input uses `step="0.01"` for every entity, but the create form uses step 1 for FG.
  fix: Keep one check, in superRefine. Pass the entity type and use step 1 for FG.

Coverage: I read all 8 files in full at 5e07f016c, and their diff against 9688d6b34. I also read use.transfer.ts (create, edit, and reduction hooks), hooks/use-command-outcome.ts, components/ui/mutation-outcome-notice.tsx, and lib/query.ts. I checked item-stock README BR49–BR56 and AC99–AC111, ui.md "S7c1 delta" (decisions, Elements, Messages, States, Permission matrix), and transfer api.md "S7c1: item transfer delta". I checked plan rows T16–T21 and ARC lines (a)–(h): (a) PUT with expected_version is OK. (b) take 50 is in range. (f) the LEGACY Alert and the hidden "Ubah" are OK. (h) the hidden SUBMIT and the Alert are OK. The permission is transferWrite plus source scope. Rules checked: FS10, FS12, FQ07, FQ08, FD06, FT05, DS-M07, DS-B, DS-W01, and testing-policy. Integrity: double submit is blocked by inFlight, the slot, and `busy`. The idempotency key is kept while uncertain, and the reduction slot lives in the detail, so a reopen restores it. I found no N+1: one item-options query, and the Riwayat lookup runs in memory. I found no local wire schema copy: the dialog uses RequestStockTransferReservationReductionBaseSchema from @erp/shared. I found no XSS sink.
Limitations: I ran no tests or gates, as the task required. The backend is not on this branch, so I could not confirm that STOCK_INSUFFICIENT details[].available_qty for an edit includes the draft's own reservation, or that item-options excludes it. F1 follows api.md and BR50 [Likely]. The known DRY item in stock-adjust-panel and reject-panel is outside this slice, and I do not disagree with its severity. I did not review the client-side SUBMIT filter separately; it matches decision (h).
## Reply slice 3

Verdict: REVISE
Summary: The slice is small and mostly correct: the LEGACY badge, the SKU fallback in print and prepare, the RESERVATION_REDUCED label, and the prepare cap at Dipesan for ITEM documents. One medium finding stays open: the prepare cap at Dipesan (BR52, AC105; plan T18 Verification "prepare input capped at Dipesan") has no test. The other findings are low.

Findings:
- id: S3-F1
  severity: medium
  rule: plan T18 Verification; docs/conventions/testing-policy.md (bug fix and behavior change test-first); FT02
  path: apps/web/src/features/warehouse/transfer/components/transfer-prepare.tsx:46
  evidence: `if (source && transfer?.stock_domain === "ITEM" && line.prepared_qty > (source.reserved_qty ?? 0)) ctx.addIssue({ ... message: `Melebihi jumlah dipesan (${source.reserved_qty ?? 0})` })`. No test renders TransferPrepare: a grep for "TransferPrepare" or "Melebihi jumlah dipesan" in apps/web/src/test finds no component test (only use.transfer.test.tsx calls the hook). The 15 changed test files of 9688d6b34..5e07f016c do not include a prepare test. Plan T18 Verification lists "prepare input capped at Dipesan" as a fails-first case, and the ui.md S7c1 Messages row "Prepared above Dipesan → field error 'Melebihi jumlah dipesan ({n})'" is unverified. The new "Dipesan" column (line 95) and the new non-ApiClientError fallback text (line 67) are also untested.
  fix: Add a UI test for TransferPrepare with an ITEM transfer (requested 8, reserved_qty 5): enter 6, submit, expect the field error "Melebihi jumlah dipesan (5)" and no mutate call; enter 5, expect the mutate body. Add one LEGACY case that still caps at requested_qty, and one assertion for the "Dipesan" column value.

- id: S3-F2
  severity: low
  rule: README AC100 (LEGACY documents show unchanged); BR49
  path: apps/web/src/features/warehouse/transfer/components/transfer-prepare.tsx:86
  evidence: The header adds `<TableHead className="text-right">Dipesan</TableHead>` for every document, and line 95 renders `formatQuantity(item.reserved_qty ?? 0)`. Scenario: a LEGACY RM transfer in PACKING_LIST opens Siapkan Barang; reserved_qty is absent, so every line shows "Dipesan 0" while the input still accepts up to requested_qty. The user sees a reservation of 0 that does not exist for old stock and does not limit the input.
  fix: Render the "Dipesan" header and cell only when `transfer.stock_domain === "ITEM"` (or show "–" for LEGACY).

- id: S3-F3
  severity: low
  rule: DS-G02 / ui.md S7c1 "Transfer list" (muted badge next to the number)
  path: apps/web/src/features/warehouse/transfer/components/transfer-list-table.tsx:16
  evidence: `<><Link ...>{row.original.document_number}</Link>{row.original.stock_domain === "LEGACY" && <StatusPill>Stok lama</StatusPill>}</>`. The fragment has no gap or margin, so the pill touches the document number ("TRF-0001STOK LAMA"). StatusPill gets no class, so it has only the default `border` and no muted token color; ui.md asks for a "muted badge". The same bare pill is in transfer-detail.tsx:165 (other slice).
  fix: Wrap the cell in `<span className="inline-flex items-center gap-2">` and pass a muted token class, for example `className="border-border bg-muted text-muted-foreground"` (tokens from styles.css). Apply the same class in transfer-detail.tsx.

- id: S3-F4
  severity: low
  rule: FS (client trust) / AB27 defense in depth
  path: apps/web/src/features/warehouse/transfer/components/transfer-prepare.tsx:46
  evidence: `source.reserved_qty ?? 0` and line 96 `max={... item.reserved_qty ?? 0 ...}`. The contract lock keeps `reserved_qty` optional on the line (transfer.schema.ts:214). Scenario: an ITEM detail response omits `reserved_qty` (for example a BE projection bug); every line then rejects any prepared quantity above 0 with "Melebihi jumlah dipesan (0)", and the page cannot be used, with no hint of the cause. The server stays the authority (BR52), so this is a UX failure mode, not a security gap.
  fix: Accept as is after the BE merge confirms that ITEM lines always carry reserved_qty, or add a test with a full ITEM detail fixture once the BE contract is merged (verify after merge).

Coverage: Read in full at 5e07f016c: transfer-prepare.tsx, transfer-list-table.tsx (columns part), transfer-print.ts (row mapping), transfer.labels.ts (event labels), the diff s3.diff, and the new tests in transfer-list.test.tsx and transfer-print.test.ts. Checked against ui.md S7c1 delta (Transfer list, Prepare page, Elements Prepare page, Messages "Prepared above Dipesan"), README BR49, BR52, BR54, AC100, AC105, AB27, plan T18 and T21 rows, and transfer.schema.ts (stock_domain, sku, reserved_qty optional in the lock; no local wire mirror found). Rules: F-rules on imports (ApiClientError from @/lib/api, schema from @erp/shared, form-only `.extend()` in the component pre-existing), DS-N01–N04 (no native controls), tokens (no raw colors added), FS10/FS12: prepare and request-send keep the existing useTransferAction key lifecycle (use.transfer.ts:189,193), which per the T21 disposition stays backlog B5; double submit is blocked by `disabled={prepare.isPending || requestSend.isPending}` (line 103). N+1: `transfer.items.find` per row is an in-memory O(n²) over at most 100 lines, no extra request; no FD06/FQ07 issue. Print: the SKU text goes through the existing escaping path of renderTransferPrintHtml (no new raw HTML). The new print test parses through ResponseStockTransferPrintDataSchema, so it checks the contract shape, not only the implementation.
Limitations: I did not run tests or gates (task rule). The backend of S7c1 is not on this branch, so the real shape of reserved_qty and sku on ITEM lines is verify-after-merge. I did not review transfer-detail.tsx in depth (other slice); S3-F3 notes it only for consistency. I did not repeat the known DRY item (STOCK_INSUFFICIENT parsing) or the client-side SUBMIT filter; they are outside this slice.
## Reply slice 4

Verdict: APPROVED
Summary: The slice adds the "Good" column group (Saldo, Dipesan, Tersedia, red "Kurang n") to the Daftar and the Detail Gudang tab, a dash for a null Ringkasan Tersedia, and Kurang in the Daftar report columns. It matches ui.md S7c1 (Item stock Daftar and Detail Gudang rows), BR55, AC110, and ARC decision (c), and it uses the @erp/shared types and report keys with no local copy. Only low findings remain.

Findings:
- id: S4-F1
  severity: low
  rule: DS-G02 (column labels) / FU04
  path: apps/web/src/features/warehouse/item-stock/stock/components/stock-columns.tsx:105
  evidence: The leaf labels are meta { label: "Saldo" }, "Dipesan", "Tersedia" (same in tab-columns.tsx:114-116). column-settings.tsx:56-61 lists leaf columns by meta.label only, so the "Kolom" menu shows a bare "Saldo" next to "REJECT" and "Total", with no "Good" context. A user can read "Saldo" as the total balance. ui.md names them "Good: Saldo", "Good: Dipesan", "Good: Tersedia".
  fix: Set meta.label to "Good Saldo", "Good Dipesan", "Good Tersedia" and keep the short header text under the group header.
- id: S4-F2
  severity: low
  rule: DS-T02 / FU04 (visual consistency)
  path: apps/web/src/features/warehouse/item-stock/tab/components/tab-columns.tsx:115
  evidence: In the tab, "Saldo" uses qtyColumn ("text-right font-mono tabular-nums text-sm font-medium", muted at value <= 0), but "Dipesan" and "Tersedia" render a bare string with only "text-right tabular-nums". Three cells of one group render in two fonts and weights, and a 0 Dipesan is not muted while a 0 Saldo is.
  fix: Render Dipesan and Tersedia with the same cell classes as qtyColumn (a non-sortable variant of the helper), or record the difference as intended.
- id: S4-F3
  severity: low
  rule: testing-policy (risk-based UI test), FT
  path: apps/web/src/test/warehouse/item-stock/tab/tab-section.test.tsx:252
  evidence: The tab test covers only shortage 0. The red "Kurang n" line in the tab (tab-columns.tsx:116) and the "–" for an absent good_reserved_qty / good_available_qty have no test. ui.md says the tab has "the same column group" as the Daftar, where Kurang is tested. s7c-columns.test.tsx only asserts column ids, which confirms the implementation shape and not behavior.
  fix: Add one tab case with good_shortage_qty 2 that expects "Kurang 2" with text-destructive, and one case without the three fields that expects "–".
- id: S4-F4
  severity: low
  rule: DS wording consistency
  path: apps/web/src/features/warehouse/item-stock/stock/components/stock-columns.tsx:103
  evidence: The new group header is "Good" while its sibling headers stay upper case: "REJECT" (line 113), and in the tab "NAMA", "HOLD", "REJECT", "TOTAL" (tab-columns.tsx:101-124). ui.md wireframe uses "Good", "Reject", "Total". One header row now mixes two casings.
  fix: Align the sibling headers to the ui.md wording ("Reject", "Total") in a follow-up on this branch, or note it as an accepted difference.

Integrity scenarios: idempotency (FS10, FS12) and double submit do not apply; the slice changes only read-only columns and the report column list, and the report buttons keep the existing isPending guard. N+1 (FD06, FQ07): no per-row query; all values come from the one list response. Security: no new permission path; the report stays under <Can perm=READ_KEY[type]> and the backend read key; Tersedia and Kurang are display values from the server, never sent as authority. The report flatMap adds "good_shortage_qty" only when "good_available_qty" is visible; both keys exist in ITEM_STOCK_REPORT_COLUMN_KEYS (stock.schema.ts:29), so the shared schema accepts them. visibleColumnIds comes from the last header group (data.tsx:326), whose placeholder headers carry the leaf column, so the group id "good" never reaches the report body; the report-buttons test confirms the order.
Known items flagged by the author (DRY of STOCK_INSUFFICIENT parsing, client filter of SUBMIT): not in this slice's files; no disagreement on severity.

Coverage: stock-columns.tsx, stock-report-buttons.tsx, tab-columns.tsx (full at 5e07f016c); the four test files in the diff; stock-report.ts, stock-daftar.tsx (visibleColumnIds), data.tsx:326, data-table-grid.tsx (grouped headers, getCellClassName), column-settings.tsx; packages/shared stock.schema.ts and tab.schema.ts (optional good_* fields, nullable available_qty, report keys). Docs: item-stock ui.md S7c1 delta (design decisions, Elements, permission matrix, messages), README BR51, BR55, AC110, api.md S7c1 rows, data.md Dipesan/Tersedia/Kurang, plan T16–T21. Rules: FA02/FA03 (no local wire schema), FU04, DS-G02, DS-G03, DS-T02, DS-N01–N04 (no native controls added), testing-policy, frontend-code-review and frontend-security-review checklists.
Limitations: I ran no tests or gates, by instruction. The backend of S7c1 is not on this branch, so the real reply shape of good_* fields and the CSV labels "Good Dipesan", "Good Tersedia", "Good Kurang" are verify after merge. I did not check the visual result in a browser (header group alignment, Kurang line layout).
## Reply slice 5

Verdict: REVISE
Summary: The STOCK_INSUFFICIENT mapping to the quantity field and the "Tersedia: n" hint follow ui.md S7c1 (rows 543, 544, 680) and ARC decision (g). One medium finding: the hint prints the raw number without formatQuantity, so RM decimals and large values do not use the id-ID format that the error text, the Daftar column, and the transfer form use. The other findings are low.

Findings:
- id: S5-F1
  severity: medium
  rule: FU04, DS-T02 (number format), consistency with ui.md S7c1 "Tersedia: n"
  path: apps/web/src/features/warehouse/item-stock/stock/components/stock-adjust-panel.tsx:264; apps/web/src/features/warehouse/item-stock/reject/components/reject-form.tsx:31
  evidence: `<p className="text-sm text-muted-foreground">Tersedia: {available}</p>` prints the raw JS number. The same panel's error uses `formatQuantity(quantity ?? 0)` (stock-adjust-panel.tsx:114), the Daftar column uses `fmt(...)` (stock-columns.tsx:107), and the transfer form uses `Tersedia: <span className="tabular-nums">{formatQuantity(availableQty)}</span>` (transfer-form.tsx:232). Scenario: RM item with good_available_qty 1.5 at the chosen location, mode OUT. The hint shows "Tersedia: 1.5"; an id-ID reader reads "." as a thousands separator. A refusal then shows "Tersedia: 1,5" for the same value. With 1250 the hint shows "1250" and the error "1.250".
  fix: Render `formatQuantity(available)` with `tabular-nums` in both places (same markup as transfer-form.tsx:232). Add one UI test with an RM decimal value (for example 1.5 → "Tersedia: 1,5").

- id: S5-F2
  severity: low
  rule: FT (tests that only confirm the implementation), testing-policy
  path: apps/web/src/test/warehouse/item-stock/stock/stock-adjust-panel.test.tsx:270-272
  evidence: AC6 sets the server message to the expected text: `const message = "Melebihi stok tersedia (Tersedia: 2)"; hooks.adjust.mockRejectedValueOnce(new ApiClientError(400, message, { code: "STOCK_INSUFFICIENT" }))`. An implementation that shows `error.message` as-is (the old code) also passes. The fallback to the row's `good_available_qty` when details are missing is therefore not proven for the adjust panel (the reject panel test at reject-panel.test.tsx:62-68 uses "Stok kurang" and does prove it).
  fix: Use a different server message (for example "Stok kurang") in AC6 and keep the expected text "Melebihi stok tersedia (Tersedia: 2)".

- id: S5-F3
  severity: low
  rule: Coding guideline 3 (DRY: a pattern that appears a second time moves into the shared place), FA (error parsing)
  path: apps/web/src/features/warehouse/item-stock/stock/components/stock-adjust-panel.tsx:111-114; apps/web/src/features/warehouse/item-stock/reject/components/reject-panel.tsx:70-74
  evidence: The same `typeof body === "object" && body !== null && "details" in body && Array.isArray(body.details) ? body.details : []` parse and the same message template appear twice here, and a third variant exists in transfer-form.tsx:117-120. The author flagged it; I agree with low, but note it is now three uses, not two. The details shape (`on_hand_qty`, `reserved_qty`, `available_qty`, item-stock api.md:426, 433) has no schema in @erp/shared, so each site guesses the shape.
  fix: Add one helper (for example `stockInsufficientAvailable(error): number | null` in the item-stock feature or `src/lib/`) and the message builder; use it in the three sites. Ask ARC whether the details shape gets a shared schema after the BE merge.

- id: S5-F4
  severity: low
  rule: module-documentation (docs and code agree)
  path: docs/modules/warehouse/item-stock/ui.md:204, 428, 429, 454, 463
  evidence: These rows still say STOCK_INSUFFICIENT shows "the server message ... The web shows it as it is" and "field \"Jumlah Reject\" with the server text". The code now shows "Melebihi stok tersedia (Tersedia: n)" per the S7c1 rows 673 and 680. A reader of the Adjust/Reject sections gets the old behavior.
  fix: Mark those rows "changed by S7c1" and point them to the S7c1 Messages row 680 (docs owner task, not this FE slice if the plan forbids doc edits).

- id: S5-F5
  severity: low
  rule: a11y (FU), DS form helper text
  path: apps/web/src/features/warehouse/item-stock/stock/components/stock-adjust-panel.tsx:264; apps/web/src/features/warehouse/item-stock/reject/components/reject-form.tsx:31
  evidence: The hint is a loose `<p>` sibling inside a `gap-5` column. It is not linked to the Qty input by aria-describedby, and it renders 20px below the field, after the field error, so it reads as a separate block. InputForm has no `description` prop to carry it.
  fix: Wrap InputForm and the hint in one `grid gap-1.5` group (as transfer-form.tsx does with `space-y-1`), or add a `description` slot to InputForm if a second use appears.

Integrity scenarios: Idempotency (FS10, FS12): the slice does not touch the key or the outcome layer; the reject and adjust panels still single-flight the save (useSingleFlight plus the isSaving/uncertain guards), and a STOCK_INSUFFICIENT refusal is acknowledged once per rejection key (reject-panel.tsx:86, stock-adjust-panel.tsx:130-134), so the key is released and a changed payload gets a new key. Double submit: unchanged, two fast clicks send one request. N+1 (FD06, FQ07): the hint reads `row.balances.find` from the loaded row; no extra request per location or per render. Client authority: Tersedia is display-only; the server decides, and the message prefers `details[0].available_qty` over the client value.

Coverage: Read in full at 5e07f016c: reject-form.tsx, reject-panel.tsx, stock-adjust-panel.tsx, and the diffs of reject-panel.test.tsx and stock-adjust-panel.test.tsx (with the AC5/AC6 block and fixtures). Checked against ui.md S7c1 delta (rows 537-544, 648-652, 673-687), item-stock README BR51, BR53, AC107, item-stock api.md:426-448, plan rows T16-T21, ARC decision (g), the @erp/shared ResponseItemStockItemSchema (balances[].good_available_qty optional), formatQuantity in apps/web/src/lib/utils/index.ts, and the transfer-form pattern. Rules: FU04, DS-T02, DS-N01 (no native controls added), FA error handling, FS10/FS12, FD06/FQ07, DRY, testing-policy.
Limitations: No tests or gates run (task forbids). The backend `details` shape is "verify after merge"; I checked only the doc contract. I did not read the full test files beyond the changed hunks and fixtures.