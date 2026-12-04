# CODE review fe r1 — item stock S7c2

Reviewed commit: 95196cc0e (feature/item-stock-s7c2-fe; diff 033a8bb17..95196cc0e -- apps/web)
Reviewer: Claude Code, model opus (claude-opus-5-5), effort medium; Orca workers, 5 slices in parallel, detached worktree item-stock-s7c2-review-fe (`git status` clean before and after)
Author: Codex CLI gpt-6.1-terra
Verdict: REVISE (12 medium; lows below). All slices: tests travel with their source.

## Dispositions (orchestrator, 2026-12-04)

| Finding | Sev | Disposition | Fix batch |
|---|---|---|---|
| S1-F1 three new hooks do not invalidate my-tasks | medium | accepted | A |
| S1-F2 post/approve, start, cancel do not invalidate item stock, tab, transfer, Warehouse detail keys | medium | accepted | A |
| S1-F3 returned-round save hook has no supplied slot; add item slot local | low | accepted (one page-owned slot per command) | A |
| S1-F4 hook tests miss LEGACY default sort, 4xx no-replay, exact execute args, queryFn args | low | accepted | A |
| S1-F5 corrections and itemOptions have no explicit staleTime | low | accepted | A |
| S2-F1 "Koreksi hitungan" in correction mode drops drafts with no warning | medium | accepted | B |
| S2-F2 detail tests miss ITEM negative cases and the returned-round reason payload | medium | accepted | B |
| S2-F3 client rewrites DECIDE can_act for the PJ | low | accepted: BE now returns can_act true (`08d8a7d20`); remove the override, test the contract | B |
| S2-F4 returned-round reason rule uses counted_qty, server uses initial_counted_qty | low | accepted | B |
| S2-F5 type column shows for a mixed Warehouse with FG-only lines | low | rejected: orchestrator answer of T18 (ledger row build T18), no opname-wide field in the contract; recorded as a known deviation in `ui.md` by T24 | – |
| S2-F6 wording "Cari kode atau nama", "Tipe" | low | accepted: ITEM uses "Cari SKU atau nama" and "Jenis" (wireframe) | B |
| S2-F7 dead blocker dialog; correctionMode not reset when status leaves | low | accepted | B |
| S3-F1 add item attempt lost on close (slot in the dialog) | medium | accepted | A |
| S3-F2 correction attempt lost on cancel while uncertain | medium | accepted | A |
| S3-F3 RM two-decimal check uses float math (0,29 refused); FG falls into RM when no option is selected | medium | accepted | A |
| S3-F4 add item and correction mode tests are hollow | medium | accepted | A |
| S3-F5 two slots for one returned-round save command | low | accepted (covered by S1-F3 fix) | A |
| S3-F6 reason asked for every returned-round upload | low | rejected: orchestrator answer of T19 (a returned round follows "Selesai hitung", every line is counted, every change is a correction; ledger row build T19); recorded in `ui.md` by T24 | – |
| S3-F7 local add item form schema | low | accepted (.extend of the shared request) | A |
| S3-F8 empty text on error, no debounce, history qty alignment and loading | low | accepted | A |
| S4-F1 hand-built "Stok lama" badge | low | accepted | B |
| S4-F2 unused buildStockPeriodChoices | low | accepted | B |
| S4-F3 list test uses an impossible LEGACY + null period row | low | accepted | B |
| S4-F4 new reason texts untested, wording | low | accepted | B |
| S4-F5 null period in the Warehouse section untested | low | accepted | B |
| S5-F1 "Ubah" and "Ubah Persiapan" stay on a frozen source or held transfer | medium | accepted | C |
| S5-F2 "Setujui" receipt and "Konfirmasi Kembali" stay on a frozen side | medium | accepted | C |
| S5-F3 hidden-step test asserts raw codes that never render | low | accepted | C |
| S5-F4 no case that keeps an unblocked step visible | low | accepted | C |
| S5-F5 "Ditahan" pill written twice | low | accepted | C |
| S5-F6 reject and reversal 409 tests inject the outcome | low | accepted (hook-level test) | C |

## Raw replies


### S1 (ctx_f0598007289d)

Verdict: REVISE
Summary: The services, query factories, and the FS12 outcome hooks use @erp/shared types and the outcome layer correctly, and the item table keeps 100 per page with staleTime 0/30 s. Two cache-invalidation gaps leave stale screens after ITEM writes (my-tasks badge after status recalculation; item stock and transfer hold after ITEM post), and the tests miss negative and LEGACY cases.

Findings:
- id: F1
  severity: medium
  rule: FQ03 (invalidation after mutation), BR17/N10 (my-tasks count), A30 parity with saveCounts
  path: apps/web/src/features/warehouse/stock-opname/use.stock-opname.ts:587
  evidence: useActionAddStockOpnameItem, useActionCorrectStockOpnameCounts and useActionSaveReturnedStockOpnameCounts (lines 587, 602, 619) do only `client.invalidateQueries({ queryKey: [STOCK_OPNAME_KEY], type: "all" })`. api.md S7c2 says add item and corrections return `status` and recalculate it (COUNTED or WAITING_APPROVAL). The my-tasks count is status-based (apps/api/.../stock-opname.shared.ts:378 opnameMyTasksWhere over OPNAME_STEPS). The legacy saveCounts and every other opname mutation invalidate `warehouseMyTasksKeys.all` (lines 181-182, 252-253). Scenario: PJ corrects a COUNTED opname into WAITING_APPROVAL; the approver/PJ menu badge and "Perlu Tindakan Saya" tab stay stale. my-tasks.invalidation.test.tsx has no case for the three new hooks.
  fix: In the three onCommit callbacks also invalidate `warehouseMyTasksKeys.all` (type "all"); add the three hooks to my-tasks.invalidation.test.tsx.
- id: F2
  severity: medium
  rule: FQ03 (cross-feature cache freshness), BR8, BR57, BR61
  path: apps/web/src/features/warehouse/stock-opname/use.stock-opname.ts:255
  evidence: invalidateAfterPost invalidates only ["warehouse-stock"], ["inventory.fg.stock"], ["inventory.rm.stock"] (lines 255-262). An ITEM post/approve writes the item ledger (api.md S7c2: "posts through the opname-only item ledger entry point") and can create a transfer shortage hold (BR61), but the item stock roots `ITEM_STOCK_QUERY_ROOT` ("warehouse.item-stock", item-stock/stock/stock.queries.ts:7), `ITEM_STOCK_TAB_QUERY_ROOT` (tab.queries.ts:6) and `warehouseTransferKeys.all` are not invalidated. The transfer hooks already do this (transfer/use.transfer.ts:127-128, 159). Likewise start (freeze) and cancel (unfreeze) only call invalidateOpname, so the cached Warehouse detail `active_opname` Alert and transfer frozen steps (ui.md S7c2 Detail Gudang, Transfer detail) can stay stale within staleTime. Scenario: post an ITEM opname, open Stok Item of that Warehouse from the cache: old GOOD qty and no "Ditahan" badge until refetch.
  fix: In invalidateAfterPost add [ITEM_STOCK_QUERY_ROOT], [ITEM_STOCK_TAB_QUERY_ROOT], warehouseTransferKeys.all; for start and cancel add warehouseTransferKeys.all and the warehouse detail key. Extend the invalidation test with these keys.
- id: F3
  severity: low
  rule: FS12 (page-owned attempt slot), FS10
  path: apps/web/src/features/warehouse/stock-opname/use.stock-opname.ts:609
  evidence: useActionSaveReturnedStockOpnameCounts takes no `suppliedSlot`, unlike the two other FS12 hooks, and it is mounted twice with separate local slots: components/detail/index.tsx:61 and components/detail/upload-dialog.tsx:43. useActionAddStockOpnameItem is called without a slot inside add-item-dialog.tsx:27. An "uncertain" attempt lives only while that component is mounted; closing the dialog drops the key, and the next try sends a new key, so the "retry with the same key" guarantee of api.md (FS12) holds only while the dialog stays open. Server guards (409 ITEM_EXISTS, 422 no-change) limit the damage, so low.
  fix: Accept a `suppliedSlot` in useActionSaveReturnedStockOpnameCounts and pass one page-level slot (detail/index.tsx) to the save bar, the upload dialog and the add-item dialog; or block close while status is "uncertain".
- id: F4
  severity: low
  rule: FT02 / FQ01 (negative cases, exact call lists), A30
  path: apps/web/src/test/warehouse/stock-opname/use.stock-opname.test.tsx:469
  evidence: The new block tests only the replay happy path. Missing: (a) LEGACY default sort stays "code" (only `useStockOpnameItemTableState("so-1", "ITEM")` is tested, line 498) and resetFilters uses the domain default; (b) a 409/422 ApiClientError does not resend and releases the key; (c) onCommit invalidation keys; (d) the slug and `isCurrent` argument of the execute call (only `calls[n][1]` is compared, so a wrong target slug would pass). stock-opname.queries.test.ts:32 checks the corrections key but never runs its queryFn, so the forced `take: 25` is not asserted on the service call (FQ01); itemOptions queryFn is also not called.
  fix: Add the LEGACY "code" default case, a 4xx no-replay case, exact `toHaveBeenCalledWith("so-1", {...}, expect.any(Function))` assertions, and queryFn calls for corrections and itemOptions with exact service arguments.
- id: F5
  severity: low
  rule: FQ02 (explicit staleTime per query factory)
  path: apps/web/src/features/warehouse/stock-opname/stock-opname.queries.ts:45
  evidence: `corrections` and `itemOptions` set no staleTime, while every other factory in the file sets 30_000. Both inherit the global default, so each mount of "Riwayat koreksi" and each keystroke-key of the item picker refetches; `itemOptions` also passes no `take` (server default 25) and has no `placeholderData` to keep the list while typing.
  fix: Set an explicit staleTime (e.g. 30_000 for corrections; a short value for itemOptions) and document it next to the ui.md loading-mode table.

Coverage: git diff 033a8bb17..95196cc0e for all 8 slice files; full read of use.stock-opname.ts and stock-opname.queries.ts; service diff and service/queries/hook tests incl. mocks; my-tasks.invalidation.test.tsx diff; use-command-outcome.ts (FS12 layer); callers in components/detail/{index,add-item-dialog,correction-bar,upload-dialog}.tsx (call sites only); stock-opname api.md S7c2 (endpoints, request/response, idempotency, errors); stock-opname ui.md list loading table (line 230); item-stock ui.md S7c2 delta (detail, correction mode, history, Tambah barang); plan T17-T22 rows and Execution Context (p), (q); backend opnameMyTasksWhere; transfer use.transfer.ts invalidation pattern.
Limitations: Did not run tests or gates (as instructed). Did not read the frontend-dev-flow rules.md catalog line by line, so rule IDs FQ02/FQ03 are cited by topic and may differ from the exact catalog numbering. Did not review UI components (other slices), useCommandKey/useCommandAttemptSlot internals, or apiFetch handling of `isCurrent: undefined` with `throwOnUnknownOutcome: true`.

### S2 (ctx_28bd2c16cf84)

Verdict: REVISE
Summary: The S7c2 detail rows are mostly met: SKU first, no month in the ITEM header, blind-round gating, the confirm texts match ui.md word for word, and LEGACY paths keep their old branches (A30). Two medium issues block approval: "Koreksi hitungan" can silently discard edits in correction mode, and the tests miss the negative permission cases of BR60. Five low items follow.

Findings:
- id: F1
  severity: medium
  rule: DS-O (ui.md S7c2 "Rules of the page" 3; correction mode "Batal and leave" row)
  path: apps/web/src/features/warehouse/stock-opname/components/detail/header.tsx:76 + components/detail/index.tsx:301
  evidence: The header shows "Koreksi hitungan" for COUNTED or WAITING_APPROVAL with no correctionMode check. Its handler is `onStartCorrection={() => { setDrafts({}); setCorrectionMode(true); }}`. Scenario: the PJ enters correction mode, changes 5 rows, then clicks "Koreksi hitungan" again. All 5 drafts disappear with no warning. The bar "Batal" asks for confirmation, but this path does not.
  fix: Hide or disable "Koreksi hitungan" while correctionMode is true (pass correctionMode to the header). Or ask the same "Buang perubahan?" confirmation when drafts exist. Add a UI test.
- id: F2
  severity: medium
  rule: FT (missing negative cases); plan T18 Verification
  path: apps/web/src/test/warehouse/stock-opname/detail.test.tsx:300-312
  evidence: The new ITEM tests cover only the positive path: the PJ with the approve key sees "Approve" and does not see "Kembalikan". No ITEM test checks these cases: (a) a non-PJ approver on an ITEM opname still sees "Kembalikan"; (b) the PJ without `warehouse:opname:approve` sees no "Approve"; (c) "Koreksi hitungan" is absent for a non-PJ, for a PJ without write, and in COUNTING; (d) an ITEM opname in round 1 COUNTING hides Saldo sistem, Selisih, %, Toleransi, and "Hanya di luar toleransi". The existing blind test at :368 uses the LEGACY BASE_OPNAME only. The returned-round test at :359 checks only that "Alasan koreksi" is absent. No detail test shows the reason bar when a counted row changes, or checks the `reason` in the submitted body.
  fix: Add the ITEM negative tests (a) to (d). Add a returned-round test: change a counted row, check that the "Alasan koreksi" bar shows and the toolbar "Simpan hitungan" is hidden, and check that the submit payload has `reason`.
- id: F3
  severity: low
  rule: FS (client trust; "each action shows by can_act only", header.tsx:237)
  path: apps/web/src/features/warehouse/stock-opname/components/detail/header.tsx:330-335
  evidence: `step.code === "DECIDE" && isPjActor && permissions.has(opnameApprove) && step.reason === "ACTOR_RULE" ? { ...step, can_act: true, reason: null }`. This rewrites the server decision on the client. The BE track already returns can_act true for the PJ of an ITEM opname. feature/item-stock-s7c2-be stock-opname.shared.ts:436 has `allowed: (s, actor) => s.stock_domain === "ITEM" || actor.id !== s.pj_account_id`. After the merge, this override is dead code. Before the merge, it contradicts the server. The test at detail.test.tsx:302 uses `nextStep("DECIDE", { canAct: false })` (ACTOR_RULE), so it tests the workaround and not the contract. The backend still authorizes, so this is not exploitable.
  fix: Remove the override and keep the `!isPjActor` check that hides "Kembalikan" only. Change the test to send DECIDE with can_act true for the ITEM PJ, as the BE track returns it.
- id: F4
  severity: low
  rule: BR59 / api.md S7c2 ("required when a changed line has initial_counted_qty")
  path: apps/web/src/features/warehouse/stock-opname/components/detail/index.tsx:131,95
  evidence: `previouslyCounted: row.counted_qty !== null` sets requiresCountReason. The server rule uses `initial_counted_qty`. A line that was added or first counted in the returned round has counted_qty set and initial_counted_qty null. The UI then asks for "Alasan koreksi" and hides the toolbar save, although the server does not need a reason.
  fix: Use `row.initial_counted_qty != null` for ITEM lines and keep the current rule for LEGACY.
- id: F5
  severity: low
  rule: ui.md S7c2 "Opname detail, item opname" (item type only when the opname has FG and RM items)
  path: apps/web/src/features/warehouse/stock-opname/components/detail/index.tsx:268-269
  evidence: `showEntityType = opname.warehouse.type.length > 1 || new Set(...loaded items...).size > 1`. A mixed FG+RM warehouse whose ITEM opname has only FG lines still shows "Tipe". The test at detail.test.tsx:315-321 has one FG item, and it asserts that "Tipe" shows. That test asserts the deviation.
  fix: Use the item types of the ITEM lines, or ask ARC for a header field when the loaded pages are partial. Keep the warehouse-type rule for LEGACY. Correct the test.
- id: F6
  severity: low
  rule: ui.md S7c2 wireframe wording (DS wording)
  path: apps/web/src/features/warehouse/stock-opname/components/detail/item-table.tsx:142-143; item-columns.tsx:162-163
  evidence: The ITEM search reads "Cari kode atau nama", but the wireframe has "Cari SKU atau nama". The type column header is "Tipe", but the wireframe column is "Jenis".
  fix: Use "Cari SKU atau nama" when isItem is true. Ask SA which header ("Jenis" or "Tipe") applies to ITEM, or align ui.md.
- id: F7
  severity: low
  rule: Coding guideline 6 (dead code from this change)
  path: apps/web/src/features/warehouse/stock-opname/components/detail/index.tsx:361,389 + dialogs.tsx:157-174
  evidence: This change replaced `blockerStatus={blocker.status}` with `blockerStatus="idle"` and added a ConfirmDialog in index.tsx. The blocker Dialog in dialogs.tsx can no longer open, and the props blockerStatus, onBlockerReset, and onBlockerProceed are now unused. Also, correctionMode is not reset when a refetch moves the status out of COUNTED or WAITING_APPROVAL. Example: another approver approves, the status becomes POSTED, and `canEditCount={... || correctionMode}` keeps the inputs editable.
  fix: Remove the dead blocker Dialog and its props. Reset correctionMode in an effect when the status leaves COUNTED or WAITING_APPROVAL.

Coverage: The diff 033a8bb17..95196cc0e and the full current text of index.tsx, header.tsx, item-columns.tsx, item-table.tsx, count-helpers.ts, dialogs.tsx, and the new tests in detail.test.tsx (nextStep helper, BR18 legacy test). Context only: correction-bar.tsx, useStockOpnameCorrections/queries. Checked against ui.md S7c2 delta (decisions, Elements item opname, header actions per status, correction mode, Rules of the page), stock-opname api.md S7c2 (routes, fields, idempotency), plan rows T17–T22, the backend DECIDE rule on this branch and on feature/item-stock-s7c2-be, and BR16 accuracy (diffItemCount is correct). Wire types all come from @erp/shared. No per-row API calls. The idempotency keys sit in the hooks (outside this slice).
Limitations: I did not run tests or gates. Plan Execution Context decision s and the ledger rows for T17–T22 with the orchestrator answers are not in the plan at 95196cc0e or on feature/item-stock-s7c2-fe. I could not check them. The hooks (useActionSaveReturnedStockOpnameCounts, the correction FS12 layer), add-item-dialog, upload-dialog, and correction-bar belong to other slices. I read them only where this slice calls them.

### S3 (ctx_5ab97d4bd92a)

Verdict: REVISE
Summary: The correction bar, history, and upload reason flow mostly meet ui.md S7c2, and the upload dialog keeps its uncertain attempt across close and reopen. Two write surfaces lose their idempotent attempt on close (add item, correction mode), the add-item RM validation rejects valid two-decimal counts through float error, and the add-item test cannot fail.

Findings:
- id: F1
  severity: medium
  rule: FS10, FS12, FQ08
  path: apps/web/src/features/warehouse/stock-opname/components/detail/index.tsx:360 (with add-item-dialog.tsx:27,34,51)
  evidence: "{addOpen && <AddItemDialog slug={slug} open={addOpen} onOpenChange={setAddOpen} />}". useActionAddStockOpnameItem(slug) gets no suppliedSlot, so the attempt slot is local React state in the dialog (hooks/use-command-attempt-slot.ts:104-108). Scenario: "Tambah" answer is lost -> uncertain -> "Batal" -> confirm "Tutup" -> onOpenChange(false) unmounts the dialog and drops key and payload; reopen gets a fresh key. FS10: "never renew the key on a reopen"; FS12: "The pending attempt lives in the component that stays mounted ... from the moment the send starts". Also "Batal" (line 51) is not disabled while action.isSaving and close() only guards `uncertain`, so a close during the first send ("saving") unmounts mid-flight and the outcome is never shown.
  fix: Create the slot in the detail page (useCommandAttemptSlot) and pass it as suppliedSlot, or keep AddItemDialog always mounted with open={addOpen}. Block close while isSaving. Add a UI test that renders the page with the real dialog: uncertain -> close -> reopen -> "Kirim Ulang" resends the same key (FQ08 hand-off).
- id: F2
  severity: medium
  rule: FS10, FS12
  path: apps/web/src/features/warehouse/stock-opname/components/detail/index.tsx:353 (with correction-bar.tsx:44,63-64)
  evidence: "{correctionMode && <CorrectionModeBar .../>}" and the hook uses its local slot. While uncertain, "Batal" opens "Tutup tanpa memastikan status?" and onConfirm={onCancel}, which clears drafts and sets correctionMode false, so the bar unmounts and the attempt key is lost. Re-entering "Koreksi hitungan" with the same values sends a new key; the server cannot replay it (N4 replays by (idempotency_key, line)), so a lost-answer correction can be written twice (two "Riwayat koreksi" rows, BR59 audit noise).
  fix: Own the correction slot in the page (pass suppliedSlot) and keep drafts and reason while uncertain, as the returned-round save bar does (index.tsx:356 skips the reset when countUncertain). Add a test for close and re-enter while uncertain.
- id: F3
  severity: medium
  rule: -
  path: apps/web/src/features/warehouse/stock-opname/components/detail/add-item-dialog.tsx:38
  evidence: "Math.round(qty * 100) !== qty * 100". In JS 0.29*100 = 28.999999999999996 and 1.15*100 = 114.99999999999999, so valid RM counts "0,29" or "1,15" get "Hitungan tidak valid" (AC34: RM two decimals). Also, when `selected` is undefined (the search changed and the chosen option left options.data), an FG item falls into the RM branch and decimals pass client-side.
  fix: Reuse the existing count validator (count-helpers / buildValidatedCountRows rule or the shared quantity schema) or check with a string regex /^\d+([.,]\d{1,2})?$/. Keep the selected item type in form state at select time. Add tests: RM 0,29 accepted, RM 1,234 rejected, FG 1,5 rejected.
- id: F4
  severity: medium
  rule: FQ08, testing-policy (negative cases)
  path: apps/web/src/test/warehouse/stock-opname/add-item-dialog.test.tsx:5-13
  evidence: The mock returns `data: []`, so `selected` is always undefined and "Sistem:" can never render; the blind-count assertion passes for any implementation. No test covers required "Pilih barang" / "Hitungan wajib diisi", the submit payload, a 409 STOCK_OPNAME_ITEM_EXISTS message staying in the dialog, the empty text, or the uncertain/"Kirim Ulang" path. correction.test.tsx tests only the presentational CorrectionBar; CorrectionModeBar (submit payload with shared reason, 422 row mapping, uncertain resend, cancel confirm) has no test.
  fix: Give the option mock an item with cutoff_good_qty null (blind) and one with a number (results shown); assert both. Add the negative and outcome cases above for AddItemDialog and CorrectionModeBar.
- id: F5
  severity: low
  rule: FS12
  path: apps/web/src/features/warehouse/stock-opname/components/detail/upload-dialog.tsx:43 (and index.tsx:61)
  evidence: The upload dialog and the page each call useActionSaveReturnedStockOpnameCounts(slug), so the same command has two slots. While the upload attempt is uncertain, the page save bar (index.tsx:355) stays editable and can send a returned-round save with another key, and the reverse. FS12: "while it exists, the other write forms that share that slot ... are read-only".
  fix: Create one slot in the page and pass it to both, or pass the page hook into the dialog; lock the other surface while either is uncertain.
- id: F6
  severity: low
  rule: ui.md S7c2 (Count CSV row, settled point 2)
  path: apps/web/src/features/warehouse/stock-opname/components/detail/upload-dialog.tsx:89,178
  evidence: In a returned round the reason is required for every preview ("returned && !reason.trim()"), but ui.md says "Terapkan" asks the reason "when the file changes a counted row". The preview contract (itemPreviewValidRow: line_id, sku, counted_qty) has no prior-count field, so the client cannot tell.
  fix: Either record this stricter behavior as an accepted deviation in ui.md, or ask ARC for a `previously_counted` flag in the preview row and show the field only then.
- id: F7
  severity: low
  rule: FF01
  path: apps/web/src/features/warehouse/stock-opname/components/detail/add-item-dialog.tsx:19
  evidence: "const schema = z.object({ item_id: ..., counted_qty: z.string()... })" is a standalone local schema, not an .extend() of the shared RequestAddStockOpnameItemSchema.
  fix: Build the form schema from the shared request schema (.extend counted_qty as string form field) with a typed converter.
- id: F8
  severity: low
  rule: DS states (ui.md States S7c2), DS-T02
  path: apps/web/src/features/warehouse/stock-opname/components/detail/add-item-dialog.tsx:48; correction-history.tsx:12
  evidence: "{!options.isLoading && !options.data?.length && <p>Semua barang aktif sudah ada di opname</p>}" also shows when the search matches nothing and when the options query fails (data undefined), so an error reads as "all items listed"; ui.md wants it as the combobox empty text. The search sets state per keystroke with no debounce (one request per key). In CorrectionHistory the qty cells have no text-right/tabular-nums (DS-T02), and no skeleton row shows while loading (ui.md States).
  fix: Use the combobox empty text, show an error Alert on options.isError, debounce search (useDebounce), right-align qty cells, and add a loading state.

Coverage: Ran git rev-parse (95196cc0e). Read whole: correction-bar.tsx, correction-history.tsx, add-item-dialog.tsx, upload-dialog.tsx, correction.test.tsx, add-item-dialog.test.tsx, upload-dialog.test.tsx. Read for context: index.tsx mount sites (353-395, 75-95, 117-131), dialogs.tsx upload mount, use.stock-opname.ts hooks 564-622, use-command-attempt-slot.ts/use-command-outcome.ts heads, stock-opname.queries.ts corrections, shared stock-opname.schema.ts (counts, corrections, preview, item options), ui.md S7c2 delta (decisions, elements, messages, states, permission matrix), plan rows T17-T22 and decision (p)/(q), rules FS10, FS12, FQ08, FT05, FF01, FF06.
Limitations: Did not run tests or gates (as instructed). Did not find the ledger rows with the orchestrator answers or decision (s) in the plan at this commit, so a recorded acceptance of F1/F2/F5 may exist elsewhere. Permission gating of the add/correction entry buttons lives in header.tsx/item-table.tsx (other slices) and was not checked. No browser visual check.

### S4 (ctx_1e8a5718eb4c)

Verdict: REVISE
Summary: The slice meets the ui.md S7c2 rows for the list (badge "Stok lama", dash for a null period) and the Plan dialog (no "Periode stok"; create and update bodies match the strict @erp/shared request schemas). No high or medium findings. Five low findings remain: one badge built outside the shared StatusPill, dead code left by the dialog change, and three test gaps (no ITEM negative case, no test for the new reason texts, no test for the null period in the Warehouse section).

Findings:
- id: F1
  severity: low
  rule: DESIGN.md "Status pill / badge" (rounded-full px-2 py-0.5; StatusPill, Badge); AGENTS.md Coding guideline 3 (reuse)
  path: apps/web/src/features/warehouse/stock-opname/components/list/columns.tsx:48
  evidence: `<span className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">Stok lama</span>` is a hand-built badge. The same badge in the same slice set uses the shared pill: transfer-list-table.tsx:16 `<StatusPill className="border-border bg-muted text-muted-foreground">Stok lama</StatusPill>`. The two lists now show "Stok lama" with different shapes (rounded-md versus rounded-full) and no border.
  fix: Render `<StatusPill className="border-border bg-muted text-muted-foreground">Stok lama</StatusPill>` from `@/components/ui/status-pill`, as the transfer list does.
- id: F2
  severity: low
  rule: AGENTS.md Coding guideline 6 (remove what your own change made unused)
  path: apps/web/src/features/warehouse/stock-opname/stock-opname.schema.ts:79-108
  evidence: The plan dialog was the only production caller of `buildStockPeriodChoices` and `StockPeriodChoice`. After this diff, `grep buildStockPeriodChoices apps/web/src` finds only apps/web/src/test/warehouse/stock-opname/stock-opname.service.test.ts:17,195. The helper now exists only for its own test.
  fix: Remove `StockPeriodChoice`, `buildStockPeriodChoices`, and their test case. Keep `formatYearMonthLabel`, which the list, the Warehouse section, and the LEGACY header still use.
- id: F3
  severity: low
  rule: testing-policy (negative cases; test the behavior, not one combined fixture)
  path: apps/web/src/test/warehouse/stock-opname/list.test.tsx:197-204
  evidence: The only new test builds one row with `stock_domain: "LEGACY"` and `stock_period: null`. That combination cannot come from the API (api.md S7c2 rule 2: only an ITEM opname has a null period; a LEGACY opname keeps its month). No case asserts that an ITEM row shows no "Stok lama", and no case asserts that a LEGACY row still shows its month label. A bug that shows the badge for every row, or a dash for LEGACY, passes this test.
  fix: Split into two realistic rows: an ITEM row (`stock_domain: "ITEM"`, `stock_period: null`) asserts `queryByText("Stok lama")` is null and the period cell is "–"; a LEGACY row (`stock_period: "2026-11"`) asserts "Stok lama" and "November 2026".
- id: F4
  severity: low
  rule: testing-policy (frontend logic test-first); DS-W (consistent wording)
  path: apps/web/src/features/warehouse/next-step.labels.ts:73-76
  evidence: The cases `WAREHOUSE_FROZEN` → "Gudang sedang stock opname" and `BOOKING_SHORTAGE` → "Stok kurang setelah stock opname" have no unit test (grep finds no test that calls `nextStepReasonText` with these reasons). Every sibling reason text ends with a period ("Gudang ${step.warehouse.name} di luar akses Anda."); the two new texts do not, and the frozen text omits the Warehouse name that `step.warehouse.name` provides. The reason enum is shared with the opname steps (next-step.schema.ts:33-35), and `NextStepCard` renders this text on the opname header (detail/header.tsx:329) and the Warehouse section (warehouse-opname-section.tsx:78), which do not filter these reasons as transfer-detail.tsx:145 does.
  fix: Add a logic test for both reasons. Align the wording with the siblings, for example `Gudang ${step.warehouse.name} sedang stock opname.` and "Stok kurang setelah stock opname.".
- id: F5
  severity: low
  rule: testing-policy (every changed behavior has a check)
  path: apps/web/src/features/warehouse/stock-opname/components/warehouse-opname-section.tsx:137
  evidence: The new branch `row.stock_period ? formatYearMonthLabel(row.stock_period) : "–"` has no test. warehouse-opname-section.test.tsx fixtures use only non-null periods (lines 82, 105). Without the guard, `formatYearMonthLabel(null)` returns null and the cell is empty instead of "–", so the guard is a real fix without a regression check.
  fix: Add one ITEM row with `stock_period: null` to the section test and assert the cell shows "–".

Coverage: git diff 033a8bb17..95196cc0e for all six files; full read of plan-dialog/index.tsx, next-step.labels.ts, stock-opname.schema.ts (web feature schema); list columns at lines 1-12, 36-51, 118-128; warehouse-opname-section.tsx line 137; list.test.tsx 180-215; plan-dialog.test.tsx diff hunks; @erp/shared stock-opname.schema.ts request and response schemas (lines 36-56, 222-245); next-step.schema.ts reason enum; transfer-list-table.tsx badge for comparison; transfer-detail.tsx:145 filter; ui.md "S7c2 delta" (decisions table, Opname list elements, settled point 1, Messages); stock-opname api.md S7c2 rules 1-6 and endpoint table. Checked: wire types come from @erp/shared (yes); create body matches the strict create schema (no stock_period); update body via toUpdateStockOpnameRequest has only scheduled_on and pj_account_id; idempotency_key per dialog open unchanged and still rotated per changed submit (FS10, FS12 test kept); no per-row API calls added; no native controls added; no permission gate changed; LEGACY plan edit answers 409, which the dialog shows through the existing 409 error toast.
Limitations: I did not run tests or gates. I did not read the plan T17-T22 ledger rows or the README BR/AC rows in full; I relied on ui.md and api.md S7c2 for the requirements. I did not check whether the opname detail header hides "Edit plan" for a LEGACY opname (header.tsx is outside this slice). Open design point outside this slice: a planned LEGACY opname whose stock_period no longer fits its date gets 409 STOCK_OPNAME_PERIOD_INVALID at start ("edit the plan first"), but plan edit of a LEGACY opname now answers 409 STOCK_OPNAME_DOMAIN_INVALID, so that opname can only be cancelled.

### S5 (ctx_f7d9dadf564a)

Verdict: REVISE
Summary: The badge, the two transfer Alerts, the Detail Gudang Alert, and the import 409 mapping match ui.md S7c2 and use @erp/shared types. Header and section actions outside next_steps stay visible on a frozen or held transfer, so the hidden-steps rule is met only in the card. One new test assertion is vacuous.

Findings:
- id: F1
  severity: medium
  rule: ui.md S7c2 "Transfer detail" (Frozen steps hidden), BR57, AC112
  path: apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx:178
  evidence: `{sourceInScope && transfer.status === "PREPARED" && <Can perm={PERMISSIONS.warehouse.transferPrepare}>...Ubah Persiapan</Button></Can>}` and line 176 `... transfer.status === "DRAFT" && ... Ubah` ignore `frozen_sides` and `held`. ui.md: "Hidden: every step when the source is frozen"; only "Kurangi reservasi" and "Batalkan" stay. transfer/api.md S7c2: PUT `/:slug` and POST `/:slug/prepare` answer 409 STOCK_WAREHOUSE_FROZEN when the source is frozen; prepare also answers 409 STOCK_TRANSFER_HELD. Scenario: source frozen, status PREPARED: the card hides PREPARE/REQUEST_SEND, but "Ubah Persiapan" still opens the prepare page and the save fails with 409. Same for "Ubah" on a frozen DRAFT.
  fix: Hide "Ubah" when a SOURCE entry is in `frozen_sides`. Hide "Ubah Persiapan" when the source is frozen or `held` is true. Add a negative UI test for each.
- id: F2
  severity: medium
  rule: ui.md S7c2 "Transfer detail" (Receive hidden when destination is frozen), transfer/api.md S7c2 rows approve receipt and confirm return, ARC decision 4
  path: apps/web/src/features/warehouse/transfer/components/transfer-detail-sections.tsx:102
  evidence: `{destinationInScope && transferStatus === "IN_TRANSIT" && receipt.status === "PENDING_APPROVAL" && ...Setujui...}` and line 126 `...resolution.kind === "RETURN" && ...Konfirmasi Kembali` render by status only. transfer-detail.tsx now hides the APPROVE_RECEIPT and CONFIRM_RETURN card entries by reason, but the section buttons that post the stock stay. Scenario: destination frozen, receipt PENDING_APPROVAL: the card hides "Lihat Penerimaan", the section still shows "Setujui", and the click gets 409 STOCK_WAREHOUSE_FROZEN. File is outside this slice list, but the behavior is the focus of this slice.
  fix: Pass the frozen sides to TransferDetailSections and hide "Setujui" (approve receipt) on a frozen destination and "Konfirmasi Kembali" on a frozen source; keep Tolak and the loss approve (no Warehouse check). Add tests.
- id: F3
  severity: low
  rule: testing-policy (tests must fail when behavior breaks), frontend-code-review test checklist
  path: apps/web/src/test/warehouse/transfer/components/transfer-detail.test.tsx:531
  evidence: `expect(screen.queryByText("SUBMIT")).toBeNull(); expect(screen.queryByText("PREPARE")).toBeNull();` NextStepCard renders `nextStepLineText(step)` = "Menunggu: <phrase> ..." (next-step.labels.ts:54-55), never the raw code, so both assertions pass even without the filter. The WAREHOUSE_FROZEN reason text "Gudang sedang stock opname" does not match `/Gudang A sedang stock opname/`, so the frozen-step hide has no guard. Only BOOKING_SHORTAGE is guarded indirectly (getByText would find two matches).
  fix: Assert `screen.queryByText("Gudang sedang stock opname")` is null and assert the card line text (for example `/Menunggu:/`) is absent, or add a control step with reason NOT_YET that stays visible.
- id: F4
  severity: low
  rule: missing negative case (task item 2)
  path: apps/web/src/test/warehouse/transfer/components/transfer-detail.test.tsx:531
  evidence: The new test sets every step to a blocked reason. No case shows that a step with another reason (NO_PERMISSION, NOT_YET) or `can_act` true stays visible while `frozen_sides` has only DESTINATION. Over-filtering (for example filtering on `frozen_sides.length`) would pass.
  fix: Add one case: frozen DESTINATION only, a SEND step with can_act true stays and a RECEIVE step with reason WAREHOUSE_FROZEN is hidden.
- id: F5
  severity: low
  rule: Coding guideline 3 (DRY: a second use moves to the shared place)
  path: apps/web/src/features/warehouse/transfer/components/transfer-list-table.tsx:21
  evidence: The "Ditahan" pill `<StatusPill className="border-warning/30 bg-warning/10 text-warning">Ditahan</StatusPill>` is written twice (list :21, detail :168).
  fix: Add a small `TransferHeldPill` (or a `transferHeldClasses` constant in transfer.labels.ts) and use it in both places.
- id: F6
  severity: low
  rule: testing-policy (test the unit, not an injected result)
  path: apps/web/src/test/warehouse/item-stock/reject/reject-panel.test.tsx:282
  evidence: The reject and reversal tests (reverse-reject-dialog.test.tsx:174) build `outcome.firstSendFailure` with the 409 by hand. They check only that a given message renders. Nothing in this slice proves that a 409 STOCK_WAREHOUSE_FROZEN from the API becomes `firstSendFailure` (not a replay or a retry state) with the panel kept open. The adjust test (stock-adjust-panel.test.tsx:683) does drive the rejection through the hook mock.
  fix: Point to (or add) a hook-level logic test that a 409 STOCK_WAREHOUSE_FROZEN on the reject and reversal commands ends in firstSendFailure with no resend offer.

Coverage: git rev-parse = 95196cc0e. Full diff 033a8bb17..95196cc0e of all 11 slice files. Read whole: item-stock-import-page.tsx, transfer-detail.tsx lines 60-240, import-view importUploadErrorMessage, next-step-card.tsx, next-step.labels.ts reason/line texts, components/ui/alert.tsx variants, transfer-detail-sections.tsx action lines, use.transfer submit hook. Checked @erp/shared: warehouse.schema active_opname, transfer.schema sku. Docs: item-stock ui.md "S7c2 delta" (decisions, Transfer list/detail rows, Detail Gudang, Adjust/reject/import), transfer api.md "S7c2" (endpoints, read additions, errors, ARC decisions). No per-row API calls (held comes on the list row), no wire type mirrors, no new mutation idempotency surface in this slice. Detail Gudang Alert, held badge, hold Alert per shortage line, freeze Alert with opname link, import execute 409 ordering (FROZEN before the generic 409 text) and preview 409 (server message) are correct.
Limitations: No tests or gates run (as instructed). Source of the adjust, reject, and reversal panels and their outcome hooks was not reviewed line by line; F6 rests on the test shape only. Plan rows T17-T22 and README BR/AC rows read only through ui.md and api.md references.
