# CODE review r4 — warehouse-transfer, track fe

- Reviewed commit: `d46b9cde7` (delta `a894e39b8..d46b9cde7`, 2 slices)
- Builder: `codex:gpt-6-luna`. Reviewer: `agy:gemini-4-neon-high`.
- Round: 4 of 5. Verdict: p2 APPROVED; p1 REVISE (2 medium, both in the item picker of `transfer-form.tsx`). Both accepted.

## Slice p1

Verdict: REVISE
Summary: [Certain] Confirmed fixed in slice p1: `Q1-F1`, `Q1-F2`, `Q1-F4`, `Q1-F5`, `Q1-F6`, `Q1-F7`, and the component-side `IN_TRANSIT` gate on `Selesaikan Selisih` noted in `Q3-F2`. Revision is required because the `transfer-form.tsx` delta for `Q1-F3` introduced a medium regression that drops the label and stock counts immediately after selecting any server-searched item outside the default options page (`P1-F1`), and leaves `Q1-F3` partially unfixed by leaking all selected rows into every row's search dropdown while keeping `useEffect` state copying (`P1-F2`).

Findings:
- id: P1-F1
  severity: medium
  rule: BR1, ui.md, FT05
  path: apps/web/src/features/warehouse/transfer/components/transfer-form.tsx:41-52,100-104
  evidence: Line 45 only inserts an item from `itemOptions.data` into `knownOptions` when its slug is already in `selectedSlugs`. When a user searches for an item not present on the default (`search: undefined`) page and clicks it, `SelectForm` (`apps/web/src/components/ui/form/select.tsx:149-153`, `74-77`) synchronously runs `field.onChange(option.value)`, `onValueChange?.(...)`, and `handleOpenChange(false)` → `onSearchChange("")` (`setItemSearch("")`) in the same React event batch. On that batched render, `itemSearch` is already `""`, so `useTransferItemOptions` immediately switches back to the cached default `search: undefined` result (or `undefined` while loading) before the `useEffect` at lines 41-52 runs; the clicked option is absent from both `current` and `itemOptions.data`, so it is never saved into `knownOptions`. As a result, `options.find(...)` returns `undefined`, `SelectForm` (`select.tsx:79-80`) reverts to placeholder `"Pilih barang"`, and line 104 renders `Jumlah (stok 0)` despite the item being selected.
  fix: Capture options synchronously in event handlers instead of `useEffect`: on each row's item `SelectForm`, pass an `onValueChange={(slug) => ...}` (which runs in `select.tsx:151` before `handleOpenChange(false)` resets `itemSearch`) that snapshots the picked item from `itemOptions.data` into a `selectedOptions` map, and snapshot any already-selected rows present in `itemOptions.data` inside the `onSearchChange` wrapper before calling `setItemSearch`. Clear `selectedOptions` (and `itemSearch`) in the `entity_type` and `source_warehouse_slug` `onValueChange` handlers (lines 90-91).

- id: P1-F2
  severity: medium
  rule: FT05, ui.md
  path: apps/web/src/features/warehouse/transfer/components/transfer-form.tsx:41-56,102
  evidence: Incomplete fix for `Q1-F3`: (1) lines 53-56 merge every row's `knownOptions` into one shared `options` array passed to every row's `SelectForm` at line 102. Because `SelectForm` disables local filtering whenever `onSearchChange` is set (`select.tsx:82-86`), any item selected in another row remains listed in every other row's dropdown regardless of the search text and suppresses `CommandEmpty` ("No results found") when server search returns `[]`. (2) Lines 41-52 still use `useEffect` to copy query/prop data into component state (`FT05`), and lines 46-49 still read `transfer?.items` without gating on `entity === transfer.entity_type && source === transfer.source_warehouse.slug`.
  fix: Remove the `useEffect` at lines 41-52 (using the event-handler `selectedOptions` map from `P1-F1`), derive a `transfer?.items` fallback map during render only when `transfer && entity === transfer.entity_type && source === transfer.source_warehouse.slug`, and compute each row's `SelectForm` `options` as `(itemOptions.data ?? [])` prepended with only that row's own `row.item_slug` option (if missing from `itemOptions.data`).

Coverage:
- `/private/tmp/warehouse-transfer/code-fe-r4/prev.md` (lines 1-232)
- `/private/tmp/warehouse-transfer/code-fe-r4/p1/delta.diff` (lines 1-181)
- Slice files read in full at `d46b9cde7`:
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/transfer-decision-dialog.tsx` (lines 1-65)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/transfer-detail-sections.tsx` (lines 1-84)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx` (lines 1-98)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/transfer-form.tsx` (lines 1-113)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/use.transfer.ts` (lines 1-164)
- Context and reference files read:
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/lib/utils/error.ts` (lines 1-126)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/lib/utils/index.ts` (lines 1-81)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/components/ui/dialog/dialog.confirm.tsx` (lines 1-90)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/components/ui/form/select.tsx` (lines 1-200)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/transfer.service.ts` (lines 1-55)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/transfer.queries.ts` (lines 1-31)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.agents/skills/frontend-dev-flow/references/rules.md` (lines 1-142)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/DESIGN.md` (lines 501-800)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/warehouse/transfer/ui.md` (lines 151-278)

Limitations:
- Read-only review under the NO-SHELL rule: could not execute TypeScript typecheck, convention/arch checks, or Vitest suites.
- Scoped strictly to slice p1's five files; test updates (`Q3-F1`–`Q4-F2`) belong to slice p2.

## Slice p2

Verdict: APPROVED
Summary: [Certain] Confirmed fixed in slice p2: `Q3-F1` (same-payload retry key reuse, changed-payload key replacement, and strict UUID regex; low duplicate-assertion leftover `P2-F1`), `Q3-F2`, `Q3-F3`, `Q3-F4`, `Q4-F1`, and `Q4-F2`, along with accurate regression tests covering `Q1-F1`, `Q1-F2`, `Q1-F3`, `Q1-F4`, `Q1-F5`, `Q1-F6`, and `Q1-F7`. No high or medium findings remain open in the delta or outside it.

Findings:
- id: P2-F1
  severity: low
  rule: -
  path: apps/web/src/test/warehouse/transfer/policy/use.policy.test.tsx:56,59,63,65
  evidence: In `reads policy through query factory and reports mutation failures without invalidating`, line 63 duplicates `expect(updatePolicy.mock.calls[1]?.[0].idempotency_key).toBe(retryKey)` already asserted on line 59, and line 65 retains the duplicate `expect(store.get(errorAtom)).toMatchObject({ message: "Server down" })` (already asserted on line 56 and flagged for removal in `Q3-F1`) after the third mutation succeeds.
  fix: Remove lines 63 and 65 in `apps/web/src/test/warehouse/transfer/policy/use.policy.test.tsx`.

Coverage:
- `/private/tmp/warehouse-transfer/code-fe-r4/prev.md` (lines 1-232)
- `/private/tmp/warehouse-transfer/code-fe-r4/p2/delta.diff` (lines 1-304)
- Slice files read in full at `d46b9cde7`:
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/components/transfer-decision-dialog.test.tsx` (lines 1-56)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/components/transfer-detail.test.tsx` (lines 1-272)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/components/transfer-form-screen.test.tsx` (lines 1-131)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/components/transfer-form.test.tsx` (lines 1-111)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/policy/use.policy.test.tsx` (lines 1-82)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/transfer-print.test.ts` (lines 1-73)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/use.transfer.test.tsx` (lines 1-311)
- Context and rule files read:
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.agents/skills/frontend-dev-flow/references/rules.md` (lines 1-142)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/{transfer-decision-dialog,transfer-detail,transfer-detail-sections,transfer-form,transfer-prepare}.tsx`
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/{use.transfer.ts,transfer-print.ts,policy/use.policy.ts}`
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/lib/utils/{error.ts,print-report.ts}` (lines 1-126 and 315-431)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/components/ui/form/select.tsx` (lines 1-150)

Limitations:
- Read-only review under the NO-SHELL rule: could not execute Vitest (`test:logic` / `test:ui`), TypeScript typecheck, convention/arch checks, or git commands.
- Scoped strictly to slice p2's seven test files; production component and hook changes belong to slice p1.

