# Purchase Open PO List — Estimasi Tiba, Days-Left & Detail Button Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On the flat Open PO pages (`/purchase/po/{fragrance,import,local}`) show each RM-line's estimated arrival (`po_date + supplier lead time`) with a client-side days-remaining countdown, and add an explicit per-row Detail button, leaving Draft and all other endpoints untouched.

**Architecture:** A small delta on the existing `open-lines` feature. The shared response schema gains one nullable `estimated_arrival_date: zDate` field; the backend `open-lines.service.ts` CTE LEFT JOINs `supplier_materials` (unique per `(supplier_id, raw_material_id)`) and computes `po.po_date + sm.lead_time` per line. The frontend adds a pure `po-open-lines-eta.ts` helper (injectable `today`) consumed by both the desktop table column and the mobile card, plus a Detail action button in both renderers mirroring the Draft list pattern.

**Tech Stack:** Bun, TypeScript, Zod 4 (`@erp/shared`), Prisma/PostgreSQL, Hono, TanStack Start/Router/Query, React 19, Vitest + RTL, `bun:test`.

---

## File Map

| File | Responsibility |
|---|---|
| `packages/shared/src/purchase/po/open-lines.schema.ts` | Add `estimated_arrival_date: zDate.nullable()` to the response row. |
| `packages/shared/src/purchase/po/open-lines.schema.test.ts` | Response-parsing coverage for the new field (date, `null`, missing-key rejection). |
| `apps/api/src/modules/application/purchase/po/open-lines/open-lines.service.ts` | LEFT JOIN `supplier_materials`; compute `estimated_arrival_date`; extend row type + mapper. |
| `apps/api/src/test/purchase/po/open-lines/open-lines.service.test.ts` | Seed a lead-time material row; assert per-line estimate + null case. |
| `apps/web/src/features/purchase/po/components/po-open-lines-eta.ts` | Pure countdown helper (`getOpenLineEtaDays`, `formatOpenLineEta`, `isOpenLineEtaOverdue`). |
| `apps/web/src/features/purchase/po/components/po-open-lines-table.tsx` | "Estimasi Tiba" column + right-most Detail action column. |
| `apps/web/src/features/purchase/po/components/po-open-lines-card.tsx` | ETA line + Detail button on the mobile card. |
| `apps/web/src/test/purchase/po/components/po-open-lines-eta.test.ts` | Helper unit tests with a fixed `today`. |
| `apps/web/src/test/purchase/po/components/po-open-lines.test.tsx` | Renderer tests: ETA heading/date/countdown, Detail link. |
| `apps/web/src/test/purchase/po/components/index.test.tsx` | Open fixture gains the field; Detail button presence. |
| `apps/web/src/test/purchase/po/po.service.test.ts` | `listOpenLines` fixture gains the now-required field. |
| `apps/api/docs/application/purchase/po/frontend-integration.md` | Document the added response field. |

## Global Constraints and Execution Order

- **Active branch:** `feature/po-open-by-rm-list` (this delta lands on the same branch; the tree must be clean before starting).
- **Contract-first:** Task 1 (shared schema + tests) commits first — it makes the new field **required-nullable**, so the backend service suite and the FE `po.service` list test go RED until Tasks 2 and 5 fix them. Do not gate FE behind BE; Tasks 3–4 (FE) only need the shared contract, Task 5 fixes the FE data-layer fixture.
- **TDD per task** with exact RED → GREEN runs.
- **No migration:** no table/column change; `supplier_materials` is joined on its existing `@@unique([supplier_id, raw_material_id])` (no fan-out).
- **Countdown is client-owned:** the server returns a date, never a days-left integer; FE computes against `new Date()` and renders "Hari ini" / "Besok" / "N hari lagi" / "Terlambat N hari" / "—".
- **No new endpoint/permission/status code:** same 400/403/200 behavior as today.
- **Draft non-regression:** do not touch `po-list-table.tsx`, `po-list-card.tsx`, draft routes, `po-filter-dialog.tsx` scope, or any Draft copy.

---

### Task 1: Shared Contract — `estimated_arrival_date`

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`

**Files:**
- Modify: `packages/shared/src/purchase/po/open-lines.schema.ts`
- Modify: `packages/shared/src/purchase/po/open-lines.schema.test.ts`

- [ ] **Step 1: Extend the shared response-parsing tests (RED)**

In `packages/shared/src/purchase/po/open-lines.schema.test.ts`, change the existing third test's payload to include the new field and assert it, then add two cases. Replace the current third `test(...)` block:

```ts
  test("parses one RM+PO response row and normalizes the wire date", () => {
    const parsed = ResponsePurchaseOrderOpenLineSchema.parse({
      po_slug: "po-202608-0001",
      po_number: "PO-202608-0001",
      po_date: "2026-08-11T00:00:00.000Z",
      estimated_arrival_date: "2026-08-25T00:00:00.000Z",
      status: "PARTIALLY_RECEIVED",
      supplier: { slug: "supplier-a", name: "Supplier A" },
      rm: { slug: "rm-a", code: "RM-A", name: "RM A" },
      uom: "KG",
      ordered_qty: 120,
      net_received_qty: 40,
      open_qty: 80,
    });
    expect(parsed.po_date).toBeInstanceOf(Date);
    expect(parsed.estimated_arrival_date).toBeInstanceOf(Date);
    expect(parsed.open_qty).toBe(80);
    expect("cancelled_qty" in parsed).toBe(false);
  });

  test("accepts a line without a registered lead time (null estimated arrival)", () => {
    const parsed = ResponsePurchaseOrderOpenLineSchema.parse({
      po_slug: "po-a",
      po_number: "PO-A",
      po_date: "2026-08-11T00:00:00.000Z",
      estimated_arrival_date: null,
      status: "ORDERED",
      supplier: { slug: "supplier-a", name: "Supplier A" },
      rm: { slug: "rm-a", code: null, name: "RM A" },
      uom: null,
      ordered_qty: 10,
      net_received_qty: 0,
      open_qty: 10,
    });
    expect(parsed.estimated_arrival_date).toBeNull();
  });

  test("rejects a response row that omits estimated_arrival_date", () => {
    expect(ResponsePurchaseOrderOpenLineSchema.safeParse({
      po_slug: "po-a",
      po_number: "PO-A",
      po_date: "2026-08-11T00:00:00.000Z",
      status: "ORDERED",
      supplier: { slug: "supplier-a", name: "Supplier A" },
      rm: { slug: "rm-a", code: null, name: "RM A" },
      uom: null,
      ordered_qty: 10,
      net_received_qty: 0,
      open_qty: 10,
    }).success).toBe(false);
  });
```

- [ ] **Step 2: Run the shared tests and verify RED**

Run: `bun test --cwd packages/shared src/purchase/po/open-lines.schema.test.ts`
Expected: FAIL — the first replaced test throws because `estimated_arrival_date` is not an accepted key (or missing required field).

- [ ] **Step 3: Add the field to the shared schema**

In `packages/shared/src/purchase/po/open-lines.schema.ts`, insert `estimated_arrival_date` right after `po_date`:

```ts
  po_date: zDate,
  estimated_arrival_date: zDate.nullable(),
```

- [ ] **Step 4: Run shared tests + check and verify GREEN**

Run: `bun test --cwd packages/shared src/purchase/po/open-lines.schema.test.ts && bun run --cwd packages/shared check`
Expected: contract tests PASS; shared conventions + typecheck exit 0.

- [ ] **Step 5: Commit the contract delta**

```bash
git add packages/shared/src/purchase/po/open-lines.schema.ts packages/shared/src/purchase/po/open-lines.schema.test.ts
git commit -m "feat(shared): add open-line estimated arrival date"
```

After this commit the backend `open-lines` service suite and the FE `po.service.ts` list test are RED (schema now requires the field) — Tasks 2 and 5 fix them.

---

### Task 2: Backend Service — lead-time estimated arrival

**REQUIRED SKILL:** `backend-service`, `backend-testing`, `backend-type-safety`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/open-lines/open-lines.service.ts`
- Modify: `apps/api/src/test/purchase/po/open-lines/open-lines.service.test.ts`

- [ ] **Step 1: Extend the fixture and write the failing service test**

In `apps/api/src/test/purchase/po/open-lines/open-lines.service.test.ts`:

1. Inside `seedOpenLinesState`, immediately after the `localSupplier` create (`data: { code: \`${PREFIX}L\`, ... }`), register the LOCAL supplier + RM-OPEN-A material with a 14-day lead time:

```ts
    await prisma.supplierMaterial.create({
        data: {
            supplier_id: localSupplier.id,
            raw_material_id: rmOpen.id,
            unit_price: new Prisma.Decimal(1000),
            min_buy: new Prisma.Decimal(1),
            lead_time: 14,
            is_preferred: true,
        },
    });
```

(`supplier_materials` rows are cleaned automatically: the suite's `afterEach` deletes the RM rows first and Prisma's `raw_material` relation has `onDelete: Cascade`.)

2. Add this test to the `describe("listOpenLines", ...)` block:

```ts
    test("maps supplier lead time onto each line and returns null without a material row", async () => {
        await seedOpenLinesState();
        const local = await listOpenLines({ category: "LOCAL", page: 1, take: 25 }, SYSTEM_ACTOR);
        // PO-LOCAL-B is dated 2026-08-01; +14 lead days = 2026-08-15.
        expect(local.items.find((line) => line.po_number === "PO-LOCAL-B")).toMatchObject({
            estimated_arrival_date: new Date("2026-08-15T00:00:00.000Z"),
        });
        const imported = await listOpenLines({ category: "IMPORT", page: 1, take: 25 }, SYSTEM_ACTOR);
        expect(imported.items[0]?.po_number).toBe("PO-IMPORT-A");
        expect(imported.items[0]?.estimated_arrival_date).toBeNull();
    });
```

- [ ] **Step 2: Run the service suite and verify RED**

Run: `bun test --cwd apps/api src/test/purchase/po/open-lines/open-lines.service.test.ts`
Expected: FAIL — after Task 1 every `mapRow` parse now rejects the missing `estimated_arrival_date`, and the new assertion fails.

- [ ] **Step 3: Implement the service delta**

In `apps/api/src/modules/application/purchase/po/open-lines/open-lines.service.ts`:

1. Add the field to `OpenLineRow`:

```ts
type OpenLineRow = {
    po_slug: string;
    po_number: string | null;
    po_date: Date;
    estimated_arrival_date: Date | null;
    status: "ORDERED" | "PARTIALLY_RECEIVED";
    ...
};
```

2. In `eligibleLinesCte`, add the LEFT JOIN after the `raw_materials` join and the computed column after `uom`:

```ts
            FROM scoped_items si
            JOIN purchase_orders po ON po.id = si.po_id
            JOIN suppliers supplier ON supplier.id = po.supplier_id
            JOIN raw_materials rm ON rm.id = si.rm_id AND rm.deleted_at IS NULL
            LEFT JOIN supplier_materials sm
                   ON sm.supplier_id = po.supplier_id
                  AND sm.raw_material_id = si.rm_id
            LEFT JOIN receipt_totals rt ON rt.po_item_id = si.id
```
```ts
                ) AS open_qty,
                si.rm_uom_snapshot AS uom,
                (po.po_date + sm.lead_time) AS estimated_arrival_date
```

3. In the data query's SELECT list, add `estimated_arrival_date` after `po_date`:

```ts
            SELECT po_slug, po_number, po_date, estimated_arrival_date, status, supplier_slug, supplier_name,
```

4. In `mapRow`, add the passthrough after `po_date`:

```ts
        po_date: row.po_date,
        estimated_arrival_date: row.estimated_arrival_date,
```

- [ ] **Step 4: Run service tests + typecheck and verify GREEN**

Run: `bun test --cwd apps/api src/test/purchase/po/open-lines/open-lines.service.test.ts && bun run --cwd apps/api typecheck`
Expected: all Open-line service tests PASS (the fixture change does not disturb the existing eligibility/search/pagination assertions) and TypeScript exits 0.

- [ ] **Step 5: Commit the backend delta**

```bash
git add apps/api/src/modules/application/purchase/po/open-lines/open-lines.service.ts apps/api/src/test/purchase/po/open-lines/open-lines.service.test.ts
git commit -m "feat(purchase): expose open-line estimated arrival"
```

---

### Task 3: Frontend — ETA countdown helper

**REQUIRED SKILL:** `frontend-testing`, `frontend-type-safety`

**Files:**
- Create: `apps/web/src/features/purchase/po/components/po-open-lines-eta.ts`
- Create: `apps/web/src/test/purchase/po/components/po-open-lines-eta.test.ts`

- [ ] **Step 1: Write the failing helper tests**

Create `apps/web/src/test/purchase/po/components/po-open-lines-eta.test.ts`:

```ts
import { describe, expect, test } from "vitest";
import {
    formatOpenLineEta,
    getOpenLineEtaDays,
    isOpenLineEtaOverdue,
} from "@/features/purchase/po/components/po-open-lines-eta";

const today = new Date(2026, 7, 11); // 2026-08-11, local

describe("getOpenLineEtaDays", () => {
    test("measures whole local calendar days with sign", () => {
        expect(getOpenLineEtaDays(new Date(2026, 7, 11), today)).toBe(0);
        expect(getOpenLineEtaDays(new Date(2026, 7, 12), today)).toBe(1);
        expect(getOpenLineEtaDays(new Date(2026, 7, 16), today)).toBe(5);
        expect(getOpenLineEtaDays(new Date(2026, 7, 7), today)).toBe(-4);
    });
});

describe("formatOpenLineEta", () => {
    test("labels today, tomorrow, future, overdue, and missing dates", () => {
        expect(formatOpenLineEta(new Date(2026, 7, 11), today)).toBe("Hari ini");
        expect(formatOpenLineEta(new Date(2026, 7, 12), today)).toBe("Besok");
        expect(formatOpenLineEta(new Date(2026, 7, 16), today)).toBe("5 hari lagi");
        expect(formatOpenLineEta(new Date(2026, 7, 7), today)).toBe("Terlambat 4 hari");
        expect(formatOpenLineEta(null, today)).toBe("—");
    });
});

describe("isOpenLineEtaOverdue", () => {
    test("flags only a past date", () => {
        expect(isOpenLineEtaOverdue(new Date(2026, 7, 7), today)).toBe(true);
        expect(isOpenLineEtaOverdue(new Date(2026, 7, 12), today)).toBe(false);
        expect(isOpenLineEtaOverdue(null, today)).toBe(false);
    });
});
```

- [ ] **Step 2: Run the helper tests and verify RED**

Run (from `apps/web`): `bun run test src/test/purchase/po/components/po-open-lines-eta.test.ts`
Expected: FAIL — module `po-open-lines-eta` does not exist.

- [ ] **Step 3: Implement the helper**

Create `apps/web/src/features/purchase/po/components/po-open-lines-eta.ts`:

```ts
const DAY_MS = 86_400_000;

/** Local calendar day (y,m,d) normalized to a UTC day number — DST-safe for day diffs. */
const toDayNumber = (date: Date): number => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());

/** Whole calendar days from `today` to `date`; negative when `date` is in the past. */
export const getOpenLineEtaDays = (date: Date, today: Date): number =>
    Math.round((toDayNumber(date) - toDayNumber(today)) / DAY_MS);

/** "Hari ini" | "Besok" | "N hari lagi" | "Terlambat N hari" | "—" */
export function formatOpenLineEta(date: Date | null, today: Date = new Date()): string {
    if (date === null) return "—";
    const days = getOpenLineEtaDays(date, today);
    if (days < 0) return `Terlambat ${Math.abs(days)} hari`;
    if (days === 0) return "Hari ini";
    if (days === 1) return "Besok";
    return `${days} hari lagi`;
}

/** True only when a date exists and has already passed. */
export function isOpenLineEtaOverdue(date: Date | null, today: Date = new Date()): boolean {
    return date !== null && getOpenLineEtaDays(date, today) < 0;
}
```

- [ ] **Step 4: Run helper tests + typecheck and verify GREEN**

Run (from `apps/web`): `bun run test src/test/purchase/po/components/po-open-lines-eta.test.ts && bun run typecheck`
Expected: helper tests PASS; TypeScript exits 0.

- [ ] **Step 5: Commit the helper**

```bash
git add apps/web/src/features/purchase/po/components/po-open-lines-eta.ts apps/web/src/test/purchase/po/components/po-open-lines-eta.test.ts
git commit -m "feat(purchase): add open-line ETA countdown helper"
```

---

### Task 4: Frontend — ETA column, Detail button, fixtures

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-testing`, `frontend-type-safety`

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/po-open-lines-table.tsx`
- Modify: `apps/web/src/features/purchase/po/components/po-open-lines-card.tsx`
- Modify: `apps/web/src/test/purchase/po/components/po-open-lines.test.tsx`
- Modify: `apps/web/src/test/purchase/po/components/index.test.tsx`

- [ ] **Step 1: Update renderer tests and fixtures (RED)**

In `apps/web/src/test/purchase/po/components/po-open-lines.test.tsx`, replace the module-scope `line` fixture with a runtime future estimate and add assertions:

```tsx
const futureDate = (days: number): Date => {
    const date = new Date();
    date.setDate(date.getDate() + days);
    return date;
};

const line = {
    po_slug: "po-a",
    po_number: "PO-202608-0001",
    po_date: new Date("2026-08-11T00:00:00.000Z"),
    estimated_arrival_date: futureDate(5),
    status: "PARTIALLY_RECEIVED" as const,
    supplier: { slug: "sup-a", name: "Supplier A" },
    rm: { slug: "rm-a", code: "RM-001", name: "Alcohol" },
    uom: "KG",
    ordered_qty: 120,
    net_received_qty: 40,
    open_qty: 80,
};
```

Replace the two tests:

```tsx
describe("PO open-line renderers", () => {
    test("desktop table renders the ETA column and a Detail link", () => {
        render(<PurchaseOrderOpenLinesTable rows={[line]} total={1} page={1} pageSize={25} onPageChange={vi.fn()} onPageSizeChange={vi.fn()} />);
        for (const heading of ["Kode PO", "RM", "Supplier", "Status", "Tanggal PO", "Estimasi Tiba", "Order / Terima / Open"]) {
            expect(screen.getByText(heading)).toBeDefined();
        }
        expect(screen.getByText("Alcohol")).toBeDefined();
        expect(screen.getByText("RM-001")).toBeDefined();
        expect(screen.getByText("120 / 40 / 80 KG")).toBeDefined();
        expect(screen.getAllByText("5 hari lagi").length).toBeGreaterThan(0);
        expect(screen.getByRole("link", { name: "PO-202608-0001" }).getAttribute("href")).toBe("/purchase/po/po-a");
        expect(screen.getByRole("link", { name: /detail/i }).getAttribute("href")).toBe("/purchase/po/po-a");
    });

    test("mobile card exposes ETA, the combined quantity, and a Detail button", () => {
        render(<PurchaseOrderOpenLinesCard line={line} />);
        expect(screen.getByText("Alcohol")).toBeDefined();
        expect(screen.getByText("Supplier A")).toBeDefined();
        expect(screen.getByText("120 / 40 / 80 KG")).toBeDefined();
        expect(screen.getByText("5 hari lagi")).toBeDefined();
        expect(screen.getByRole("link", { name: /detail/i })).toBeDefined();
    });
});
```

In `apps/web/src/test/purchase/po/components/index.test.tsx`, add the field to the Open fixture:

```ts
const openLine = {
    ...
    po_date: new Date("2026-08-11T00:00:00.000Z"),
    estimated_arrival_date: new Date("2026-08-25T00:00:00.000Z"),
    ...
};
```

and in the `"renders the flat RM+PO open table with the combined quantity"` test add:

```ts
        expect(screen.getAllByRole("link", { name: /detail/i }).length).toBeGreaterThan(0);
```

- [ ] **Step 2: Run renderer tests and verify RED**

Run (from `apps/web`): `bun run test src/test/purchase/po/components/po-open-lines.test.tsx src/test/purchase/po/components/index.test.tsx`
Expected: FAIL — "Estimasi Tiba" heading/`5 hari lagi`/Detail link not found.

- [ ] **Step 3: Rewrite the desktop table**

Replace the full contents of `apps/web/src/features/purchase/po/components/po-open-lines-table.tsx`:

```tsx
import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/table/data";
import { cn } from "@/lib/utils";
import type { ResponsePurchaseOrderOpenLineDTO } from "@erp/shared/purchase/po/open-lines.schema";
import { formatOpenLineEta, isOpenLineEtaOverdue } from "./po-open-lines-eta";
import { PurchaseOrderStatusBadge } from "./po-status-badge";

type Row = ResponsePurchaseOrderOpenLineDTO;

const quantityText = (row: Row): string =>
    `${row.ordered_qty} / ${row.net_received_qty} / ${row.open_qty}${row.uom ? ` ${row.uom}` : ""}`;

export function PurchaseOrderOpenLinesTable({
    rows,
    total,
    page,
    pageSize,
    onPageChange,
    onPageSizeChange,
}: {
    rows: Row[];
    total: number;
    page: number;
    pageSize: number;
    onPageChange: (page: number) => void;
    onPageSizeChange: (size: number) => void;
}) {
    const columns = useMemo<ColumnDef<Row>[]>(() => [
        {
            id: "po_number",
            header: "Kode PO",
            cell: ({ row }) => (
                <Link
                    to="/purchase/po/$slug"
                    params={{ slug: row.original.po_slug }}
                    className="font-mono text-sm font-bold text-info hover:underline"
                >
                    {row.original.po_number}
                </Link>
            ),
        },
        {
            id: "rm",
            header: "RM",
            cell: ({ row }) => (
                <div className="flex flex-col">
                    <span className="text-sm font-bold text-foreground">{row.original.rm.name}</span>
                    <span className="text-[9px] text-muted-foreground">{row.original.rm.code ?? "-"}</span>
                </div>
            ),
        },
        {
            id: "supplier",
            header: "Supplier",
            cell: ({ row }) => <span className="text-sm font-bold text-foreground">{row.original.supplier.name}</span>,
        },
        {
            id: "status",
            header: "Status",
            cell: ({ row }) => <PurchaseOrderStatusBadge status={row.original.status} />,
        },
        {
            id: "po_date",
            header: "Tanggal PO",
            cell: ({ row }) => (
                <span className="text-[9px] font-semibold text-muted-foreground">
                    {row.original.po_date.toLocaleDateString("id-ID")}
                </span>
            ),
        },
        {
            id: "estimated_arrival",
            header: "Estimasi Tiba",
            cell: ({ row }) => {
                const eta = row.original.estimated_arrival_date;
                if (eta === null) {
                    return <span className="text-[9px] font-semibold text-muted-foreground">—</span>;
                }
                return (
                    <div className="flex flex-col">
                        <span className="text-[9px] font-semibold text-muted-foreground">
                            {eta.toLocaleDateString("id-ID")}
                        </span>
                        <span className={cn("text-[9px] font-bold", isOpenLineEtaOverdue(eta) ? "text-destructive" : "text-info")}>
                            {formatOpenLineEta(eta)}
                        </span>
                    </div>
                );
            },
        },
        {
            id: "quantity",
            header: "Order / Terima / Open",
            cell: ({ row }) => <span className="font-mono text-sm font-bold text-info">{quantityText(row.original)}</span>,
        },
        {
            id: "actions",
            header: "",
            cell: ({ row }) => (
                <div className="flex justify-end">
                    <Link to="/purchase/po/$slug" params={{ slug: row.original.po_slug }}>
                        <Button
                            variant="outline"
                            size="sm"
                            className="h-7 text-[10px] px-2 py-0 font-black uppercase text-foreground hover:bg-muted border-border"
                        >
                            <Eye className="h-3.5 w-3.5 mr-1" /> Detail
                        </Button>
                    </Link>
                </div>
            ),
        },
    ], []);

    return (
        <DataTable
            columns={columns}
            data={rows}
            page={page}
            pageSize={pageSize}
            total={total}
            onPageChange={onPageChange}
            onPageSizeChange={onPageSizeChange}
            persistState={false}
        />
    );
}
```

- [ ] **Step 4: Update the mobile card**

Replace the full contents of `apps/web/src/features/purchase/po/components/po-open-lines-card.tsx`:

```tsx
import { Link } from "@tanstack/react-router";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ResponsePurchaseOrderOpenLineDTO } from "@erp/shared/purchase/po/open-lines.schema";
import { formatOpenLineEta, isOpenLineEtaOverdue } from "./po-open-lines-eta";
import { PurchaseOrderStatusBadge } from "./po-status-badge";

export function PurchaseOrderOpenLinesCard({ line }: { line: ResponsePurchaseOrderOpenLineDTO }) {
    const quantity = `${line.ordered_qty} / ${line.net_received_qty} / ${line.open_qty}${line.uom ? ` ${line.uom}` : ""}`;
    const eta = line.estimated_arrival_date;
    return (
        <article className="rounded-md border border-border bg-card p-4 shadow-none">
            <div className="flex items-center justify-between gap-2">
                <Link
                    to="/purchase/po/$slug"
                    params={{ slug: line.po_slug }}
                    className="font-mono text-sm font-bold text-info hover:underline"
                >
                    {line.po_number}
                </Link>
                <PurchaseOrderStatusBadge status={line.status} />
            </div>
            <p className="mt-2 text-sm font-bold text-foreground">{line.rm.name}</p>
            <p className="text-[9px] text-muted-foreground">{line.rm.code ?? "-"}</p>
            <p className="mt-2 text-xs font-semibold text-foreground">{line.supplier.name}</p>
            <p className="text-[9px] text-muted-foreground">{line.po_date.toLocaleDateString("id-ID")}</p>
            {eta && (
                <p className="mt-1 text-[9px] font-semibold text-muted-foreground">
                    Estimasi Tiba: {eta.toLocaleDateString("id-ID")}{" "}
                    <span className={cn("font-bold", isOpenLineEtaOverdue(eta) ? "text-destructive" : "text-info")}>
                        ({formatOpenLineEta(eta)})
                    </span>
                </p>
            )}
            <div className="mt-3 rounded-md border border-info/25 bg-info/10 p-2">
                <p className="text-[10px] font-black uppercase tracking-widest text-info">Order / Terima / Open</p>
                <p className="font-mono text-sm font-bold text-info">{quantity}</p>
            </div>
            <div className="mt-3 flex justify-end border-t border-border pt-3">
                <Link to="/purchase/po/$slug" params={{ slug: line.po_slug }}>
                    <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-[10px] px-2 py-0 font-black uppercase text-foreground hover:bg-muted border-border"
                    >
                        <Eye className="h-3.5 w-3.5 mr-1" /> Detail
                    </Button>
                </Link>
            </div>
        </article>
    );
}
```

- [ ] **Step 5: Run renderer + page tests, palette check, typecheck**

Run (from `apps/web`):
`bun run test src/test/purchase/po/components/po-open-lines.test.tsx src/test/purchase/po/components/index.test.tsx src/test/arch/palette.arch.test.ts && bun run typecheck`
Expected: renderer/page/palette tests PASS; TypeScript exits 0.

- [ ] **Step 6: Commit the renderers**

```bash
git add apps/web/src/features/purchase/po/components/po-open-lines-table.tsx apps/web/src/features/purchase/po/components/po-open-lines-card.tsx apps/web/src/test/purchase/po/components/po-open-lines.test.tsx apps/web/src/test/purchase/po/components/index.test.tsx
git commit -m "feat(purchase): show ETA and Detail on open-line list"
```

---

### Task 5: Frontend — data-layer fixture fix + docs

**REQUIRED SKILL:** `frontend-service`, `backend-controller-routes`, `module-documentation`

**Files:**
- Modify: `apps/web/src/test/purchase/po/po.service.test.ts`
- Modify: `apps/api/docs/application/purchase/po/frontend-integration.md`

- [ ] **Step 1: Fix the `listOpenLines` fixture (RED→GREEN)**

In `apps/web/src/test/purchase/po/po.service.test.ts`, the `listOpenLines()` test mocks a row that now fails `ResponsePurchaseOrderOpenLineSchema` parsing (the field is required-nullable). Add the field to the mocked row:

```ts
        apiFetchMock.mockResolvedValue({
            items: [{
                po_slug: "po-a", po_number: "PO-A", po_date: "2026-08-11T00:00:00.000Z",
                estimated_arrival_date: "2026-08-25T00:00:00.000Z",
                status: "ORDERED", supplier: { slug: "sup-a", name: "Supplier A" },
                rm: { slug: "rm-a", code: "RM-A", name: "RM A" }, uom: "KG",
                ordered_qty: 120, net_received_qty: 40, open_qty: 80,
            }],
            total: 1, page: 1, take: 25, query: { category: "LOCAL", page: 1, take: 25 },
        } as never);
        const result = await poService.listOpenLines({ category: "LOCAL", page: 1, take: 25 });
        expect(result.items[0]?.po_date).toBeInstanceOf(Date);
        expect(result.items[0]?.estimated_arrival_date).toBeInstanceOf(Date);
```

Run (from `apps/web`): `bun run test src/test/purchase/po/po.service.test.ts`
Expected: PASS.

- [ ] **Step 2: Update the BE→FE contract doc**

In `apps/api/docs/application/purchase/po/frontend-integration.md`, under "## Flat Open-Line Contract", update the response-item sentence:

```md
Each response item is `{ po_slug, po_number, po_date, estimated_arrival_date, status, supplier: { slug, name }, rm: { slug, code, name }, uom, ordered_qty, net_received_qty, open_qty }`. Status is always `ORDERED` or `PARTIALLY_RECEIVED`; only rows with `open_qty > 0` are emitted. `estimated_arrival_date` is `po_date + lead_time` from the PO supplier's RM material row (`null` when the lead time is not registered). `cancelled_qty`, `net_missing_qty`, item IDs, and database foreign keys are internal and not sent.
```

- [ ] **Step 3: Commit the data-layer fix and docs**

```bash
git add apps/web/src/test/purchase/po/po.service.test.ts apps/api/docs/application/purchase/po/frontend-integration.md
git commit -m "test(purchase): fix open-line fixture for estimated arrival; docs"
```

---

### Task 6: Full Verification and Code Review

**REQUIRED SKILL:** `verification-before-completion`, `backend-code-review`, `frontend-code-review`

**Files:** none unless verification exposes a defect; fix defects in their owning task files and rerun the failing gate.

- [ ] **Step 1: Verify the shared package**

Run: `bun run --cwd packages/shared gate`
Expected: conventions, typecheck, and all shared tests PASS.

- [ ] **Step 2: Verify backend behavior**

Run: `bun test --cwd apps/api src/test/purchase/po/open-lines/open-lines.service.test.ts src/test/purchase/po/po.routes.test.ts && bun run --cwd apps/api gate`
Expected: Open-line service + route suites PASS (route envelope now parses the extra field emitted by the service); backend convention/arch/type checks PASS.

- [ ] **Step 3: Verify frontend behavior**

Run (from `apps/web`): `bun run test src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.queries.test.ts src/test/purchase/po/use.po.test.tsx src/test/purchase/po/routes.test.ts src/test/purchase/po/components/po-open-lines-eta.test.ts src/test/purchase/po/components/po-open-lines.test.tsx src/test/purchase/po/components/index.test.tsx src/test/purchase/po/components/po-filters.test.tsx && bun run gate`
Expected: focused Purchase tests + full web gate PASS.

- [ ] **Step 4: Verify the monorepo gate**

Run: `bun run gate`
Expected: Turbo reports successful gates for all affected workspaces.

- [ ] **Step 5: Review the complete branch diff**

Run: `git status --short && git diff --check && git diff --stat $(git merge-base HEAD origin/main)...HEAD`
Expected: no whitespace errors; only the files listed in this plan (plus the earlier base-feature files already on the branch) are changed. Run the backend and frontend code-review skills against the delta and resolve blocking findings before completion.

No final commit is prescribed here: commit only concrete fixes discovered by verification, using a scoped Conventional Commit message.

---

## Self-Review

**Spec coverage:** §2.1 → Task 1; §2.2 → Task 2; §3.1 → Task 3; §3.2 + §3.3 → Task 4; §5 test matrix → Tasks 1–5; §7 docs → Task 5 Step 2; §8/§9 SOP rows are enforced by the REQUIRED SKILLs per task; §6 non-goals are explicit Global Constraints.

**Placeholder scan:** every code step carries complete file contents or exact insertion snippets and exact run commands with expected output; no TBD/TODO/“similar to Task N”.

**Type consistency:** `estimated_arrival_date: Date | null` flows identically through the shared schema (`zDate.nullable()`), `OpenLineRow`, `mapRow`, the DTO, and the FE helper (`formatOpenLineEta(date: Date | null, ...)`, `isOpenLineEtaOverdue(date: Date | null, ...)`). Helper names `getOpenLineEtaDays` / `formatOpenLineEta` / `isOpenLineEtaOverdue` are used unchanged in the renderers and the tests.

**Deliberate simplification:** countdown stays client-side (no server “days left”); lead-time lookup rides the existing `@@unique([supplier_id, raw_material_id])`; no migration, endpoint, permission, or query-contract change.
