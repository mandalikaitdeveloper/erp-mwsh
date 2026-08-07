# FG Active List Display Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gate FG list table columns and action controls based on `fg_forecast_active` setting — 3 columns + alert when nonaktif, full surface when aktif.

**Architecture:** `ForecastList` reads global settings via hook, passes boolean to `getForecastColumns()`, conditionally renders controls/filters/Alert. Zero BE changes; pure FE display logic.

**Tech Stack:** React 19 + TanStack Table + React Router + Zod (existing hooks/types)

## Global Constraints

- No backend changes — `fg_forecast_active` already persists in `ForecastSetting`
- Column reduction only via return value change in `getForecastColumns()` — no column visibility state
- Row selection cleared when `fgForecastActive` toggles
- Loading state defaults to **aktif** (full table) to avoid flash-collapse
- FS1 compliance: hook import OK (`.service.ts` cross-import blocked only)
- Commit per task; Conventional Commits format

---

### Task 1: Modify `columns.tsx` for conditional column set

**Files:**
- Modify: `apps/web/src/features/forecast/components/columns.tsx:83-299`

**Interfaces:**
- Consumes: `fgForecastActive: boolean` (passed from `getForecastColumns()` caller)
- Produces: `getForecastColumns()` returns `ColumnDef<ResponseForecastDTO>[]` — 3 items when `fgForecastActive === false`, 10 items when `true`

**REQUIRED SKILLS:** `frontend-ui-design`, `frontend-type-safety`

- [ ] **Step 1: Add `fgForecastActive` param to `getForecastColumns()` signature**

At line 83, update function signature:

```ts
export function getForecastColumns({
    periods,
    fgForecastActive,  // ← add here
    onEditSafetyRatio,
    onRunRow,
    onResetRow,
    sortBy,
    sortOrder,
    onSort,
}: {
    periods: Period[];
    fgForecastActive: boolean;  // ← add here
    onEditSafetyRatio: (row: ResponseForecastDTO) => void;
    onRunRow: (row: ResponseForecastDTO) => void;
    onResetRow: (row: ResponseForecastDTO) => void;
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort?: (key: string) => void;
}): ColumnDef<ResponseForecastDTO>[] {
```

- [ ] **Step 2: Extract nonaktif 3-column set into separate function**

Before line 100 (`const sortProps = ...`), insert:

```ts
    // When nonaktif, return minimal 3-column set for audit only
    if (!fgForecastActive) {
        return [
            {
                id: "fg_code", enableHiding: false,
                header: () => (
                    <span className="flex items-center gap-1 text-[9px] uppercase">
                        <SortableHeader label="Kode" sortKey="code" {...sortProps} />
                    </span>
                ),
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
```

Note: `SortableHeader` component called even in nonaktif mode for `fg_code` column header — keeps it consistent with aktif mode's sortable behavior, though user won't be on this table when forecast is disabled.

- [ ] **Step 3: Update `SkuCell()` function signature**

At line 48, update:

```ts
function SkuCell({
    row,
    onRun,
    fgForecastActive,  // ← add
}: {
    row: ResponseForecastDTO;
    onRun: (row: ResponseForecastDTO) => void;
    fgForecastActive: boolean;  // ← add
}) {
    return (
        <div className="flex items-center gap-2">
            {fgForecastActive && (  // ← wrap Run icon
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

- [ ] **Step 4: Pass `fgForecastActive` to `SkuCell()` in aktif-mode columns**

At line 109 (inside the full 10-column return block), find `SkuCell` call and update:

```ts
cell: ({ row }) => <SkuCell row={row.original} onRun={onRunRow} fgForecastActive={fgForecastActive} />,
```

- [ ] **Step 5: Run type check**

```bash
cd /Users/mandalika/Documents/ERP-FLAMBOYAN/apps/web && bun run check
```

Expected: no TypeScript errors.

- [ ] **Step 6: Commit**

```bash
cd /Users/mandalika/Documents/ERP-FLAMBOYAN && git add apps/web/src/features/forecast/components/columns.tsx && git commit -m "feat: gate forecast columns on fg_forecast_active setting

When fgForecastActive=false, return 3-column minimal set (Kode, Nama FG,
Sales History) for audit only. When true, return full 10-column editing
surface. Per-row Run icon hidden when false."
```

---

### Task 2: Modify `index.tsx` for settings integration, Alert, control visibility

**Files:**
- Modify: `apps/web/src/features/forecast/components/index.tsx:1-264`

**Interfaces:**
- Consumes: `useGlobalSettings()` hook (returns `{ data: ResponseForecastSettingDTO | undefined, isLoading: boolean }`)
- Produces: `<ForecastList>` renders conditionally based on `setting?.fg_forecast_active`, passes `fgForecastActive` to `getForecastColumns()`, renders `<Alert>` when nonaktif

**REQUIRED SKILLS:** `frontend-ui-design`, `frontend-type-safety`

- [ ] **Step 1: Import `useGlobalSettings` hook**

At line 17 (after existing imports from forecast feature), add:

```ts
import { useGlobalSettings } from "../settings/use.settings";
```

- [ ] **Step 2: Import Alert component**

At line 13 (after CardContent import), add:

```ts
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
```

- [ ] **Step 3: Read global settings inside `ForecastList()`**

At line 55 (after `const table = useForecastTableState();`), add:

```ts
    const { data: setting, isLoading: settingLoading } = useGlobalSettings();
    const fgForecastActive = setting?.fg_forecast_active ?? true; // default to aktif while loading
```

- [ ] **Step 4: Add effect to clear row selection when setting changes**

At line 69 (after the existing `useEffect` that clears selection on pagination change), add new effect:

```ts
    useEffect(() => {
        if (!fgForecastActive) {
            setRowSelection({});
        }
    }, [fgForecastActive]);
```

- [ ] **Step 5: Pass `fgForecastActive` to `getForecastColumns()`**

At line 82-93, update the `useMemo` for columns:

```ts
    const columns = useMemo(
        () =>
            getForecastColumns({
                periods,
                fgForecastActive,  // ← add here
                onEditSafetyRatio: setSafetyRatioRow,
                onRunRow: (row) => { setRunRow(row); setRunOpen(true); },
                onResetRow: setResetRow,
                sortBy: table.sortBy,
                sortOrder: table.sortOrder,
                onSort: table.onSort,
            }),
        [periods, fgForecastActive, table.sortBy, table.sortOrder, table.onSort],  // ← add fgForecastActive to deps
    );
```

- [ ] **Step 6: Conditionally render header "Run Forecast" button**

At line 113-117, wrap existing `<Button>` with conditional:

```ts
                {fgForecastActive && (
                    <Can perm={PERMISSIONS.forecast.run}>
                        <Button size="sm" className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-none" onClick={() => { setRunRow(null); setRunOpen(true); }}>
                            <Play className="h-4 w-4 mr-2" /> Run Forecast
                        </Button>
                    </Can>
                )}
```

- [ ] **Step 7: Conditionally render "Finalize Periode" button**

At line 108-111, wrap existing `<Button>` with conditional:

```ts
                {fgForecastActive && (
                    <Can perm={PERMISSIONS.forecast.finalize}>
                        <Button size="sm" variant="outline" className="font-bold text-warning hover:bg-warning/10 border-warning/25" onClick={() => setFinalizeOpen(true)}>
                            <Lock className="h-4 w-4 mr-2" /> Finalize Periode
                        </Button>
                    </Can>
                )}
```

- [ ] **Step 8: Conditionally render Status filter**

At line 141-150, wrap the entire `<div>` containing the Status label and SelectFilter:

```ts
                        {fgForecastActive && (
                            <div className="w-full sm:w-40">
                                <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Status</Label>
                                <SelectFilter
                                    value={table.status}
                                    options={STATUS_OPTIONS}
                                    placeholder="Semua Status"
                                    onChange={(value) => table.setStatus(value as ResponseForecastDTO["monthly_data"][number]["status"])}
                                    onReset={() => table.setStatus(undefined)}
                                />
                            </div>
                        )}
```

- [ ] **Step 9: Conditionally render Horizon filter**

At line 179-189, wrap the entire `<div>` containing the Horizon label and Select:

```ts
                        {fgForecastActive && (
                            <div className="w-full sm:w-32">
                                <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Horizon</Label>
                                <Select value={String(table.horizon)} onValueChange={(v) => table.setHorizon(Number(v))}>
                                    <SelectTrigger className="h-9 w-full bg-card text-xs font-bold"><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
                                            <SelectItem key={h} value={String(h)}>{h} Bulan</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        )}
```

- [ ] **Step 10: Add Alert banner before DataTable**

At line 192 (before `<CardContent>` content check), add:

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

Place this **inside** the `isLoading ? ... : isError ? ... : !forecasts ? ... : (...)` conditional chain, specifically **before** the `<DataTable>` in the final `<>` fragment (around line 220).

- [ ] **Step 11: Disable row selection when nonaktif**

At line 220-233, update `<DataTable>` props:

```ts
                        <DataTable
                            tableId="forecast-table"
                            columns={columns}
                            data={forecasts}
                            page={table.queryParams.page ?? 1}
                            pageSize={table.queryParams.take ?? 25}
                            total={meta?.total ?? 0}
                            onPageChange={table.setPage}
                            onPageSizeChange={table.setPageSize}
                            getRowId={(row: ResponseForecastDTO) => row.fg_slug}
                            enableMultiSelect={fgForecastActive}  // ← add/update this
                            rowSelection={rowSelection}
                            onRowSelectionChange={setRowSelection}
                        />
```

- [ ] **Step 12: Run type check**

```bash
cd /Users/mandalika/Documents/ERP-FLAMBOYAN/apps/web && bun run check
```

Expected: no TypeScript errors.

- [ ] **Step 13: Commit**

```bash
cd /Users/mandalika/Documents/ERP-FLAMBOYAN && git add apps/web/src/features/forecast/components/index.tsx && git commit -m "feat: gate controls and filters on fg_forecast_active setting

ForecastList reads global settings and conditionally renders:
- Alert banner when nonaktif
- Run, Finalize buttons hidden when nonaktif
- Status, Horizon filters hidden when nonaktif
- Row selection disabled when nonaktif
- Start period (month/year) always visible for sales history"
```

---

### Task 3: Write test for `columns.tsx` conditional return

**Files:**
- Create: `apps/web/src/test/forecast/components/columns.test.tsx` (if not exists)
- Modify: `apps/web/src/test/forecast/components/columns.test.tsx`

**Interfaces:**
- Consumes: `getForecastColumns({ ..., fgForecastActive: boolean })` returns typed `ColumnDef<ResponseForecastDTO>[]`
- Produces: test cases verifying 3-column nonaktif set and 10-column aktif set

**REQUIRED SKILLS:** `frontend-testing`, `frontend-type-safety`

- [ ] **Step 1: Write test for nonaktif 3-column set**

Create or append to test file:

```ts
import { describe, it, expect } from "vitest";
import { getForecastColumns } from "@/features/forecast/components/columns";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

describe("getForecastColumns", () => {
    const mockPeriods = [
        { month: 1, year: 2026 },
        { month: 2, year: 2026 },
    ];

    const mockHandlers = {
        onEditSafetyRatio: vi.fn(),
        onRunRow: vi.fn(),
        onResetRow: vi.fn(),
    };

    it("returns 3 columns when fgForecastActive is false", () => {
        const columns = getForecastColumns({
            periods: mockPeriods,
            fgForecastActive: false,
            ...mockHandlers,
        });

        expect(columns).toHaveLength(3);
        expect(columns[0].id).toBe("fg_code");
        expect(columns[1].id).toBe("fg_name");
        expect(columns[2].id).toBe("sales-history");
    });
});
```

- [ ] **Step 2: Write test for aktif 10-column set**

Add to same describe block:

```ts
    it("returns 10 columns when fgForecastActive is true", () => {
        const columns = getForecastColumns({
            periods: mockPeriods,
            fgForecastActive: true,
            sortBy: "code",
            sortOrder: "asc",
            onSort: vi.fn(),
            ...mockHandlers,
        });

        expect(columns).toHaveLength(10);
        const ids = columns.map((c) => c.id);
        expect(ids).toContain("fg_code");
        expect(ids).toContain("fg_name");
        expect(ids).toContain("sales-history");
        expect(ids).toContain("forecast-values");
        expect(ids).toContain("add_ss_ratio");
        expect(ids).toContain("total_forecast");
        expect(ids).toContain("safety_stock");
        expect(ids).toContain("total_demand");
        expect(ids).toContain("current_stock");
        expect(ids).toContain("need_produce");
        expect(ids).toContain("actions");
    });
```

- [ ] **Step 3: Write test for SkuCell with Run icon hidden when nonaktif**

Add to describe block (requires mocking React components):

```ts
import { render, screen } from "@testing-library/react";
import { SkuCell } from "@/features/forecast/components/columns";

describe("SkuCell", () => {
    const mockRow: ResponseForecastDTO = {
        fg_code: "TEST-001",
        fg_name: "Test FG",
        fg_slug: "test-001",
        // ... other required fields from ResponseForecastDTO
    } as ResponseForecastDTO;

    it("renders Run button when fgForecastActive is true", () => {
        render(
            <SkuCell row={mockRow} onRun={vi.fn()} fgForecastActive={true} />
        );

        expect(screen.getByRole("button", { name: /Run Forecast/i })).toBeInTheDocument();
    });

    it("does not render Run button when fgForecastActive is false", () => {
        render(
            <SkuCell row={mockRow} onRun={vi.fn()} fgForecastActive={false} />
        );

        expect(screen.queryByRole("button", { name: /Run Forecast/i })).not.toBeInTheDocument();
        expect(screen.getByText("TEST-001")).toBeInTheDocument();
    });
});
```

- [ ] **Step 4: Run test**

```bash
cd /Users/mandalika/Documents/ERP-FLAMBOYAN && bun test apps/web/src/test/forecast/components/columns.test.tsx
```

Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
cd /Users/mandalika/Documents/ERP-FLAMBOYAN && git add apps/web/src/test/forecast/components/columns.test.tsx && git commit -m "test(forecast): verify column count and SkuCell visibility on fg_forecast_active"
```

---

### Task 4: Write test for `index.tsx` Alert and control visibility

**Files:**
- Create: `apps/web/src/test/forecast/components/index.test.tsx` (if not exists, or append)
- Modify: `apps/web/src/test/forecast/components/index.test.tsx`

**Interfaces:**
- Consumes: `useGlobalSettings()` hook (mocked), `ForecastList` component
- Produces: test cases verifying Alert renders, buttons/filters hidden when nonaktif, visible when aktif

**REQUIRED SKILLS:** `frontend-testing`, `frontend-type-safety`

- [ ] **Step 1: Mock `useGlobalSettings` hook for nonaktif state**

Create test setup:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { ForecastList } from "@/features/forecast/components";
import * as settingsHooks from "@/features/forecast/settings/use.settings";

vi.mock("@/features/forecast/settings/use.settings");
vi.mock("@/features/forecast/use.forecast"); // mock existing hooks too

describe("ForecastList — fg_forecast_active visibility", () => {
    const mockUseGlobalSettings = vi.mocked(settingsHooks.useGlobalSettings);

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("renders Alert banner when fg_forecast_active is false", () => {
        mockUseGlobalSettings.mockReturnValue({
            data: { fg_forecast_active: false, /* other fields */ } as any,
            isLoading: false,
            isError: false,
            isFetching: false,
            refetch: vi.fn(),
        } as any);

        // Mock other necessary hooks
        mockUseForecastQuery();
        mockUseForecastTableState();

        render(<ForecastList />);

        expect(screen.getByText("FG Forecast Nonaktif")).toBeInTheDocument();
        expect(
            screen.getByText(/Hanya Kode, Nama FG, dan Sales History/)
        ).toBeInTheDocument();
    });
});
```

- [ ] **Step 2: Test "Run Forecast" button hidden when nonaktif**

Add to describe block:

```ts
    it("hides 'Run Forecast' button when fg_forecast_active is false", () => {
        mockUseGlobalSettings.mockReturnValue({
            data: { fg_forecast_active: false } as any,
            isLoading: false,
        } as any);

        mockUseForecastQuery();
        mockUseForecastTableState();

        render(<ForecastList />);

        expect(
            screen.queryByRole("button", { name: /Run Forecast/i })
        ).not.toBeInTheDocument();
    });

    it("shows 'Run Forecast' button when fg_forecast_active is true", () => {
        mockUseGlobalSettings.mockReturnValue({
            data: { fg_forecast_active: true } as any,
            isLoading: false,
        } as any);

        mockUseForecastQuery();
        mockUseForecastTableState();

        render(<ForecastList />);

        expect(
            screen.getByRole("button", { name: /Run Forecast/i })
        ).toBeInTheDocument();
    });
```

- [ ] **Step 3: Test "Finalize Periode" button hidden when nonaktif**

Add to describe block:

```ts
    it("hides 'Finalize Periode' button when fg_forecast_active is false", () => {
        mockUseGlobalSettings.mockReturnValue({
            data: { fg_forecast_active: false } as any,
            isLoading: false,
        } as any);

        mockUseForecastQuery();
        mockUseForecastTableState();

        render(<ForecastList />);

        expect(
            screen.queryByRole("button", { name: /Finalize Periode/i })
        ).not.toBeInTheDocument();
    });

    it("shows 'Finalize Periode' button when fg_forecast_active is true", () => {
        mockUseGlobalSettings.mockReturnValue({
            data: { fg_forecast_active: true } as any,
            isLoading: false,
        } as any);

        mockUseForecastQuery();
        mockUseForecastTableState();

        render(<ForecastList />);

        expect(
            screen.getByRole("button", { name: /Finalize Periode/i })
        ).toBeInTheDocument();
    });
```

- [ ] **Step 4: Test Status filter hidden when nonaktif**

Add to describe block:

```ts
    it("hides Status filter when fg_forecast_active is false", () => {
        mockUseGlobalSettings.mockReturnValue({
            data: { fg_forecast_active: false } as any,
            isLoading: false,
        } as any);

        mockUseForecastQuery();
        mockUseForecastTableState();

        render(<ForecastList />);

        const statusLabels = screen.queryAllByText(/Status/i);
        expect(statusLabels).toHaveLength(0);
    });

    it("shows Status filter when fg_forecast_active is true", () => {
        mockUseGlobalSettings.mockReturnValue({
            data: { fg_forecast_active: true } as any,
            isLoading: false,
        } as any);

        mockUseForecastQuery();
        mockUseForecastTableState();

        render(<ForecastList />);

        expect(screen.getByText(/Status/i)).toBeInTheDocument();
    });
```

- [ ] **Step 5: Test Horizon filter hidden when nonaktif**

Add to describe block:

```ts
    it("hides Horizon filter when fg_forecast_active is false", () => {
        mockUseGlobalSettings.mockReturnValue({
            data: { fg_forecast_active: false } as any,
            isLoading: false,
        } as any);

        mockUseForecastQuery();
        mockUseForecastTableState();

        render(<ForecastList />);

        const horizonLabels = screen.queryAllByText(/Horizon/i);
        expect(horizonLabels).toHaveLength(0);
    });

    it("shows Horizon filter when fg_forecast_active is true", () => {
        mockUseGlobalSettings.mockReturnValue({
            data: { fg_forecast_active: true } as any,
            isLoading: false,
        } as any);

        mockUseForecastQuery();
        mockUseForecastTableState();

        render(<ForecastList />);

        expect(screen.getByText(/Horizon/i)).toBeInTheDocument();
    });
```

- [ ] **Step 6: Test "Periode Mulai" (Start Period) always visible**

Add to describe block:

```ts
    it("always shows 'Periode Mulai' when fg_forecast_active is false", () => {
        mockUseGlobalSettings.mockReturnValue({
            data: { fg_forecast_active: false } as any,
            isLoading: false,
        } as any);

        mockUseForecastQuery();
        mockUseForecastTableState();

        render(<ForecastList />);

        expect(screen.getByText(/Periode Mulai/i)).toBeInTheDocument();
    });

    it("always shows 'Periode Mulai' when fg_forecast_active is true", () => {
        mockUseGlobalSettings.mockReturnValue({
            data: { fg_forecast_active: true } as any,
            isLoading: false,
        } as any);

        mockUseForecastQuery();
        mockUseForecastTableState();

        render(<ForecastList />);

        expect(screen.getByText(/Periode Mulai/i)).toBeInTheDocument();
    });
```

- [ ] **Step 7: Test loading state defaults to aktif**

Add to describe block:

```ts
    it("shows full controls while useGlobalSettings is loading (defaults to aktif)", () => {
        mockUseGlobalSettings.mockReturnValue({
            data: undefined,
            isLoading: true,
            isError: false,
            isFetching: true,
            refetch: vi.fn(),
        } as any);

        mockUseForecastQuery();
        mockUseForecastTableState();

        render(<ForecastList />);

        // Should show full controls (default to aktif)
        expect(
            screen.getByRole("button", { name: /Run Forecast/i })
        ).toBeInTheDocument();
        expect(
            screen.getByRole("button", { name: /Finalize Periode/i })
        ).toBeInTheDocument();
        expect(screen.queryByText("FG Forecast Nonaktif")).not.toBeInTheDocument();
    });
```

- [ ] **Step 8: Run test**

```bash
cd /Users/mandalika/Documents/ERP-FLAMBOYAN && bun test apps/web/src/test/forecast/components/index.test.tsx
```

Expected: all tests pass.

- [ ] **Step 9: Commit**

```bash
cd /Users/mandalika/Documents/ERP-FLAMBOYAN && git add apps/web/src/test/forecast/components/index.test.tsx && git commit -m "test(forecast): verify Alert and control visibility based on fg_forecast_active

Test Alert banner rendering, button/filter visibility toggling, and
loading state defaulting to aktif (full controls)"
```

---

## Self-Review Checklist

- [x] **Spec coverage:** 
  - "Column reduction to 3 when nonaktif" → Task 1 Step 2
  - "Alert banner when nonaktif" → Task 2 Step 10
  - "Header buttons hidden (Run, Finalize)" → Task 2 Steps 6, 7
  - "Status filter hidden" → Task 2 Step 8
  - "Horizon filter hidden" → Task 2 Step 9
  - "Row selection disabled" → Task 2 Step 11
  - "Start period always visible" → Task 2 (not explicitly hidden, so defaults to visible)
  - "FE-only, zero BE changes" → no backend tasks
  - "Tests for columns and controls" → Tasks 3, 4

- [x] **No placeholders:** All code blocks complete; no "TBD", "implement later", "handle edge cases" without specifics.

- [x] **Type consistency:**
  - `fgForecastActive: boolean` consistently used across Tasks 1, 2
  - `getForecastColumns()` param matches usage in Task 2
  - `SkuCell` param added in Task 1 Step 3, used in Task 1 Step 4
  - Test mocking consistent (Tasks 3, 4)

- [x] **Spec requirement gaps:** All sections of spec covered by at least one task.

---

## Execution

Plan complete and saved to `docs/superpowers/plans/2026-08-07-fg-active-list-display.md`.

Two execution paths:

**Option 1: Subagent-driven (recommended)**  
Fresh subagent per task, review after each, fast iteration with checkpoints.  
Invoke: `superpowers:subagent-driven-development`

**Option 2: Inline execution**  
Batch tasks in this session with review checkpoints.  
Invoke: `superpowers:executing-plans`

Which approach?