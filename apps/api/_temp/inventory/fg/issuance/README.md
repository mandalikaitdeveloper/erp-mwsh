# FG Issuance (Backend Scope)

**Status:** ✅ BE implemented (FE TBD)
**Base path:** `/api/app/inventory/fg/issuance`
**Source path:** `api/src/modules/application/inventory/fg/issuance/`
**Tests path:** `api/src/test/inventory/fg/issuance/` (68/68 tests pass)
**Prisma model:** `FGIssuance` (NEW), enum `IssuanceType` (NEW)
**Design spec:** [`docs/superpowers/specs/2026-06-03-fg-issuance-design.md`](../../../../superpowers/specs/2026-06-03-fg-issuance-design.md)

---

## §0. Overview & Ownership

FG Issuance = **agregat pengeluaran Finished Goods bulanan per channel** (OFFLINE/ONLINE/SPIN_WHEEL/GARANSI_OUT/B2B/LAIN_LAIN/BAGI_VIAL + ALL untuk legacy). Sumber input untuk **forecast engine** (Phase 3) — bukan ledger fisik gudang.

**Karakter MVP:**
- **Manual entry only.** Tidak ter-derive dari `StockMovement`. Tabel `fg_issuances` berdiri sendiri, satu-satunya FK ke `FinishGood`.
- **Lock manual.** Default: semua row editable kapanpun periodenya. Admin call `POST /lock` (action `lock`) untuk freeze row → block edit & delete via 409. Action `unlock` reverse. Period-wide atau per-row. **Tidak ada auto-lock by time** — bulan lewat tetap editable selama belum di-`lock` manual.
- **Cutover legacy → channeled** via konstanta `ISSUANCE_CHANNELED_FROM_PERIOD = 24318` (Juni 2026 = `2026*12+6`). Periode ≤ threshold hanya terima `type=ALL`; > threshold harus channel-spesifik.
- **FG-only.** Tidak ada sub-modul RM (RM tidak punya konsep channel penjualan).
- **Hard delete.** Tidak ada `deleted_at`/trash. Audit via `locked_at`/`locked_by` + `created_by`/`updated_by`.

Owner module: backend team. Konsumen FE: dashboard accounting/forecasting (entry form bulanan + rekap pivot per channel).

## §1. Database Model

```prisma
model FGIssuance {
  id          Int          @id @default(autoincrement())
  fg_id       Int
  year        Int          @db.SmallInt
  month       Int          @db.SmallInt
  type        IssuanceType @default(ALL)
  qty         Int          @default(0)

  // lock semantics — NULL = editable (default), NOT NULL = locked (admin via POST /lock)
  locked_at   DateTime?
  locked_by   String?      @db.VarChar(100)

  created_by  String       @db.VarChar(100)
  updated_by  String?      @db.VarChar(100)
  created_at  DateTime     @default(now())
  updated_at  DateTime     @updatedAt

  fg          FinishGood   @relation(fields: [fg_id], references: [id], onDelete: Restrict)

  @@unique([fg_id, year, month, type])
  @@index([year, month])
  @@index([fg_id, year, month])
  @@map("fg_issuances")
}

enum IssuanceType {
  ALL
  OFFLINE
  ONLINE
  SPIN_WHEEL
  GARANSI_OUT
  B2B
  LAIN_LAIN
  BAGI_VIAL
}
```

**Plus reverse relation** di `FinishGood` (Prisma-required, tidak ada kolom DB tambahan):

```prisma
model FinishGood {
  // ...existing fields...
  fg_issuances FGIssuance[]
}
```

`StockLocation`, `StockMovement` **tidak disentuh**.

**Index rationale:**

| Index | Use case |
|---|---|
| `@@unique([fg_id, year, month, type])` | Upsert key bulk save + uniqueness guard race |
| `@@index([year, month])` | Period range scan (list 6-bulan + rekap) |
| `@@index([fg_id, year, month])` | Per-FG lookup dalam range (rekap join, lock single-row) |

**FK behavior:** `fg_id onDelete: Restrict` — FG dengan issuance historis tidak boleh hard-deleted; soft-delete FG aman karena FK constraint Postgres hanya jalan saat hard-delete.

**Migration:** `add_fg_issuance_and_issuance_type` — create enum + table + index + FK. Single migration, tidak ada perubahan ke model existing.

## §2. Zod Schema & DTO

**Single source of truth:** [`issuance.schema.ts`](../../../../../src/modules/application/inventory/fg/issuance/issuance.schema.ts) _(belum dibuat)_. FE wajib mirror 1:1.

### §2.1 Enum

```ts
// Re-export dari Prisma generated
import { IssuanceType, GENDER, FGStatus } from "@/generated/prisma";

// Helper Zod enum (untuk schema FE mirror)
export const IssuanceTypeSchema = z.nativeEnum(IssuanceType);
export const Trend = z.enum(["UP", "STABLE", "DOWN"]);
```

### §2.2 Request schema (verbatim)

```ts
export const RequestIssuanceItemSchema = z.object({
  type: z.nativeEnum(IssuanceType).default(IssuanceType.ALL),
  qty:  z.number().int("Quantity harus bilangan bulat")
                  .nonnegative("Quantity tidak boleh negatif"),
});

export const RequestIssuanceBulkSchema = z.object({
  fg_id: z.number().int().positive("Finish Good wajib dipilih"),
  year:  z.number().int().min(2020, "Tahun tidak valid").max(2099),
  month: z.number().int().min(1).max(12),
  data:  z.array(RequestIssuanceItemSchema).min(1, "Data pengeluaran minimal 1 baris"),
});

export const LockIssuanceSchema = z.object({
  fg_id:  z.number().int().positive(),
  year:   z.number().int().min(2020).max(2099),
  month:  z.number().int().min(1).max(12),
  type:   z.nativeEnum(IssuanceType).optional(),     // absent = period-wide
  action: z.enum(["lock", "unlock"]),
});

export const DeleteIssuanceQuerySchema = z.object({
  fg_id: z.coerce.number().int().positive(),
  year:  z.coerce.number().int().min(2020).max(2099),
  month: z.coerce.number().int().min(1).max(12),
  type:  z.nativeEnum(IssuanceType),
});
```

### §2.3 Query schema (verbatim)

```ts
export const QueryIssuanceSchema = z.object({
  start_month: z.coerce.number().int().min(1).max(12).optional(),
  start_year:  z.coerce.number().int().min(2020).max(2099).optional(),
  end_month:   z.coerce.number().int().min(1).max(12).optional(),
  end_year:    z.coerce.number().int().min(2020).max(2099).optional(),

  fg_id:    z.coerce.number().int().positive().optional(),
  fg_id_2:  z.coerce.number().int().positive().optional(),
  gender:   z.nativeEnum(GENDER).optional(),
  size:     z.coerce.number().int().positive().optional(),
  variant:  z.string().min(1).optional(),
  search:   z.string().min(1).optional(),
  type:     z.nativeEnum(IssuanceType).optional(),

  page:      z.coerce.number().int().positive().default(1),
  take:      z.coerce.number().int().positive().max(500).default(10),
  sortBy:    z.enum(["name", "code", "quantity"]).default("quantity"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export const QueryIssuanceRekapSchema = z.object({
  year:    z.coerce.number().int().min(2020).max(2099).optional(),
  month:   z.coerce.number().int().min(1).max(12).optional(),
  search:  z.string().min(1).optional(),
  gender:  z.nativeEnum(GENDER).optional(),
  size:    z.coerce.number().int().positive().optional(),
  variant: z.string().min(1).optional(),

  page:      z.coerce.number().int().positive().default(1),
  take:      z.coerce.number().int().positive().max(500).default(25),
  sortBy:    z.enum([
    "name", "code",
    "offline", "online", "spin_wheel", "garansi_out", "b2b", "lain_lain", "bagi_vial",
    "total_qty",
  ]).default("total_qty"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export const QueryIssuanceExportSchema = QueryIssuanceSchema.extend({
  visibleColumns: z.string().min(1).optional(),
  columnOrder:    z.string().min(1).optional(),
  selectedIds:    z.string().min(1).optional(),
});

export const QueryIssuanceRekapExportSchema = QueryIssuanceRekapSchema.extend({
  visibleColumns: z.string().min(1).optional(),
  columnOrder:    z.string().min(1).optional(),
  selectedIds:    z.string().min(1).optional(),
});
```

### §2.4 Response schema (verbatim)

```ts
const InlineFGSchema = z.object({
  id:   z.number(),
  code: z.string(),
  name: z.string(),
  size: z.string(),
  type: z.object({ id: z.number(), slug: z.string(), name: z.string() }).nullable(),
});

const PeriodQtySchema = z.object({
  year:  z.number(),
  month: z.number(),
  qty:   z.number(),
  trend: Trend,
});

export const ResponseIssuanceListItemSchema = z.object({
  fg_id:         z.number(),
  fg:            InlineFGSchema,
  quantity:      z.array(PeriodQtySchema),
  totalQuantity: z.number(),
});

export const ResponseIssuanceListSchema = z.object({
  issuances: z.array(ResponseIssuanceListItemSchema),
  len:       z.number().int().nonnegative(),
});

export const ResponseIssuanceRekapItemSchema = z.object({
  fg_id:       z.number(),
  fg:          InlineFGSchema,
  offline:     z.number(),
  online:      z.number(),
  spin_wheel:  z.number(),
  garansi_out: z.number(),
  b2b:         z.number(),
  lain_lain:   z.number(),
  bagi_vial:   z.number(),
  total_qty:   z.number(),
});

export const ResponseIssuanceRekapSchema = z.object({
  rekap: z.array(ResponseIssuanceRekapItemSchema),
  len:   z.number().int().nonnegative(),
  year:  z.number(),
  month: z.number(),
});

export const ResponseLockIssuanceSchema = z.object({
  affected: z.array(z.object({
    fg_id:       z.number(),
    year:        z.number(),
    month:       z.number(),
    type:        z.nativeEnum(IssuanceType),
    locked_at: z.date().nullable(),
    locked_by: z.string().nullable(),
  })),
  count: z.number().int().nonnegative(),
});
```

### §2.5 Exported DTO

| DTO | Bentuk |
|---|---|
| `RequestIssuanceItemDTO`, `RequestIssuanceBulkDTO` | `z.infer<typeof …>` |
| `LockIssuanceDTO`, `DeleteIssuanceQueryDTO` | `z.infer<typeof …>` |
| `QueryIssuanceDTO`, `QueryIssuanceRekapDTO` | `z.infer<typeof …>` |
| `QueryIssuanceExportDTO`, `QueryIssuanceRekapExportDTO` | `z.infer<typeof …>` |
| `ResponseIssuanceListDTO`, `ResponseIssuanceRekapDTO` | `z.infer<typeof …>` |
| `ResponseLockIssuanceDTO` | `z.infer<typeof …>` |
| `IssuanceType` | enum alias dari `@/generated/prisma` |

## §3. Endpoint

| # | Method | Path | Status | Auth | Body / Query | BE | FE |
|---|--------|------|--------|------|--------------|----|-----|
| 1 | GET    | `/`             | 200       | ✅ | `QueryIssuanceSchema`             | ✅ Ready | 🚧 TBD |
| 2 | PUT    | `/`             | 200       | ✅ | `RequestIssuanceBulkSchema`       | ✅ Ready | 🚧 TBD |
| 3 | GET    | `/rekap`        | 200       | ✅ | `QueryIssuanceRekapSchema`        | ✅ Ready | 🚧 TBD |
| 4 | GET    | `/export`       | 200 (CSV) | ✅ | `QueryIssuanceExportSchema`       | ✅ Ready | 🚧 TBD |
| 5 | GET    | `/rekap/export` | 200 (CSV) | ✅ | `QueryIssuanceRekapExportSchema`  | ✅ Ready | 🚧 TBD |
| 6 | POST   | `/lock`         | 200       | ✅ | `LockIssuanceSchema`              | ✅ Ready | 🚧 TBD |
| 7 | DELETE | `/`             | 200       | ✅ | `DeleteIssuanceQuerySchema`       | ✅ Ready | 🚧 TBD |

Auth: Bearer PASETO (header `Authorization: Bearer <access_token>`) + `requireActive`. Diwarisi dari mount `appRoutes → inventoryRoute → transactionRoute`.

**Status legend:** ✅ Ready = sudah lolos integration-ready gate (`module-documentation` §C). 🚧 TBD = belum implement; kontrak (schema + service + hooks) ada di [`./frontend-integration.md`](./frontend-integration.md).

**HTTP status code rationale:**
- Semua endpoint 200 (upsert semantik atau idempotent state change). Tidak ada 201/202/204.
- Endpoint export (4, 5) `Content-Type: text/csv; charset=utf-8` + `Content-Disposition: attachment; filename=...`; body buffer.

**Routing order (`issuance.route.ts`):** specific paths dulu (`/rekap/export`, `/rekap`, `/export`, `/lock`), lalu root-path (`GET /`, `PUT /`, `DELETE /`). Tidak ada `/:param` di scope ini.

## §4. Business Rules & Invariants

| # | Rule | Trigger | HTTP | Message |
|---|---|---|---|---|
| I1 | Periode ≤ cutover → harus `type=ALL` | `saveBulk` | 400 | `Untuk periode {month}/{year} dan sebelumnya, sistem hanya menerima tipe pengeluaran 'ALL'` |
| I2 | Periode > cutover → `type≠ALL` | `saveBulk` | 400 | `Untuk periode {month}/{year}, gunakan tipe pengeluaran channel-spesifik (OFFLINE/ONLINE/dst.)` |
| I3 | Periode > current+1 bulan | `saveBulk` | 400 | `Tidak dapat mencatat pengeluaran untuk periode yang terlalu jauh ke depan` |
| I4 | `qty < 0` | Zod | 400 | `Quantity tidak boleh negatif` |
| I5 | Row dengan `locked_at IS NOT NULL` | `saveBulk` / `delete` | 409 | `Data pengeluaran periode {month}/{year} tipe {type} sudah terkunci. Admin harus unlock terlebih dahulu sebelum mengubah data.` (`...menghapus data.` untuk delete) |
| I6a | FG `fg_id` tidak ada | `saveBulk` | 404 | `Finish Good tidak ditemukan` |
| I6b | FG `status ∈ {BLOCK, DELETE, PENDING}` | `saveBulk` | 400 | `Finish Good '{code}' berstatus {status}, tidak dapat menerima entry pengeluaran` |
| I7 | Bulk array kosong | Zod (`.min(1)`) | 400 | `Data pengeluaran minimal 1 baris` |
| I8 | Duplikat `type` dalam satu bulk request | Service pre-check | 400 | `Tipe pengeluaran '{type}' duplikat dalam satu permintaan` |

**Cutover constant:**

```ts
// api/src/lib/constants/issuance.const.ts (NEW file)
export const ISSUANCE_CHANNELED_FROM_PERIOD = 24318 as const; // Jun 2026 = 2026*12+6
export const ISSUANCE_CHANNELED_TYPES = [
  "OFFLINE", "ONLINE", "SPIN_WHEEL", "GARANSI_OUT",
  "B2B", "LAIN_LAIN", "BAGI_VIAL",
] as const;
```

**Lock helper (service-side):**

```ts
// Lock = pure manual flag. Tidak ada auto-lock by time.
// NULL = editable (default), NOT NULL = locked (admin set via POST /lock).
function isRowEditable(locked_at: Date | null): boolean {
  return locked_at === null;
}

function isPeriodChanneled(year: number, month: number): boolean {
  return (year * 12 + month) > ISSUANCE_CHANNELED_FROM_PERIOD;
}
```

## §5. Lock Workflow

```mermaid
stateDiagram-v2
    [*]      --> EDITABLE : row baru / default (locked_at = NULL)
    EDITABLE --> EDITABLE : PUT / (saveBulk) — kapanpun periodenya
    EDITABLE --> LOCKED   : POST /lock action=lock (admin)
    LOCKED   --> EDITABLE : POST /lock action=unlock (admin)
    LOCKED   --> LOCKED   : PUT / (saveBulk) → 409 BLOCK
    LOCKED   --> LOCKED   : DELETE / → 409 BLOCK
```

**Behavior summary:**
- Default semua row `locked_at = NULL` = editable. Periode lewat tidak otomatis lock.
- Admin **harus** explicit `POST /lock action=lock` untuk freeze row.
- Sekali locked → 409 di `PUT /` (saveBulk) dan `DELETE /`. Satu-satunya jalan modifikasi: `POST /lock action=unlock`.

**Endpoint `POST /lock` body:**
- `type` **ada** → single row (404 jika row tidak ada).
- `type` **absent** → period-wide via `updateMany` (idempotent — 0 row affected = tetap 200 dengan `count: 0`).
- Response: `{ affected: [...], count: N }`.

**Auth (MVP):** semua user `ACTIVE` boleh lock. **Phase 2:** tambah `requireRole("admin"|"supervisor")` middleware.

## §6. Error Catalog

| HTTP | Trigger | Message (verbatim) | Source |
|---|---|---|---|
| 400 | Zod validation gagal | (auto `{ errors: ZodIssue[] }`) | middleware `validate(...)` |
| 400 | I1 — periode legacy + tipe ≠ ALL | `Untuk periode {month}/{year} dan sebelumnya, sistem hanya menerima tipe pengeluaran 'ALL'` | `saveBulk` |
| 400 | I2 — periode channeled + tipe ALL | `Untuk periode {month}/{year}, gunakan tipe pengeluaran channel-spesifik (OFFLINE/ONLINE/dst.)` | `saveBulk` |
| 400 | I3 — periode terlalu jauh depan | `Tidak dapat mencatat pengeluaran untuk periode yang terlalu jauh ke depan` | `saveBulk` |
| 400 | I8 — duplikat type | `Tipe pengeluaran '{type}' duplikat dalam satu permintaan` | `saveBulk` |
| 400 | I6b — FG status invalid | `Finish Good '{code}' berstatus {status}, tidak dapat menerima entry pengeluaran` | `saveBulk` |
| 404 | I6a — FG tidak ada | `Finish Good tidak ditemukan` | `saveBulk` |
| 404 | Lock/delete row tidak ada | `Pengeluaran untuk Finish Good ini periode {month}/{year} tipe {type} tidak ditemukan` | `lockIssuance` (row mode) · `deleteIssuance` |
| 409 | I5 saveBulk — row locked | `Data pengeluaran periode {month}/{year} tipe {type} sudah terkunci. Admin harus unlock terlebih dahulu sebelum mengubah data.` | `saveBulk` |
| 409 | I5 delete — row locked | `Data pengeluaran periode {month}/{year} tipe {type} sudah terkunci. Admin harus unlock terlebih dahulu sebelum menghapus data.` | `deleteIssuance` |
| 409 | P2002 race (unique violation) | `Data pengeluaran sedang diubah oleh proses lain. Silakan coba lagi.` | service catch |
| 404 | P2025 row gone | `Data pengeluaran tidak ditemukan` | service catch |
| 500 | Unexpected | (re-throw → global handler) | global |

Lihat juga: [`api/docs/ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md) untuk HTTP status mapping & response shape.

## §7. Testing Strategy

**Suite layout:** `api/src/test/inventory/fg/issuance/`

```
service.test.ts       unit — business rules (mock prisma)
routes.test.ts        integration — app.request() full flow
cutover.test.ts       unit — invariant I1/I2 berbagai periode
lock.test.ts          unit + integration — lock per-row & period-wide
export.test.ts        unit — CSV format RFC 4180 + round-trip
```

**Coverage target:**
- Unit ≥ 90% di `issuance.service.ts`. Setiap invariant I1-I8 minimal 1 test eksplisit.
- Integration: semua 7 endpoint × min 2 skenario (happy + 1 error).
- Round-trip CSV: parse hasil export → header & data match list response (integration-ready gate §C #3).

**Command:**

```bash
bun test src/test/inventory/fg/issuance
```

Test DB: `erp_v1_test` (run `NODE_ENV=test bunx prisma migrate deploy` setelah migrate dev).

Lihat detail key cases di [spec §8](../../../../superpowers/specs/2026-06-03-fg-issuance-design.md#8-testing-strategy).

## §8. Checklist Tambah Fitur

Saat menambah field/endpoint di scope ini:

1. **Update Prisma model** + run migration (`bunx prisma migrate dev --name <change>`).
2. **Update Zod schema** di `issuance.schema.ts` (Request/Query/Response) + ekspor DTO.
3. **TDD:** tulis test case dulu (unit di `service.test.ts`, integration di `routes.test.ts`).
4. **Implement service function** + error mapping (P2002/P2025).
5. **Implement controller** + route registrasi.
6. **Update doc:** `README.md` §2 (schema), §3 (endpoint), §6 (error); `frontend-integration.md` (mirror schema, status badge); Postman folder.
7. **Verify:** `rtk tsc --noEmit`, `bun test src/test/inventory/fg/issuance`.
8. **Integration-ready gate (§C):** diff schema BE↔FE = 0, contract test lolos, Postman entry ada.

## §8.5 Sub-features

| Sub-feature | Path | Status | Doc |
|---|---|---|---|
| **Import** (CSV/XLSX bulk async) | `import/` | 🟡 Design-first (BE TBD) — async BullMQ + 4 endpoint (preview/get-preview/execute/status); Redis cache 15min; admin-only execute via NEW `requireRole` middleware; mode skip/update; lock guard skip+report | [`./import/README.md`](./import/README.md) · [`./import/frontend-integration.md`](./import/frontend-integration.md) · [`./import/TODO.md`](./import/TODO.md) |

## §9. Out-of-scope & Deferred

**Phase 2:**
- **Import sub-module** CSV/XLSX bulk upload via BullMQ + Redis (clone pola `inventory/fg/import`).
- **RBAC for lock:** `requireRole("admin"|"supervisor")` middleware di `POST /lock`.

**Phase 3:**
- **StockMovement integration:** kolom `channel: IssuanceType?` di `StockMovement` + nightly cron reconcile angka issuance vs ledger fisik.
- **Forecast engine bridge:** modul `forecast/` consume `fg_issuances` (read-only) untuk demand projection.
- **Cutover migration tooling:** kalau go-live geser ke periode lain, edit `ISSUANCE_CHANNELED_FROM_PERIOD` + 1 data migration optional (mis. split row `ALL` jadi 7 channel pakai `distribution_percentage` FG sebagai weight).

Lihat juga [spec §11](../../../../superpowers/specs/2026-06-03-fg-issuance-design.md#11-open-questions--future-work).

## §10. Lihat juga

- [`api/docs/CONVENTIONS.md`](../../../../CONVENTIONS.md) — casing, ISO datetime, pagination, sort/filter convention.
- [`api/docs/ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md) — shape error response & HTTP status mapping.
- [`api/docs/AUTH.md`](../../../../AUTH.md) — PASETO Bearer + refresh-token flow.
- [`api/docs/DATABASE.md`](../../../../DATABASE.md) — ERD & convention.
- [`./frontend-integration.md`](./frontend-integration.md) — kontrak BE→FE (schema mirror + service FULL code + 5 hooks + Mermaid).
- [`./TODO.md`](./TODO.md) — checklist layer-by-layer untuk implementasi.
- [`../README.md`](../README.md) — index modul Transaction (Transfer + Issuance + future).
- [`../../README.md`](../../README.md) — index modul Inventory.
- [Postman collection](../../../../postman/erp-mandalika.postman_collection.json) — folder `Inventory → Transaction → Issuance`.
- [Spec design](../../../../superpowers/specs/2026-06-03-fg-issuance-design.md) — sumber kebenaran untuk semua keputusan arsitektural.
- Legacy reference (porting): `api_temp/src/module/application/issuance/` — business logic source untuk threshold/trend.
