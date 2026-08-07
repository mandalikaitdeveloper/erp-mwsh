# FG Forecast Active — List Display Conditional Columns & Controls

**Date:** 2026-08-07  
**Branch:** `feature/fg-forecast-active-list`  
**Status:** Draft

## Context

`fg_forecast_active` boolean setting already persists in `ForecastSetting` (committed to `main`; see `docs/superpowers/specs/2026-08-06-forecast-settings-fg-active-mape-design.md`). This spec gates visibility of FG list (`apps/web/src/features/forecast/components/index.tsx`) columns and action controls on that setting — when `false` (nonaktif), the table shows only Sales History for audit/reference; when `true`/loading (aktif), full forecast editing surface.

No enforcement logic yet (no gating runs on this flag server-side) — just UI visibility per user's setting choice. Scope: **FE display only**, zero BE changes.

## Design

### Column Reduction

`getForecastColumns()` (`columns.tsx`) already accepts `periods: Period[]` (driven by horizon). Extend with new param `fgForecastActive: boolean`:

```ts
export function getForecastColumns({
    periods,
    fgForecastActive,
    onEditSafetyRatio, onRunRow, onResetRow,
    sortBy, sortOrder, onSort,
}: {
    periods: Period[];
    fgForecastActive: boolean;  // ← new
    // rest unchanged
}): ColumnDef<ResponseForecastDTO>[] {
```

When `fgForecastActive === false`, return **only 3 columns:**
1. `fg_code` — `SkuCell` WITHOUT the Run icon trigger (`TrendingUpDown` button hidden)
2. `fg_name` — `Span` + name text
3. `sales-history` — month cells, actual_sales grid, unchanged

When `true` (or param omitted), return the full 10-column set unchanged (zero regression).

### Alert Banner

`ForecastList` component (`apps/web/src/features/forecast/components/index.tsx`):
- Import `useGlobalSettings` from `../settings/use.settings`
- Read `setting.fg_forecast_active` in render
- Render `<Alert>` from `@/components/ui/alert` above `<DataTable>` **only when `setting?.fg_forecast_active === false`**
  - Variant: `"default"` (neutral info tone, not error/warning)
  - Title/Message: "FG Forecast Nonaktif — hanya Kode, Nama FG, dan Sales History yang ditampilkan. Data forecast, safety stock, dan need produce tidak dihitung ulang."
- Loading state: while `useGlobalSettings` is loading (first render or refetch), treat as **aktif** (show full table) — avoids flash-collapse.

### Hidden Controls — When Nonaktif

Conditionally render (ternary/conditional return) when `setting?.fg_forecast_active === false`:

1. **Header "Run Forecast" button** (`<Button>` with `<Play>` icon, `PERMISSIONS.forecast.run`)
   - Hidden entirely
2. **Per-row Run icon** (inside `SkuCell`, `<TrendingUpDown>` button)
   - Hidden (already part of column reduction, but noted explicitly)
3. **Header "Finalize Periode" button** (`<Button>` with `<Lock>` icon, `PERMISSIONS.forecast.finalize`)
   - Hidden entirely
4. **Status filter** (`<SelectFilter>` inside the filter group)
   - Hidden; users can still see which status is filtered (if URL param exists), but cannot change it
5. **Horizon filter** (month/year in the "Periode Mulai" section, NOT the Start Period)
   - `Select` for horizon (`1–12 Bulan` options) — hidden
   - Start month/year selectors — **KEPT** (still drive which 3 actual_sales months show)
6. **Row selection + Bulk actions**
   - `enableMultiSelect={!loading && setting?.fg_forecast_active !== false}`
   - Selection state cleared when `fg_forecast_active` changes
   - `BulkResetConfirmDialog` never opens (no rows selected to trigger it)
   - Selected-row banner (`{selectedIds.length > 0 && ...}`) never renders

### No Backend Changes

- `GET /forecast` endpoint unchanged — still receives `horizon` param, still uses it for forward forecast months
- `fetchSalesHistory` remains hardcoded to 3-month lookback (not driven by `horizon` param)
- `fg_forecast_active` read-only on FE, no new mutations

## Frontend Implementation

### File: `apps/web/src/features/forecast/components/index.tsx`

1. Add import:
   ```ts
   import { useGlobalSettings } from "../settings/use.settings";
   ```

2. Inside `ForecastList()`:
   ```ts
   const { data: setting, isLoading: settingLoading } = useGlobalSettings();
   const fgForecastActive = setting?.fg_forecast_active ?? true; // default aktif
   const isLoading = /* existing isLoading condition */;
   ```

3. Wrap "Run Forecast" & "Finalize Periode" buttons:
   ```ts
   {fgForecastActive && (
       <>
           <Can perm={...}>{/* Finalize btn */}</Can>
           <Can perm={...}>{/* Run Forecast btn */}</Can>
       </>
   )}
   ```

4. Wrap Status filter:
   ```ts
   {fgForecastActive && (
       <div className="...">
           <Label>Status</Label>
           <SelectFilter ... />
       </div>
   )}
   ```

5. Wrap Horizon filter:
   ```ts
   {fgForecastActive && (
       <div className="...">
           <Label>Horizon</Label>
           <Select ... />
       </div>
   )}
   ```

6. Pass to `getForecastColumns()`:
   ```ts
   columns = getForecastColumns({
       periods,
       fgForecastActive,  // ← new param
       // rest unchanged
   });
   ```

7. Pass to `<DataTable>`:
   ```ts
   <DataTable
       enableMultiSelect={fgForecastActive}
       // rest unchanged
   />
   ```

8. Add `<Alert>` above `<DataTable>`:
   ```ts
   {!fgForecastActive && (
       <Alert variant="default" className="mb-4">
           <AlertTitle>FG Forecast Nonaktif</AlertTitle>
           <AlertDescription>
               Hanya Kode, Nama FG, dan Sales History yang ditampilkan. 
               Data forecast, safety stock, dan need produce tidak dihitung ulang.
           </AlertDescription>
       </Alert>
   )}
   ```

9. Clear row selection when setting changes:
   ```ts
   useEffect(() => {
       if (!fgForecastActive) setRowSelection({});
   }, [fgForecastActive]);
   ```

### File: `apps/web/src/features/forecast/components/columns.tsx`

Modify `getForecastColumns()` signature & logic:

```ts
export function getForecastColumns({
    periods,
    fgForecastActive,
    onEditSafetyRatio,
    onRunRow,
    onResetRow,
    sortBy,
    sortOrder,
    onSort,
}: {
    periods: Period[];
    fgForecastActive: boolean;  // ← new
    onEditSafetyRatio: (row: ResponseForecastDTO) => void;
    onRunRow: (row: ResponseForecastDTO) => void;
    onResetRow: (row: ResponseForecastDTO) => void;
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort?: (key: string) => void;
}): ColumnDef<ResponseForecastDTO>[] {
    // When nonaktif, return minimal 3-column set
    if (!fgForecastActive) {
        return [
            {
                id: "fg_code", enableHiding: false,
                header: () => <span className="text-[9px] uppercase">Kode</span>,
                cell: ({ row }) => (
                    <span className="font-mono text-sm font-bold text-foreground">
                        {row.original.fg_code}
                    </span>
                ),
            },
            {
                id: "fg_name", enableHiding: false,
                header: () => <span className="text-[9px] uppercase">Nama FG</span>,
                cell: ({ row }) => (
                    <span className="font-medium text-foreground">
                        {row.original.fg_name}
                    </span>
                ),
            },
            {
                id: "sales-history",
                header: () => <span className="text-[9px] uppercase">Sales History</span>,
                cell: ({ row }) => (
                    <div className="flex items-center gap-2">
                        {row.original.sales_history.map((h) => (
                            <div key={`${h.year}-${h.month}`} className="flex min-w-[64px] flex-col items-center gap-1">
                                <span className="text-[9px] font-medium text-muted-foreground">
                                    {formatForecastPeriod(h.month, h.year)}
                                </span>
                                <div className="flex h-9 w-full items-center justify-center rounded-md border border-info/25 bg-info/10">
                                    <span className="text-[10px] font-bold tabular-nums text-info">
                                        {formatQty(h.actual_sales)}
                                    </span>
                                </div>
                            </div>
                        ))}
                    </div>
                ),
            },
        ];
    }

    // Aktif: return full columns (existing code unchanged)
    const sortProps = { activeSortBy: sortBy, activeSortOrder: sortOrder, onSort: onSort ?? (() => {}) };
    return [
        // ... (all 10 existing columns, unchanged)
    ];
}
```

Modify `SkuCell()` to accept & honor `fgForecastActive` param:

```ts
function SkuCell({
    row,
    onRun,
    fgForecastActive,
}: {
    row: ResponseForecastDTO;
    onRun: (row: ResponseForecastDTO) => void;
    fgForecastActive: boolean;
}) {
    return (
        <div className="flex items-center gap-2">
            {fgForecastActive && (
                <Can perm={PERMISSIONS.forecast.run}>
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <Button
                                variant="outline" size="icon" className="h-7 w-7 bg-primary/5 hover:bg-primary/10 border-primary/20"
                                onClick={() => onRun(row)}
                            >
                                <TrendingUpDown className="size-3.5 text-primary" />
                            </Button>
                        </TooltipTrigger>
                        <TooltipContent side="top">Run Forecast FG ini</TooltipContent>
                    </Tooltip>
                </Can>
            )}
            <span className="font-mono text-sm font-bold text-foreground">{row.fg_code}</span>
        </div>
    );
}
```

Pass `fgForecastActive` in column definition where `SkuCell` is called:

```ts
cell: ({ row }) => <SkuCell row={row.original} onRun={onRunRow} fgForecastActive={fgForecastActive} />,
```

## Testing

### FE: `apps/web/src/test/forecast/components/index.test.tsx`

- **Scenario: `fg_forecast_active === true`**
  - Table renders all 10 columns
  - "Run Forecast" button visible
  - "Finalize Periode" button visible
  - Status filter visible
  - Horizon filter visible
  - Row selection enabled
  - No alert banner

- **Scenario: `fg_forecast_active === false`**
  - Table renders only 3 columns: Kode, Nama FG, Sales History
  - Per-row Run icon hidden
  - "Run Forecast" button hidden
  - "Finalize Periode" button hidden
  - Status filter hidden
  - Horizon filter hidden
  - Row selection disabled
  - Alert banner visible with correct message
  - Start period (month/year) selectors still visible

- **Scenario: `useGlobalSettings` loading**
  - Table shows full 10 columns (aktif default)
  - Alert banner not shown
  - Once data loads, if `fg_forecast_active === false`, table collapses to 3 columns & banner appears

### FE: `apps/web/src/test/forecast/components/columns.test.tsx`

- `getForecastColumns({ ..., fgForecastActive: false })` returns array of 3 column definitions
- `getForecastColumns({ ..., fgForecastActive: true })` returns array of 10 column definitions
- `SkuCell` with `fgForecastActive === false` does not render Run icon
- `SkuCell` with `fgForecastActive === true` renders Run icon

## SOP Compliance — Frontend (`docs/conventions/frontend-sop-design-rules.md`)

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Type safety — no any, as any, Record<string, any> (F001) | yes | `setting?.fg_forecast_active` typed from `ResponseForecastSettingDTO.fg_forecast_active: boolean` (Zod-inferred); no `any` introduced. |
| Return type `unknown` — use specific DTO (F006) | N/A | No new exported function with broad return type. `useGlobalSettings` hook already returns typed `ResponseForecastSettingDTO`. |
| Mutation-hook naming (F002) | N/A | No new mutation hook — reuses existing hooks, no WRITE operation. |
| useMutation explicit generic (F004) | N/A | No new mutation. |
| Component ≤400 lines (F003, advisory) | flagged, not fixed | `index.tsx` currently ~265 lines pre-change; this adds ~50–80 lines (conditionals + Alert + settings hook). Reaches ~315–345, still under 400 advisory threshold. No refactor required. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | yes | `fg_forecast_active` field exists only in `@erp/shared`'s `settings.schema.ts`; no local mirror. `ResponseForecastSettingDTO` imported directly. |
| No cross-feature .service.ts import (FS1) | yes | Only `useGlobalSettings` hook imported from `../settings/use.settings`; **not** `.service.ts`. Hook is READ-layer, FS1-clean. |
| Layer direction (FL1-FL3) | yes | Change stays within schema → queries → hooks → components direction; component layer (`index.tsx`, `columns.tsx`) only consumes existing `useGlobalSettings` hook, doesn't reach into service/schema. |
| Leaf-prefix naming (FN1) | N/A | No new files added. |

## Out of Scope

- Gating forecast runs, finalization, or any other operation server-side on `fg_forecast_active`. FE display only; enforcement deferred.
- Changing `fetchSalesHistory` to use `horizon` param dynamically (hardcoded 3-month lookback remains).
- Any change to column data or formulas (SS %, forecast cells, need_produce, etc.) when nonaktif.
- Changing the "Periode Mulai" (start month/year) selector behavior.

---

All three new fields from prior spec (`fg_forecast_active`, `auto_selection_metric`, `auto_mape_threshold`) now live in settings. This spec is **pure FE display logic** — wiring `fg_forecast_active` into the FG list view as agreed.
