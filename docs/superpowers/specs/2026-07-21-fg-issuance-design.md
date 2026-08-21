# FG Issuance — Design Specification

**Status:** Design approved 2026-07-21. Implementation pending.

## 1. Goal

Build FG Issuance sebagai module **forecasting data-entry tool**: agregat pengeluaran Finished Goods bulanan per sales channel. Input manual, bukan ledger fisik gudang. Tidak terhubung ke stock/StockMovement pada MVP.

Channel bersifat **fully dynamic** (CRUD via `FGIssuanceChannel`), default seed mencakup 8 channel: `ALL`, `OFFLINE`, `ONLINE`, `SPIN_WHEEL`, `GARANSI_OUT`, `B2B`, `LAIN_LAIN`, `BAGI_VIAL`.

Lock bersifat **manual** (`locked_at`/`locked_by`): default semua row editable, admin lock/unlock per row atau period-wide. Issuance tidak memiliki endpoint delete per-row; seluruh issuance ikut terhapus saat parent FG di-hard-delete.

MVP mencakup: issuance CRUD + rekap pivot + lock/unlock + export CSV + channel manage + import async BullMQ.

## 2. Scope

### 2.1 MVP

- Channel master (CRUD) — 8 channel seed, bisa tambah/edit/nonaktifkan
- Issuance bulk save per FG + periode (qty per channel)
- List issuance (6-bulan window), rekap pivot per channel per bulan
- Manual lock/unlock per row atau period-wide
- Cascade delete issuance bersama parent FG saat FG di-hard-delete
- Export CSV (list + rekap)
- Import CSV async (BullMQ + Redis: preview → execute → status)
- Full RBAC (6 permission keys)
- Runtime Zod validation di BE dan FE

### 2.2 Out of Scope

- Stock/StockMovement integration (Phase 3)
- Forecast engine bridge (Phase 3)
- Auto-lock by time
- Soft delete untuk issuance
- Approval workflow
- XLSX import selain CSV

## 3. Domain Model

```prisma
model FGIssuanceChannel {
  id         Int           @id @default(autoincrement())
  code       String        @unique @db.VarChar(40)
  name       String        @db.VarChar(100)
  is_active  Boolean       @default(true)
  created_by String        @db.VarChar(100)
  updated_by String?       @db.VarChar(100)
  created_at DateTime      @default(now())
  updated_at DateTime      @updatedAt
  issuances  FGIssuance[]

  @@index([is_active, name])
  @@map("fg_issuance_channels")
}

model FGIssuance {
  id          Int              @id @default(autoincrement())
  fg_id       String           @db.VarChar(36)
  channel_id  Int
  year        Int              @db.SmallInt
  month       Int              @db.SmallInt
  qty         Int              @default(0)

  locked_at   DateTime?
  locked_by   String?          @db.VarChar(100)

  created_by  String           @db.VarChar(100)
  updated_by  String?          @db.VarChar(100)
  created_at  DateTime         @default(now())
  updated_at  DateTime         @updatedAt

  fg          FinishGood        @relation(fields: [fg_id], references: [id], onDelete: Cascade)
  channel     FGIssuanceChannel @relation(fields: [channel_id], references: [id], onDelete: Restrict)

  @@unique([fg_id, channel_id, year, month])
  @@index([year, month])
  @@index([fg_id, year, month])
  @@map("fg_issuances")
}
```

Plus reverse relation di `FinishGood`:

```prisma
model FinishGood {
  // ...existing fields...
  fg_issuances FGIssuance[]
}
```

### Index Rationale

| Index                                        | Use Case                       |
| -------------------------------------------- | ------------------------------ |
| `@@unique([fg_id, channel_id, year, month])` | Upsert key + race guard        |
| `@@index([year, month])`                     | Period range scan              |
| `@@index([fg_id, year, month])`              | Per-FG lookup in range         |
| `@@unique(code)` (auto by Prisma)            | Channel lookup                 |
| `@@index([is_active, name])`                 | Active channel selector sorted |

### Migration

- Create `fg_issuance_channels` table + `fg_issuances` table
- DB check: `fg_issuances.qty >= 0`
- Add `fg_issuances FGIssuance[]` reverse relation di `FinishGood`
- FK CASCADE: hard-delete FG ikut menghapus seluruh issuance terkait
- FK RESTRICT: channel dengan issuance tidak bisa hard-delete

### Seeder

`prisma/seed.ts` — upsert 8 channel default:

```ts
const channels = [
  { code: "ALL", name: "ALL" },
  { code: "OFFLINE", name: "Offline" },
  { code: "ONLINE", name: "Online" },
  { code: "SPIN_WHEEL", name: "Spin Wheel" },
  { code: "GARANSI_OUT", name: "Garansi Out" },
  { code: "B2B", name: "B2B" },
  { code: "LAIN_LAIN", name: "Lain-lain" },
  { code: "BAGI_VIAL", name: "Bagi Vial" },
];
```

Upsert via `prisma.fGIssuanceChannel.upsert({ where: { code }, create, update: {} })`. Semua channel default aktif (`is_active: true`).

## 4. API Contract

Base: `/api/app/inventory/fg/issuance`

### 4.1 Endpoints

| Method   | Path                  | Permission                                                             | Request                                     | Response                                                 | Status |
| -------- | --------------------- | ---------------------------------------------------------------------- | ------------------------------------------- | -------------------------------------------------------- | ------ |
| `GET`    | `/`                   | `inventory:fg-issuance:read`                                           | `QueryIssuanceSchema` (query)               | `{ items: ResponseFGIssuanceDTO[], total, page, take }`  | 200    |
| `PUT`    | `/`                   | `inventory:fg-issuance:write`                                          | `RequestIssuanceBulkSchema` (json)          | `{ items: ResponseFGIssuanceDTO[], updated: number }`    | 200    |
| `GET`    | `/rekap`              | `inventory:fg-issuance:read`                                           | `QueryIssuanceRekapSchema` (query)          | `{ items: RekapItemDTO[], total, year, month }`          | 200    |
| `GET`    | `/export`             | `inventory:fg-issuance:export`                                         | `QueryIssuanceSchema` (query)               | CSV binary                                               | 200    |
| `GET`    | `/rekap/export`       | `inventory:fg-issuance:export`                                         | `QueryIssuanceRekapSchema` (query)          | CSV binary                                               | 200    |
| `POST`   | `/lock`               | `inventory:fg-issuance:lock`                                           | `LockIssuanceSchema` (json)                 | `{ affected: number }`                                   | 200    |
| `GET`    | `/channels`           | `inventory:fg-issuance:read` or `inventory:fg-issuance-channel:manage` | `QueryChannelSchema` (query)                | `PaginatedResponse<ResponseChannelDTO, QueryChannelDTO>` | 200    |
| `GET`    | `/channels/:id`       | `inventory:fg-issuance:read` or `inventory:fg-issuance-channel:manage` | `ParamChannelSchema` (param)                | `ResponseChannelDTO`                                     | 200    |
| `POST`   | `/channels`           | `inventory:fg-issuance-channel:manage`                                 | `RequestChannelSchema` (json)               | `ResponseChannelDTO`                                     | 201    |
| `PATCH`  | `/channels/:id`       | `inventory:fg-issuance-channel:manage`                                 | `RequestChannelSchema.partial()` (json)     | `ResponseChannelDTO`                                     | 200    |
| `DELETE` | `/channels/:id`       | `inventory:fg-issuance-channel:manage`                                 | `ParamChannelSchema` (param)                | `{ deleted: true }`                                      | 200    |
| `POST`   | `/import/preview`     | `inventory:fg-issuance:import`                                         | multipart CSV                               | `{ import_id, total, valid, invalid }`                   | 201    |
| `GET`    | `/import/preview/:id` | `inventory:fg-issuance:import`                                         | —                                           | `{ import_id, rows[], ... }`                             | 200    |
| `POST`   | `/import/execute`     | `inventory:fg-issuance:import`                                         | `{ import_id, year, month, channel_code? }` | `{ import_id, jobId, state }`                            | 202    |
| `GET`    | `/import/status/:id`  | `inventory:fg-issuance:import`                                         | —                                           | `{ state, progress, result? }`                           | 200    |

Routing order: specific paths (`/rekap/export`, `/rekap`, `/export`, `/lock`, `/channels`) before root (`/`). DELETE `/` is a 404 tombstone guard only, preventing fallback to parent FG `/:slug`.

### 4.2 Key Schema DTOs

Source: `packages/shared/src/inventory/fg/issuance/issuance.schema.ts`

```ts
// ── Request (PUT /) ──
export const ItemSchema = z
  .object({
    channel_code: z.string().min(1).max(40),
    qty: z.number().int().nonnegative(),
  })
  .strict();
export type ItemDTO = z.input<typeof ItemSchema>;

export const RequestIssuanceBulkSchema = z
  .object({
    fg_slug: z.string().min(1),
    year: z.number().int().min(2020).max(2099),
    month: z.number().int().min(1).max(12),
    items: z.array(ItemSchema).min(1).max(100),
  })
  .strict();
export type RequestIssuanceBulkDTO = z.input<typeof RequestIssuanceBulkSchema>;

// ── Response ──
const PeriodQty = z.object({
  year: z.number(),
  month: z.number(),
  qty: z.number(),
});
const ChannelInfo = z.object({ code: z.string(), name: z.string() });

export const ResponseFGIssuanceSchema = z.object({
  fg_slug: z.string(),
  fg_code: z.string(),
  fg_name: z.string(),
  fg_size: z.number().nullable(),
  period_qtys: z.array(PeriodQty),
  channels: z.array(ChannelInfo),
  total_qty: z.number(),
  locked_at: z.date().nullable(),
  locked_by: z.string().nullable(),
  updated_at: z.date(),
});
export type ResponseFGIssuanceDTO = z.infer<typeof ResponseFGIssuanceSchema>;

// ── Query ──
export const QueryIssuanceSchema = z
  .object({
    start_month: z.number().int().min(1).max(12).optional(),
    start_year: z.number().int().min(2020).max(2099).optional(),
    end_month: z.number().int().min(1).max(12).optional(),
    end_year: z.number().int().min(2020).max(2099).optional(),
    fg_slug: z.string().optional(),
    channel_code: z.string().optional(),
    search: z.string().optional(),
    page: z.number().int().positive().default(1),
    take: z.number().int().positive().max(100).default(10),
    sortBy: z
      .enum(["fg_code", "fg_name", "total_qty", "updated_at"])
      .default("total_qty"),
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();
export type QueryIssuanceDTO = z.input<typeof QueryIssuanceSchema>;

export const QueryIssuanceRekapSchema = z
  .object({
    year: z.number().int().min(2020).max(2099),
    month: z.number().int().min(1).max(12),
    fg_slug: z.string().optional(),
    search: z.string().optional(),
    page: z.number().int().positive().default(1),
    take: z.number().int().positive().max(100).default(25),
    sortBy: z.enum(["fg_code", "fg_name", "total_qty"]).default("total_qty"),
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();
export type QueryIssuanceRekapDTO = z.input<typeof QueryIssuanceRekapSchema>;

// ── Rekap Response ──
const ChannelQty = z.object({
  channel_code: z.string(),
  channel_name: z.string(),
  qty: z.number(),
});

export const RekapItemSchema = z.object({
  fg_slug: z.string(),
  fg_code: z.string(),
  fg_name: z.string(),
  fg_size: z.number().nullable(),
  channels: z.array(ChannelQty), // pivot — qty per channel
  total_qty: z.number(),
  locked_at: z.date().nullable(),
  locked_by: z.string().nullable(),
});
export type RekapItemDTO = z.infer<typeof RekapItemSchema>;

// ── Lock ──
export const LockIssuanceSchema = z
  .object({
    fg_slug: z.string().min(1),
    year: z.number().int().min(2020).max(2099),
    month: z.number().int().min(1).max(12),
    channel_code: z.string().optional(), // absent = period-wide
    action: z.enum(["lock", "unlock"]),
  })
  .strict();
export type LockIssuanceDTO = z.input<typeof LockIssuanceSchema>;

export const ResponseLockIssuanceSchema = z.object({
  affected: z.number().int().nonnegative(),
});
export type ResponseLockIssuanceDTO = z.infer<
  typeof ResponseLockIssuanceSchema
>;
```

### 4.3 Channel Schema DTOs

Source: `packages/shared/src/inventory/fg/issuance/channel/channel.schema.ts`

```ts
export const RequestChannelSchema = z
  .object({
    code: z.string().min(1).max(40),
    name: z.string().min(1).max(100),
  })
  .strict();
export type RequestChannelDTO = z.input<typeof RequestChannelSchema>;

export const ResponseChannelSchema = z.object({
  id: z.number(),
  code: z.string(),
  name: z.string(),
  is_active: z.boolean(),
  created_at: z.date(),
});
export type ResponseChannelDTO = z.infer<typeof ResponseChannelSchema>;

export const QueryChannelSchema = z
  .object({
    is_active: z.boolean().optional(),
    page: z.number().int().min(1).default(1).optional(),
    take: z.number().int().min(1).max(100).default(20).optional(),
  })
  .strict();
export type QueryChannelDTO = z.input<typeof QueryChannelSchema>;

export const ParamChannelSchema = z.object({
  id: z.number().int().positive(),
});
export type ParamChannelDTO = z.input<typeof ParamChannelSchema>;
```

### 4.4 Import Schema

Mengikuti pola existing `fg/stock/import/import.schema.ts` (BullMQ + Redis: preview → execute → status). CSV memakai header `CODE,QTY`; preview memvalidasi FG aktif dan duplicate CODE. Execute menetapkan satu `year`, `month`, dan `channel_code` (default `ALL`) untuk seluruh file. Worker melakukan chunked upsert maksimal 500 row per transaction dan melewati issuance yang terkunci.

## 5. Permission Catalog

`packages/shared/src/rbac/permissions.ts`:

```ts
inventory: {
  // ...existing...
  fgIssuanceRead:    { key: "inventory:fg-issuance:read",    description: "Lihat data pengeluaran FG" },
  fgIssuanceWrite:   { key: "inventory:fg-issuance:write",   description: "Tambah/edit pengeluaran FG" },
  fgIssuanceLock:    { key: "inventory:fg-issuance:lock",    description: "Lock/unlock pengeluaran FG" },
  fgIssuanceExport:  { key: "inventory:fg-issuance:export",  description: "Export CSV pengeluaran FG" },
  fgIssuanceChManage:{ key: "inventory:fg-issuance-channel:manage", description: "Kelola channel pengeluaran FG" },
  fgIssuanceImport:  { key: "inventory:fg-issuance:import",  description: "Import CSV pengeluaran FG" },
},
```

| Key               | Dipakai di                       |
| ----------------- | -------------------------------- |
| `:read`           | GET /, GET /rekap, GET /channels |
| `:write`          | PUT /                            |
| `:lock`           | POST /lock                       |
| `:export`         | GET /export, GET /rekap/export   |
| `:channel:manage` | Channel CRUD (POST/PATCH/DELETE) |
| `:import`         | Import: preview, execute, status |

## 6. Business Rules & Invariants

| #   | Rule                                             | Trigger                | HTTP | Error Key                                |
| --- | ------------------------------------------------ | ---------------------- | ---- | ---------------------------------------- |
| I1  | Channel `code` immutable after create            | PATCH `/channels/:id`  | 400  | `CHANNEL_CODE_IMMUTABLE`                 |
| I2  | Channel dengan issuance tidak bisa di-delete     | DELETE `/channels/:id` | 409  | `CHANNEL_HAS_ISSUANCES`                  |
| I3  | Duplicate `channel_code` dalam satu bulk request | PUT `/`                | 400  | `DUPLICATE_CHANNEL_IN_BULK`              |
| I4  | `qty < 0`                                        | PUT `/`                | 400  | Zod                                      |
| I5  | Row `locked_at IS NOT NULL`                      | PUT `/`                | 409  | `ISSUANCE_LOCKED`                        |
| I6  | FG tidak ditemukan / soft-deleted                | PUT `/`                | 404  | `FG_NOT_FOUND`                           |
| I7  | FG `status = PENDING`                            | PUT `/`                | 400  | `FG_STATUS_INVALID`                      |
| I8  | Channel tidak ditemukan / inactive               | PUT `/`                | 400  | `CHANNEL_NOT_FOUND` / `CHANNEL_INACTIVE` |
| I9  | Periode > current month + 1                      | PUT `/`                | 400  | `PERIOD_TOO_FAR_FUTURE`                  |
| I10 | Hard-delete FG cascades to its issuance rows     | FG clean               | 200  | —                                        |

### Lock Semantics

```text
[*]       --> EDITABLE : row baru (locked_at = NULL)
EDITABLE  --> EDITABLE : PUT / — kapanpun periodenya
EDITABLE  --> LOCKED   : POST /lock action=lock
LOCKED    --> EDITABLE : POST /lock action=unlock
LOCKED    --> LOCKED   : PUT / → 409
```

`channel_code` **absent** = lock/unlock period-wide (semua channel FG×bulan itu). `channel_code` **present** = single row. Lock period-wide 0 row affected → tetap 200 (`affected: 0`).

## 7. Error Catalog

| HTTP | Error Key                   | Message                                                                          |
| ---- | --------------------------- | -------------------------------------------------------------------------------- |
| 400  | Zod validation              | `{ errors: ZodIssue[] }`                                                         |
| 400  | `DUPLICATE_CHANNEL_IN_BULK` | `Tipe pengeluaran '{code}' duplikat dalam satu permintaan`                       |
| 400  | `FG_STATUS_INVALID`         | `Finish Good '{code}' berstatus PENDING, tidak dapat menerima entry pengeluaran` |
| 400  | `PERIOD_TOO_FAR_FUTURE`     | `Tidak dapat mencatat pengeluaran untuk periode yang terlalu jauh ke depan`      |
| 400  | `CHANNEL_NOT_FOUND`         | `Channel pengeluaran tidak ditemukan`                                            |
| 400  | `CHANNEL_INACTIVE`          | `Channel pengeluaran '{code}' sedang tidak aktif`                                |
| 400  | `CHANNEL_CODE_IMMUTABLE`    | `Kode channel tidak dapat diubah`                                                |
| 404  | `FG_NOT_FOUND`              | `Finish Good tidak ditemukan`                                                    |
| 409  | `ISSUANCE_LOCKED`           | `Data pengeluaran periode {month}/{year} channel {code} sudah terkunci`          |
| 409  | `CHANNEL_HAS_ISSUANCES`     | `Channel tidak dapat dihapus karena masih memiliki data pengeluaran`             |
| 409  | P2002                       | `Data pengeluaran sedang diubah oleh proses lain`                                |
| 404  | P2025                       | `Data pengeluaran tidak ditemukan`                                               |

## 8. Frontend Design

### 8.1 Routes

```
apps/web/src/app/(application)/inventory/fg/issuance/
├── index.tsx              # list route — loader ensureQueryData
├── channels/
│   └── index.tsx          # channel CRUD table
└── import/
    └── index.tsx          # import upload + status
```

### 8.2 Feature Directory

```
apps/web/src/features/inventory/fg/issuance/
├── issuance.schema.ts     # import from @erp/shared, FE-only extend
├── issuance.service.ts    # apiFetch functional exports, explicit return types
├── issuance.queries.ts    # queryOptions factory
├── use.issuance.ts        # 5-way hooks (READ/WRITE/ACTION/TableState/Query)
├── channel/
│   ├── channel.service.ts
│   ├── channel.queries.ts
│   └── use.channel.ts
├── import/
│   ├── import.service.ts
│   ├── import.queries.ts
│   └── use.import.ts
└── components/
    ├── index.tsx           # IssuanceList orchestrator
    ├── table/columns.tsx   # ColumnDef
    ├── form/
    │   ├── bulk-save.tsx   # Bulk save form body
    │   └── bulk-save-dialog.tsx
    └── detail/
```

### 8.3 Key UI Patterns

- **IssuanceList:** Card header (search + channel filter dropdown dari `GET /channels?is_active=true` + month-year range picker), DataTable dengan kolom per bulan (6-bulan window) + total. Rekap mode: pivot per channel. Locked rows → amber badge. Export CSV button.
- **Bulk Save Dialog:** pick FG slug (server-side search) → form isi qty per channel → PUT /. Dialog disabled saat pending, form state preserved on error (`handleApiFormError`).
- **Lock Dialog:** pick scope (FG, year, month, channel optional) → POST /lock.
- **Import:** multipart upload → preview table → execute with progress polling.
- **Channel Manager:** simple CRUD table, active/inactive toggle, code immutable warning.
- **UI tokens:** Gold primary, Poppins, Geist Mono code, flat cards `rounded-md border`, DataTable shadcn, Form shadcn, emerald save / amber locked badge, full-width main content.
- **Service:** `apiFetch` one-liner functional exports, explicit return type `Promise<DTO>`, no try/catch.
- **Hooks:** `skipToken` gating untuk combined list+rekap refetch, `invalidateQueries({ type: "all" })` post-mutation, `useDebounce` search, TanStack Router `useSearch`/`navigate` table state.

### 8.4 Frontend RBAC

```tsx
// Route guard
beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.inventory.fgIssuanceRead)

// Action controls
<Can perm={PERMISSIONS.inventory.fgIssuanceWrite}>
  <Button onClick={() => setBulkSaveOpen(true)}>Bulk Save</Button>
</Can>
<Can perm={PERMISSIONS.inventory.fgIssuanceLock}>
  <Button onClick={() => setLockOpen(true)}>Lock</Button>
</Can>
<Can perm={PERMISSIONS.inventory.fgIssuanceExport}>
  <Button>Export CSV</Button>
</Can>
```

## 9. Architecture & Directory Structure

```
apps/api/prisma/
  └── schema.prisma                                 # model FGIssuanceChannel, FGIssuance

packages/shared/src/inventory/fg/issuance/
  ├── issuance.schema.ts                            # R005 4-pair
  └── channel/channel.schema.ts                     # R005 4-pair

apps/api/src/modules/application/inventory/fg/issuance/
  ├── issuance.schema.ts                            # re-export @erp/shared
  ├── issuance.service.ts                           # business logic
  ├── issuance.controller.ts                        # thin handlers
  ├── issuance.route.ts                             # Hono routes, default export
  ├── channel/
  │   ├── channel.schema.ts
  │   ├── channel.service.ts
  │   ├── channel.controller.ts
  │   └── channel.route.ts
  └── import/
      ├── import.schema.ts
      ├── import.service.ts
      ├── import.controller.ts
      ├── import.route.ts
      ├── queue/{queue,worker}.ts
      └── bulk/bulk.upsert.ts
```

Mounting: `fgRoute.route("/issuance", issuanceRoute)` di `fg.route.ts`.

## 10. Testing

### Backend (`apps/api/src/test/inventory/fg/issuance/`)

- **Service unit:** Setiap invariant (I1-I10), duplicate channel in bulk, P2002 race, locked row 409, FG not found
- **Routes integration:** 15 endpoint × happy + error minimum. `app.request()` + PASETO Bearer via `TEST_SUPERADMIN_ID` / `TEST_STAFF_ID`
- **RBAC matrix:** Setiap endpoint: unauthenticated 401, missing exact perm 403, unrelated perm 403, exact perm success, superadmin bypass
- **CSV round-trip:** Export → parse → header match → `safeParse` valid
- **Import pipeline:** Preview happy/invalid, lock conflict 409, no cache 400, status not found 404, >MAX_ROWS 413

### Frontend (`apps/web/src/test/inventory/fg/issuance/`)

- Schema FE-only extend parse valid + ZodIssue on malformed
- Service: mock `apiFetch` → verify URL, method, body shape
- Hooks: queryOptions factory shared by loader + hook, mutation `invalidateQueries`, `skipToken` gating
- Components: render DataTable rows, dialog open/close, filter interaction, `handleApiFormError` field error display

## 11. SOP Compliance

### Backend

| Rule (ID)                                               | Applies? | How                                                                                                               |
| ------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------- |
| Schema in `@erp/shared` only (CS1)                      | Yes      | All schemas in `packages/shared/src/inventory/fg/issuance/`                                                       |
| Schema 4-pair + Iron Law (R005)                         | Yes      | Request/Response/Query/Param per feature. Consumer applies `.partial()` / `.pick()`.                              |
| Mutation handler logActivity (R002)                     | Yes      | All PUT/POST handlers and channel DELETE handler                                                                  |
| ≥2 mutations → $transaction (R003)                      | Yes      | PUT / bulk upsert (N rows); lock uses one `updateMany`                                                            |
| Single mutation try/catch (R007)                        | Yes      | Channel create P2002 duplicate code                                                                               |
| ApiResponse not c.json (R004)                           | Yes      | `sendSuccess(c, data, status)`                                                                                    |
| Route default export (R006)                             | Yes      | `export default issuanceRoute`                                                                                    |
| DB-isolation (D1)                                       | Yes      | Only service touches Prisma                                                                                       |
| Layer direction / naming (L1-L3, N1/N2, B1, C1, C2, S1) | Yes      | Standard module structure, no cross-feature service import                                                        |
| Index design (backend-database)                         | Yes      | Unique + 3 composite indexes per Section 3                                                                        |
| Raw SQL safety (backend-service §B)                     | N/A      | All ORM Prisma. Import worker `Prisma.sql` + `Prisma.join` parameterized.                                         |
| HTTP status codes                                       | Yes      | 200 read/state, 201 create, 202 async, 400 validation/invariant, 401/403 auth, 404 not found, 409 locked/conflict |
| Type safety — no any (backend-type-safety)              | Yes      | `Prisma.TransactionClient`, typed `$queryRaw` if any, `getValidated<DTO>`                                         |
| Testing — unit + integration (backend-testing)          | Yes      | Section 10                                                                                                        |
| Import pipeline (backend-import-pipeline)               | Yes      | BullMQ + Redis lock `SET NX` + worker in `src/worker.ts`                                                          |
| Export CSV (backend-export-csv)                         | Yes      | UTF-8 BOM + CRLF + `text/csv` + bounded rows + round-trip test                                                    |

### Frontend

| Rule (ID)                                 | Applies? | How                                                                 |
| ----------------------------------------- | -------- | ------------------------------------------------------------------- |
| No explicit any (F001)                    | Yes      | `ApiClientError` typed errors                                       |
| Mutation-hook naming (F002)               | Yes      | `useFormIssuance`, `useActionIssuance`                              |
| Component ≤400 lines (F003)               | Advisory | Target ≤300 per component                                           |
| useMutation explicit generic (F004)       | Yes      | `<ResponseFGIssuanceDTO[], ApiClientError, RequestIssuanceBulkDTO>` |
| No schema mirror (F005, BLOCKING)         | Yes      | Import directly from `@erp/shared`                                  |
| No cross-feature .service.ts import (FS1) | Yes      | No cross-feature imports                                            |
| Layer direction (FL1-FL3)                 | Yes      | schema → service → queries → hooks → components                     |
| Leaf-prefix naming (FN1)                  | Yes      | `issuance.schema.ts` inside `features/inventory/fg/issuance/`       |

## 12. Hard Delete Exception

`FGIssuanceChannel` menggunakan **hard delete** sebagai pengecualian dari konvensi soft-delete project (`deleted_at`). `FGIssuance` tidak memiliki endpoint hard-delete per-row; data issuance terhapus melalui database cascade ketika parent FG di-hard-delete. Alasan:

- Data issuance bersifat entri manual forecasting, bukan operational ledger
- Tidak ada downstream dependency yang memerlukan soft-delete tracking
- User explicitly confirmed

Channel yang masih memiliki issuance rows akan ditolak delete-nya oleh invariant I2. FG yang di-hard-delete akan menghapus issuance terkait melalui `ON DELETE CASCADE`.
