# CODE review r3 — warehouse-transfer, track fe

- Reviewed commit: `a894e39b8` (delta `e51a47ea0..a894e39b8`, 4 slices)
- Builder: `codex:gpt-6-luna`. Reviewer: `agy:gemini-4-neon-high` (AGY 1.5.12, `--mode plan --sandbox`).
- Round: 3 of 5. Verdict: q2 APPROVED; q1, q3, q4 REVISE. 2 high, 4 medium, 7 low. All accepted.

## Slice q1

Verdict: REVISE
Summary: [Certain] Confirmed fixed in slice q1: `R1-F1` (core error swallow; low follow-up `Q1-F4`), `R1-F4`, `R1-F5`, `R1-F6` (low float-rounding follow-up `Q1-F7`), `R1-F7`, `R2-F1`, `R2-F2`, `R2-F3`, `R2-F5` (in `transfer-list-table.tsx`, `transfer-list.tsx`, and `transfer-form.tsx`), and `R2-F7`. Revision is required because 2 high and 1 medium regressions were introduced by the delta: moving `Kirim`, loss `Setujui`, and resolution `Batalkan` to `ConfirmDialog` while their hooks still suppress `400`/`409`/`422` toasts (`inlineErrors = true`) silently swallows API errors (`Q1-F1`, `Q1-F2`), and `TransferForm`'s `knownOptions` cache breaks server-side search filtering and leaks stale items/stock across entity-type and warehouse changes (`Q1-F3`).

Findings:
- id: Q1-F1
  severity: high
  rule: FD03
  path: apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx:58,97
  evidence: Line 97 switches `Kirim` from `TransferDecisionDialog` to `ConfirmDialog`, while `useActionTransferSend(slug, dialog === "send")` (`use.transfer.ts:156`) still passes `inlineErrors = true`, suppressing `errorAtom` toasts for `[400, 409, 422]` (`use.transfer.ts:125`). When `send.mutateAsync` fails with any `400` other than `STOCK_INSUFFICIENT`, any `409` (`STALE_VERSION`, `STOCK_TRANSFER_STATE_INVALID`, `IDEMPOTENCY_CONFLICT`), or `422`, line 97 rethrows `error`, and `ConfirmDialog` (`dialog.confirm.tsx:52`) catches it in an empty `catch {}` block with no error UI—leaving the dialog open with zero visible feedback.
  fix: In `transfer-detail.tsx:97`, before rethrowing non-`STOCK_INSUFFICIENT` errors (or when `error instanceof ApiClientError && [400, 409, 422].includes(error.status)`), call `setError({ message: error instanceof Error ? error.message : "Gagal mengirim transfer" })` or render an inline alert inside `ConfirmDialog` `children`.

- id: Q1-F2
  severity: high
  rule: FD03, AC23
  path: apps/web/src/features/warehouse/transfer/components/transfer-detail-sections.tsx:45,48,55-56
  evidence: Lines 55–56 switch loss `Setujui` (`approveOpen`) and resolution `Batalkan` (`cancelOpen`) from `TransferDecisionDialog` to `ConfirmDialog`, while `useActionTransferApproveLoss` (`use.transfer.ts:162`) and `useActionTransferCancelResolution` (`use.transfer.ts:164`) still pass `inlineErrors = true` (suppressing `errorAtom` toasts for `[400, 409, 422]` at `use.transfer.ts:125`). Because `ConfirmDialog` (`dialog.confirm.tsx:52`) catches rejected `onConfirm` promises without rendering an error, any `409` (including BR17/AC23 `STOCK_TRANSFER_ACTOR_INVALID` when a loss recorder or receipt checker clicks `Setujui`, plus `STALE_VERSION` and `STOCK_TRANSFER_STATE_INVALID`), `400`, or `422` failure is completely swallowed.
  fix: Change `inlineErrors` to `false` on `useActionTransferApproveLoss` and `useActionTransferCancelResolution` in `use.transfer.ts:162,164` so `onError` surfaces failures via `errorAtom` (matching `dialog.confirm.tsx:53`), or catch errors in `ResolutionRow` and render them inside `ConfirmDialog` `children`.

- id: Q1-F3
  severity: medium
  rule: FT05, BR1, ui.md
  path: apps/web/src/features/warehouse/transfer/components/transfer-form.tsx:38-44,78-79,90
  evidence: The new `knownOptions` state cache introduces two defects: (1) `SelectForm` (`select.tsx:82-86`) disables local filtering whenever `onSearchChange` is passed (`canSearching && !onSearchChange` is `false`). Because line 40 merges every `itemOptions.data` response into `knownOptions` and line 90 passes the entire accumulated `options` array to `SelectForm`, typing a search query never narrows the dropdown list. (2) `knownOptions` is never cleared when `entity_type` (line 78) or `source_warehouse_slug` (line 79) changes, and line 42 merges `transfer?.items` regardless of current `entity`/`source`, so switching `RM` ↔ `FG` or switching `source_warehouse_slug` leaves wrong-entity items and stale stock counts from the previous warehouse selectable in the dropdown.
  fix: Clear `knownOptions` whenever `entity_type` or `source_warehouse_slug` changes (or scope it by `${entity}:${source}`), and seed `transfer?.items` only when `entity === transfer.entity_type && source === transfer.source_warehouse.slug`. Pass `(itemOptions.data ?? [])` plus only the row's currently selected option from `knownOptions` (if missing from the active search results) to `SelectForm` so server search filters the list while keeping selected labels and stock counts visible.

- id: Q1-F4
  severity: low
  rule: FT01, FF06
  path: apps/web/src/features/warehouse/transfer/components/transfer-decision-dialog.tsx:43-48
  evidence: Because `handleApiFormError` (`apps/web/src/lib/utils/error.ts:91`) falls back on `null` via `??`, line 45 returns `"root.server" as never` (an untyped cast bypassing `Path<DecisionFormValues>`). Since `"root.server"` is always truthy, `handleApiFormError` never enters `else if (options?.onUnmappedIssue)`, making `unmappedMessages` and `onUnmappedIssue` (lines 43, 46, 48) dead code; if `error.body.details` contains multiple unmapped issues, later issues overwrite earlier ones on `root.server` instead of joining with `" · "`.
  fix: Pass a wrapper `setError` callback to `handleApiFormError` that routes `"reason"` (when `requiresReason`) to `form.setError("reason", err)` and pushes all other messages into `unmappedMessages` (alongside `onUnmappedIssue`), then call `form.setError("root.server", { message: unmappedMessages.join(" · ") })` without `as never`.

- id: Q1-F5
  severity: low
  rule: DS-M03, ui.md
  path: apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx:43-45,98-99
  evidence: Clicking `"Batalkan"` opens `ConfirmDialog` (`cancelConfirmOpen`, title `"Batalkan Transfer Stok <doc>?"`, buttons `"Batalkan Transfer Stok"` / `"Kembali"`), and confirming it immediately opens a second identically-titled `TransferDecisionDialog` (`cancelReasonOpen`, title `"Batalkan Transfer Stok <doc>?"`, buttons `"Batalkan Transfer Stok"` / `"Kembali"` plus `"Alasan"`), requiring two consecutive confirmation clicks instead of one dialog (`ui.md:275`); `"cancel"` in `dialog` state (line 43) is now unused.
  fix: Consolidate cancellation into a single dialog (either collect `"Alasan"` inside `ConfirmDialog` `children` or open destructive `TransferDecisionDialog` directly) and remove the unused `"cancel"` member from `dialog`'s state type.

- id: Q1-F6
  severity: low
  rule: DS-W04
  path: apps/web/src/features/warehouse/transfer/components/transfer-detail-sections.tsx:55
  evidence: Loss approval `ConfirmDialog` passes `cancelLabel="Kembali"` alongside `confirmLabel="Setujui"`. Under `DS-W04`, confirmation buttons use the action verb and `"Batal"`; `"Kembali"` is reserved for business cancellations (`"Batalkan <objek>"`).
  fix: Omit `cancelLabel="Kembali"` on line 55 so `ConfirmDialog` defaults to `"Batal"`.

- id: Q1-F7
  severity: low
  rule: FD08
  path: apps/web/src/features/warehouse/transfer/components/transfer-detail-sections.tsx:22
  evidence: `{item.sent_qty - item.received_qty - item.returned_qty - item.lost_qty}` performs raw IEEE-754 subtraction on 2-decimal RM quantities (for example `0.3 - 0.1 - 0.2 === -2.7755575615628914e-17`), which can render scientific notation or floating-point noise in the `Selisih` cell.
  fix: Normalize or format the difference (for example `Number((item.sent_qty - item.received_qty - item.returned_qty - item.lost_qty).toFixed(2)) + 0` or `formatQuantity(...)`).

Coverage:
- `/private/tmp/warehouse-transfer/code-fe-r3/prev.md` (lines 1-354)
- `/private/tmp/warehouse-transfer/code-fe-r3/q1/delta.diff` (lines 1-396)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/components/ui/dialog/dialog.confirm.tsx` (lines 1-90)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/transfer-decision-dialog.tsx` (lines 1-61)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/transfer-detail-sections.tsx` (lines 1-58)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx` (lines 1-102)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/transfer-form.tsx` (lines 1-101)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/transfer-list-table.tsx` (lines 1-36)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/transfer-list.tsx` (lines 1-71)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/transfer-prepare.tsx` (lines 1-83)
- Context/rules/docs read: `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/lib/utils/error.ts` (lines 1-126), `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/transfer.labels.ts` (lines 1-71), `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/use.transfer.ts` (lines 1-164), `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/components/ui/form/select.tsx` (lines 1-150), `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/components/ui/status-pill.tsx` (lines 1-20), `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/components/transfer-detail.test.tsx` (lines 1-250), `ERP-FLAMBOYAN-whtransfer-fe/packages/shared/src/warehouse/transfer/transfer.schema.ts` (lines 1-300), `ERP-FLAMBOYAN-whtransfer-be/apps/api/src/modules/application/warehouse/transfer/transfer.service.ts` (lines 1-678), `ERP-FLAMBOYAN-whtransfer-be/apps/api/src/modules/application/warehouse/transfer/internal/transfer.shared.ts` (lines 1-450), `ERP-FLAMBOYAN-whtransfer-be/apps/api/src/lib/stock-ledger.ts` (lines 1-150), `transaction/.agents/skills/frontend-dev-flow/references/rules.md` (lines 1-142), `transaction/docs/DESIGN.md` (lines 501-750), `transaction/docs/modules/warehouse/transfer/{ui,api,data,flow}.md`, `transaction/docs/modules/warehouse/transfer/README.md` (lines 151-447).

Limitations:
- Read-only review under the NO-SHELL rule: could not run `bun run --cwd apps/web check`, TypeScript typecheck, convention/arch checks, or Vitest suites.
- Scoped strictly to slice q1's 8 files; fixes in other slices (`use.transfer.ts`, `transfer.labels.ts`, `transfer-resolution-dialog.tsx`, `warehouse-transfer-section.tsx`, `policy-card.tsx`, and test files) are left to their respective slices. Note that backend `transfer.service.ts:675-676` requires an accepted receipt (or a resolution) before `DIFFERENCE_REPORT` succeeds, whereas `transfer-detail.tsx:81` follows Round 2 `R1-F4`'s exact prescription (`transfer.summary.total_open > 0 || (transfer.resolutions?.length ?? 0) > 0`).

## Slice q2

Verdict: APPROVED
Summary: [Certain] Confirmed fixed in slice q2: `R2-F4` (`transfer-resolution-dialog.tsx`), `R2-F5` (for `warehouse-transfer-section.tsx`), `R2-F6` (`warehouse-transfer-section.tsx`), `R3-F1` (`policy-card.tsx`), `R3-F2` (`transfer-print.ts`), `R3-F3` and `R3-F4` (`transfer.labels.ts`, with all 17 backend `writeEvent` actions verified against `transfer.service.ts` and all 8 status classes verified against `styles.css` semantic tokens), and `R3-F5` (`use.transfer.ts` using exported `forecastKeys`, `forecastOthersKeys`, and `forecastRmKeys` without introducing a `warehouse <-> inventory` cycle). No defects were introduced by the delta, and no high-severity outside-delta defects were found.

Findings:
(none)

Coverage:
- `/private/tmp/warehouse-transfer/code-fe-r3/prev.md` (lines 1-354)
- `/private/tmp/warehouse-transfer/code-fe-r3/q2/delta.diff` (lines 1-183)
- Slice files read in full at `a894e39b8`:
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/transfer-resolution-dialog.tsx` (lines 1-58)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/warehouse-transfer-section.tsx` (lines 1-87)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/policy/components/policy-card.tsx` (lines 1-80)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/transfer-print.ts` (lines 1-56)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/transfer.labels.ts` (lines 1-71)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/use.transfer.ts` (lines 1-164)
- Context and reference files read:
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.agents/skills/frontend-dev-flow/references/rules.md` (lines 1-142)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/DESIGN.md` (lines 451-600)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/styles.css` (lines 1-150)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/arch/palette.arch.test.ts` (lines 1-98)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/arch/layers.arch.test.ts` (lines 1-42)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/lib/utils/error.ts` (lines 1-126)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/lib/utils/index.ts` (lines 1-81)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/components/ui/status-pill.tsx` (lines 1-20)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/components/ui/alert.tsx` (lines 1-60)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/components/ui/button.tsx` (lines 1-77)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/policy/use.policy.ts` (lines 1-25)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/transfer-prepare.tsx` (lines 1-83)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx` (lines 1-102)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/transfer-detail-sections.tsx` (lines 1-58)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/transfer-list-table.tsx` (lines 1-36)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/forecast/forecast.queries.ts` (lines 1-46)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/forecast/others/others.queries.ts` (lines 1-37)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/forecast/rm/rm.queries.ts` (lines 1-98)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/inventory/rm/stock/use.stock.ts` (lines 1-150)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/inventory/rm/stock/stock.queries.ts` (lines 1-17)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/inventory/fg/stock/use.stock.ts` (lines 1-150)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/inventory/fg/stock/stock.queries.ts` (lines 1-17)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/inventory/fg/stock/reject/use.reject.ts` (lines 1-150)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/qc/handover/use.handover.ts` (lines 1-100)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/packages/shared/src/warehouse/transfer/transfer.schema.ts` (lines 151-300)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/packages/shared/src/warehouse/transfer/policy/policy.schema.ts` (lines 1-37)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/apps/api/src/modules/application/warehouse/transfer/transfer.service.ts` (lines 1-678)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/apps/api/src/modules/application/warehouse/transfer/policy/policy.service.ts` (lines 1-94)

Limitations:
- Read-only review under the NO-SHELL rule: could not execute `bun run --cwd apps/web check`, TypeScript typecheck, convention/arch checks, or Vitest suites.
- Scoped strictly to slice q2's six files; remaining files referenced in `R2-F5` (`transfer-list.tsx`, `transfer-form.tsx`, `transfer-list-table.tsx`) and other round 2 findings belong to other slices.

## Slice q3

Verdict: REVISE
Summary: [Certain] Confirmed fixed in slice q3: `R4-F3` (`transfer-decision-dialog.test.tsx`) and `R4-F4` (`detail.test.tsx`), plus the new regression tests in `transfer-form-screen.test.tsx`, `transfer-list.test.tsx`, and `policy-card.test.tsx`, and the core parts of `R4-F1` and `R4-F2`. Revision is required because 2 medium findings remain open: `use.policy.test.tsx` (`R5-F5`) deleted its only same-payload retry key-reuse assertion while leaving duplicate assertions, and `transfer-detail.test.tsx` (`R4-F1`) still omits `Selesaikan Selisih` and header mutating actions/links in its `COMPLETED`/`CANCELLED` checks.

Findings:
- id: Q3-F1
  severity: medium
  rule: FS10, FQ07, FQ05
  path: apps/web/src/test/warehouse/transfer/policy/use.policy.test.tsx:51-64
  evidence: "Incomplete fix for `R5-F5` with a test-coverage regression. Replacing the same-payload retry call with `{ ...body, reason: \"SOP revisi\" }` (lines 59-61) removed the only assertion in the file checking that retrying a failed mutation with the same payload reuses `retryKey` (`expect(...idempotency_key).toBe(retryKey)`), so a hook that generates a fresh UUID on every call would pass every test in `use.policy.test.tsx` (`FS10`, `FQ07`, `FQ05`). In addition, line 58 adds a duplicate `expect(invalidate).not.toHaveBeenCalled()` right after line 57, line 63 still retains the duplicate `expect(store.get(errorAtom)).toMatchObject({ message: \"Server down\" })` that `R5-F5` asked to remove, and line 62 uses a loose `/^[0-9a-f-]{36}$/i` regex instead of the UUID regex on line 35."
  fix: "Mock two rejections followed by a resolution on line 51 (`.mockRejectedValueOnce(...).mockRejectedValueOnce(...).mockResolvedValueOnce(policy)`): fail once with `body` (capture `retryKey`), retry with the same `body` and assert `updatePolicy.mock.calls[1]?.[0].idempotency_key === retryKey`, then call with `{ ...body, reason: \"SOP revisi\" }` while `pending.current` is still active and assert a new UUID matching the line 35 regex. Remove the duplicate assertions on lines 58 and 63."

- id: Q3-F2
  severity: medium
  rule: FQ02, FS01
  path: apps/web/src/test/warehouse/transfer/components/transfer-detail.test.tsx:193,224-233
  evidence: "Partially unfixed `R4-F1` (terminal status check). On `COMPLETED` and `CANCELLED` (lines 224-233), `state.permissions` grants all warehouse permissions and `state.hasDifference` is still `true` (`free_qty: 2` from line 17), yet lines 228-231 assert only that `Setujui`, `Tolak`, `Batalkan`, and `Konfirmasi Kembali` are `null`. They omit `Selesaikan Selisih` (which currently renders on `COMPLETED`/`CANCELLED` via `transfer-detail-sections.tsx:22` because `free_qty > 0` is not gated on `transferStatus === \"IN_TRANSIT\"`), as well as mutating header buttons (`Ajukan`, `Ajukan Persetujuan`, `Kirim`, `Ubah Persiapan`) and action links (`Ubah`, `Siapkan`, `Catat Penerimaan`)."
  fix: "In the `COMPLETED`/`CANCELLED` loop (lines 225-233), assert that no mutating action buttons (`Ajukan`, `Ajukan Persetujuan`, `Setujui`, `Tolak`, `Kirim`, `Batalkan`, `Ubah Persiapan`, `Selesaikan Selisih`, `Konfirmasi Kembali`) or action links (`Ubah`, `Siapkan`, `Catat Penerimaan`) render (resetting `state.hasDifference = false` only if `transfer-detail-sections.tsx:22` is not intended to gate `Selesaikan Selisih` on `IN_TRANSIT`, or gating it in the component slice)."

- id: Q3-F3
  severity: low
  rule: FQ02, AC11
  path: apps/web/src/test/warehouse/transfer/components/transfer-form.test.tsx:52-53
  evidence: "Minor leftover from `R4-F2`: lines 52-53 now assert the rejection reason and approver (`Supervisor`) on `PREPARED`, and lines 59-71 test stale-after-approval and absent-rejection cases, but the formatted timestamp rendered by `transfer-prepare.tsx:70` (`formatWib(rejected.created_at)`) is still not asserted."
  fix: "Assert that the rejection `Alert` also includes the formatted WIB timestamp for `2026-01-01T00:00:00Z` (for example using `formatWib(\"2026-01-01T00:00:00Z\")`)."

- id: Q3-F4
  severity: low
  rule: FQ02
  path: apps/web/src/test/warehouse/transfer/components/transfer-detail.test.tsx:17,92-98
  evidence: "In the mock fixture (line 17), `summary.total_requested` and `summary.total_prepared` are both hardcoded to `5`. When lines 92-98 open cancellation in `DRAFT` and assert `TRF-001 · 5 barang`, the test cannot detect a regression where `DRAFT` displays `total_prepared` (`0` before preparation) instead of `total_requested`."
  fix: "Use distinct `total_requested` and `total_prepared` values in the fixture (e.g. `total_prepared: state.status === \"DRAFT\" ? 0 : 5` while `total_requested: 5`) so line 98 proves `DRAFT` cancellation uses `total_requested`."

Coverage:
- `/private/tmp/warehouse-transfer/code-fe-r3/prev.md` (lines 1-354)
- `/private/tmp/warehouse-transfer/code-fe-r3/q3/delta.diff` (lines 1-431)
- Slice files (all read in full at `a894e39b8`):
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/components/detail.test.tsx` (lines 1-162)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/components/transfer-decision-dialog.test.tsx` (lines 1-56)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/components/transfer-detail.test.tsx` (lines 1-261)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/components/transfer-form-screen.test.tsx` (lines 1-106)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/components/transfer-form.test.tsx` (lines 1-109)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/components/transfer-list.test.tsx` (lines 1-97)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/policy/components/policy-card.test.tsx` (lines 1-73)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/policy/use.policy.test.tsx` (lines 1-66)
- Context and rule files read:
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/{transfer-detail,transfer-detail-sections,transfer-prepare,transfer-decision-dialog,transfer-resolution-dialog,transfer-form,transfer-list,warehouse-transfer-section}.tsx`
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/transfer.labels.ts`
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/policy/{use.policy.ts,components/policy-card.tsx}`
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/components/ui/dialog/dialog.confirm.tsx`
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.agents/skills/frontend-dev-flow/references/rules.md` (lines 1-142)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/warehouse/transfer/ui.md` (lines 120-200)

Limitations:
- Read-only review under the NO-SHELL rule: could not execute Vitest (`test:logic` / `test:ui`), TypeScript typecheck, convention/arch checks, or git commands.
- Scoped strictly to slice q3's 8 test files; defects observed in production components read for context (such as `transfer-detail-sections.tsx:22` not gating `Selesaikan Selisih` on `transferStatus === "IN_TRANSIT"`) belong to other slices and are not filed as standalone findings here.

## Slice q4

Verdict: REVISE
Summary: [Certain] Confirmed fixed in slice q4: `R5-F1`, `R5-F2` (`transfer.routes.test.ts`), `R5-F3` (`transfer-print.test.ts`, with a low-severity substring-match follow-up), and `R5-F6` (`transfer-form.schema.test.ts`), plus the `useActionTransferRequestSend` and payload-change-before-success portions of `R5-F4` (`use.transfer.test.tsx`). Revision is required because the delta introduced a medium-severity regression in `use.transfer.test.tsx`: editing `useActionTransferSubmitCreated`'s first test deleted its unchanged-retry idempotency key-reuse assertion while duplicating the new payload-change-before-success test.

Findings:
- id: Q4-F1
  severity: medium
  rule: FS10, FQ07, FQ05
  path: apps/web/src/test/warehouse/transfer/use.transfer.test.tsx:218-241
  evidence: "Delta regression while addressing R5-F4: in `useActionTransferSubmitCreated`'s first test (`\"reuses key for unchanged retry and replaces it after payload changes\"`, lines 218-232), line 225 changed the retry payload from `variables` to `{ ...variables, expected_version: 3 }` and line 228 changed `.toBe(firstKey)` to `.not.toBe(firstKey)`, while lines 234-241 added a second test covering the exact same failed-call-then-changed-payload scenario. Because `useActionTransferSubmitCreated` maintains its own `pending` ref outside `useTransferAction` (`apps/web/src/features/warehouse/transfer/use.transfer.ts:132-150`), no test in the suite now verifies idempotency key reuse on an unchanged retry for `useActionTransferSubmitCreated`—generating a fresh UUID on every call would pass."
  fix: "Restore unchanged retry in the first test at lines 224-232: retry with `variables` on line 225 and assert `expect(action.mock.calls[1]?.[1].idempotency_key).toBe(firstKey)` on line 228, then assert a third post-success call generates a new key (`not.toBe(firstKey)`). Keep the second test at lines 234-241 to cover failed-key replacement when the payload changes before success."

- id: Q4-F2
  severity: low
  rule: FQ01
  path: apps/web/src/test/warehouse/transfer/transfer-print.test.ts:24,49
  evidence: "The new bare substring checks `expect(html).toContain(\"40\")` (line 24, `PACKING_LIST`) and `expect(html).toContain(\"5\")` (line 49, `RECEIPT_PROOF`) match static HTML/CSS emitted by `renderDocumentPrintHtml` (`min-width: 140px;` at `apps/web/src/lib/utils/print-report.ts:373`, `padding: 5px 8px;` at `print-report.ts:377`, and `\"5\"` inside `\"35\"`), so both assertions still pass even if the `Diminta` (`40`) or `Sisa` (`5`) quantity cell renders a wrong value or is omitted."
  fix: "Assert the rendered numeric table cells instead of bare digits, e.g., `expect(html).toContain('<td class=\"num\">40</td>')` and `expect(html).toContain('<td class=\"num\">35</td>')` on `PACKING_LIST`, and `'<td class=\"num\">35</td>'`, `'<td class=\"num\">30</td>'`, and `'<td class=\"num\">5</td>'` on `RECEIPT_PROOF`."

Coverage:
- `/private/tmp/warehouse-transfer/code-fe-r3/prev.md` (lines 1-354)
- `/private/tmp/warehouse-transfer/code-fe-r3/q4/delta.diff` (lines 1-230)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/transfer-form.schema.test.ts` (lines 1-56)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/transfer-print.test.ts` (lines 1-73)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/transfer.routes.test.ts` (lines 1-78)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/use.transfer.test.tsx` (lines 1-286)
- Context and rules read:
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/transfer-form.schema.ts` (lines 1-29)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/transfer-print.ts` (lines 1-56)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/transfer.labels.ts` (lines 1-71)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/use.transfer.ts` (lines 1-164)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/lib/utils/print-report.ts` (lines 250-431)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/app/(application)/warehouse/transfer/{index.tsx,new.tsx,$slug/index.tsx}`
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/auth/require-permission.ts` (lines 1-47)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/packages/shared/src/warehouse/transfer/transfer.schema.ts` (lines 1-150)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/packages/shared/src/inventory/stock-condition/stock-condition.schema.ts` (lines 1-100)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/packages/shared/src/purchase/po/po.schema.ts` (lines 1-60)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.agents/skills/frontend-dev-flow/references/rules.md` (lines 1-142)

Limitations:
- Read-only review under the NO-SHELL rule: could not execute Vitest (`test:logic` / `test:ui`), TypeScript typecheck, convention/arch checks, or git commands.
- Scoped strictly to slice q4's four test files; `R5-F5` (`policy/use.policy.test.tsx`) and production files belong to other slices and were not audited for standalone findings.

