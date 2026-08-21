# FG/RM Stock Monthly History — Design Spec

- **Date:** 2026-07-20
- **Branch:** `feature/stock-monthly-history`
- **Status:** Design approved (pending user sign-off on this document), ready for implementation plan

## 1. Problem Statement

Current `FGStock`/`RMStock` (shipped via `be15155`, extended with bulk import via
`64c11fc`/PR #3) store a single **current-state** row per `(fg_id/rm_id, location_id)`.
Both `adjust()` and the import bulk-upsert overwrite that row directly — there is no
per-month snapshot. `StockMovement` is an append-only ledger of _events_, but List and
Summary never read it; they read the mutable current-state row. Consequence: there is
no way to answer "what was FG X's stock at location Y in May?" — the March value is
gone the moment April's first adjust/import lands.

This spec adds a **month dimension** to `FGStock`/`RMStock` so every adjust/import
targets an explicit period, filtering and reporting become period-aware, and history is
preserved as separate rows per month instead of being overwritten.

**Verified before design (no hallucination):**

- `grep -rn "prisma\.fGStock\|prisma\.rMStock"` outside `.../stock/` → **zero matches**. No
  other module (POS, transfer, etc.) reads these tables — safe to change the primary key
  shape without cross-module breakage.
- Current models read directly from `apps/api/prisma/schema.prisma:479-537` (not from
  the original design spec, which could have drifted from what actually shipped).
- `apps/web/src/components/ui/table/data.tsx` already has an `enableReorder?: boolean`
  prop (default `true`) gating the `Reorder.Group`/`Reorder.Item` drag behavior at lines
  85, 337, 340, 343, 419, 426 — the "month columns must not be draggable" requirement
  needs zero new FE table infra, just `enableReorder={false}` on the new Summary table.

## 2. Architecture Decisions (locked via user Q&A, 2026-07-20)

| #   | Decision                                       | Answer                                                                                                                                                                                                                                                                                     |
| --- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D1  | Opening balance for a newly-created period row | **Carry-forward** — as-of resolution against the latest prior row, not zero                                                                                                                                                                                                                |
| D2  | Which months are writable via adjust/import    | **now() + correction of past months**, bounded to the same window as Summary                                                                                                                                                                                                               |
| D3  | Correction window                              | **now() .. now()-6** (7 months inclusive) — same window Summary displays                                                                                                                                                                                                                   |
| D4  | Does correcting a past month cascade forward   | **No.** Each period row is independent after creation. Later months that already carried forward from the old value are _not_ recomputed. FE must show an explicit warning when the target month ≠ current month.                                                                          |
| D5  | Carry-forward mechanics                        | **Read-time, not eager.** No batch job pre-creates rows at month rollover. A period row is only physically created on its first adjust/import. Until then, reads (List/Summary) resolve "value as of month M" via an as-of query against the latest existing row with `period_month <= M`. |
| D6  | Summary table shape                            | Per FG/RM SKU rows × 7 fixed month columns (now()..-6), each cell = qty summed across all locations, as-of that month                                                                                                                                                                      |
| D7  | Summary listing                                | Paginated + searchable, same pattern as List (not "all SKUs at once")                                                                                                                                                                                                                      |
| D8  | Summary actions                                | Read-only — no adjust action from Summary (adjust needs a `location_id`, which Summary's grain doesn't have)                                                                                                                                                                               |
| D9  | List scope                                     | Gains a single-month selector (`period_month`, default now()), pivot-per-location shape unchanged                                                                                                                                                                                          |

**D5 is the key mechanism** — it's what makes D1 (carry-forward) work without a
scheduled job: "the current value" is always _computed_, not stored, until someone
actually mutates it.

## 3. Database — Prisma Model Changes

### 3.1 `FGStock` / `RMStock` — add `period_month`

```prisma
model FGStock {
  id           Int      @id @default(autoincrement())
  fg_id        String   @db.VarChar(36)
  location_id  String   @db.VarChar(255)
  period_month DateTime @db.Date          // NEW — always day=1, e.g. 2026-07-01
  qty          Int      @default(0)
  qty_before   Int      @default(0)
  updated_by   String?  @db.VarChar(100)
  updated_at   DateTime @updatedAt

  fg FinishGood @relation(fields: [fg_id], references: [id], onDelete: Cascade)

  @@unique([fg_id, location_id, period_month], name: "fg_stock_period_unique")
  @@index([period_month, location_id, fg_id])   // List: filter by month (+location) → distinct fg_id
  @@index([period_month, fg_id])                // Summary: aggregate SUM(qty) GROUP BY fg_id within a month, IN(page fg_ids)
  @@index([updated_at])                         // unchanged, pre-existing usage
  @@map("fg_stocks")
}
```

`RMStock` mirrors identically (`rm_id`, `Decimal(18,2)` qty, unique name
`rm_stock_period_unique`).

**Why the compound unique key doubles as the as-of index:** Postgres can satisfy
`ORDER BY fg_id, location_id, period_month DESC` (the as-of / carry-forward query, §5.2)
directly off `fg_stock_period_unique` — no extra index needed for that path.

### 3.2 `StockMovement` — add `period_month`

The existing ledger has no way to record _which period's row_ a movement mutated,
independent of when it was recorded (`created_at`). Without this, a correction to March
made today is indistinguishable from a normal movement in March — the audit trail
required by D4 (surface that a past period was corrected) is unqueryable. This is a
correctness gap the verbal recap missed and this spec closes.

```prisma
model StockMovement {
  id               Int                 @id @default(autoincrement())
  entity_type      MovementEntityType
  entity_id        String              @db.VarChar(36)
  location_id      String              @db.VarChar(255)
  period_month     DateTime            @db.Date   // NEW — which period row this movement affected
  type             MovementType
  qty              Decimal             @db.Decimal(18, 2)
  qty_before       Decimal             @db.Decimal(18, 2)
  qty_after        Decimal             @db.Decimal(18, 2)
  reason           String              @db.VarChar(255)
  correction_of_id Int?
  ref_type         String?             @db.VarChar(50)
  ref_id           Int?
  created_by       String              @db.VarChar(100)
  created_at       DateTime            @default(now())

  correction_of StockMovement?  @relation("MovementCorrection", fields: [correction_of_id], references: [id])
  corrections   StockMovement[] @relation("MovementCorrection")

  @@index([entity_type, entity_id])
  @@index([entity_type, entity_id, created_at])
  @@index([entity_type, entity_id, period_month])  // NEW — period-scoped movement history (future stock-card use)
  @@index([location_id])
  @@index([correction_of_id])
  @@map("stock_movements")
}
```

**Retroactive-edit detection (no new flag needed):** `created_at`'s month ≠
`period_month` ⇒ the movement was a correction of a past period. Derivable at read
time, no boolean column required.

### 3.3 Migration & backfill

Both `FGStock`/`RMStock` currently hold rows created after `be15155`/PR #3 merged
today (2026-07-20) — no pre-existing production history to reconcile.

```sql
ALTER TABLE fg_stocks ADD COLUMN period_month DATE;
UPDATE fg_stocks SET period_month = date_trunc('month', now())::date;
ALTER TABLE fg_stocks ALTER COLUMN period_month SET NOT NULL;
ALTER TABLE fg_stocks DROP CONSTRAINT fg_stocks_fg_id_location_id_key;  -- old unique
ALTER TABLE fg_stocks ADD CONSTRAINT fg_stock_period_unique UNIQUE (fg_id, location_id, period_month);
-- + new indexes per §3.1
-- mirror for rm_stocks

ALTER TABLE stock_movements ADD COLUMN period_month DATE;
UPDATE stock_movements SET period_month = date_trunc('month', created_at)::date;  -- best-effort backfill: existing movements assumed to target the month they were created in (no prior corrections existed pre-migration)
ALTER TABLE stock_movements ALTER COLUMN period_month SET NOT NULL;
-- + new index per §3.2
```

Use `prisma migrate dev --create-only` then hand-edit per `backend-database`'s
GIN-index workflow precedent (this migration needs manual constraint-rename SQL, not
just `prisma migrate dev` autogenerate, since Prisma doesn't autogenerate constraint
renames cleanly).

### 3.4 Index design audit

| Table           | Columns                                  | Used by                                        | Index         |
| --------------- | ---------------------------------------- | ---------------------------------------------- | ------------- |
| FGStock/RMStock | `(fg_id, location_id, period_month)`     | exact lookup (adjust row-lock), as-of ORDER BY | `@@unique` ✅ |
| FGStock/RMStock | `(period_month, location_id, fg_id)`     | List: filter by month+location                 | `@@index` ✅  |
| FGStock/RMStock | `(period_month, fg_id)`                  | Summary: aggregate per month                   | `@@index` ✅  |
| StockMovement   | `(entity_type, entity_id, period_month)` | period-scoped movement audit                   | `@@index` ✅  |

## 4. Shared Schemas — `@erp/shared`

Source: `packages/shared/src/inventory/{fg,rm}/stock/stock.schema.ts` (extend existing
file, no new file — same Iron Law base-pairs-only rule as before, R005).

### 4.1 `period_month` wire format

`z.string().regex(/^\d{4}-\d{2}$/, "Format YYYY-MM")` — e.g. `"2026-07"`. Chosen over a
full ISO date to make "day" a non-question at the wire boundary (there is no day — it's
a month bucket). Service layer parses to `new Date(year, month - 1, 1)` at the DB
boundary. Exported as a shared reusable schema **inside** the existing stock schema file
(not a new shared primitive — scope stays narrow, YAGNI):

```ts
const PeriodMonthSchema = z.string().regex(/^\d{4}-\d{2}$/, "Format YYYY-MM");
```

### 4.2 `QueryFGStockSchema` — add field

```ts
export const QueryFGStockSchema = z.object({
  search: z.string().trim().optional(),
  location_slug: z.string().optional(),
  period_month: PeriodMonthSchema.optional(), // NEW — default now() resolved server-side
  page: z.number().int().min(1).default(1),
  take: z.number().int().min(1).max(500).default(25),
  sortBy: z.enum(["code", "name", "updated_at"]).default("updated_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
```

### 4.3 `RequestAdjustFGStockSchema` — add field

```ts
export const RequestAdjustFGStockSchema = z.object({
  fg_slug: z.string().min(1, "FG slug wajib diisi"),
  location_slug: z.string().min(1, "Lokasi slug wajib diisi"),
  period_month: PeriodMonthSchema.optional(), // NEW — default now() if omitted
  mode: z.enum(["IN", "OUT"]),
  qty: z.number().int().positive("Qty harus > 0"),
  reason: z.string().min(1).max(255, "Reason wajib diisi (maks 255)"),
});
```

### 4.4 `ResponseFGStockAdjustSchema` — add field

Add `period_month: z.string()` to the response (echo back which period was actually
written — FE needs this to show "you just adjusted March" confirmation distinctly from
"now").

### 4.5 Summary — new shape (replaces the old 3-KPI response)

```ts
// ─── Query: Summary ──────────────────────────────────────────────────
export const QueryFGStockSummarySchema = z.object({
  search: z.string().trim().optional(),
  page: z.number().int().min(1).default(1),
  take: z.number().int().min(1).max(500).default(25),
  sortBy: z.enum(["code", "name"]).default("code"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
});
export type QueryFGStockSummaryDTO = z.input<typeof QueryFGStockSummarySchema>;

// ─── Response: Summary row ───────────────────────────────────────────
export const ResponseFGStockSummarySchema = z.object({
  slug: z.string(),
  code: z.string(),
  name: z.string(),
  months: z.array(
    z.object({
      period_month: z.string(), // "2026-07"
      total_qty: z.number().int(),
    }),
  ), // always length 7, now()..-6, oldest first
});
export type ResponseFGStockSummaryDTO = z.infer<
  typeof ResponseFGStockSummarySchema
>;

// ─── Response: Summary paginated wrapper (same addendum pattern as List, §2.4 of the original spec) ──
export const ResponseFGStockSummaryListSchema = z.object({
  items: z.array(ResponseFGStockSummarySchema),
  total: z.number().int(),
  page: z.number().int(),
  take: z.number().int(),
  query: QueryFGStockSummarySchema,
});
export type ResponseFGStockSummaryListDTO = z.infer<
  typeof ResponseFGStockSummaryListSchema
>;
```

This is a **breaking contract change** to `/stock/summary` (old shape:
`{ total_qty, total_skus, total_locations }`). Acceptable — the endpoint has been live
one day (merged as part of `be15155` today), no external consumer beyond this
monorepo's own FE.

### 4.6 RM mirror

Identical substitution pattern already established: `fg_id`→`rm_id`, `code`→`barcode`
(nullable), FG's `.int()` qty → RM's plain `.positive()` Decimal qty, `fg_slug`→`rm_slug`.

### 4.7 Import — `packages/shared/src/inventory/{fg,rm}/stock/import/import.schema.ts`

```ts
export const RequestExecuteFGStockImportSchema = z.object({
  import_id: z.string().uuid(),
  period_month: PeriodMonthSchema, // NEW — required (import always targets an explicit month, no default)
});
```

RM mirrors. `ResponseFGStockImportStatusSchema`'s `result` (`FGStockImportJobResult`)
gains `period_month: z.string()` so the status/result view can show which month was
actually written.

## 5. Backend Design

### 5.1 Shared as-of resolver pattern (duplicated per domain, not extracted — see rationale)

Both `fg/stock/stock.service.ts` and `fg/stock/import/bulk/bulk.upsert.ts` need the same
"resolve opening qty for a target period" logic. The original spec's §2.2 explicitly
rejected a shared FG/RM abstraction ("dua module terpisah untuk fleksibilitas modifikasi
per-domain") — this spec extends that precedent one level further: the resolver is
duplicated per **file**, not just per **domain**, because `stock.service.ts` and
`bulk/bulk.upsert.ts` are already treated as independent service-layer entry points
(the existing import spec's SOP table already accepts both files importing
`config/prisma` directly, "consistent with existing `fg/import` split — bulk file is a
service-layer helper, not a separate architectural layer"). Four small near-identical
raw-SQL blocks (FG service, FG bulk, RM service, RM bulk) instead of one shared
abstraction. This is the same YAGNI-aligned choice already made for this module, not a
new deviation — flagging so it isn't misread as inconsistency at review time.

```ts
// inside fg/stock/stock.service.ts (illustrative, not final code)
async function resolveExactOrAsOf(
  tx: Prisma.TransactionClient,
  fgId: string,
  locationId: string,
  targetMonth: Date,
): Promise<{ exact: boolean; qty: number; qty_before: number }> {
  const exact = await tx.$queryRaw<{ qty: number; qty_before: number }[]>`
    SELECT qty, qty_before FROM fg_stocks
    WHERE fg_id = ${fgId} AND location_id = ${locationId} AND period_month = ${targetMonth}
    FOR UPDATE
  `;
  if (exact[0]) return { exact: true, ...exact[0] };

  const asOf = await tx.$queryRaw<{ qty: number }[]>`
    SELECT qty FROM fg_stocks
    WHERE fg_id = ${fgId} AND location_id = ${locationId} AND period_month < ${targetMonth}
    ORDER BY period_month DESC
    LIMIT 1
  `;
  return { exact: false, qty: 0, qty_before: asOf[0]?.qty ?? 0 };
}
```

Row-locking only applies to the exact-match branch (`FOR UPDATE`) — the as-of branch
reads a row we are not writing to, so no lock needed there; the subsequent `create` on
the new period row is protected by the unique constraint + existing P2002 catch (same
pattern as today's lazy-seed race handling).

### 5.2 `adjust()` — changes to `fg/stock/stock.service.ts`

1. Resolve `period_month` from request (`PeriodMonthSchema` string → `Date`, default =
   current month if omitted).
2. Validate window: `now-6 <= target <= now`, else `BadRequestError("Bulan di luar jangkauan koreksi (maks 6 bulan ke belakang)")` → 400.
3. `resolveExactOrAsOf` (§5.1) inside the existing `$transaction`.
4. `qtyAfter = mode === "IN" ? qtyBefore + qty : qtyBefore - qty` (unchanged formula, now period-scoped).
5. `StockMovement.create` gains `period_month: targetMonth`.
6. `fGStock.upsert` — `where` changes from `fg_id_location_id` to `fg_id_location_id_period_month` (the new named compound key), `create`/`update` payload includes `period_month`.
7. Response DTO includes `period_month` (echo back, §4.4).

**No cascade (D4):** nothing here touches rows with `period_month > target`. This is
enforced by construction — the function only ever reads/writes the exact target row and
one as-of read strictly before it.

### 5.3 `list()` — changes

- `query.period_month` resolved to `Date`, default = current month.
- Stock-row fetch (currently a plain `findMany` on `fg_stocks` filtered by `fg_id IN
(...)`) becomes a raw `DISTINCT ON (fg_id, location_id) ... WHERE period_month <=
${target} AND fg_id IN (...) ORDER BY fg_id, location_id, period_month DESC` — the
  as-of read, batched (no N+1: one query for the whole page, not per-row).
- Pivot shape (`FGWithStock.locations[]`), search, sort, pagination, `location_slug`
  filter — **all unchanged**, confirming D9 ("list sudah benar, struktur pivot tetap").
- `updated_at` in the response reflects the resolved (possibly as-of/carried-forward)
  row's `updated_at`, so FE can see "this is stale data carried from an earlier month"
  when it doesn't match `period_month`.

### 5.4 `summary()` — full rewrite (was 3-KPI aggregate, becomes paginated pivot)

Illustrative shape, not final code — exact variable naming/error handling to be
finalized at implementation time per `backend-service`'s signature conventions.

```ts
export const summary = async (
  query: QueryFGStockSummaryDTO,
): Promise<PaginatedResponse<ResponseFGStockSummaryDTO, QueryFGStockSummaryDTO>> => {
  const { skip, take } = GetPagination(query.page ?? 1, query.take ?? 25);
  const fgWhere = { deleted_at: null, ...(query.search && { OR: [...] }) };

  const [finishGoods, total] = await Promise.all([
    prisma.finishGood.findMany({ where: fgWhere, orderBy: {...}, skip, take, select: {...} }),
    prisma.finishGood.count({ where: fgWhere }),
  ]);
  const fgIds = finishGoods.map((f) => f.id);

  const months = last7Months();  // [now-6, ..., now] — Date[], oldest first
  const perMonth = await Promise.all(
    months.map((m) =>
      prisma.$queryRaw<{ fg_id: string; qty: number }[]>`
        SELECT DISTINCT ON (fg_id, location_id) fg_id, location_id, qty
        FROM fg_stocks
        WHERE period_month <= ${m} AND fg_id IN (${Prisma.join(fgIds)})
        ORDER BY fg_id, location_id, period_month DESC
      `,
    ),
  );
  // perMonth[i] = as-of rows for months[i], one row per (fg_id, location_id) still present at/before that month.
  // Sum per fg_id in JS, assemble into ResponseFGStockSummaryDTO.months[].
  ...
};
```

7 raw queries per Summary request (one per displayed month), each scoped to the current
page's `fg_id` list only — explicitly the same "N round-trips accepted, revisit if
volume grows" pragmatism already used and SOP-approved for the bulk import worker
(`2026-07-20-fg-rm-stock-import-design.md` §5.3). A single window-function query
(`generate_series` × `MAX(...) OVER (PARTITION BY ... ORDER BY ... )`) would replace this
with one round-trip but is materially harder to write correctly and review; deferred as
a documented future optimization, not a blocker for this phase.

### 5.5 Import — `import.service.ts` + `bulk/bulk.upsert.ts`

- `RequestExecuteFGStockImportSchema` now carries `period_month` (required). `execute()`
  validates the same now-6..now window as `adjust()` before enqueueing; passes
  `period_month` through to the BullMQ job payload (`enqueueFGStockImport(import_id,
actorEmail, periodMonth)` — queue payload type gains the field).
- `bulk.upsert.ts`: `applyFGStockImport(rows, actorEmail, periodMonth: Date)` — the
  `monthYearReason()` helper stops calling `new Date()` and instead takes `periodMonth`
  as a parameter (its Indonesian month-name formatting logic is unchanged, just fed the
  selected period instead of wall-clock time — this was already flagged as a
  correctness gap in the original import spec's own wording, "dihitung worker saat job
  diproses... bukan saat upload", which assumed "processing time" was an adequate proxy
  for "the opname month"; it wasn't, once opname month is user-selectable).
- Per-group transaction body: `resolveExactOrAsOf` (§5.1, FG-flavored copy) replaces the
  current plain `SELECT ... FOR UPDATE` exact-match-only query; `upsert` targets the
  compound `(fg_id, location_id, period_month)` key.
- Preview stays untouched — file format (`CODE`/`LOCATION`/`QTY`) has no month column,
  per the existing design's §2.2 ("beda dari asumsi awal, file punya kolom LOCATION per
  baris" — month is a batch-level parameter, not a per-row one, consistent with that
  precedent).

### 5.6 Controller/Routes

- `summaryHandler` changes from a bare no-query GET to `validate("query",
QueryFGStockSummarySchema)` + `getValidated<QueryFGStockSummaryDTO>(c, "query")` —
  same shape as `listHandler`, since Summary is now paginated.
- `adjustHandler`'s `logActivity` message gains the period: `` `Stock FG ${fg_code}
@${location_code} bulan ${period_month}: ${mode} ${qty} (${reason})` `` — makes
  retroactive corrections visible in the activity log at a glance.
- `executeHandler` (import) — `logActivity` message gains period similarly.
- No new HTTP status codes. New 400 trigger: "Bulan di luar jangkauan koreksi" (window
  check, §5.2/§5.5). Existing 400/404/409/422 catalog otherwise unchanged.
- Route registration: no reordering needed (`/summary` is already a static path
  registered before nothing dynamic conflicts with it in `stock.route.ts`).

## 6. Frontend Design

### 6.1 Schema — import extended shared schemas directly (no local mirror, F005/frontend-schema-dto)

```ts
import {
  QueryFGStockSchema,
  type QueryFGStockDTO,
  RequestAdjustFGStockSchema,
  type RequestAdjustFGStockDTO,
  ResponseFGStockAdjustSchema,
  type ResponseFGStockAdjustDTO,
  QueryFGStockSummarySchema,
  type QueryFGStockSummaryDTO,
  ResponseFGStockSummaryListSchema,
  type ResponseFGStockSummaryListDTO,
} from "@erp/shared/inventory/fg/stock/stock.schema";
```

All new fields (`period_month`) ride the same shared schema — no FE-only extension file
needed (§Step 2 of `frontend-schema-dto` only applies when a form field isn't part of
the wire contract; here it is).

### 6.2 Service — `stock.service.ts` changes

```ts
export const summary = (
  params: QueryFGStockSummaryDTO,
): Promise<ResponseFGStockSummaryListDTO> =>
  apiFetch(`${BASE}/summary`, { searchParams: params });
```

`list` and `adjust` signatures unchanged (the new field rides inside the existing DTO
param). Explicit return-type annotations preserved per Code Hygiene SOP §1.

### 6.3 Query hooks — `use.stock.ts` / `stock.queries.ts` changes

`stockQueries.summary` becomes parameterized (was a static no-arg key):

```ts
summary: (params: QueryFGStockSummaryDTO) =>
    queryOptions({
        queryKey: ["inventory.fg.stock.summary", params],
        queryFn: () => stockService.summary(params),
    }),
```

New hooks (mirroring the existing List hook family, per the responsibility split table
in `frontend-query-hooks`):

| Hook                          | Type         | Responsibility                                                                   |
| ----------------------------- | ------------ | -------------------------------------------------------------------------------- |
| `useFGStockSummary`           | READ         | `useQuery(stockQueries.summary(params))`                                         |
| `useFGStockSummaryTableState` | TableState   | URL-based search/pagination for the Summary page, mirrors `useFGStockTableState` |
| `useFGStockSummaryQuery`      | QueryWrapper | Bundles list+meta for the Summary page component                                 |

`useFormFGStockAdjust`'s mutation generic is unchanged (`RequestAdjustFGStockDTO`
already covers the new `period_month` field — no signature change, per F004).

### 6.4 Route entries — new Summary route, mirrors List's existing pattern

```
apps/web/src/app/(application)/inventory/fg/stock/summary/index.tsx
apps/web/src/app/(application)/inventory/rm/stock/summary/index.tsx
```

```tsx
export const Route = createFileRoute(
  "/(application)/inventory/fg/stock/summary/",
)({
  validateSearch: (search) => QueryFGStockSummarySchema.parse(search),
  loaderDeps: ({ search }) => ({ search }),
  loader: ({ context, deps }) =>
    context.queryClient.ensureQueryData(stockQueries.summary(deps.search)),
  component: () => <StockSummaryPage />,
});
```

Existing List route (`fg/stock/index.tsx`) gains `period_month` to its
`validateSearch` (already `QueryFGStockSchema.parse`, which now includes the field — no
route-file code change needed beyond the schema already covering it).

### 6.5 Components

| Component                             | Change                                                                                                                                                                           |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `components/index.tsx` (List page)    | Add month-selector control (dropdown, now()..-6) wired to `useFGStockTableState`'s URL search state                                                                              |
| `components/adjust-dialog.tsx`        | Add month-picker field (default now()); show a warning banner when selected month ≠ current month (D4)                                                                           |
| `components/stock-summary.tsx`        | **Replaced.** Was 3 KPI cards; becomes a new `DataTable` usage — SKU rows, 7 month columns, `enableReorder={false}` (§1, zero new infra). Read-only (D8) — no row action column. |
| `import/components/steps/execute.tsx` | Add month-picker field, included in the execute mutation body                                                                                                                    |

`stock-summary.tsx` crossing from a 3-card layout to a data table is large enough to
warrant checking against `component-refactoring`'s ≤400-line guidance during
implementation — flagged for the plan, not resolved here.

### 6.6 Test placement — flagged discrepancy, not silently resolved

`frontend-testing` skill states canonical placement is a mirrored tree at
`apps/web/src/test/[feature]/...test.ts`, and explicitly claims "0 of 49 existing test
files use sibling `__tests__/`". **This directly contradicts what's on disk** — the
already-shipped module has ten files in `apps/web/src/features/inventory/{fg,rm}/stock/
components/__tests__/` and `components/table/__tests__/` (verified via `find`, this
session, §1). One of these two sources is stale. **[Pasti]** the sibling `__tests__/`
files exist right now in this exact feature. **[Menebak]** whether the skill doc is
globally stale or this module is a pre-existing exception.

**Resolution for this spec:** new test files for the Summary table and the
month-picker additions go into the same sibling `components/__tests__/` /
`components/table/__tests__/` directories the rest of this feature already uses —
consistency within one feature outranks a possibly-stale skill doc. Flagging this to
the user now rather than guessing silently; worth a separate skill-doc fix outside this
feature's scope if the doc is indeed stale project-wide.

## 7. Testing

### 7.1 BE — unit (`apps/api/src/test/inventory/fg/stock/stock.service.test.ts`)

| Case                                                                     | Assert                                                                                                        |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| Adjust, current month, no prior row anywhere                             | `qty_before=0`, row created                                                                                   |
| Adjust, current month, row already exists this month                     | updates in place, `qty_before` = that row's qty                                                               |
| Adjust, current month, row absent this month but exists in a prior month | `qty_before` = as-of carried-forward value (D1/D5)                                                            |
| Adjust, past month within window (now-3), target row exists              | updates that exact row; **assert rows for now-2..now unchanged** (D4 no-cascade)                              |
| Adjust, past month within window, target row absent                      | creates it, `qty_before` = as-of `< target`                                                                   |
| Adjust, month outside window (now-7 or future)                           | throws `BadRequestError`, 400                                                                                 |
| List, `period_month` = past month with no exact row                      | resolves as-of value, not zero                                                                                |
| Summary, SKU with gaps (no data in months 2/3 of the 7)                  | those columns show carried-forward value, not zero, unless truly no history exists before that point (then 0) |
| Race: 2 parallel adjusts, same `(fg_id, location_id, period_month)`      | 1 success, sequential qty, no lost update (existing race-test pattern, now period-scoped)                     |

### 7.2 BE — integration (`stock.routes.test.ts`)

`GET /stock?period_month=2026-05`, `GET /stock/summary?search=...&page=1`, `POST
/stock/adjust` with `period_month`, 400 for out-of-window month, 401 unauth (existing
pattern retained).

### 7.3 BE — import (`bulk.upsert.test.ts`, `import.routes.test.ts`)

Add `period_month` to every existing bulk-upsert case (SET semantics, delta=0 unchanged,
dedup last-wins, race vs `/adjust`) + new case: execute with out-of-window
`period_month` → 400 before enqueue.

### 7.4 FE — (sibling `__tests__/`, §6.6)

| File                                                 | Case                                                                                                                                                                             |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `components/__tests__/index.test.tsx`                | Month selector changes `period_month` search param; existing pivot-per-location rendering still passes                                                                           |
| `components/__tests__/adjust-dialog.test.tsx`        | Warning banner shows when month ≠ current; submit payload includes selected `period_month`                                                                                       |
| `components/__tests__/stock-summary.test.tsx` (new)  | Renders 7 month columns from mocked paginated response; `enableReorder={false}` passed to `DataTable` (assert prop, not drag behavior itself — jsdom doesn't simulate real drag) |
| `import/components/steps/__tests__/execute.test.tsx` | Month-picker value included in execute mutation call                                                                                                                             |

## 8. Out of Scope (unchanged from original spec, still deferred)

Movement history/stock-card UI (list+correct view of `StockMovement` itself), Stock
Opname module, Stock transfer, Goods receipt, POS sales, low-stock alerts. This spec
adds the `period_month` column to `StockMovement` (§3.2) because Summary/List's
correctness depends on it existing, but a UI to browse that ledger is still future work.

**New explicit non-goal (D4 consequence):** automatic recompute/cascade of later
months after a past-month correction. If the user needs April..July's numbers fixed
after correcting March, that's a manual follow-up adjust per affected month — not
automated by this phase.

## 9. SOP Compliance — Backend

| Rule (ID)                                                        | Applies? | How the design satisfies it                                                                                                                                                                                                                                                                                                                                               |
| ---------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema 4-pair + Iron Law (R005)                                  | YES      | `QueryFGStockSummarySchema`/DTO is a new base pair (not a derived Create/Update variant); `ResponseFGStockSummaryListSchema` reuses the same paginated-wrapper addendum already SOP-approved for `ResponseFGStockListSchema` (§2.4 of the original monitoring spec) — same narrow exception, not a new one                                                                |
| Mutation handler logActivity (R002)                              | YES      | `adjustHandler`/`executeHandler` already call `logActivity`; messages extended to include `period_month`, no new unlogged mutation path introduced                                                                                                                                                                                                                        |
| ≥2 mutations → $transaction (R003)                               | YES      | `adjust()`'s movement-create + stock-upsert stays inside the existing `$transaction`; bulk-upsert's per-group transaction unchanged in shape, just period-aware inside                                                                                                                                                                                                    |
| Single mutation try/catch (R007)                                 | YES      | Same P2002/P2025 catch via `prisma-errors.ts`, now also covering the lazy-create-on-new-period-row race (structurally identical to the existing lazy-seed race it already handled)                                                                                                                                                                                        |
| ApiResponse not c.json (R004)                                    | YES      | No handler changes this pattern — `sendSuccess(c, data, status)` throughout, including the rewritten `summaryHandler`                                                                                                                                                                                                                                                     |
| Route default export (R006)                                      | YES      | Unchanged — no new route files, `stock.route.ts` still `export default`                                                                                                                                                                                                                                                                                                   |
| DB-isolation — only service touches prisma (D1)                  | YES      | `resolveExactOrAsOf` lives inside `stock.service.ts` and `bulk/bulk.upsert.ts` only — both already-approved prisma-importing layers (§5.1); no new file imports `config/prisma`                                                                                                                                                                                           |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | YES      | No new files besides the already-planned Summary route pair; no new cross-feature import; schema→service→controller→route order preserved                                                                                                                                                                                                                                 |
| Index design (backend-database)                                  | YES      | §3.4 — every new/changed `where`/`orderBy` column (`period_month` in all its combinations) has a named `@@unique` or `@@index`; migration included (§3.3)                                                                                                                                                                                                                 |
| Raw SQL safety (backend-service §B)                              | YES      | `resolveExactOrAsOf` and the Summary per-month `DISTINCT ON` queries use parameterized tagged templates (`$queryRaw` with `${}` interpolation, never `$queryRawUnsafe`); explicit row types (`{ qty: number; qty_before: number }[]`, `{ fg_id: string; qty: number }[]`), no `any[]`; `fg_id IN (${Prisma.join(fgIds)})` for the array param, per the raw-SQL rule table |
| HTTP status codes (backend-controller-routes)                    | YES      | No new codes beyond the existing 200/201/202/400/404/409/422 catalog; the one new trigger ("bulan di luar jangkauan") maps to the existing 400 bucket ("business rule violation"), not a new code                                                                                                                                                                         |
| Type safety — no any (backend-type-safety)                       | YES      | `tx: Prisma.TransactionClient` in `resolveExactOrAsOf`; typed `$queryRaw` rows throughout; `PeriodMonthSchema` string parsed to `Date` explicitly, no `any` cast at the boundary                                                                                                                                                                                          |
| Testing — unit + integration (backend-testing)                   | YES      | §7.1-7.3 — new cases per changed function, race test extended (not replaced), `TEST_SUPERADMIN_ID`/`TEST_STAFF_ID` pattern reused for integration tests                                                                                                                                                                                                                   |
| Import pipeline (backend-import-pipeline)                        | YES      | No change to the lock/queue/worker-registration mechanics themselves (§5.5) — only the job payload and bulk-upsert body gain `period_month`; `concurrency: 1`, `jobId = import_id` idempotency, Redis `NX EX 1800` lock all unchanged                                                                                                                                     |
| Export CSV (backend-export-csv)                                  | N/A      | No export endpoint touched by this spec                                                                                                                                                                                                                                                                                                                                   |

## 10. SOP Compliance — Frontend

| Rule (ID)                                 | Applies? | How the design satisfies it                                                                                                                                                                                                                                                                                                      |
| ----------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No explicit any (F001)                    | YES      | Service functions keep explicit `Promise<ResponseXDTO>` return types (§6.2); no new `any`/`unknown` introduced by the month-selector or Summary table changes                                                                                                                                                                    |
| Mutation-hook naming (F002)               | YES      | No new mutation hooks beyond existing `useFormFGStockAdjust` (unchanged name, extended payload) and the import execute mutation (unchanged name)                                                                                                                                                                                 |
| Component ≤400 lines (F003, advisory)     | FLAGGED  | `stock-summary.tsx` changes from a 3-card component to a full `DataTable` usage — likely to grow past 400 lines once column defs + month-header rendering are added. Flagged for the implementation plan to check against `component-refactoring` at write time, not pre-emptively split here without seeing the real line count |
| useMutation explicit generic (F004)       | YES      | `useFormFGStockAdjust`'s `<ResponseFGStockAdjustDTO, ApiClientError, RequestAdjustFGStockDTO>` generic already covers the extended DTO — no generic signature change needed                                                                                                                                                      |
| No schema mirror (F005, advisory)         | YES      | §6.1 — all new fields imported straight from the extended `@erp/shared` schema, no local re-declaration                                                                                                                                                                                                                          |
| No cross-feature .service.ts import (FS1) | YES      | Summary reuses `fg/stock/stock.service.ts` (same feature, not cross-feature) — no new cross-feature import introduced                                                                                                                                                                                                            |
| Layer direction (FL1-FL3)                 | YES      | New Summary route/hooks follow the same schema→service→queries→hooks→components direction as the existing List slice; no upward import introduced                                                                                                                                                                                |
| Leaf-prefix naming (FN1)                  | YES      | New files (`summary/index.tsx` route, extended `use.stock.ts`) follow existing leaf-prefix convention already established by this feature — no new naming pattern introduced                                                                                                                                                     |

**Flagged, not a hard block:** §6.6 test-placement discrepancy between the
`frontend-testing` skill doc and this feature's actual on-disk convention. Resolved
pragmatically for this spec (follow existing sibling `__tests__/`), surfaced to the user
for awareness rather than silently overridden.

## 11. Related Specs & References

- Supersedes-in-part: `docs/superpowers/specs/2026-07-16-fg-rm-stock-monitoring-design.md`
  (the monitoring MVP this spec adds history to — still the source of truth for
  everything not touched here: routing base, permission keys, error catalog shape)
- Extends: `docs/superpowers/specs/2026-07-20-fg-rm-stock-import-design.md` (import
  pipeline this spec adds `period_month` to)
- Rejected as reference (unchanged from both prior specs): `docs/_temp/inventory/monitoring/`
  — stale, see memory `stock-monitoring-temp-docs-stale`
- Live code read for grounding (this session): `apps/api/prisma/schema.prisma:468-537`,
  `apps/api/src/modules/application/inventory/fg/stock/stock.service.ts`,
  `apps/api/src/modules/application/inventory/fg/stock/import/bulk/bulk.upsert.ts`,
  `packages/shared/src/inventory/fg/stock/stock.schema.ts`,
  `apps/web/src/components/ui/table/data.tsx`
- Skills applied: `backend-dev-flow`, `backend-database`, `backend-schema-dto`,
  `backend-service`, `backend-controller-routes`, `backend-import-pipeline`,
  `backend-testing`, `frontend-dev-flow`, `frontend-service`, `frontend-query-hooks`,
  `frontend-schema-dto`, `frontend-testing`
