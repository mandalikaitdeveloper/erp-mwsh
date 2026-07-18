# FG Stock + RM Stock Monitoring — Design Spec

- **Date:** 2026-07-16
- **Branch:** `feature/super-admin-dev-edit`
- **Status:** Design approved, pending implementation plan

## 1. Overview

Module monitoring stok untuk Finished Goods (FG) dan Raw Material (RM) — menyediakan list stok pivot per lokasi, summary total, dan manual adjust IN/OUT. Backup sebelum modul Stock Opname (SO) tersedia.

### Scope Fase 1

| # | Fitur | Endpoint | Method | Status |
|---|-------|----------|--------|--------|
| 1 | List stok pivot FG | `/api/app/inventory/fg/stock` | GET | 200 |
| 2 | Summary total FG | `/api/app/inventory/fg/stock/summary` | GET | 200 |
| 3 | Adjust manual FG | `/api/app/inventory/fg/stock/adjust` | POST | 201 |
| 4 | List stok pivot RM | `/api/app/inventory/rm/stock` | GET | 200 |
| 5 | Summary total RM | `/api/app/inventory/rm/stock/summary` | GET | 200 |
| 6 | Adjust manual RM | `/api/app/inventory/rm/stock/adjust` | POST | 201 |

**Out of scope fase ini:** Import stok (BullMQ async), Movement history, Correction, Stock transfer, Stock Opname.

---

## 2. Architecture Decisions

### 2.1 Routing — `inventory/{fg,rm}/stock` (tidak pakai prefix `/monitoring`)

Alasan: lebih pendek, sejajar dengan modul `sheet/` + `import/` yang sudah live di bawah `fg.route.ts` / `rm.route.ts`.

Mount di route existing:
```ts
// fg.route.ts
import fgStockRoute from "./stock/stock.route.js";
fgRoute.route("/stock", fgStockRoute);

// rm.route.ts
import rmStockRoute from "./stock/stock.route.js";
rmRoute.route("/stock", rmStockRoute);
```

### 2.2 Implementasi terpisah (no shared abstraction)

FG Stock dan RM Stock punya pola endpoint identik tapi model berbeda — dibangun sebagai dua module terpisah untuk fleksibilitas modifikasi per-domain. File: `fg/stock/` + `rm/stock/`.

### 2.3 Lokasi — `location_id String` tanpa FK constraint

`location_id` diisi `Warehouse.id` (UUID) atau `Outlet.id` (UUID), validasi di service layer (check `deleted_at IS NULL` + type guard). FG accept WH (FINISH_GOODS) + Outlet; RM hanya WH (RAW_MATERIAL).

Pro: nol tabel baru, konsisten di semua stock tables, siap untuk future modules (transfer, SO, opname) yang juga pakai `location_id` dengan pola sama.

Kontra: nol referential integrity di DB level — dimitigasi dengan soft-delete pada Warehouse/Outlet + validasi service.

### 2.4 Paginated response — shared BE↔FE contract

`ResponseFGStockListSchema` / `ResponseRMStockListSchema` didefinisikan di `@erp/shared` — BE return `ResponseFGStockListDTO`, FE import tipe yang sama. Ini adalah **SOP addendum** (pengecualian R005): paginated wrapper `{ items, total, page, take, query }` diperbolehkan di shared schema karena ia bukan sekadar `z.array(ResponseSchema)`.

### 2.5 Monorepo development flow

```
Shared schemas → @erp/shared
       │
   ┌───┴───┐
   ▼       ▼
BE (api)  FE (web)
```

FE tidak menunggu BE selesai — begitu shared schema di-commit, BE dan FE jalan paralel karena keduanya impor artefak yang sama.

---

## 3. Database — Prisma Models

### 3.1 Enums (baru)

```prisma
enum MovementEntityType { FG  RM }
enum MovementType       { IN  OUT  CORRECTION }
```

### 3.2 FGStock

```prisma
model FGStock {
  id          Int      @id @default(autoincrement())
  fg_id       String   @db.VarChar(36)       // FK → FinishGood.id (UUID)
  location_id String   @db.VarChar(255)      // Warehouse.id / Outlet.id (UUID)
  qty         Int      @default(0)           // current quantity
  qty_before  Int      @default(0)           // qty sebelum adjust terakhir
  updated_by  String?  @db.VarChar(100)      // email pelaku adjust
  updated_at  DateTime @updatedAt

  fg FinishGood @relation(fields: [fg_id], references: [id], onDelete: Cascade)

  @@unique([fg_id, location_id])
  @@index([location_id, fg_id])
  @@index([updated_at])
  @@map("fg_stocks")
}
```

- `fg_id` = String (UUID) — match `FinishGood.id`
- `qty` = Int — FG pakai satuan botol/pcs
- `qty_before` — snapshot qty sebelum adjust terakhir (history lengkap di StockMovement)

**Wajib:** `FinishGood` model butuh reciprocal relation field (Prisma menolak relasi satu sisi) —
tambahkan `fg_stocks FGStock[]` ke daftar relasi `FinishGood` (`apps/api/prisma/schema.prisma:236-239`)
saat implementasi, kalau tidak `prisma generate`/`migrate dev` gagal.

### 3.3 RMStock

```prisma
model RMStock {
  id          Int           @id @default(autoincrement())
  rm_id       String        @db.VarChar(36)  // FK → RawMaterial.id (UUID)
  location_id String        @db.VarChar(255)
  qty         Decimal       @default(0) @db.Decimal(18, 2)
  qty_before  Decimal       @default(0) @db.Decimal(18, 2)
  updated_by  String?       @db.VarChar(100)
  updated_at  DateTime      @updatedAt

  rm RawMaterial @relation(fields: [rm_id], references: [id], onDelete: Cascade)

  @@unique([rm_id, location_id])
  @@index([location_id, rm_id])
  @@index([updated_at])
  @@map("rm_stocks")
}
```

- `rm_id` = String (UUID) — match `RawMaterial.id`
- `qty` = Decimal(18,2) — RM pakai satuan gram/ml

**Wajib:** `RawMaterial` model butuh reciprocal relation field —
tambahkan `rm_stocks RMStock[]` ke daftar relasi `RawMaterial` (`apps/api/prisma/schema.prisma:452-454`)
saat implementasi, kalau tidak `prisma generate`/`migrate dev` gagal.

### 3.4 StockMovement (polymorphic ledger)

```prisma
model StockMovement {
  id               Int              @id @default(autoincrement())
  entity_type      MovementEntityType
  entity_id        String           @db.VarChar(36)   // FK ke FG/RM (UUID)
  location_id      String           @db.VarChar(255)  // no FK — soft reference
  type             MovementType
  qty              Decimal          @db.Decimal(18, 2)
  qty_before       Decimal          @db.Decimal(18, 2)
  qty_after        Decimal          @db.Decimal(18, 2)
  reason           String           @db.VarChar(255)
  correction_of_id Int?
  ref_type         String?          @db.VarChar(50)   // future: WAREHOUSE_COUNT, FG_TRANSFER, dll.
  ref_id           Int?                               // future: session ID (SO, transfer)
  created_by       String           @db.VarChar(100)
  created_at       DateTime         @default(now())

  correction_of StockMovement?  @relation("MovementCorrection", fields: [correction_of_id], references: [id])
  corrections   StockMovement[] @relation("MovementCorrection")

  @@index([entity_type, entity_id])
  @@index([entity_type, entity_id, created_at])
  @@index([location_id])
  @@index([correction_of_id])
  @@map("stock_movements")
}
```

- Immutable — koreksi via baris baru `type=CORRECTION` + `correction_of_id`
- `entity_id` = String (UUID) — match `FinishGood.id` / `RawMaterial.id`
- `ref_type` + `ref_id` disiapkan untuk Stock Opname (`WAREHOUSE_COUNT`) dan transfer (`FG_TRANSFER`, `RM_TRANSFER`) di fase berikutnya
- Lazy seed: row stock dibuat saat first IN movement

### 3.5 Index design audit

| Tabel | Kolom | Dipakai di | Index |
|-------|-------|-----------|-------|
| FGStock | `(fg_id, location_id)` | Unique lookup, join | `@@unique` ✅ |
| FGStock | `(location_id, fg_id)` | Filter by location + distinct fg_id pre-resolve (index-only scan) | `@@index` ✅ |
| FGStock | `updated_at` | Sort list | `@@index` ✅ |
| RMStock | `(rm_id, location_id)` | Unique lookup, join | `@@unique` ✅ |
| RMStock | `(location_id, rm_id)` | Filter by location + distinct rm_id pre-resolve (index-only scan) | `@@index` ✅ |
| RMStock | `updated_at` | Sort list | `@@index` ✅ |
| StockMovement | `(entity_type, entity_id)` | Stock card lookup | `@@index` ✅ |
| StockMovement | `(entity_type, entity_id, created_at)` | Paginated stock card | `@@index` ✅ |
| StockMovement | `location_id` | Filter by location | `@@index` ✅ |
| StockMovement | `correction_of_id` | Correction lookup | `@@index` ✅ |

Backend-database SOP satisfied — semua kolom `where`/`orderBy`/`join` di-indeks.

---

## 4. Shared Schemas — `@erp/shared`

Source files:
- `packages/shared/src/inventory/fg/stock/stock.schema.ts`
- `packages/shared/src/inventory/rm/stock/stock.schema.ts`

### 4.1 FG Stock exports

| Export | Type helper | Usage |
|--------|-------------|-------|
| `QueryFGStockSchema` + `QueryFGStockDTO` | `z.input<>` | GET query params (search, location_id, sort, pagination) |
| `RequestAdjustFGStockSchema` + `RequestAdjustFGStockDTO` | `z.input<>` | POST `/adjust` body |
| `ResponseFGStockSchema` + `ResponseFGStockDTO` | `z.infer<>` | List item shape |
| `ResponseFGStockListSchema` + `ResponseFGStockListDTO` | `z.infer<>` | Paginated wrapper `{ items, total, page, take, query }` |
| `ResponseFGStockSummarySchema` + `ResponseFGStockSummaryDTO` | `z.infer<>` | `{ total_qty, total_skus, total_locations }` |
| `ResponseFGStockAdjustSchema` + `ResponseFGStockAdjustDTO` | `z.infer<>` | Adjust result `{ fg_id, location_id, qty, qty_before, movement_id }` |

### 4.2 RM Stock exports

Identik, substitusi:
- `fg_id` → `rm_id`
- `code` → `barcode` (nullable)
- `qty` → `number` (Decimal, bukan `.int()`)
- `sortBy` enum: `["barcode", "name", "updated_at"]`

**Catatan `sortBy` (FG & RM):** `total` sengaja TIDAK ada di enum. `total` adalah nilai hasil pivot
JS (sum `qty` lintas lokasi per FG/RM), bukan kolom `FinishGood`/`RawMaterial` — `orderBy: { total }`
langsung ke Prisma akan error karena field tidak dikenal. Sort-by-total butuh aggregate query
terpisah (raw SQL `GROUP BY` + `SUM`), didorong ke fase berikutnya (lihat §8 Out of Scope).

### 4.3 Key validation rules

- `fg_id` / `rm_id`: `z.string().guid()` — Zod v4 `guid` = Postgres UUID semantics
- `location_id`: `z.string().guid()`
- `qty` FG: `z.number().int().positive()` — integer only
- `qty` RM: `z.number().positive()` — decimal allowed
- `reason`: `min(1).max(255)`
- `take`: max 500

---

## 5. Backend Design

### 5.1 File structure

```
apps/api/src/modules/application/inventory/
├── inventory.route.ts                    (existing — added .route("/monitoring", ...) → NOT for this scope)
├── fg/
│   ├── fg.route.ts                       (existing — add .route("/stock", fgStockRoute))
│   ├── stock/
│   │   ├── stock.schema.ts               (re-export from @erp/shared)
│   │   ├── stock.service.ts
│   │   ├── stock.controller.ts
│   │   └── stock.route.ts
│   ├── import/
│   └── sheet/
└── rm/
    ├── rm.route.ts                       (existing — add .route("/stock", rmStockRoute))
    ├── stock/
    │   ├── stock.schema.ts               (re-export from @erp/shared)
    │   ├── stock.service.ts
    │   ├── stock.controller.ts
    │   └── stock.route.ts
    ├── import/
    └── sheet/
```

### 5.2 Service — `stock.service.ts`

| Function | Signature | Notes |
|----------|-----------|-------|
| `list` | `(query: QueryFGStockDTO) => Promise<ResponseFGStockListDTO>` | `GetPagination`, `Promise.all([findMany, count])`, left-join master↔stock, pivot JS |
| `summary` | `() => Promise<ResponseFGStockSummaryDTO>` | Aggregate `COUNT distinct`, `SUM` |
| `adjust` | `(data: RequestAdjustFGStockDTO, actorEmail: string) => Promise<ResponseFGStockAdjustDTO>` | `$transaction`: validasi lokasi + FG → row-lock via `SELECT ... FOR UPDATE` → create StockMovement → upsert FGStock, try/catch P2002/P2025 |

**`location_id` filter semantics (list):** filter mem-**batasi FG/RM yang muncul**, bukan sekadar
menyempitkan array `locations[]` per row. Implementasi: kalau `location_id` di-supply, `list()` dulu
ambil `fg_id IN (SELECT fg_id FROM fg_stocks WHERE location_id = ?)` lalu di-intersect ke `fgWhere.id`
sebelum `findMany` + `count` — supaya `total` di response konsisten dengan jumlah item yang benar-benar
punya stock di lokasi tsb.

**Anti-bug guards:**
- 2+ mutations → `$transaction` (R003)
- No N+1: batch `FGStock` via `fg_id IN (...)`, warehouse/outlet lookup via batch
- `GetPagination` → jangan manual `skip = (page-1) * take`
- **Counter race (lost update):** default Postgres isolation (Read Committed) TIDAK mencegah race
  read-modify-write di dalam `$transaction` biasa — dua adjust bersamaan pada `(fg_id, location_id)`
  yang sama bisa saling timpa (baca qty=10 bareng, tulis qty=20 dua kali, padahal harusnya 30).
  Fix: baca `qty`/`qty_before` via raw SQL `SELECT ... FOR UPDATE` di dalam transaksi (row lock)
  sebelum hitung `qty_after`, baru `upsert`. `P2002` catch tetap dipertahankan untuk race di jalur
  `create` (lazy seed pertama kali).
- `buildWhere` private helper untuk filter logic

**Error catalog:**

| HTTP | Message | Trigger |
|------|---------|---------|
| 422 | `Validation failed` (+ `details[]`) | Zod fail via `validate` middleware — termasuk `qty ≤ 0` (`"Qty harus > 0"`), mode/reason/guid invalid. `ValidationError` = 422 per `apps/api/docs/ERROR_HANDLING.md`, bukan 400 |
| 400 | `FG tidak ditemukan / sudah dihapus` | `fg_id` not found / soft-deleted |
| 404 | `Lokasi tidak ditemukan` | Location not found OR wrong type (WH bukan FINISH_GOODS/RAW_MATERIAL, atau bukan Outlet valid) — satu error, tidak dibedakan dari "not found" murni |
| 400 | `Konflik data, coba lagi` | P2002 — concurrent upsert race pada lazy-seed create pertama. 400 `BadRequestError` per konvensi project (P2002 → 400, lihat `ERROR_HANDLING.md`), konsisten dengan plan Task 3 |

### 5.3 Controller — `stock.controller.ts`

Thin delegation — no business logic.

```ts
// listHandler — GET: getValidated query → service.list → sendSuccess(c, data, 200)
// summaryHandler — GET: service.summary → sendSuccess(c, data, 200)
// adjustHandler — POST: getValidated json + actorEmail → service.adjust → logActivity → sendSuccess(c, data, 201)
```

Activity log format — pakai field `fg_code` + `location_code` dari `ResponseFGStockAdjustDTO`
(ditambahkan khusus supaya controller punya data nyata untuk log, bukan lookup ulang):
```ts
`Stock FG ${data.fg_code} @${data.location_code}: ${body.mode} ${body.qty} (${body.reason})`
// → "Stock FG BTL-001 @WH-FG-01: IN 10 (Opening stock)"
```
RM sama, pakai `rm_name` (bukan `barcode` — nullable, tidak selalu ada) + `location_code`.

### 5.4 Routes — `stock.route.ts`

```ts
// GET /          → requirePerm("inventory:fg:read"), validate("query", QueryFGStockSchema), listHandler
// GET /summary   → requirePerm("inventory:fg:read"), summaryHandler
// POST /adjust   → requirePerm("inventory:fg:write"), validate("json", RequestAdjustFGStockSchema), adjustHandler
// export default fgStockRoute  (R006)
```

Permissions: reuse existing `inventory:fg:read` / `inventory:fg:write` — MVP tidak perlu granular stock permission.

---

## 6. Frontend Design

### 6.1 File structure

```
apps/web/src/
├── app/(application)/inventory/
│   └── fg/stock/index.tsx              ← Route entry (createFileRoute + loader)
│   └── rm/stock/index.tsx              ← Route entry
└── features/inventory/
    ├── fg/stock/
    │   ├── stock.service.ts             ← apiFetch calls (NO local schema)
    │   ├── stock.queries.ts             ← queryOptions factory
    │   ├── use.stock.ts                 ← 5-way hooks split
    │   └── components/
    │       ├── index.tsx                ← StockList page
    │       ├── stock-summary.tsx        ← 3 KPI cards
    │       ├── adjust-dialog.tsx        ← Modal form IN/OUT
    │       └── table/columns.tsx        ← ColumnDef pivot per location
    └── rm/stock/
        ├── stock.service.ts
        ├── stock.queries.ts
        ├── use.stock.ts
        └── components/
            ├── index.tsx
            ├── stock-summary.tsx
            ├── adjust-dialog.tsx
            └── table/columns.tsx
```

### 6.2 Schema — import langsung dari `@erp/shared`

Tanpa file lokal. Field, enum, default value dari shared schema. Import:

```ts
import {
    QueryFGStockSchema, type QueryFGStockDTO,
    RequestAdjustFGStockSchema, type RequestAdjustFGStockDTO,
    ResponseFGStockSchema, type ResponseFGStockDTO,
    ResponseFGStockListSchema, type ResponseFGStockListDTO,
    ResponseFGStockSummarySchema, type ResponseFGStockSummaryDTO,
    ResponseFGStockAdjustSchema, type ResponseFGStockAdjustDTO,
} from "@erp/shared/inventory/fg/stock/stock.schema";
```

### 6.3 Service — `stock.service.ts`

```ts
import { apiFetch } from "@/lib/api";
const BASE = "/inventory/fg/stock";

export const list = (params: QueryFGStockDTO): Promise<ResponseFGStockListDTO> =>
    apiFetch(BASE, { searchParams: toParams(params) });

export const summary = (): Promise<ResponseFGStockSummaryDTO> =>
    apiFetch(`${BASE}/summary`);

export const adjust = (body: RequestAdjustFGStockDTO): Promise<ResponseFGStockAdjustDTO> =>
    apiFetch(`${BASE}/adjust`, { method: "POST", json: body });
```

- `apiFetch` sudah handle: Bearer token, 401-refresh, envelope unwrap, cookie-forward SSR
- Explicit return type — jangan inferred

### 6.4 Queries — `stock.queries.ts`

```ts
import { queryOptions } from "@tanstack/react-query";

export const stockQueries = {
    list: (params: QueryFGStockDTO) =>
        queryOptions({
            queryKey: ["inventory.fg.stock", params],
            queryFn: () => stockService.list(params),
        }),
    summary: () =>
        queryOptions({
            queryKey: ["inventory.fg.stock.summary"],
            queryFn: () => stockService.summary(),
            staleTime: 30_000,
        }),
};
```

### 6.5 Hooks — `use.stock.ts` (5-way split)

Nama hook WAJIB ikut entitas (FG/RM prefix) per `frontend-query-hooks` SOP — pola sub-module
`useProductStock`/`useFormProductStock` di skill, bukan nama generik `useStock*`:

| Hook | Tipe | Tanggung jawab |
|------|------|----------------|
| `useFGStockList` | READ | `useQuery(stockQueries.list(params))` |
| `useFGStockSummary` | READ | `useQuery(stockQueries.summary())` |
| `useFormFGStockAdjust` | WRITE | `useMutation<ResponseFGStockAdjustDTO, ApiClientError, RequestAdjustFGStockDTO>` + invalidate + notif |
| `useFGStockTableState` | TableState | URL-based search, sort, filter location, pagination via TanStack Router |
| `useFGStockQuery` | QueryWrapper | Bundle `useFGStockList` + derived data untuk page consumer |

RM identik dengan prefix `RM`: `useRMStockList`, `useRMStockSummary`, `useFormRMStockAdjust`,
`useRMStockTableState`, `useRMStockQuery`.

### 6.6 Route entry

```ts
// app/(application)/inventory/fg/stock/index.tsx
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/(application)/inventory/fg/stock/")({
    validateSearch: (search) => QueryFGStockSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(stockQueries.list(deps.search)),
    component: () => <StockList />,
});
```

### 6.7 Components

| Component | Deskripsi |
|-----------|-----------|
| `StockList` | Heading gradient + KPI cards + filter bar + data table + adjust dialog |
| `StockSummary` | 3 KPI cards: Total Qty, Total SKUs, Total Locations |
| `columns.tsx` | Pivot columns: code/name, total, location breakdown per row, adjust action button |
| `AdjustDialog` | Modal form: select FG/RM, select location, mode IN/OUT, qty, reason |

**UI tokens follow existing design system:**
- Heading: `text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent`
- KPI label: `text-[10px] font-black uppercase tracking-widest`
- Table header: `text-[9px] uppercase`
- Cell utama: `text-sm font-bold text-slate-800`
- Adjust: Allow negative qty — FE tampilkan badge "oversold" jika `qty < 0`

---

## 7. Testing

### 7.1 BE — unit test (service)

`apps/api/src/test/inventory/fg/stock/stock.service.test.ts`

| Test case | Assert |
|-----------|--------|
| Adjust IN — lazy seed (first IN) | `qty_before=0`, `qty_after=10`, movement created |
| Adjust IN — existing stock | `qty_before=10`, `qty_after=20` |
| Adjust OUT — allow negative | `qty_after=-5` |
| Adjust — invalid location_id | throws `BadRequestError` |
| Adjust — soft-deleted FG | throws `BadRequestError` |
| List — search + pagination | correct items + meta shape |
| Summary — aggregate | `total_qty`, `total_skus`, `total_locations` |

### 7.2 BE — integration test (routes)

`apps/api/src/test/inventory/fg/stock/stock.routes.test.ts`

| Test case | Status |
|-----------|--------|
| `GET /inventory/fg/stock` | 200 + paginated response |
| `GET /inventory/fg/stock/summary` | 200 + summary shape |
| `POST /inventory/fg/stock/adjust` | 201 + adjust response |
| Auth required | 401 without PASETO token |

### 7.3 FE — Testing

Vitest + React Testing Library, sibling `__tests__/` per `frontend-testing` skill.

| File | Test case |
|------|-----------|
| `components/__tests__/index.test.tsx` | Renders summary cards + table rows from mocked query data; loading skeleton while `isLoading`; empty state when `items=[]` |
| `components/__tests__/adjust-dialog.test.tsx` | Opens on trigger; submit calls `useFormFGStockAdjust` mutation with correct payload; shows form error via `handleApiFormError` on 400 |
| `components/table/__tests__/columns.test.tsx` | Renders "oversold" badge when `qty < 0`; sort header calls `onSort` with correct key |

RM mirrors the same three files under `features/inventory/rm/stock/`.

---

## 8. Out of Scope (Fase Selanjutnya)

- **Import stok** (BullMQ async: preview → execute → status) — fase setelah stock management selesai
- **Movement history** — list + correct (stock card)
- **Stock Opname (SO)** — modul terpisah, pakai `ref_type=WAREHOUSE_COUNT` di StockMovement
- **Stock transfer** — modul `inventory/transfer`
- **Goods receipt** — modul `inventory/gr`
- **POS sales** (Outler FG OUT) — kontrak future
- **Low-stock alert** / threshold notification

---

## 9. SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema 4-pair + Iron Law (R005) | YES | Base pairs exported: Request/Response/Query + DTO. Paginated list wrapper is addendum — not `z.array(Response)` but `{ items, total, page, take, query }` for shared BE↔FE contract |
| Mutation handler logActivity (R002) | YES | `adjustHandler` calls `logActivity(c, "CREATE", ...)` after service success |
| ≥2 mutations → $transaction (R003) | YES | `adjust` wraps validate + movement create + stock upsert in `prisma.$transaction` |
| Single mutation try/catch (R007) | YES | Adjust upsert + movement create in transaction, try/catch P2002/P2025 via `prisma-errors.ts` |
| ApiResponse not c.json (R004) | YES | All handlers use `sendSuccess(c, data, status)` |
| Route default export (R006) | YES | `export default fgStockRoute` / `export default rmStockRoute` |
| DB-isolation — only service touches prisma (D1) | YES | Only `stock.service.ts` imports `config/prisma.ts` |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | YES | schema → service → controller → route; approved suffixes; no repository layer; no cross-feature imports |
| Index design (backend-database) | YES | `@@unique` on composite keys, `@@index` on `location_id` + `updated_at`, 4 composite indexes on StockMovement |
| Raw SQL safety (backend-service §B) | YES | `adjust()` uses parameterized `tx.$queryRaw` with `SELECT ... FOR UPDATE` to row-lock `fg_stocks`/`rm_stocks` before read — prevents lost-update race on concurrent adjusts to the same `(fg_id/rm_id, location_id)`. Explicit row type, no `any[]`, inside `$transaction` |
| HTTP status codes (backend-controller-routes) | YES | 200 read, 201 create, 422 Zod validation (`validate` middleware), 400 business rule / P2002, 404 not found |
| Type safety — no any (backend-type-safety) | YES | `z.input<>` / `z.infer<>` DTOs, no explicit `any`, `tx: Prisma.TransactionClient` |
| Testing — unit + integration (backend-testing) | YES | Service unit tests (business rules + **race condition: 2 parallel `adjust()` on same fg_id+location_id → sequential qty, no lost update**) + route integration tests (`app.request()`) |
| Import pipeline (backend-import-pipeline) | N/A | Import is out of scope for this phase |
| Export CSV (backend-export-csv) | N/A | No export feature in this phase |

---

## 10. Related Specs & References

- Shared schemas: `packages/shared/src/inventory/fg/stock/stock.schema.ts`, `packages/shared/src/inventory/rm/stock/stock.schema.ts`
- Live CRUD masters: `apps/api/src/modules/application/inventory/fg/`, `apps/api/src/modules/application/inventory/rm/`
- Prisma live schema: `apps/api/prisma/schema.prisma`
- SOP design rules: `docs/conventions/sop-design-rules.md`
- Backend flow: `backend-dev-flow` skill, `backend-database`, `backend-schema-dto`, `backend-service`, `backend-controller-routes`, `backend-testing`
- Frontend flow: `frontend-dev-flow` skill, `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`, `frontend-ui-design`
