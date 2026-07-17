# Warehouse Detail Page + Supplied-Outlets Display + List Card-Grid Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a read-only Warehouse detail page (`/warehouse/$slug`) that surfaces the BE's `outlets` (supplied-outlets) field, add a "Detail" link to it from the list, and convert the Warehouse list from `<DataTable>` to a card grid — while keeping search/filter/sort/pagination behavior identical.

**Architecture:** Two independent shared-primitive extractions (`OUTLET_TYPE_STYLES`, `DataTablePagination`) feed two new Warehouse-feature pieces (`detail.tsx` + route, `warehouse-card-grid.tsx`), which are then wired into the existing list page. `table/columns.tsx` is deleted once its content is ported into the card grid — no `<DataTable>` usage remains for Warehouse.

**Tech Stack:** TanStack Start (file-based router) + TanStack Query, Vite 8, Bun, Vitest 4 + RTL + jsdom, Tailwind (Gold/Zinc design system), Zod (local FE schema mirror).

**Scope:** Frontend only (`apps/web/`). No backend changes — `GET /api/app/warehouse/:slug` and its `outlets` payload already exist and are already tested BE-side.

**Branch:** Already active — `feature/warehouse-module-fe`. No branch step in this plan.

**Spec:** `docs/superpowers/specs/2026-07-17-warehouse-detail-outlets-design.md`

## Global Constraints

- Frontend only — no `apps/api/` changes in any task.
- Card-grid conversion is **Warehouse-only** — no other module's list is touched.
- The `DataTablePagination` extraction (Task 3) must be a pure, behavior-preserving move — every other module's `<DataTable>` (RM, FG, Suppliers, Outlet, etc.) must render and behave identically afterward.
- No explicit `any` (F001). `useMutation` generics explicit where new mutations are added (F004) — none are added in this plan, all mutations are reused as-is.
- Component files target ≤400 lines (F003, advisory) — split per `component-refactoring` if a new file grows past that.
- No cross-feature `.service.ts` import (FS1) — cross-feature schema/type/constant import is fine (used once, Task 1 → Task 2).
- No dead code (Code Hygiene §4) — `table/columns.tsx` is deleted in Task 4, not left unused.
- Test placement mirrors `apps/web/src/features/**` under `apps/web/src/test/**` (no co-located `__tests__/`).
- Every task ends with: run the task's new/changed test file(s), then `cd apps/web && bun run gate` (conventions + arch + typecheck + full `vitest run`) before moving to the next task.
- Commits are per-task, Conventional Commits format — lefthook's pre-commit (`turbo run check`) and pre-push (`turbo run gate`) hooks run automatically; do not bypass them.

---

### Task 1: Extract `OUTLET_TYPE_STYLES` (shared badge-color constant)

**Skill:** `frontend-ui-design` (§1 Semantic accent / badge pattern) + `frontend-dev-flow` (Code Hygiene SOP §2 — DRY, no copy-paste across features)

**Files:**
- Modify: `apps/web/src/features/outlet/outlet.schema.ts:12-16`
- Modify: `apps/web/src/features/outlet/components/table/columns.tsx:24-28`
- Test: none new (pure refactor, zero behavior change — see Step 3)

**Interfaces:**
- Produces: `OUTLET_TYPE_STYLES: Record<OutletTypeDTO, string>`, exported from `@/features/outlet/outlet.schema`. Consumed by Task 2 (`WarehouseDetail`'s outlets section).

- [ ] **Step 1: Add the exported constant to `outlet.schema.ts`**

In `apps/web/src/features/outlet/outlet.schema.ts`, immediately after the existing `OUTLET_TYPE_LABELS` export (line 16):

```ts
export const OUTLET_TYPE_STYLES: Record<OutletTypeDTO, string> = {
    RETAIL: "bg-primary/10 text-primary border-primary/20",
    ONLINE: "bg-blue-50 text-blue-700 border-blue-200",
    POPUP: "bg-violet-50 text-violet-700 border-violet-200",
};
```

- [ ] **Step 2: Point `columns.tsx` at the shared constant**

In `apps/web/src/features/outlet/components/table/columns.tsx`, delete the local const (lines 24-28):

```ts
const TYPE_STYLES: Record<string, string> = {
    RETAIL: "bg-primary/10 text-primary border-primary/20",
    ONLINE: "bg-blue-50 text-blue-700 border-blue-200",
    POPUP: "bg-violet-50 text-violet-700 border-violet-200",
};
```

Update the import on line 8 from:

```ts
import { OUTLET_TYPE_LABELS } from "../../outlet.schema";
```

to:

```ts
import { OUTLET_TYPE_LABELS, OUTLET_TYPE_STYLES } from "../../outlet.schema";
```

Update the one usage site (was `TYPE_STYLES[row.original.type]`, now `OUTLET_TYPE_STYLES[row.original.type]`) — same line, same fallback (`?? "bg-slate-50 text-slate-700 border-slate-200"`).

- [ ] **Step 3: Run gate + existing tests to confirm zero regression**

```bash
cd apps/web && bunx vitest run src/test/outlet
cd apps/web && bun run gate
```

Expected: all existing outlet tests still PASS (no test touches this constant directly — this step is a regression guard, not new coverage), `gate` clean (0 conventions/arch/typecheck errors).

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/features/outlet/outlet.schema.ts apps/web/src/features/outlet/components/table/columns.tsx
git commit -m "refactor(outlet): extract OUTLET_TYPE_STYLES to schema for cross-feature reuse"
```

---

### Task 2: Warehouse Detail Page (route + component)

**Skill:** `frontend-dev-flow` (Step 5 — Route Entry) + `frontend-query-hooks` (`use[Module]` LIST+DETAIL reuse) + `frontend-ui-design` (badge/card patterns)

**Files:**
- Create: `apps/web/src/app/(application)/warehouse/$slug/index.tsx`
- Create: `apps/web/src/features/warehouse/components/detail.tsx`
- Test: `apps/web/src/test/warehouse/components/detail.test.tsx`

**Interfaces:**
- Consumes: `warehouseQueries.detail(slug)` (`features/warehouse/warehouse.queries.ts`, existing), `useWarehouse(undefined, slug)` + `useWarehouseActions()` (`features/warehouse/use.warehouse.ts`, existing), `WarehouseFormDialog` (`features/warehouse/components/warehouse-form-dialog.tsx`, existing, unmodified), `OUTLET_TYPE_LABELS`/`OUTLET_TYPE_STYLES` (Task 1), `ApiClientError` (`@/lib/api`, existing — `.status` field).
- Produces: `WarehouseDetail({ slug }: { slug: string })` component, exported from `apps/web/src/features/warehouse/components/detail.tsx`. Consumed by the route file in this task (not by any other task).

- [ ] **Step 1: Write the failing test**

Create `apps/web/src/test/warehouse/components/detail.test.tsx`:

```tsx
/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const navigate = vi.fn();
vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return {
        ...actual,
        useNavigate: () => navigate,
        Link: ({ to, children, ...props }: { to: string; children: ReactNode }) => (
            <a href={to} {...props}>{children}</a>
        ),
    };
});

vi.mock("@/features/warehouse/warehouse.service", () => ({
    detail: vi.fn(),
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    restore: vi.fn(),
    clean: vi.fn(),
}));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: () => true }),
}));

import * as warehouseService from "@/features/warehouse/warehouse.service";
import { WarehouseDetail } from "@/features/warehouse/components/detail";
import type { ResponseWarehouseDTO } from "@/features/warehouse/warehouse.schema";

const BASE_WAREHOUSE: ResponseWarehouseDTO = {
    slug: "gudang-pusat",
    name: "Gudang Pusat",
    type: ["FINISH_GOODS"],
    address: "Jl. Industri No. 1",
    latitude: -6.2088,
    longitude: 106.8456,
    updated_by: "admin@erp.local",
    created_at: new Date("2026-01-01"),
    updated_at: new Date("2026-01-02"),
    deleted_at: null,
    outlets: [],
};

function renderDetail(warehouse: ResponseWarehouseDTO) {
    vi.mocked(warehouseService.detail).mockResolvedValue(warehouse);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const Wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    return render(
        <Wrapper>
            <WarehouseDetail slug={warehouse.slug} />
        </Wrapper>,
    );
}

beforeEach(() => {
    vi.mocked(warehouseService.detail).mockReset();
});

afterEach(() => {
    cleanup();
});

describe("WarehouseDetail", () => {
    it("renders warehouse fields and empty outlets state", async () => {
        renderDetail(BASE_WAREHOUSE);
        expect(await screen.findByText("Gudang Pusat")).toBeDefined();
        expect(screen.getByText("gudang-pusat")).toBeDefined();
        expect(screen.getByText(/belum menyuplai outlet manapun/i)).toBeDefined();
    });

    it("renders supplied outlets when present", async () => {
        renderDetail({
            ...BASE_WAREHOUSE,
            outlets: [
                { slug: "outlet-menteng", code: "OUT-001", name: "Outlet Menteng", type: "RETAIL", priority: 1 },
            ],
        });
        expect(await screen.findByText("Outlet Menteng")).toBeDefined();
        expect(screen.getByText("Prioritas 1")).toBeDefined();
    });

    it("shows Restore instead of Edit/Hapus when trashed", async () => {
        renderDetail({ ...BASE_WAREHOUSE, deleted_at: new Date("2026-01-03") });
        expect(await screen.findByRole("button", { name: /pulihkan/i })).toBeDefined();
        expect(screen.queryByRole("button", { name: /^edit$/i })).toBeNull();
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd apps/web && bunx vitest run src/test/warehouse/components/detail.test.tsx
```

Expected: FAIL — `Cannot find module '@/features/warehouse/components/detail'`.

- [ ] **Step 3: Create the route file**

Create `apps/web/src/app/(application)/warehouse/$slug/index.tsx`:

```tsx
import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertTriangle } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ApiClientError } from "@/lib/api";
import { warehouseQueries } from "@/features/warehouse/warehouse.queries";
import { WarehouseDetail } from "@/features/warehouse/components/detail";

export const Route = createFileRoute("/(application)/warehouse/$slug/")({
    loader: ({ context, params }) =>
        context.queryClient.ensureQueryData(warehouseQueries.detail(params.slug)),
    component: WarehouseDetailPage,
    pendingComponent: WarehouseDetailPending,
    errorComponent: WarehouseDetailError,
});

function WarehouseDetailPage() {
    const { slug } = Route.useParams();
    return <WarehouseDetail slug={slug} />;
}

function WarehouseDetailPending() {
    return (
        <div className="flex flex-col gap-5">
            <div className="h-4 w-32 bg-slate-100 rounded animate-pulse" />
            <Card className="rounded-md border-border shadow-none">
                <CardContent className="p-6">
                    <div className="h-6 w-1/3 bg-slate-100 rounded animate-pulse" />
                </CardContent>
            </Card>
        </div>
    );
}

function WarehouseDetailError({ error }: { error: unknown }) {
    const notFound = error instanceof ApiClientError && error.status === 404;
    return (
        <div className="flex flex-col items-center justify-center gap-3 py-24">
            <AlertTriangle className="h-8 w-8 text-muted-foreground" />
            <p className="text-sm font-bold text-foreground">
                {notFound ? "Gudang tidak ditemukan" : "Gagal memuat data gudang"}
            </p>
            <Button asChild variant="outline" size="sm">
                <Link to="/warehouse">Kembali ke Daftar</Link>
            </Button>
        </div>
    );
}
```

- [ ] **Step 4: Create the detail component**

Create `apps/web/src/features/warehouse/components/detail.tsx`:

```tsx
import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, MapPin, Pencil, Trash2, History, Store } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Can } from "@/components/auth/can";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { ParseDate, cn } from "@/lib/utils";
import { OUTLET_TYPE_LABELS, OUTLET_TYPE_STYLES } from "@/features/outlet/outlet.schema";
import { useWarehouse, useWarehouseActions } from "../use.warehouse";
import { WarehouseFormDialog } from "./warehouse-form-dialog";
import { WAREHOUSE_TYPE_LABELS } from "../warehouse.schema";

interface Props {
    slug: string;
}

export function WarehouseDetail({ slug }: Props) {
    const navigate = useNavigate();
    const { warehouse, isLoading } = useWarehouse(undefined, slug);
    const { has } = usePermissions();
    const canWrite = has(PERMISSIONS.warehouse.update);
    const canDelete = has(PERMISSIONS.warehouse.delete);
    const canRestore = has(PERMISSIONS.warehouse.restore);
    const { remove, restore } = useWarehouseActions();
    const [editOpen, setEditOpen] = useState(false);

    if (isLoading || !warehouse) {
        return (
            <div className="flex flex-col gap-5">
                <div className="h-4 w-32 bg-slate-100 rounded animate-pulse" />
                <Card className="rounded-md border-border shadow-none">
                    <CardContent className="p-6 flex flex-col gap-3">
                        <div className="h-6 w-1/3 bg-slate-100 rounded animate-pulse" />
                        <div className="h-4 w-1/4 bg-slate-100 rounded animate-pulse" />
                    </CardContent>
                </Card>
            </div>
        );
    }

    const isTrashed = warehouse.deleted_at != null;
    const outlets = warehouse.outlets ?? [];

    return (
        <div className="flex flex-col gap-5">
            <Link
                to="/warehouse"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground w-fit"
            >
                <ArrowLeft className="h-3.5 w-3.5" /> Kembali ke Daftar
            </Link>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6">
                    <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                        <div className="flex flex-col gap-1.5">
                            <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                                {warehouse.name}
                            </h1>
                            <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-[10px] text-muted-foreground uppercase tracking-tight">
                                    {warehouse.slug}
                                </span>
                                <span
                                    className={cn(
                                        "rounded-full px-2 py-0.5 text-[9px] font-black border uppercase tracking-widest",
                                        isTrashed
                                            ? "bg-rose-50 text-rose-700 border-rose-200"
                                            : "bg-emerald-50 text-emerald-700 border-emerald-200",
                                    )}
                                >
                                    {isTrashed ? "Trash" : "Aktif"}
                                </span>
                                {warehouse.type.map((t) => (
                                    <span
                                        key={t}
                                        className={cn(
                                            "inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase border",
                                            t === "FINISH_GOODS"
                                                ? "bg-primary/10 text-primary border-primary/20"
                                                : "bg-blue-50 text-blue-700 border-blue-200",
                                        )}
                                    >
                                        {WAREHOUSE_TYPE_LABELS[t]}
                                    </span>
                                ))}
                            </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                            {isTrashed ? (
                                <Can perm={PERMISSIONS.warehouse.restore}>
                                    <ConfirmDialog
                                        trigger={
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                disabled={restore.isPending}
                                                className="font-bold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border-emerald-200"
                                            >
                                                <History className="h-4 w-4 mr-2" /> Pulihkan
                                            </Button>
                                        }
                                        title="Pulihkan Gudang"
                                        description={`Pulihkan gudang "${warehouse.name}" dari trash kembali ke daftar aktif?`}
                                        confirmLabel="Ya, Pulihkan"
                                        onConfirm={() =>
                                            restore.mutate(slug, {
                                                onSuccess: () => navigate({ to: "/warehouse" }),
                                            })
                                        }
                                    />
                                </Can>
                            ) : (
                                <>
                                    <Can perm={PERMISSIONS.warehouse.update}>
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            className="font-bold text-blue-600 hover:bg-blue-50 border-blue-200"
                                            onClick={() => setEditOpen(true)}
                                        >
                                            <Pencil className="h-4 w-4 mr-2" /> Edit
                                        </Button>
                                    </Can>
                                    <Can perm={PERMISSIONS.warehouse.delete}>
                                        <ConfirmDialog
                                            trigger={
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    disabled={remove.isPending}
                                                    className="font-bold text-destructive hover:bg-destructive/10 border-destructive/30"
                                                >
                                                    <Trash2 className="h-4 w-4 mr-2" /> Hapus
                                                </Button>
                                            }
                                            title="Hapus Gudang"
                                            description={`Pindahkan gudang "${warehouse.name}" ke trash? Data masih bisa dipulihkan dari menu Trash.`}
                                            confirmLabel="Ya, Hapus"
                                            variant="destructive"
                                            onConfirm={() =>
                                                remove.mutate(slug, {
                                                    onSuccess: () => navigate({ to: "/warehouse" }),
                                                })
                                            }
                                        />
                                    </Can>
                                </>
                            )}
                        </div>
                    </div>
                </CardHeader>

                <CardContent className="p-6 border-t border-border grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                        <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 block">
                            Alamat
                        </label>
                        <p className="text-sm text-foreground">{warehouse.address ?? "—"}</p>
                    </div>
                    <div>
                        <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 block">
                            Koordinat
                        </label>
                        <p className="font-mono text-xs text-foreground flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-muted-foreground" />
                            {warehouse.latitude ?? "—"}, {warehouse.longitude ?? "—"}
                        </p>
                    </div>
                    <div>
                        <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 block">
                            Dibuat
                        </label>
                        <p className="text-xs text-foreground uppercase">{ParseDate(warehouse.created_at)}</p>
                    </div>
                    <div>
                        <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 block">
                            Diperbarui
                        </label>
                        <p className="text-xs text-foreground uppercase">
                            {ParseDate(warehouse.updated_at)}{" "}
                            <span className="text-muted-foreground normal-case">
                                oleh {warehouse.updated_by ?? "—"}
                            </span>
                        </p>
                    </div>
                </CardContent>
            </Card>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6 border-b border-border">
                    <h2 className="text-sm font-black uppercase tracking-widest text-slate-700 flex items-center gap-2">
                        <Store className="h-4 w-4 text-muted-foreground" />
                        Outlet Yang Disuplai ({outlets.length})
                    </h2>
                </CardHeader>
                <CardContent className="p-6">
                    {outlets.length === 0 ? (
                        <p className="text-xs text-muted-foreground font-medium">
                            Belum menyuplai outlet manapun.
                        </p>
                    ) : (
                        <ul className="flex flex-col gap-2">
                            {outlets.map((o) => (
                                <li
                                    key={o.slug}
                                    className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2"
                                >
                                    <div className="flex items-center gap-2 min-w-0">
                                        <span
                                            className={cn(
                                                "inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase border shrink-0",
                                                OUTLET_TYPE_STYLES[o.type] ?? "bg-slate-50 text-slate-700 border-slate-200",
                                            )}
                                        >
                                            {OUTLET_TYPE_LABELS[o.type]}
                                        </span>
                                        <span className="text-sm font-bold text-foreground truncate">
                                            {o.name}
                                        </span>
                                        <span className="font-mono text-[10px] text-muted-foreground uppercase shrink-0">
                                            {o.code}
                                        </span>
                                    </div>
                                    <span className="text-[10px] font-black text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-sm px-1.5 py-0.5 shrink-0">
                                        Prioritas {o.priority}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </CardContent>
            </Card>

            <WarehouseFormDialog open={editOpen} warehouse={warehouse} onOpenChange={setEditOpen} />
        </div>
    );
}
```

- [ ] **Step 5: Run test to verify it passes**

```bash
cd apps/web && bunx vitest run src/test/warehouse/components/detail.test.tsx
```

Expected: PASS (3 tests).

- [ ] **Step 6: Run gate**

```bash
cd apps/web && bun run gate
```

Expected: 0 conventions/arch/typecheck errors, full `vitest run` green (includes Task 1 + Task 2 tests).

- [ ] **Step 7: Commit**

```bash
git add "apps/web/src/app/(application)/warehouse/\$slug/index.tsx" apps/web/src/features/warehouse/components/detail.tsx apps/web/src/test/warehouse/components/detail.test.tsx
git commit -m "feat(warehouse): add read-only detail page with supplied-outlets display"
```

---

### Task 3: Extract `DataTablePagination`

**Skill:** `frontend-ui-design` (§4.3 Data Table pattern) + `frontend-dev-flow` (Code Hygiene SOP §2 — DRY)

**Files:**
- Create: `apps/web/src/components/ui/table/pagination.tsx`
- Modify: `apps/web/src/components/ui/table/data.tsx:537-627` (replace inline footer), and its import list (remove now-unused imports)
- Test: none new (pure extraction — see Step 4 rationale)

**Interfaces:**
- Produces: `DataTablePagination({ page, pageSize, total, onPageChange, onPageSizeChange, pageLength? })`, exported from `@/components/ui/table/pagination`. Consumed by `data.tsx` (this task) and by Task 4 (`WarehouseCardGrid`).

- [ ] **Step 1: Create the extracted component**

Create `apps/web/src/components/ui/table/pagination.tsx`:

```tsx
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { formatNumber } from "@/lib/utils";

interface DataTablePaginationProps {
    page: number;
    pageSize: number;
    total: number;
    onPageChange: (page: number) => void;
    onPageSizeChange: (size: number) => void;
    pageLength?: number[];
}

export function DataTablePagination({
    page,
    pageSize,
    total,
    onPageChange,
    onPageSizeChange,
    pageLength,
}: DataTablePaginationProps) {
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const startItem = total === 0 ? 0 : (page - 1) * pageSize + 1;
    const endItem = Math.min(page * pageSize, total);

    return (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 py-2 px-1">
            <div className="flex items-center gap-2">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Menampilkan{" "}
                    <span className="text-foreground font-bold">
                        {formatNumber(startItem)}-{formatNumber(endItem)}
                    </span>{" "}
                    dari <span className="text-foreground font-bold">{formatNumber(total)}</span>
                </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        Baris
                    </span>
                    <Select value={pageSize.toString()} onValueChange={(v) => onPageSizeChange(Number(v))}>
                        <SelectTrigger size="sm" className="h-7 w-auto gap-1 px-2 text-xs font-bold">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent align="end" className="min-w-0">
                            {Array.from(new Set([...(pageLength || [10, 25, 50, 100, 250, 500]), pageSize]))
                                .sort((a, b) => a - b)
                                .map((s) => (
                                    <SelectItem key={s} value={s.toString()} className="text-xs">
                                        {s}
                                    </SelectItem>
                                ))}
                        </SelectContent>
                    </Select>
                </div>

                <div className="flex items-center gap-1.5">
                    <div className="flex h-7 items-center justify-center rounded-md bg-muted/50 px-2.5 text-xs font-bold tabular-nums text-foreground">
                        {page} <span className="mx-1.5 font-normal text-muted-foreground">/</span> {totalPages}
                    </div>

                    <div className="flex items-center gap-1">
                        <Button
                            variant="outline"
                            size="icon"
                            className="h-7 w-7 rounded-md shadow-none transition-all hover:bg-muted hover:text-primary"
                            onClick={() => onPageChange(1)}
                            disabled={page === 1}
                        >
                            <ChevronsLeft size={14} />
                        </Button>
                        <Button
                            variant="outline"
                            size="icon"
                            className="h-7 w-7 rounded-md shadow-none transition-all hover:bg-muted hover:text-primary"
                            onClick={() => onPageChange(page - 1)}
                            disabled={page === 1}
                        >
                            <ChevronLeft size={14} />
                        </Button>
                        <Button
                            variant="outline"
                            size="icon"
                            className="h-7 w-7 rounded-md shadow-none transition-all hover:bg-muted hover:text-primary"
                            onClick={() => onPageChange(page + 1)}
                            disabled={page >= totalPages}
                        >
                            <ChevronRight size={14} />
                        </Button>
                        <Button
                            variant="outline"
                            size="icon"
                            className="h-7 w-7 rounded-md shadow-none transition-all hover:bg-muted hover:text-primary"
                            onClick={() => onPageChange(totalPages)}
                            disabled={page >= totalPages}
                        >
                            <ChevronsRight size={14} />
                        </Button>
                    </div>
                </div>
            </div>
        </div>
    );
}
```

- [ ] **Step 2: Replace the inline footer in `data.tsx`**

In `apps/web/src/components/ui/table/data.tsx`, replace the entire block from the `{/* REFINED PAGINATION */}` comment through its closing `</div>` (lines 537-627) with:

```tsx
{/* REFINED PAGINATION */}
<DataTablePagination
    page={page}
    pageSize={pageSize}
    total={total}
    onPageChange={onPageChange}
    onPageSizeChange={onPageSizeChange}
    pageLength={pageLength}
/>
```

- [ ] **Step 3: Update `data.tsx` imports — add the new import, remove now-unused ones**

Add:

```ts
import { DataTablePagination } from "./pagination";
```

Remove from the existing import block (no longer used anywhere else in `data.tsx` after Step 2 — verify with a grep before deleting, per Code Hygiene SOP §4 no-dead-code):
- `ChevronLeft`, `ChevronRight`, `ChevronsLeft`, `ChevronsRight` (from the `lucide-react` import — keep `GripVertical`, `Settings2`, `ChevronDown`, `ArrowUp`, `ArrowDown`, `ArrowRightLeft as SwipeIcon`, `Inbox`, all still used elsewhere in the file)
- The whole `Select`/`SelectContent`/`SelectItem`/`SelectTrigger`/`SelectValue` import from `@/components/ui/select`
- `formatNumber` from the `@/lib/utils` import (keep `cn`, still used)

- [ ] **Step 4: Run gate — this is the regression guard for every module's table**

```bash
cd apps/web && bun run gate
```

Expected: typecheck clean (confirms no leftover reference to a removed import), full `vitest run` green — this exercises every existing test that renders a `<DataTable>`-based list (RM, FG, Suppliers, Outlet, master data, etc.), which is the verification that the extraction is behavior-preserving. No new test file is added for the extraction itself: there is no existing test precedent for `apps/web/src/components/ui/*` primitives (confirmed empty `test/components/` tree), and this is a mechanical, zero-behavior-change move — the existing suite already covers the consuming components.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/ui/table/pagination.tsx apps/web/src/components/ui/table/data.tsx
git commit -m "refactor(table): extract DataTable pagination footer into DataTablePagination"
```

---

### Task 4: `WarehouseCardGrid` component (replaces `<DataTable>` + deletes `table/columns.tsx`)

**Skill:** `frontend-ui-design` (§8.1/8.2 composition patterns, Card pattern) + `frontend-query-hooks` (consumes existing action-hook signatures unchanged)

**Files:**
- Create: `apps/web/src/features/warehouse/components/warehouse-card-grid.tsx`
- Delete: `apps/web/src/features/warehouse/components/table/columns.tsx` (and the now-empty `table/` folder)
- Test: `apps/web/src/test/warehouse/components/warehouse-card-grid.test.tsx`

**Interfaces:**
- Consumes: `DataTablePagination` (Task 3), `ResponseWarehouseDTO`/`WAREHOUSE_TYPE_LABELS` (`../warehouse.schema`, existing), `ParseDate`/`cn` (`@/lib/utils`, existing), `ConfirmDialog` (`@/components/ui/dialog/dialog.confirm`, existing), route `/warehouse/$slug` (Task 2, via `Link`).
- Produces: `WarehouseCardGrid(props)` and `WarehouseCardGridSkeleton()`, exported from `apps/web/src/features/warehouse/components/warehouse-card-grid.tsx`. Consumed by Task 5 (`components/index.tsx`).

- [ ] **Step 1: Write the failing test**

Create `apps/web/src/test/warehouse/components/warehouse-card-grid.test.tsx`:

```tsx
/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return {
        ...actual,
        Link: ({
            to,
            params,
            children,
            ...props
        }: {
            to: string;
            params?: Record<string, string>;
            children: ReactNode;
        }) => (
            <a href={to.replace("$slug", params?.slug ?? "")} {...props}>
                {children}
            </a>
        ),
    };
});

import { WarehouseCardGrid } from "@/features/warehouse/components/warehouse-card-grid";
import type { ResponseWarehouseDTO } from "@/features/warehouse/warehouse.schema";

const WAREHOUSE: ResponseWarehouseDTO = {
    slug: "gudang-pusat",
    name: "Gudang Pusat",
    type: ["FINISH_GOODS"],
    address: "Jl. Industri No. 1",
    latitude: -6.2088,
    longitude: 106.8456,
    updated_by: "admin@erp.local",
    created_at: new Date("2026-01-01"),
    updated_at: new Date("2026-01-02"),
    deleted_at: null,
};

const baseProps = {
    page: 1,
    pageSize: 25,
    total: 1,
    onPageChange: vi.fn(),
    onPageSizeChange: vi.fn(),
};

afterEach(() => {
    cleanup();
});

describe("WarehouseCardGrid", () => {
    it("renders a card per warehouse", () => {
        render(<WarehouseCardGrid {...baseProps} data={[WAREHOUSE]} canWrite canDelete />);
        expect(screen.getByText("Gudang Pusat")).toBeDefined();
        expect(screen.getByRole("button", { name: /edit/i })).toBeDefined();
        expect(screen.getByRole("button", { name: /hapus/i })).toBeDefined();
    });

    it("renders empty state when data is empty", () => {
        render(<WarehouseCardGrid {...baseProps} total={0} data={[]} />);
        expect(screen.getByText(/tidak ada data ditemukan/i)).toBeDefined();
    });

    it("shows Restore instead of Edit/Hapus in trash mode", () => {
        render(<WarehouseCardGrid {...baseProps} data={[WAREHOUSE]} isTrashMode canRestore />);
        expect(screen.getByRole("button", { name: /pulihkan/i })).toBeDefined();
        expect(screen.queryByRole("button", { name: /^edit$/i })).toBeNull();
    });

    it("hides Edit/Hapus buttons when permissions are false", () => {
        render(<WarehouseCardGrid {...baseProps} data={[WAREHOUSE]} canWrite={false} canDelete={false} />);
        expect(screen.queryByRole("button", { name: /edit/i })).toBeNull();
        expect(screen.queryByRole("button", { name: /hapus/i })).toBeNull();
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd apps/web && bunx vitest run src/test/warehouse/components/warehouse-card-grid.test.tsx
```

Expected: FAIL — `Cannot find module '@/features/warehouse/components/warehouse-card-grid'`.

- [ ] **Step 3: Create the card grid component**

Create `apps/web/src/features/warehouse/components/warehouse-card-grid.tsx`:

```tsx
import { Link } from "@tanstack/react-router";
import { Eye, Pencil, Trash2, History, Inbox } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTablePagination } from "@/components/ui/table/pagination";
import { ParseDate, cn } from "@/lib/utils";
import { WAREHOUSE_TYPE_LABELS } from "../warehouse.schema";
import type { ResponseWarehouseDTO } from "../warehouse.schema";

interface Props {
    data: ResponseWarehouseDTO[];
    page: number;
    pageSize: number;
    total: number;
    onPageChange: (page: number) => void;
    onPageSizeChange: (size: number) => void;
    onEdit?: (warehouse: ResponseWarehouseDTO) => void;
    onDelete?: (slug: string) => void;
    onRestore?: (slug: string) => void;
    isTrashMode?: boolean;
    canWrite?: boolean;
    canDelete?: boolean;
    canRestore?: boolean;
}

export function WarehouseCardGrid({
    data,
    page,
    pageSize,
    total,
    onPageChange,
    onPageSizeChange,
    onEdit,
    onDelete,
    onRestore,
    isTrashMode,
    canWrite,
    canDelete,
    canRestore,
}: Props) {
    return (
        <div className="flex flex-col gap-3 w-full">
            {data.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 py-16 text-muted-foreground">
                    <Inbox className="h-8 w-8 opacity-30" />
                    <p className="text-sm font-medium">Tidak ada data ditemukan.</p>
                </div>
            ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                    {data.map((warehouse) => (
                        <Card key={warehouse.slug} className="rounded-md border-border shadow-none">
                            <CardContent className="p-4 flex flex-col gap-3">
                                <div className="flex items-start justify-between gap-2">
                                    <div className="flex flex-col min-w-0">
                                        <span className="text-sm font-bold text-foreground leading-tight truncate">
                                            {warehouse.name}
                                        </span>
                                        <span className="font-mono text-[10px] text-muted-foreground uppercase tracking-tight truncate">
                                            {warehouse.slug}
                                        </span>
                                    </div>
                                    <div className="flex flex-wrap gap-1 shrink-0 justify-end">
                                        {warehouse.type.map((t) => (
                                            <span
                                                key={t}
                                                className={cn(
                                                    "inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase border",
                                                    t === "FINISH_GOODS"
                                                        ? "bg-primary/10 text-primary border-primary/20"
                                                        : "bg-blue-50 text-blue-700 border-blue-200",
                                                )}
                                            >
                                                {WAREHOUSE_TYPE_LABELS[t]}
                                            </span>
                                        ))}
                                    </div>
                                </div>

                                <p className="text-xs text-muted-foreground font-medium line-clamp-2">
                                    {warehouse.address ?? "—"}
                                </p>

                                <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                                    <span className="font-mono whitespace-nowrap">
                                        {warehouse.latitude ?? "—"}, {warehouse.longitude ?? "—"}
                                    </span>
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <span className="font-medium whitespace-nowrap uppercase cursor-help">
                                                {ParseDate(warehouse.updated_at)}
                                            </span>
                                        </TooltipTrigger>
                                        <TooltipContent>
                                            <p className="text-xs">
                                                Diubah oleh:{" "}
                                                <span className="font-mono font-bold">
                                                    {warehouse.updated_by ?? "—"}
                                                </span>
                                            </p>
                                        </TooltipContent>
                                    </Tooltip>
                                </div>

                                <div className="flex items-center gap-1 pt-2 border-t border-border">
                                    <Link to="/warehouse/$slug" params={{ slug: warehouse.slug }} className="shrink-0">
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            className="h-7 text-[10px] py-0 px-2 font-black uppercase text-slate-600 hover:bg-slate-50 border-slate-200"
                                        >
                                            <Eye className="h-3.5 w-3.5 mr-1" /> Detail
                                        </Button>
                                    </Link>

                                    {isTrashMode ? (
                                        canRestore && (
                                            <ConfirmDialog
                                                trigger={
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        className="h-7 text-[10px] py-0 px-2 font-black uppercase bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border-emerald-200"
                                                    >
                                                        <History className="h-3.5 w-3.5 mr-1" /> Pulihkan
                                                    </Button>
                                                }
                                                title="Pulihkan Gudang"
                                                description={`Pulihkan gudang "${warehouse.name}" dari trash kembali ke daftar aktif?`}
                                                confirmLabel="Ya, Pulihkan"
                                                onConfirm={() => onRestore?.(warehouse.slug)}
                                            />
                                        )
                                    ) : (
                                        <>
                                            {canWrite && (
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    className="h-7 text-[10px] py-0 px-2 font-black uppercase text-blue-600 hover:bg-blue-50 border-blue-200"
                                                    onClick={() => onEdit?.(warehouse)}
                                                >
                                                    <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
                                                </Button>
                                            )}
                                            {canDelete && (
                                                <ConfirmDialog
                                                    trigger={
                                                        <Button
                                                            variant="outline"
                                                            size="sm"
                                                            className="h-7 text-[10px] py-0 px-2 font-black uppercase text-destructive hover:bg-destructive/10 border-destructive/30"
                                                        >
                                                            <Trash2 className="h-3.5 w-3.5 mr-1" /> Hapus
                                                        </Button>
                                                    }
                                                    title="Hapus Gudang"
                                                    description={`Pindahkan gudang "${warehouse.name}" ke trash? Data masih bisa dipulihkan dari menu Trash.`}
                                                    confirmLabel="Ya, Hapus"
                                                    variant="destructive"
                                                    onConfirm={() => onDelete?.(warehouse.slug)}
                                                />
                                            )}
                                        </>
                                    )}
                                </div>
                            </CardContent>
                        </Card>
                    ))}
                </div>
            )}

            <DataTablePagination
                page={page}
                pageSize={pageSize}
                total={total}
                onPageChange={onPageChange}
                onPageSizeChange={onPageSizeChange}
            />
        </div>
    );
}

export function WarehouseCardGridSkeleton() {
    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
                <Card key={i} className="rounded-md border-border shadow-none">
                    <CardContent className="p-4 flex flex-col gap-3">
                        <Skeleton className="h-4 w-2/3" />
                        <Skeleton className="h-3 w-1/3" />
                        <Skeleton className="h-8 w-full" />
                        <Skeleton className="h-6 w-full" />
                    </CardContent>
                </Card>
            ))}
        </div>
    );
}
```

- [ ] **Step 4: Delete the now-dead `table/columns.tsx`**

```bash
git rm apps/web/src/features/warehouse/components/table/columns.tsx
```

(the `table/` folder is now empty and is removed as part of the same `git rm`)

- [ ] **Step 5: Run test to verify it passes**

```bash
cd apps/web && bunx vitest run src/test/warehouse/components/warehouse-card-grid.test.tsx
```

Expected: PASS (4 tests).

- [ ] **Step 6: Run gate**

```bash
cd apps/web && bun run gate
```

Expected: typecheck clean — this specifically confirms nothing still imports the deleted `table/columns.tsx` (that reference is fixed in Task 5, not yet — if Task 5 hasn't run yet, `components/index.tsx` still imports `WarehouseColumns` and **this gate run will fail typecheck**. That is expected and correct: it proves the deletion is real. Do not "fix" it by keeping `columns.tsx`. Proceed to Task 5 immediately, then re-run gate there.)

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/warehouse/components/warehouse-card-grid.tsx apps/web/src/test/warehouse/components/warehouse-card-grid.test.tsx
git commit -m "feat(warehouse): add WarehouseCardGrid, remove dead table/columns.tsx"
```

---

### Task 5: Wire `WarehouseCardGrid` into the list page

**Skill:** `frontend-ui-design` (§8.2 List Component layout, §9 full-width/mobile-first) + `frontend-query-hooks` (`useWarehouseTableState().patch` reuse)

**Files:**
- Modify: `apps/web/src/features/warehouse/components/index.tsx`
- Test: none new — this task's behavior (filter/search/trash/create/edit wiring) is already covered structurally by Task 2 and Task 4's component tests; the sort-`Select` addition is a thin wrapper around `table.patch`, already exercised via `useWarehouseTableState` (existing hook, unchanged). A full `WarehouseList` integration test is out of scope for this plan (no such test existed for the file before this change either).

**Interfaces:**
- Consumes: `WarehouseCardGrid`, `WarehouseCardGridSkeleton` (Task 4).

- [ ] **Step 1: Remove the `DataTable`/`TableSkeleton`/`WarehouseColumns` imports and add the new ones**

In `apps/web/src/features/warehouse/components/index.tsx`, replace:

```tsx
import { useMemo, useState } from "react";
import { Plus, Search, FilterX, Trash2, RefreshCw } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Can } from "@/components/auth/can";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { WAREHOUSE_TYPE } from "@erp/shared";
import { cn } from "@/lib/utils";

import {
    useWarehouseQuery,
    useWarehouseTableState,
    useWarehouseActions,
} from "../use.warehouse";
import { WarehouseColumns } from "./table/columns";
import { WarehouseFormDialog } from "./warehouse-form-dialog";
import { WAREHOUSE_TYPE_LABELS, type ResponseWarehouseDTO } from "../warehouse.schema";
```

with:

```tsx
import { useState } from "react";
import { Plus, Search, FilterX, Trash2, RefreshCw } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Can } from "@/components/auth/can";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { WAREHOUSE_TYPE } from "@erp/shared";
import { cn } from "@/lib/utils";

import {
    useWarehouseQuery,
    useWarehouseTableState,
    useWarehouseActions,
} from "../use.warehouse";
import { WarehouseCardGrid, WarehouseCardGridSkeleton } from "./warehouse-card-grid";
import { WarehouseFormDialog } from "./warehouse-form-dialog";
import { WAREHOUSE_TYPE_LABELS, type ResponseWarehouseDTO, type QueryWarehouseDTO } from "../warehouse.schema";

const SORT_OPTIONS: {
    value: string;
    label: string;
    sortBy: NonNullable<QueryWarehouseDTO["sortBy"]>;
    sortOrder: "asc" | "desc";
}[] = [
    { value: "name:asc", label: "Nama (A-Z)", sortBy: "name", sortOrder: "asc" },
    { value: "name:desc", label: "Nama (Z-A)", sortBy: "name", sortOrder: "desc" },
    { value: "updated_at:desc", label: "Terbaru Diperbarui", sortBy: "updated_at", sortOrder: "desc" },
    { value: "updated_at:asc", label: "Terlama Diperbarui", sortBy: "updated_at", sortOrder: "asc" },
    { value: "created_at:desc", label: "Terbaru Dibuat", sortBy: "created_at", sortOrder: "desc" },
    { value: "created_at:asc", label: "Terlama Dibuat", sortBy: "created_at", sortOrder: "asc" },
];
```

- [ ] **Step 2: Drop the `columns` `useMemo` block**

Delete this block entirely (it directly follows the `const { remove, restore, clean } = useWarehouseActions();` line):

```tsx
    const columns = useMemo(
        () =>
            WarehouseColumns({
                sortBy: table.sortBy,
                sortOrder: table.sortOrder,
                onSort: table.onSort,
                onEdit: setEditing,
                onDelete: (slug) => remove.mutate(slug),
                onRestore: (slug) => restore.mutate(slug),
                isTrashMode: table.isTrashMode,
                canWrite,
                canDelete,
                canRestore,
            }),
        [
            table.sortBy,
            table.sortOrder,
            table.onSort,
            table.isTrashMode,
            remove,
            restore,
            canWrite,
            canDelete,
            canRestore,
        ],
    );
```

- [ ] **Step 3: Add the sort `Select` to the filter row**

Immediately after the type-filter button group's closing `</div>` (the block starting `{/* Type membership filter (BE \`type: { has }\`). */}`), and before the `{(table.search || table.typeFilter) && (...)}` reset-button block, insert:

```tsx
                            <Select
                                value={`${table.sortBy}:${table.sortOrder}`}
                                onValueChange={(v) => {
                                    const opt = SORT_OPTIONS.find((o) => o.value === v);
                                    if (opt) table.patch({ sortBy: opt.sortBy, sortOrder: opt.sortOrder, page: 1 });
                                }}
                            >
                                <SelectTrigger size="sm" className="h-9 w-[180px] text-xs font-bold bg-white">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {SORT_OPTIONS.map((o) => (
                                        <SelectItem key={o.value} value={o.value} className="text-xs">
                                            {o.label}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
```

- [ ] **Step 4: Replace the table-vs-skeleton block**

Replace:

```tsx
                <CardContent className="p-6 border-t border-border">
                    {isTableLoading ? (
                        <div className="p-6">
                            <TableSkeleton />
                        </div>
                    ) : (
                        <DataTable
                            tableId="warehouse-table"
                            columns={columns}
                            data={data}
                            page={table.queryParams.page || 1}
                            pageSize={table.queryParams.take || 25}
                            total={meta?.total ?? 0}
                            onPageChange={table.setPage}
                            onPageSizeChange={table.setPageSize}
                            getRowId={(row: ResponseWarehouseDTO) => row.slug}
                        />
                    )}
                </CardContent>
```

with:

```tsx
                <CardContent className="p-6 border-t border-border">
                    {isTableLoading ? (
                        <WarehouseCardGridSkeleton />
                    ) : (
                        <WarehouseCardGrid
                            data={data}
                            page={table.queryParams.page || 1}
                            pageSize={table.queryParams.take || 25}
                            total={meta?.total ?? 0}
                            onPageChange={table.setPage}
                            onPageSizeChange={table.setPageSize}
                            onEdit={setEditing}
                            onDelete={(slug) => remove.mutate(slug)}
                            onRestore={(slug) => restore.mutate(slug)}
                            isTrashMode={table.isTrashMode}
                            canWrite={canWrite}
                            canDelete={canDelete}
                            canRestore={canRestore}
                        />
                    )}
                </CardContent>
```

- [ ] **Step 5: Run gate**

```bash
cd apps/web && bun run gate
```

Expected: typecheck clean (this is where the Task 4 dangling-import failure gets resolved — `WarehouseColumns`/`DataTable`/`TableSkeleton` are no longer referenced anywhere), conventions/arch clean, full `vitest run` green (includes Task 1, 2, 4 tests — all should still pass unchanged since this task only rewires `components/index.tsx`).

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/warehouse/components/index.tsx
git commit -m "feat(warehouse): wire WarehouseCardGrid into list page, add sort select"
```

---

### Task 6: Final code review + full-repo gate

**Skill:** `frontend-code-review` + `frontend-testing`

**Files:** none (verification only)

- [ ] **Step 1: Run `frontend-code-review` (pending-change review) over the full branch diff**

Invoke the `frontend-code-review` skill (pending-change review mode) against everything changed across Tasks 1-5 (`git diff main...feature/warehouse-module-fe` or the equivalent pending-change diff). Fix anything it flags — explicit `any`, unused imports/dead code left behind, cross-feature `.service.ts` imports, missing `useMutation` generics, component files over 400 lines, Tailwind/Gold-Zinc drift — before proceeding.

- [ ] **Step 2: Run the full frontend test suite**

```bash
cd apps/web && bun run test
```

Expected: 0 failures — this now includes every existing warehouse/outlet test plus the 7 new tests added in Tasks 2 and 4.

- [ ] **Step 3: Run the full monorepo gate**

```bash
bun run gate
```

(from the repo root — `turbo run gate`, covering every affected package's `check` + `test`, not just `apps/web`)

Expected: 0 errors across conventions, architecture tests, typecheck, and tests, for every package `turbo` determines is affected by this branch's changes.

- [ ] **Step 4: Fix and re-run if either step fails**

If Step 1, 2, or 3 surfaces an issue, fix it in place, re-run the specific failing command, then re-run Steps 2-3 in full before considering the task done — do not commit a fix without re-verifying both test and gate are green afterward.

- [ ] **Step 5: Commit any review fixes (only if Step 1 required changes)**

```bash
git add -A
git commit -m "fix(warehouse): address frontend-code-review findings"
```

If Step 1 found nothing to fix, skip this step — no empty commit.
