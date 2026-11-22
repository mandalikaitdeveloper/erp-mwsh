# CODE review r2 — warehouse-transfer, track fe

- Reviewed commit: `e51a47ea0` (delta `ea5440590..e51a47ea0`, 37 files, 5 slices)
- Builder: `codex:gpt-6-luna`. Reviewer: `agy:gemini-4-neon-high` (AGY 1.5.12, `--mode plan --sandbox`).
- Round: 2 of 5. Verdict: REVISE in every slice. 3 high (R1-F1, R1-F2, R3-F1, R5-F1 counted as R5 high: 4 high in total), the rest medium and low.
- Dispositions: every finding accepted; most are round 1 fixes left half done.

## Slice r1

Verdict: REVISE
Summary: [Certain] Confirmed fixed in slice r1: `S1-F6`, `S2-F1`, `S2-F2`, `S3-F3` (in `transfer-decision-dialog.tsx`), `S3-F4`, `S3-F11` (in `transfer-detail.tsx`), `S3-F12` (in `transfer-detail.tsx`), `S3-F14` (in `transfer-detail.tsx`), `S3-F18` (in `transfer-detail-sections.tsx`), `S3-F19`, and `S3-F20` (for all three slice components). Revision is required because 2 high and 4 medium findings remain open: `TransferDecisionDialog` silently swallows non-`reason` `400`/`422` validation `details`, and parts of `S3-F5`, `S3-F6`, `S3-F15`, and `S3-F16` were only partially fixed or introduced new UI defects.

Findings:
- id: R1-F1
  severity: high
  rule: FD03, FF06
  path: apps/web/src/features/warehouse/transfer/components/transfer-decision-dialog.tsx:41-42
  evidence: `handleApiFormError(error, form.setError, { onUnmappedIssue: (message) => form.setError("root.server", { message }) })` passes no `mapPath`. In `apps/web/src/lib/utils/error.ts:88-100`, any `400`/`422` `ApiClientError` whose `body.details` contains a non-empty `path` (e.g. `["items", 0]` on `Kirim` or `["expected_version"]`) calls `form.setError(mappedPath, ...)` and returns `true`, skipping both `onUnmappedIssue` and `if (!mapped)`. Because `TransferDecisionDialog` renders only `errors.reason` (when `requiresReason` is `true`) and `errors.root.server`, and every dialog-bound hook in `use.transfer.ts:150-161` passes `inlineErrors = true` (suppressing `errorAtom` toasts for `400`/`409`/`422` at `use.transfer.ts:122`), any `400`/`422` error with non-`reason` `details`—or any `400`/`422` with `details` on `requiresReason={false}` dialogs (`Kirim`, `Setujui Kehilangan`, `Batalkan Penyelesaian`)—is completely swallowed with no visible error or toast.
  fix: Pass `mapPath: (path) => (requiresReason && (path === "reason" || (Array.isArray(path) && path.length === 1 && path[0] === "reason")) ? "reason" : null)` to `handleApiFormError` so all other issues route to `onUnmappedIssue`, and join multiple unmapped issue messages into `root.server`.

- id: R1-F2
  severity: high
  rule: FF08, DS-W04, DS-M03, ui.md
  path: apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx:71,73
  evidence: Four `S3-F6` requirements remain broken in `TransferDetail`: (1) `Kirim` uses `TransferDecisionDialog` (`requiresReason={false}`) instead of `ConfirmDialog`, and neither `Kirim Transfer Stok` nor `Batalkan Transfer Stok` asks the confirmation as a question (`DS-W04`). (2) `confirmLabel={dialog === "send" ? "Kirim" : "Simpan"}` renders `"Simpan"` next to `"Batal"` for both `"Batalkan Transfer Stok"` and `"Tolak Transfer Stok"`, violating `DS-W04` (action-verb buttons; business cancellation requires `"Batalkan Transfer Stok"` and `"Kembali"`). (3) `summary` computes `${transfer.items?.reduce((sum, item) => sum + item.prepared_qty, 0) ?? 0} barang disiapkan` for every dialog mode; cancelling a `DRAFT` or `PACKING_LIST` transfer before preparation displays `"0 barang disiapkan"` instead of the requested quantity. (4) On `STOCK_INSUFFICIENT`, `onConfirm` stores only `error.message` (ignoring any short-line entries in `error.body.details`, `ui.md:277`) and rethrows `error`, leaving the modal open over the detail-page `<Alert>` at line 71 (and hitting `R1-F1` if `details` is present).
  fix: Use `ConfirmDialog` for `Kirim` with a question title/description naming `transfer.document_number` and total prepared quantity; on `STOCK_INSUFFICIENT`, close the dialog and display `error.message` plus any short-line items from `error.body.details` in the page-level `<Alert>`. For `Batalkan Transfer Stok` and `Tolak Transfer Stok`, ask the confirmation as a question, use action-verb labels (`"Batalkan Transfer Stok"` + `"Kembali"` with destructive styling for cancel; `"Tolak"` + `"Batal"` for reject), and show `transfer.summary.total_requested` when cancelling before preparation.

- id: R1-F3
  severity: medium
  rule: FF08, DS-W04, ui.md
  path: apps/web/src/features/warehouse/transfer/components/transfer-detail-sections.tsx:52-54
  evidence: Three `S3-F6` gaps remain in `ResolutionRow`: (1) Loss `Setujui` (`approveOpen`, line 53) and resolution `Batalkan` (`cancelOpen`, line 54) use `TransferDecisionDialog` (`variant="default"`, hardcoded `"Batal"` cancel button, non-question titles) instead of `ConfirmDialog` (`@/components/ui/dialog/dialog.confirm`, `variant="destructive"` per `FF08`). Line 54 renders `"Batal"` beside `"Batalkan"`, violating `DS-W04` (`"Batalkan <objek>"` and `"Kembali"`). (2) Loss `Tolak` (`rejectOpen`, line 52) is a loss decision (`ui.md:275`: "a loss decision confirm with a dialog that names the document and the quantity"), yet omits `summary` and uses default `confirmLabel="Simpan"` instead of `"Tolak"` (`DS-W04`).
  fix: Wrap loss `Setujui` and resolution `Batalkan` in `ConfirmDialog` (`variant="destructive"`) with a question naming `documentNumber`, the item name, and `resolution.qty` (using `"Batalkan Penyelesaian"` and `"Kembali"` on cancel per `DS-W04`). Pass `summary` (document number + quantity) and `confirmLabel="Tolak"` to the loss `Tolak` dialog at line 52.

- id: R1-F4
  severity: medium
  rule: BR22, AC30, DS-O03, FU10
  path: apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx:62
  evidence: Three defects in the updated `Cetak` dropdown (`S3-F5`): (1) `DIFFERENCE_REPORT` checks `(transfer.items ?? []).some((item) => item.free_qty > 0) || (transfer.resolutions?.length ?? 0) > 0`; when an `IN_TRANSIT` transfer has an open difference (`summary.total_open > 0`) covered by a `PENDING_APPROVAL` receipt check (`free_qty === 0`, `pending_qty > 0`, `resolutions === []`), `Berita Acara Selisih` is wrongly hidden (`BR22`, `AC30`). (2) On `DRAFT` and `CANCELLED` transfers where no print option qualifies, `<Button>Cetak</Button>` still renders and opens an empty dropdown menu, violating `DS-O03` and `ui.md:278`. (3) `!["DRAFT", "CANCELLED"].includes(transfer.status)` also hides `PACKING_LIST` for a transfer cancelled after draft submission (`BR18`, `BR22`).
  fix: Gate `DIFFERENCE_REPORT` on `transfer.summary.total_open > 0 || (transfer.resolutions?.length ?? 0) > 0`, allow `PACKING_LIST` on `CANCELLED` transfers whose `timeline` shows submission past `DRAFT`, and hide the `Cetak` `<DropdownMenu>` whenever zero print items are available.

- id: R1-F5
  severity: medium
  rule: FU07, FU08
  path: apps/web/src/features/warehouse/transfer/components/transfer-detail-sections.tsx:24,48
  evidence: Two `S3-F15` defects remain unfixed: (1) Line 24 renders raw English/code `{event.action}` directly in `Riwayat` (`<p className="font-bold">{event.action}</p>`), violating `FU08`. (2) Line 48 still inlines `{resolution.kind === "RETURN" ? "Retur" : "Kehilangan"}` instead of using the typed `transferResolutionKindLabels[resolution.kind]` map from `transfer.labels.ts:40` (`FU07`).
  fix: Replace the ternary at line 48 with `transferResolutionKindLabels[resolution.kind]`, and add an Indonesian label map (with a safe Indonesian fallback helper) for timeline `event.action` values in `transfer.labels.ts` and use it at line 24.

- id: R1-F6
  severity: medium
  rule: DS-G03, ui.md
  path: apps/web/src/features/warehouse/transfer/components/transfer-detail-sections.tsx:21,33,48
  evidence: Two `S3-F16` items remain unfixed and the delta adds one alignment defect: (1) Line 21 (`Barang` table) still displays `{item.free_qty}` under `Selisih` instead of open difference (`item.sent_qty - item.received_qty - item.returned_qty - item.lost_qty`, i.e. `item.free_qty + item.pending_qty`), so a line with sent 35, received 30, and pending return 5 (`free_qty: 0`) shows `0` under `Selisih` (`ui.md:132`, `README.md:163-166`). (2) Line 33 (`ReceiptRow` table, added in delta) leaves `<TableHead>Jumlah diterima</TableHead>` left-aligned while its `<TableCell className="text-right tabular-nums">` is right-aligned (`DS-G03`). (3) Lines 23, 40, and 48 (`ResolutionRow`) still do not receive `items` or display the item name (`ui.md:126`).
  fix: Render open difference (`item.sent_qty - item.received_qty - item.returned_qty - item.lost_qty`) in the `Selisih` cell while keeping the `Selesaikan Selisih` button gated on `item.free_qty > 0`; add `className="text-right tabular-nums"` to `<TableHead>Jumlah diterima</TableHead>` at line 33; pass `items={transfer.items ?? []}` to `ResolutionRow` and render the matching item name.

- id: R1-F7
  severity: low
  rule: FF02
  path: apps/web/src/features/warehouse/transfer/components/transfer-decision-dialog.tsx:13-15
  evidence: `RequestStockTransferActionSchema.omit({ idempotency_key: true, expected_version: true }).extend({ reason: z.string().trim().optional() })` overrides `StockReasonSchema`'s `.max(500, "Alasan maksimal 500 karakter")` with an unbounded `z.string().trim().optional()`, leaving the 500-character limit enforced only by the HTML `maxLength={500}` prop.
  fix: Preserve the upper bound in `DecisionFormSchema`, e.g. `reason: z.string().trim().max(500, "Alasan maksimal 500 karakter").optional()`.

Coverage:
- `/private/tmp/warehouse-transfer/code-fe-r2/prev.md` (lines 1-496)
- `/private/tmp/warehouse-transfer/code-fe-r2/r1/delta.diff` (lines 1-344)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/app/(application)/warehouse/transfer/$slug/edit.tsx` (lines 1-19)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/app/(application)/warehouse/transfer/$slug/index.tsx` (lines 1-18)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/app/(application)/warehouse/transfer/$slug/prepare.tsx` (lines 1-16)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/app/(application)/warehouse/transfer/$slug/receive.tsx` (lines 1-16)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/components/layout/sidebar.config.ts` (lines 595-660)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/transfer-decision-dialog.tsx` (lines 1-54)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/transfer-detail-sections.tsx` (lines 1-56)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx` (lines 1-76)
- Context files read: `transfer-edit-page.tsx` (1-14), `transfer-resolution-dialog.tsx` (1-57), `transfer.labels.ts` (1-46), `use.transfer.ts` (1-161), `lib/utils/error.ts` (1-126), `components/ui/form/text.area.tsx` (1-67), `components/ui/dialog/dialog.confirm.tsx` (1-88), `packages/shared/src/warehouse/transfer/transfer.schema.ts` (1-300), `packages/shared/src/inventory/stock-condition/stock-condition.schema.ts` (1-150), `apps/api/src/lib/stock-ledger.ts` (100-150), `docs/modules/warehouse/transfer/{ui,api}.md`, `docs/modules/warehouse/transfer/README.md` (151-447), `.agents/skills/frontend-dev-flow/references/rules.md` (1-142), `docs/DESIGN.md` (501-730).

Limitations:
- Read-only review under the NO-SHELL rule: could not execute `bun run --cwd apps/web check`, `typecheck`, `verify-greps.ts`, `routeTree.gen.ts` regeneration check, or Vitest suites.
- Scoped strictly to slice r1 delta and its Round 1 dispositions; fixes in other slices (`transfer-form.tsx`, `transfer-prepare.tsx`, `transfer-receive.tsx`, `transfer-resolution-dialog.tsx`, `use.transfer.ts`, `transfer.labels.ts`, tests) are left to their respective slices.

## Slice r2

Verdict: REVISE
Summary: [Certain] Round 1 fixes are confirmed for S2-F1, S2-F3, S2-F4 (retry buttons), S2-F6, S2-F7, S3-F1, S3-F3, S3-F4 (dialog side), S3-F9, S3-F10, S3-F14, S3-F15 (prepare/receive), S3-F16 (dialog side), S3-F17, S3-F18, and S3-F20. Four medium findings remain open: missing active visual styling on status tabs in `TransferList` (incomplete S2-F5) and resolution kind buttons in `TransferResolutionDialog` (incomplete S3-F12), stale/non-`PREPARED` rejection alert lookup in `TransferPrepare` (incomplete S3-F13), and invisible row-level duplicate-line errors (`items[index]`) in `TransferForm`.

Findings:
- id: R2-F1
  severity: medium
  rule: FF06, DS-O04
  path: apps/web/src/features/warehouse/transfer/components/transfer-form.tsx:77-87
  evidence: "`TransferFormSchema` (`transfer-form.schema.ts:14`) now runs `validateStockTransferLines(value, ctx)` (`packages/shared/src/warehouse/transfer/transfer.schema.ts:87`), which records duplicate `(item_slug, stock_condition)` rows at `path: [\"items\", index]` (`\"Baris tidak boleh duplikat\"`), and server 400/422 responses can map to the same path via `handleApiFormError`. Lines 77-87 only render `form.formState.errors.items?.message` and `items?.[index]?.{item_slug,stock_condition,qty}`, never `form.formState.errors.items?.[index]?.message`, so submitting with a duplicate line fails silently with no visible error message anywhere on the page."
  fix: "Render `form.formState.errors.items?.[index]?.message` inside each item row (e.g., `<p role=\"alert\" className=\"text-destructive text-xs md:col-span-4\">{form.formState.errors.items?.[index]?.message}</p>`), and check `form.formState.errors.items?.message || form.formState.errors.items?.root?.message` on line 77."

- id: R2-F2
  severity: medium
  rule: FU10, DS-B01
  path: apps/web/src/features/warehouse/transfer/components/transfer-list.tsx:46
  evidence: "Incomplete fix for S2-F5: removing `variant=\"default\"` replaced every status tab button with an identical `<Button ... role=\"tab\" aria-selected={table.statusGroup === group} variant=\"ghost\" size=\"sm\">` and no `className` or `Tabs`/`TabsTrigger` styling. Active and inactive tabs are visually indistinguishable, violating `docs/DESIGN.md:476` (\"Mark the active status with `text-primary` and a primary underline\")."
  fix: "Style the tab row and active tab with `border-b border-border` on the `tablist` container and `className=\"h-auto rounded-none border-b-2 border-transparent px-3 py-2 text-xs font-bold aria-selected:border-primary aria-selected:text-primary\"` (matching `warehouse-transfer-section.tsx:50-56`), or use shadcn `Tabs`/`TabsList`/`TabsTrigger`."

- id: R2-F3
  severity: medium
  rule: AC11, ui.md
  path: apps/web/src/features/warehouse/transfer/components/transfer-prepare.tsx:67,69
  evidence: "Incomplete fix for S3-F13: `const rejected = transfer.timeline?.find((event) => event.action === \"SEND_APPROVAL_REJECTED\")` neither gates the `Alert` on `transfer.status === \"PREPARED\"` nor checks the latest send-approval decision. Scenario: in a chronological timeline with two rejection cycles, `.find()` displays the first (stale) rejection's reason/actor/timestamp instead of the latest one; if the transfer was later approved or is not in `PREPARED`, the old rejection alert still renders."
  fix: "Find the latest send-approval decision event (e.g. searching from the end of `transfer.timeline`, or sorting by `created_at` descending for send-approval reject/approve events) and render the `Alert` only when `transfer.status === \"PREPARED\"` and that latest decision is `SEND_APPROVAL_REJECTED`."

- id: R2-F4
  severity: medium
  rule: DS-B01, FU10
  path: apps/web/src/features/warehouse/transfer/components/transfer-resolution-dialog.tsx:49
  evidence: "Incomplete fix for S3-F12: both `RETURN` and `LOSS` buttons render `<Button key={kind} type=\"button\" variant=\"outline\" aria-pressed={form.watch(\"kind\") === kind} ...>` with no active variant or `aria-pressed:*` classes. Users cannot visually tell whether `Retur` or `Kehilangan` is selected before submitting."
  fix: "Apply a clear non-primary active state to the selected button (for example `variant={selected ? \"secondary\" : \"outline\"}` with `className={cn(selected && \"border-primary bg-primary/10 text-primary\")}` or a shadcn `RadioGroup`)."

- id: R2-F5
  severity: low
  rule: DS-C08, FU07
  path: apps/web/src/features/warehouse/transfer/components/warehouse-transfer-section.tsx:71
  evidence: "Unfixed items from S2-F8: `warehouse-transfer-section.tsx:71` still renders `<StatusPill>{transferStatusLabels[transfer.status]}</StatusPill>` without semantic status color classes (`StatusPill` has no default color; `docs/DESIGN.md:493-505`), `transfer-list.tsx:52` still hardcodes `\"Raw Material\"` and `\"Finish Good\"` instead of `transferEntityLabels.RM` / `transferEntityLabels.FG`, and `transfer-form.tsx:83` still hardcodes `\"Baik\"` and `\"Reject\"` instead of `transferConditionLabels.GOOD` / `transferConditionLabels.REJECT`."
  fix: "Add a typed `transferStatusClasses: Record<StockTransferStatusDTO, string>` map in `transfer.labels.ts` and pass it to `StatusPill` in `warehouse-transfer-section.tsx:71` (and `transfer-list-table.tsx:20`); use `transferEntityLabels` in `transfer-list.tsx:52` and `transferConditionLabels` in `transfer-form.tsx:83`."

- id: R2-F6
  severity: low
  rule: FU04
  path: apps/web/src/features/warehouse/transfer/components/warehouse-transfer-section.tsx:58
  evidence: "The loading state renders hand-rolled `<div className=\"h-8 animate-pulse rounded bg-muted\" />` elements instead of the shared `<Skeleton>` primitive (`@/components/ui/skeleton`, which uses `rounded-md`) requested in S2-F4 and used in `transfer-edit-page.tsx`, `transfer-prepare.tsx`, and `transfer-receive.tsx`."
  fix: "Import `Skeleton` from `@/components/ui/skeleton` (or `TableSkeleton`) and replace the two raw pulse `<div>` elements with `<Skeleton className=\"h-8 w-full\" />`."

- id: R2-F7
  severity: low
  rule: FF01, DS-M06
  path: apps/web/src/features/warehouse/transfer/components/transfer-prepare.tsx:71,79
  evidence: "Line 71 passes an `onInvalid` callback to `form.handleSubmit` that writes a fallback `\"Periksa kembali data persiapan\"` into `root.server` even when inline field errors already show (`Object.values(errors)[0]` is an array for item errors, so `.message` is `undefined`). Line 79's `Simpan dan Ajukan` button calls `form.trigger()` and `submit(\"request\", form.getValues())` instead of `form.handleSubmit((values) => submit(\"request\", values))`, which does not clear `root.server`, leaving stale root error banners visible across retries."
  fix: "Remove the `onInvalid` `root.server` write on line 71 (rely on inline field errors and `errors.items?.message || errors.items?.root?.message`) and wire `Simpan dan Ajukan` through `form.handleSubmit((values) => submit(\"request\", values))`."

- id: R2-F8
  severity: low
  rule: FT08
  path: apps/web/src/features/warehouse/transfer/components/transfer-form.tsx:28,37,72-73,79-85
  evidence: "Two minor defects in the delta: (1) lines 72-73 clear items via `form.setValue(\"items\", [])` while line 79 iterates `rows.map((row, index) => ...)` with `key={itemFields.fields[index]?.id}` instead of iterating `itemFields.fields` and calling `itemFields.replace([])`, risking `undefined` keys if `rows` and `itemFields.fields` diverge; (2) `itemSearch` (lines 28, 37, 82) is shared across all item rows and reset to `\"\"` on popover close (`select.tsx:76`), so searching in one row blanks selected labels/stock counts in other rows and loses the label of any selected item outside the unfiltered page."
  fix: "Use `itemFields.replace([])` on lines 72-73 and iterate `itemFields.fields.map((field, index) => ...)` with `key={field.id}`. Cache selected item options (and seed from `transfer?.items`) so selected labels and stock info remain visible while searching or after closing the popover."

Coverage:
- `/private/tmp/warehouse-transfer/code-fe-r2/prev.md` (lines 1-496)
- `/private/tmp/warehouse-transfer/code-fe-r2/r2/delta.diff` (lines 1-566)
- Slice files (all read in full at `e51a47ea0`):
  - `apps/web/src/features/warehouse/transfer/components/transfer-edit-page.tsx`
  - `apps/web/src/features/warehouse/transfer/components/transfer-form.tsx`
  - `apps/web/src/features/warehouse/transfer/components/transfer-list-table.tsx`
  - `apps/web/src/features/warehouse/transfer/components/transfer-list.tsx`
  - `apps/web/src/features/warehouse/transfer/components/transfer-prepare.tsx`
  - `apps/web/src/features/warehouse/transfer/components/transfer-receive.tsx`
  - `apps/web/src/features/warehouse/transfer/components/transfer-resolution-dialog.tsx`
  - `apps/web/src/features/warehouse/transfer/components/warehouse-transfer-section.tsx`
- Context and reference files read:
  - `transaction/.agents/skills/frontend-dev-flow/references/rules.md`
  - `transaction/docs/DESIGN.md` (lines 420-720)
  - `transaction/docs/modules/warehouse/transfer/{ui,api,data,flow}.md`, `README.md` (lines 1-300)
  - `ERP-FLAMBOYAN-whtransfer-fe/packages/shared/src/warehouse/transfer/transfer.schema.ts` (lines 1-300), `packages/shared/src/inventory/stock-condition/stock-condition.schema.ts` (lines 1-80)
  - `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/{transfer.labels.ts,transfer-form.schema.ts,use.transfer.ts,components/transfer-detail.tsx,components/transfer-detail-sections.tsx}`
  - `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/app/(application)/warehouse/transfer/$slug/edit.tsx`
  - `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/components/ui/{status-pill.tsx,skeleton.tsx,form/main.tsx,form/input.tsx,form/select.tsx,form/text.area.tsx}`
  - `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/lib/utils/error.ts`, `apps/web/package.json`, `apps/web/scripts/conventions/f005-no-schema-mirror.ts`
  - `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/components/{transfer-form,transfer-form-screen,transfer-receive,transfer-list}.test.tsx`

Limitations:
- Read-only review under the NO-SHELL rule: could not execute `bun run --cwd apps/web check`, typecheck, convention/arch scripts, or Vitest suites.
- Review is restricted to the Round 2 delta of the 8 files in slice r2; backend timeline action strings (`SEND_APPROVAL_REJECTED`) are not present in this FE worktree and could not be verified against the BE implementation.

## Slice r3

Verdict: REVISE
Summary: [Certain] Round 2 delta for slice r3 fixes S1-F1, S1-F2, S1-F3 (with a low key-constant follow-up), S1-F4, S1-F5, S1-F7, S1-F8, S1-F9, S3-F7, S3-F11, and S3-F20, but leaves 1 high and 2 medium defects open. Specifically, `policy-card.tsx` still fails S3-F8 by auto-reloading on 409 (which immediately clears the conflict alert via `useEffect`), omitting a `"Muat ulang"` button, and silently swallowing 400/422 errors without `body.details`; `transfer-print.ts` and `transfer.labels.ts` leave S3-F15 unfixed for raw `resolution.status`, inline `resolution.kind`, and missing timeline event action labels.

Findings:
- id: R3-F1
  severity: high
  rule: FF06, FD03
  path: apps/web/src/features/warehouse/transfer/policy/components/policy-card.tsx:43-46, 56-62, 66
  evidence: "Incomplete fix of S3-F8 with two runtime regressions in the delta: (1) On 409 (`STOCK_TRANSFER_POLICY_STALE`), lines 58–59 call `setConflict(true)` and immediately call `onReload()` (`() => void policy.refetch()`). When `policy.refetch()` resolves with the new `policy.revision`, the `useEffect` at lines 43–46 runs `form.reset(...)` and `setConflict(false)`, immediately dismissing the conflict `Alert` (`\"Pengaturan sudah berubah. Muat ulang halaman.\"`) and wiping the user's input; meanwhile, the `Alert` at line 66 still has no `\"Muat ulang\"` button. (2) Line 56 discards the boolean return value of `handleApiFormError(...)`, line 60 skips `form.setError(\"root.server\", ...)` for all `400`/`422` errors, and `useActionUpdateTransferPolicy` (`use.policy.ts:23`) suppresses the `errorAtom` toast for `400`/`409`/`422`, so any `400`/`422` response without `body.details` is silently swallowed with no field error, alert, or toast. (3) Lines 57 and 60 still use the ad-hoc `error instanceof Error && \"status\" in error` guard instead of `error instanceof ApiClientError`."
  fix: "Import `ApiClientError` from `@/lib/api`. In `apply`'s `catch`, capture `const mapped = handleApiFormError(error, form.setError, { onUnmappedIssue: (message) => form.setError(\"root.server\", { message }) })`. If `error instanceof ApiClientError && error.status === 409`, call `setConflict(true)` without auto-calling `onReload()`, and render a `\"Muat ulang\"` `Button` (`variant=\"outline\" size=\"sm\"`) inside the conflict `Alert` at line 66 that calls `onReload()`. Otherwise, if `!mapped`, set `form.setError(\"root.server\", { message: error instanceof Error ? error.message : \"Gagal memperbarui kebijakan\" })`."

- id: R3-F2
  severity: medium
  rule: FU07, FU08
  path: apps/web/src/features/warehouse/transfer/transfer-print.ts:4, 42, 45
  evidence: "Round 1 finding S3-F15 is still unfixed in `transfer-print.ts`. For `DIFFERENCE_REPORT` rows, line 45 outputs the raw English enum `status: resolution.status` (`\"PENDING\"`, `\"DONE\"`, `\"REJECTED\"`, `\"CANCELLED\"`) instead of `transferResolutionStatusLabels[resolution.status]`, and line 42 still uses an inline ternary `kind: resolution.kind === \"RETURN\" ? \"Retur\" : \"Kehilangan\"` instead of `transferResolutionKindLabels[resolution.kind]` (neither map is imported on line 4)."
  fix: "Import `transferResolutionKindLabels` and `transferResolutionStatusLabels` from `./transfer.labels` on line 4, replace line 42 with `kind: transferResolutionKindLabels[resolution.kind],`, and replace line 45 with `status: transferResolutionStatusLabels[resolution.status],`."

- id: R3-F3
  severity: medium
  rule: FU07, FU08
  path: apps/web/src/features/warehouse/transfer/transfer.labels.ts:1-46
  evidence: "Round 1 finding S3-F15 required adding typed Indonesian label maps in `transfer.labels.ts` for both `StockTransferReceiptStatusDTO` and timeline event actions. While `transferReceiptStatusLabels` was added (lines 35–39), no timeline event action label map was added to `transfer.labels.ts`, leaving `transfer-detail-sections.tsx:24` rendering raw English `event.action` codes (such as `\"SEND_APPROVAL_REJECTED\"`)."
  fix: "Export a typed Indonesian label map and safe lookup helper (e.g., `transferEventActionLabels` and `formatTransferEventAction(action: string)`) in `transfer.labels.ts` covering all stock transfer timeline actions so detail views never display raw English action codes."

- id: R3-F4
  severity: low
  rule: DS-C08, FU07
  path: apps/web/src/features/warehouse/transfer/transfer.labels.ts:5-14
  evidence: "Round 1 finding S2-F8 requested a shared semantic status color class map in `transfer.labels.ts` for `StatusPill` (which has no default color). No `transferStatusClasses` map was added, and `warehouse-transfer-section.tsx:71` and `transfer-list-table.tsx:20` still render `<StatusPill>` without semantic status classes."
  fix: "Export `transferStatusClasses: Record<StockTransferStatusDTO, string>` in `transfer.labels.ts` using semantic tokens from `src/styles.css` so all transfer `StatusPill` instances share consistent status styling."

- id: R3-F5
  severity: low
  rule: FD05
  path: apps/web/src/features/warehouse/transfer/use.transfer.ts:112-120
  evidence: "While `postsStock` now invalidates the RM/FG stock and forecast caches on all five posting mutations (fixing S1-F3), lines 113–119 duplicate raw string-literal query keys (`[\"forecast-rm\"]`, `[\"forecast-others\"]`, `[\"forecast\"]`, `[\"inventory.rm.stock\"]`, etc.) instead of using the exported query-factory root key constants (`forecastRmKeys.all`, `forecastOthersKeys.all`, `forecastKeys.all`) and existing invalidation helpers (`invalidateAllRMStockCaches` / `invalidateAllFGStockCaches`)."
  fix: "Import `forecastKeys`, `forecastOthersKeys`, and `forecastRmKeys` from their query factories (and reuse `invalidateAllRMStockCaches` / `invalidateAllFGStockCaches` where acyclic under `check:arch`) instead of hardcoding string-literal query keys."

Coverage:
- `/private/tmp/warehouse-transfer/code-fe-r2/prev.md` (lines 1-496)
- `/private/tmp/warehouse-transfer/code-fe-r2/r3/delta.diff` (lines 1-389)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/policy/components/policy-card.tsx` (lines 1-80)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/policy/use.policy.ts` (lines 1-25)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/transfer-form.schema.ts` (lines 1-29)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/transfer-print.ts` (lines 1-56)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/transfer.labels.ts` (lines 1-46)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/transfer.queries.ts` (lines 1-31)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/use.transfer.ts` (lines 1-161)
- Context/rules/docs read: `transaction/.agents/skills/frontend-dev-flow/references/rules.md`, `transaction/docs/modules/warehouse/transfer/ui.md`, `transaction/docs/modules/warehouse/transfer/README.md` (lines 151-447), `ERP-FLAMBOYAN-whtransfer-fe/packages/shared/src/warehouse/transfer/transfer.schema.ts`, `ERP-FLAMBOYAN-whtransfer-fe/packages/shared/src/warehouse/transfer/policy/policy.schema.ts`, `ERP-FLAMBOYAN-whtransfer-fe/packages/shared/src/inventory/stock-condition/stock-condition.schema.ts` (lines 1-100), `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/lib/api.ts` (lines 1-60), `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/lib/utils/error.ts`, `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/lib/utils/print-report.ts` (lines 250-380), `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/qc/handover/use.handover.ts` (lines 1-150), `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/inventory/rm/stock/use.stock.ts` (lines 1-150), `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/inventory/fg/stock/use.stock.ts` (lines 1-60), `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/inventory/fg/stock/reject/use.reject.ts` (lines 1-60), `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/forecast/{forecast.queries.ts,others/others.queries.ts,rm/rm.queries.ts}`, `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/outlet/stock/stock.queries.ts`, `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/warehouse.queries.ts`, `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/{transfer-detail.tsx,transfer-detail-sections.tsx,transfer-form.tsx,transfer-prepare.tsx,transfer-receive.tsx,transfer-decision-dialog.tsx,transfer-resolution-dialog.tsx,warehouse-transfer-section.tsx,transfer-list-table.tsx}`, `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/components/layout/sidebar.config.ts` (lines 1-150).

Limitations:
- Read-only review under the NO-SHELL rule: could not execute `bun run --cwd apps/web check`, `typecheck`, `check:conventions`, `check:arch`, or Vitest suites.
- Scoped strictly to slice r3's 7 files; caller components read for context (such as `transfer-detail.tsx` and `transfer-detail-sections.tsx`) belong to other slices and were not audited for standalone findings.

## Slice r4

Verdict: REVISE
Summary: [Certain] Confirmed fixed in slice r4: S5-F3 (`transfer-form-screen.test.tsx`) and S5-F7 (`transfer-detail.test.tsx`, `transfer-form.test.tsx`), plus the new `isPathActive` coverage in `warehouse-sidebar.test.ts` and the major portions of S5-F1, S5-F2, S5-F4, and S5-F6. Four medium gaps remain from round 1 findings S5-F1, S5-F2, S5-F4, and S5-F6 across row-action permission isolation, prepare reject-alert assertions, resolution required-reason validation, and Detail Gudang `Keluar`/`Masuk` tab rendering.

Findings:
- id: R4-F1
  severity: medium
  rule: FQ02, FS01
  path: apps/web/src/test/warehouse/transfer/components/transfer-detail.test.tsx:16,39-40,138-154
  evidence: "Partially unfixed S5-F1. In `gates receipt and difference row actions by their permission keys` (lines 138-154), lines 145-148 grant all four keys (`transferApproveReceive`, `transferApproveLoss`, `transferReceive`, `transferSend`) in one render while `state.status` remains `\"DRAFT\"`, so swapping permission keys between `ReceiptRow`, `ResolutionRow`, and `Selesaikan Selisih` still passes. Line 16 also hardcodes `resolutions` to `kind: \"LOSS\"` when `state.hasDifference` is true, so line 153 only asserts `Konfirmasi Kembali` is `null` even with `PERMISSIONS.warehouse.transferSend` granted; positive gating of `Konfirmasi Kembali` (`RETURN` resolution + `transferSend`) and resolution `Batalkan` (`transferReceive`) is never tested. In addition, terminal status rows at lines 39-40 (`COMPLETED`, `CANCELLED`) only grant `transferWrite` and check `Batalkan`, without checking that all mutating actions stay hidden when all action permissions are present (BR18/AC24)."
  fix: "Set `state.status = \"IN_TRANSIT\"` and test each row-action permission key individually (`transferApproveReceive` for receipt `Setujui`/`Tolak`, `transferReceive` for `Selesaikan Selisih` and resolution `Batalkan`, `transferApproveLoss` for `LOSS` `Setujui`/`Tolak`, and `transferSend` with a `PENDING` `RETURN` resolution for `Konfirmasi Kembali`). On `COMPLETED` and `CANCELLED`, grant all transfer action permissions and assert no mutating buttons or action links render."

- id: R4-F2
  severity: medium
  rule: FQ02, AC11
  path: apps/web/src/test/warehouse/transfer/components/transfer-form.test.tsx:17,47-55
  evidence: "Partially unfixed S5-F2. Line 17 hardcodes `status: \"PACKING_LIST\"` even when `state.rejected` is `true`, whereas `ui.md:137,166` and accepted finding S3-F13 place the send-approval rejection `Alert` on `PREPARED` (locking in `transfer-prepare.tsx:67`'s missing status/latest-decision check). Line 51 asserts only `/Persetujuan ditolak: Jumlah perlu diperbaiki/` (omitting approver `Supervisor` and formatted timestamp from `ui.md:166`), and no test asserts that the rejection `Alert` is absent when `state.rejected` is `false` (explicitly requested in S5-F2)."
  fix: "Make `status` configurable in `state` (use `\"PREPARED\"` when `state.rejected` is `true`), assert the `Alert` shows the reason, approver (`Supervisor`), and formatted timestamp when rejected, and assert `expect(screen.queryByText(/Persetujuan ditolak/)).toBeNull()` when not rejected."

- id: R4-F3
  severity: medium
  rule: FQ02, AC23
  path: apps/web/src/test/warehouse/transfer/components/transfer-decision-dialog.test.tsx:24-39
  evidence: "Partially unfixed S5-F4 (`TransferResolutionDialog` required-reason enforcement). In `enforces difference quantity and reason before resolution` (lines 24-39), the first `Simpan` click (line 31) occurs with invalid `qty: \"3\"` (`> maximum: 2`) and asserts only `\"Jumlah tidak boleh melebihi 2\"` (line 32). Before the second click, line 34 sets `qty: \"2\"` and line 35 immediately fills `\"Dikembalikan\"` into `\"Alasan*\"`. The dialog is never submitted with a valid quantity and empty reason, nor is `\"Alasan wajib diisi\"` asserted, so making `reason` optional in `TransferResolutionDialog` would still pass."
  fix: "After changing `qty` to `\"2\"` on line 34, click `Simpan` with `\"Alasan*\"` still empty, await `expect(screen.getByText(\"Alasan wajib diisi\")).toBeDefined()`, assert `expect(save).not.toHaveBeenCalled()`, and then fill `\"Dikembalikan\"` and submit."

- id: R4-F4
  severity: medium
  rule: FQ02, AC34
  path: apps/web/src/test/warehouse/components/detail.test.tsx:77,138-147
  evidence: "Partially unfixed S5-F6 (part 3). S5-F6 required testing a listed transfer row in `Keluar` (AC34) and switching to the `Masuk` tab (`\"Belum ada transfer masuk ke gudang ini.\"`, `ui.md:271-272`). In the updated `detail.test.tsx`, `transferList` always returns `items: []` (line 77), `fireEvent` is not imported, and neither row rendering in `Keluar` nor switching to `Masuk` is tested."
  fix: "Add a test where `transferList` returns a transfer item for `source_warehouse` and an empty list for `destination_warehouse`, assert the transfer row renders in `Keluar` (document number link, destination warehouse name, status), click the `Masuk` tab, and assert `\"Belum ada transfer masuk ke gudang ini.\"` is shown."

Coverage:
- `/private/tmp/warehouse-transfer/code-fe-r2/prev.md` (lines 1-496)
- `/private/tmp/warehouse-transfer/code-fe-r2/r4/delta.diff` (lines 1-632)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/layout/warehouse-sidebar.test.ts` (lines 1-27)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/components/detail.test.tsx` (lines 1-148)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/components/transfer-decision-dialog.test.tsx` (lines 1-40)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/components/transfer-detail.test.tsx` (lines 1-171)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/components/transfer-form-screen.test.tsx` (lines 1-95)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/components/transfer-form.test.tsx` (lines 1-93)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/components/transfer-list.test.tsx` (lines 1-87)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/components/transfer-receive.test.tsx` (lines 1-64)
- Context files read: `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/{transfer-detail,transfer-detail-sections,transfer-prepare,transfer-form,transfer-receive,transfer-decision-dialog,transfer-resolution-dialog,warehouse-transfer-section,transfer-list}.tsx`, `transfer.labels.ts`, `packages/shared/src/warehouse/transfer/transfer.schema.ts` (lines 1-300), `packages/shared/src/inventory/stock-condition/stock-condition.schema.ts` (lines 1-60), `transaction/.agents/skills/frontend-dev-flow/references/rules.md` (lines 1-142), `transaction/docs/modules/warehouse/transfer/ui.md` (lines 1-278), `transaction/docs/modules/warehouse/transfer/README.md` (lines 200-350).

Limitations:
- Read-only review under the NO-SHELL rule: could not execute Vitest (`test:logic`, `test:ui`), typecheck, or convention/arch scripts.
- Scoped strictly to slice r4 test files; production issues observed in context components (such as `transfer-prepare.tsx:67` not checking `status === "PREPARED"` or latest timeline event) belong to other slices and are not reported here as standalone findings.

## Slice r5

Verdict: REVISE
Summary: [Certain] Round 1 findings S5-F5 (`policy-card.test.tsx`), S4-F5 (`use.transfer.test.tsx` query factories, read hooks, `skipToken`, and table state), and S4-F6 (`transfer-form.schema.test.ts`, aside from a low-severity regression) are confirmed fixed. However, S4-F1 remains open at high severity in `transfer.routes.test.ts` (five of six routes still never test denial, `$slug` never tests an action-only key, and unloaded-user bootstrap is untested), and S4-F2, S4-F3, S4-F4, and S4-F7 have medium-severity gaps where payload-change idempotency runs only after `onSuccess` already cleared the pending key, AC29/AC30 print quantities and titles remain unasserted, and route `loaderDeps`/`new` search validation remain untested.

Findings:
- id: R5-F1
  severity: high
  rule: FQ04, FS01
  path: apps/web/src/test/warehouse/transfer/transfer.routes.test.ts:23-47
  evidence: "S4-F1 is only partially fixed. (1) Denial (`beforeLoad` throwing for a user without the required permission) is only asserted on `listRoute` (line 28); the loop over all six routes (lines 41-46) only asserts `.not.toThrow()` with the permitted keys, so `newRoute`, `detailRoute`, `editRoute`, `prepareRoute`, and `receiveRoute` are never tested for denial and would pass even without a `beforeLoad` guard. (2) `detailRoute` (`$slug`, lines 35 and 43) seeds all eight permission keys at once (`[...permission]`) instead of testing a single action-only key (such as `PERMISSIONS.warehouse.transferSend`, AB4), so a guard that only checked `transferRead` would still pass. (3) Unloaded-user bootstrap (`currentUserAtom` unset / `null`, where `requirePermission` must not throw) is never tested on any route, violating FQ04."
  fix: "In the loop over all six routes, test three states with a fresh `createStore()`: (a) unloaded user (`currentUserAtom` unset) does not throw; (b) non-super-admin with `permissions: []` throws; and (c) user with the single required key—and for `detailRoute`, individual keys including both `PERMISSIONS.warehouse.transferRead` and an action-only key such as `PERMISSIONS.warehouse.transferSend`—does not throw."

- id: R5-F2
  severity: medium
  rule: FQ01, FD04
  path: apps/web/src/test/warehouse/transfer/transfer.routes.test.ts:15-20, 52-59
  evidence: "Three items from S4-F4 remain untested: (1) `listRoute.options.loaderDeps` is never exercised (`RouteTestOptions` at lines 15-20 omits `loaderDeps`); (2) `newRoute.options.validateSearch` is only checked with `toBeTypeOf(\"function\")` (line 58) and never invoked with `{ source: \"gudang-a\" }` (AC34); and (3) negative `validateSearch` coverage on `listRoute` omits out-of-range `page` (such as `page: 0`)."
  fix: "Add `loaderDeps` to `RouteTestOptions` and assert `listOptions.loaderDeps?.({ search: parsed })` returns `{ search: parsed }`; assert `newOptions.validateSearch?.({ source: \"gudang-a\" })` returns `{ source: \"gudang-a\" }`; and assert `expect(() => listOptions.validateSearch?.({ page: 0 })).toThrow()`."

- id: R5-F3
  severity: medium
  rule: FS03, FQ01
  path: apps/web/src/test/warehouse/transfer/transfer-print.test.ts:8-51
  evidence: "S4-F3 is only partially fixed. (1) AC29 requested quantity and AC30 partial-receipt values (sent 35, received 30, difference 5) are still untested: the fixture keeps `requested_qty: 3, prepared_qty: 3, sent_qty: 3, received_qty: 3, free_qty: 0` (line 11) and `receipt.items[0].qty: 3` (line 34), and lines 22-23, 28, and 36-38 only assert static column header strings (`\"Diminta\"`, `\"Disiapkan\"`, `\"Dikirim\"`, `\"Jumlah diterima\"`, `\"Sisa\"`) without verifying any rendered quantity cells. (2) Distinct titles (`\"Packing List\"`, `\"Surat Jalan Transfer\"`, `\"Bukti Penerimaan\"`, `\"Berita Acara Selisih\"`) are never asserted (the delta removed the prior `\"Berita Acara Selisih\"` check). (3) Escaping of `notes` (`\"Catatan &amp; bukti\"`, present in the fixture at line 8), a `RETURN` resolution reason, and the open-difference `DIFFERENCE_REPORT` row path (`resolutions: []` with `free_qty > 0` in `transfer-print.ts:46`) remain untested."
  fix: "Assert each printout's distinct title and escaped `notes` (`\"Catatan &amp; bukti\"` without raw `\"Catatan & bukti\"`); use distinct AC29 requested/prepared quantities on `PACKING_LIST` and AC30 partial-receipt quantities (`sent_qty: 35, received_qty: 30, free_qty: 5`, receipt `qty: 30`) on `RECEIPT_PROOF` asserting rendered `35`, `30`, and `5` values; and cover both `RETURN` and `LOSS` resolution reasons plus an open-difference `DIFFERENCE_REPORT` case with `resolutions: []` and `free_qty > 0`."

- id: R5-F4
  severity: medium
  rule: FS10, FQ07, FD05
  path: apps/web/src/test/warehouse/transfer/use.transfer.test.tsx:122-145, 207-223
  evidence: "Parts of S4-F2 remain defective. (1) In both `useActionTransferRequestSend` (lines 134, 140-141) and `useActionTransferSubmitCreated` (lines 214, 219-220), the changed-payload mutation runs *after* a successful call that already cleared `pending.current = null` in `onSuccess` (`use.transfer.ts:109, 141`), so neither test actually exercises payload-change key replacement while a failed pending key is active (`pending.current?.fingerprint !== fingerprint`). Because `useActionTransferSubmitCreated` has its own `pending` ref outside `useTransferAction`, a broken implementation that ignored payload changes on retry would still pass. (2) `useActionTransferRequestSend` (lines 131-144) never asserts `expect(invalidate).not.toHaveBeenCalled()` after the failed first call before the succeeding retry, and line 140 runs after `mockResolvedValueOnce` (line 125) is already exhausted."
  fix: "Test payload-change key replacement after a failed call (before any succeeding call clears `pending.current`) in both `useActionTransferRequestSend` and `useActionTransferSubmitCreated`; assert `expect(invalidate).not.toHaveBeenCalled()` immediately after the failed call in `useActionTransferRequestSend`; and mock a resolved response for every succeeding call."

- id: R5-F5
  severity: medium
  rule: FS10, FQ07
  path: apps/web/src/test/warehouse/transfer/policy/use.policy.test.tsx:32, 51-65
  evidence: "S4-F7 is only partially fixed. At lines 54-64, call 0 fails (setting `pending.current`), call 1 succeeds (clearing `pending.current = null` in `use.policy.ts:22`), and only then does call 2 change `reason` to `\"SOP revisi\"` (line 63). Because `pending.current` is already `null` after line 58, lines 63-64 never test payload-change key replacement while a failed pending key is active (`pending.current?.fingerprint !== fingerprint` in `use.policy.ts:19`). In addition, line 32 calls `result.current.mutateAsync(...)` outside `act(...)`, line 60 duplicates line 56's `errorAtom` assertion, and line 63 runs after `mockResolvedValueOnce(policy)` (line 51) is exhausted."
  fix: "Wrap line 32 in `act(...)`; mock a failed call with `body` followed by a call with `{ ...body, reason: \"SOP revisi\" }` *before* any succeeding call and assert a new UUID `idempotency_key`; remove the duplicate `errorAtom` assertion at line 60; and ensure every call has an explicit mock resolution."

- id: R5-F6
  severity: low
  rule: FQ01, FF02
  path: apps/web/src/test/warehouse/transfer/transfer-form.schema.test.ts:27-33, 45-48
  evidence: "The delta deleted the empty-items negative case (`items: []`, previously line 12) without replacing it. In addition, lines 28 (101 lines) and 32 (`qty: 0`) still assert only `.success === false` without checking issue paths or Indonesian messages, and line 47 asserts `message: expect.any(String)` instead of the shared `StockNotesSchema` message (`\"Catatan maksimal 2.000 karakter\"`)."
  fix: "Restore the `items: []` test asserting `{ path: [\"items\"], message: \"Minimal 1 baris\" }`, assert exact paths/messages for the 101-line (`\"Maksimal 100 baris\"`) and `qty: 0` cases, and assert `\"Catatan maksimal 2.000 karakter\"` for 2001-character notes."

Coverage:
- `/private/tmp/warehouse-transfer/code-fe-r2/prev.md` (lines 1-496)
- `/private/tmp/warehouse-transfer/code-fe-r2/r5/delta.diff` (lines 1-627)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/policy/components/policy-card.test.tsx` (lines 1-60)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/policy/use.policy.test.tsx` (lines 1-66)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/transfer-form.schema.test.ts` (lines 1-49)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/transfer-print.test.ts` (lines 1-52)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/transfer.routes.test.ts` (lines 1-75)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/use.transfer.test.tsx` (lines 1-268)
- Context files read:
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/policy/components/policy-card.tsx` (lines 1-80)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/policy/use.policy.ts` (lines 1-25)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/policy/policy.queries.ts` (lines 1-5)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/transfer-form.schema.ts` (lines 1-29)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/transfer-print.ts` (lines 1-56)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/use.transfer.ts` (lines 1-161)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/transfer.queries.ts` (lines 1-31)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/transfer.labels.ts` (lines 1-46)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/app/(application)/warehouse/transfer/{index,new,$slug/index,$slug/edit,$slug/prepare,$slug/receive}.tsx`
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/auth/{require-permission,auth.store}.ts`
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/shared/permissions.ts`
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/packages/shared/src/warehouse/transfer/transfer.schema.ts` (lines 1-300)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/packages/shared/src/inventory/stock-condition/stock-condition.schema.ts` (lines 1-80)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.agents/skills/frontend-dev-flow/references/rules.md` (lines 1-142)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/warehouse/transfer/README.md` (lines 151-447)

Limitations:
- Read-only review under the NO-SHELL rule: could not execute Vitest (`test:logic` / `test:ui`), TypeScript typecheck, convention/arch checks, or git commands.
- Scoped strictly to slice r5's six test files; production defects observed in context files outside this slice (such as `transfer-print.ts:45` still outputting raw `resolution.status`) belong to other slices and were not reported here.

