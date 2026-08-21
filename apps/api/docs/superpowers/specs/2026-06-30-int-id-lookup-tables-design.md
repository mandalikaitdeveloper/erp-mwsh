# Int ID Lookup Tables — Design

**Date:** 2026-06-30
**Branch:** `feature/int-id-lookup-tables`
**Scope:** Change PK type dari `String (UUID)` ke `Int (autoincrement)` pada 4 lookup/master tables: `Unit`, `FinishGoodCategory`, `RawMatCategories`, `FinishGoodSize`.

---

## Motivation

Tiga model ini adalah pure lookup tables — tidak punya UUID semantics, tidak di-expose ID-nya ke API, dan tidak punya relasi cross-service yang butuh UUID. `Int` lebih efisien untuk index, join, dan FK storage. Konsisten dengan pattern `Supplier` dan `FGSheetSyncFailure` yang sudah pakai `Int @id @default(autoincrement())`.

---

## Approach

Single migration — semua 3 model sekaligus. Tabel kosong di semua environment, tidak perlu data migration.

---

## Section 1 — Schema (`prisma/schema.prisma`)

### PK Changes

| Model                | Table                    | Before                        | After                               |
| -------------------- | ------------------------ | ----------------------------- | ----------------------------------- |
| `Unit`               | `units`                  | `String @id @default(uuid())` | `Int @id @default(autoincrement())` |
| `FinishGoodCategory` | `finish_good_categories` | `String @id @default(uuid())` | `Int @id @default(autoincrement())` |
| `RawMatCategories`   | `raw_mat_categories`     | `String @id @default(uuid())` | `Int @id @default(autoincrement())` |
| `FinishGoodSize`     | `finish_good_sizes`      | `String @id @default(uuid())` | `Int @id @default(autoincrement())` |

### FK Column Changes (cascade)

| Model         | Column                  | Before    | After  |
| ------------- | ----------------------- | --------- | ------ |
| `FinishGood`  | `category_id`           | `String?` | `Int?` |
| `FinishGood`  | `unit_id`               | `String?` | `Int?` |
| `FinishGood`  | `size_id`               | `String?` | `Int?` |
| `RawMaterial` | `unit_id`               | `String?` | `Int?` |
| `RawMaterial` | `raw_mat_categories_id` | `String?` | `Int?` |

### Migration

```bash
prisma migrate dev --name int-id-lookup-tables
```

Tabel kosong → Postgres ALTER column type tanpa data migration.

---

## Section 2 — TypeScript Changes

### `src/modules/application/inventory/fg/fg.schema.ts`

`QueryFGSchema` — query params masuk sebagai string dari HTTP, butuh `z.coerce`:

```ts
// before
category_id: z.string().optional(),
unit_id:     z.string().optional(),

// after
category_id: z.number().int().positive().optional(),
unit_id:     z.number().int().positive().optional(),
```

### `src/modules/application/inventory/fg/fg.service.ts`

Filter casting — `query.category_id` sudah `number` setelah coerce:

```ts
// before (lines 69, 71)
{
    category_id: String(query.category_id);
}
{
    unit_id: String(query.unit_id);
}

// after
{
    category_id: query.category_id;
}
{
    unit_id: query.unit_id;
}
```

Lines 145–146 dan 225–226 (`categoryRec.id`, `unitRec.id`) — auto-correct dari Prisma, tidak perlu perubahan manual.

### `src/modules/application/inventory/fg/import/bulk/bulk.upsert.ts`

`BulkFGRow` type:

```ts
// before
category_id: string | null;
unit_id: string | null;

// after
category_id: number | null;
unit_id: number | null;
```

SQL `Prisma.sql` tidak berubah — `number | null` compatible dengan INTEGER column.

### `src/modules/application/inventory/fg/import/queue/import.worker.ts`

Map type annotation:

```ts
// before
const categoryMap = new Map<string, string>();
const unitMap = new Map<string, string>();

// after
const categoryMap = new Map<string, number>();
const unitMap = new Map<string, number>();
```

Values (`cat.id`, `unit.id`) auto-correct dari Prisma.

### `src/modules/application/inventory/rm/import/queue/rm-import.worker.ts`

```ts
// before
const categoryMap: Record<string, string> = {};
const unitMap: Record<string, string> = {};

// after
const categoryMap: Record<string, number> = {};
const unitMap: Record<string, number> = {};
```

### `src/modules/application/inventory/rm/import/bulk/bulk.upsert.ts`

Function signature:

```ts
// before
categoryMap: Record<string, string>,
unitMap:     Record<string, string>,

// after
categoryMap: Record<string, number>,
unitMap:     Record<string, number>,
```

SQL tidak berubah — `number | null` via `Prisma.sql` transparan.

### `rm.service.ts`

`unitId` dan `catId` inferred dari Prisma `getOrCreate*` → auto-correct. Tidak perlu perubahan manual.

---

## Section 3 — Tests

### `src/test/inventory/fg/fg.service.test.ts`

`mockFGForExport` — unit test dengan Prisma mock:

```ts
// before
category_id: "cat-1",
unit_id:     "unit-1",
category:    { id: "cat-1", name: "T-Shirt", slug: "t-shirt" },
unit:        { id: "unit-1", name: "PCS" },

// after
category_id: 1,
unit_id:     1,
category:    { id: 1, name: "T-Shirt", slug: "t-shirt" },
unit:        { id: 1, name: "PCS" },
```

`size_id` dan `size.id` juga diupdate ke `1` — `FinishGoodSize` termasuk dalam scope.

### `src/test/inventory/rm/rm.service.test.ts`

Lines 41–42 (`unit_id: unit.id`, `raw_mat_categories_id: cat.id`) — integration test, pakai real Prisma create. Auto-correct dari schema. **Tidak perlu diubah.**

### Route tests + import worker test

Tidak ada explicit ID literal — semua pakai nama string atau real DB. **Tidak perlu diubah.**

---

## SOP Compliance

| Rule                             | Status | Notes                                                 |
| -------------------------------- | ------ | ----------------------------------------------------- |
| Model + relations correct        | ✅     | PK `Int @autoincrement` pada 3 model; FK cascade      |
| `@@index` on new columns         | N/A    | Tidak ada kolom baru                                  |
| Migration required               | ✅     | `prisma migrate dev --name int-id-lookup-tables`      |
| No `any` / lazy `unknown`        | ✅     | Map annotation diperketat ke `number`                 |
| Zod `z.coerce` untuk query param | ✅     | `z.number().int().positive()` di QueryFGSchema        |
| Raw SQL parameterized            | ✅     | Prisma.sql tagged template; tidak ada string concat   |
| Raw SQL explicit row type        | ✅     | `$queryRaw<Array<{...}>>` tidak berubah               |
| Import pipeline bulk upsert      | ✅     | SQL tidak berubah; hanya type annotation              |
| `logActivity` on mutating        | N/A    | Tidak ada endpoint baru; master GET-only              |
| `requirePerm` on routes          | N/A    | Tidak ada route baru                                  |
| `bun test` green                 | ✅     | Mock `mockFGForExport` diupdate ke number             |
| `rtk tsc --noEmit` green         | ✅     | Semua explicit `string` annotation diubah ke `number` |

---

## Out of Scope

- Endpoint baru atau perubahan response shape
- Frontend changes (ID tidak di-expose ke API response)
