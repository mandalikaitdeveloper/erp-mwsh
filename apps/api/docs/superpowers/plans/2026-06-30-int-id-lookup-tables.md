# Int ID Lookup Tables Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ganti PK type `String (UUID)` → `Int (autoincrement)` pada `Unit`, `FinishGoodCategory`, `RawMatCategories`, cascade FK columns + TS type annotations.

**Architecture:** Schema migration dulu (DB layer), lalu TS source fixes (compile layer), lalu test mock fixes (test layer). Semua tabel kosong — tidak ada data migration. Tidak ada perubahan behavior atau API contract.

**Tech Stack:** Prisma v6, PostgreSQL, TypeScript, Bun, Zod

## Global Constraints

- Bun — gunakan `bun test`, `bunx prisma`, bukan `npm`/`npx`
- RTK prefix — semua shell command pakai `rtk` (contoh: `rtk tsc --noEmit`)
- `FinishGoodSize.id` tetap `String UUID` — out of scope
- Tidak ada endpoint baru, tidak ada perubahan response shape
- SQL di `bulk.upsert.ts` tidak boleh diubah — Prisma.sql handle `number|null` transparan
- Spec: `docs/superpowers/specs/2026-06-30-int-id-lookup-tables-design.md`

---

## File Map

| File                                                                    | Action                                                                                       |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `prisma/schema.prisma`                                                  | Modify — 3 PK + 4 FK column type changes                                                     |
| `src/modules/application/inventory/fg/fg.schema.ts`                     | Modify — `z.string()` → `z.number().int().positive()` pada 2 fields                          |
| `src/modules/application/inventory/fg/fg.service.ts`                    | Modify — hapus `String()` wrapper pada 2 filter fields                                       |
| `src/modules/application/inventory/fg/import/bulk/bulk.upsert.ts`       | Modify — `BulkFGRow.category_id` + `unit_id`: `string` → `number`                            |
| `src/modules/application/inventory/fg/import/queue/import.worker.ts`    | Modify — `Map<string, string>` → `Map<string, number>` untuk categoryMap + unitMap           |
| `src/modules/application/inventory/rm/import/bulk/bulk.upsert.ts`       | Modify — `bulkUpsertRawMaterials` param: `Record<string, string>` → `Record<string, number>` |
| `src/modules/application/inventory/rm/import/queue/rm-import.worker.ts` | Modify — `Record<string, string>` → `Record<string, number>` untuk categoryMap + unitMap     |
| `src/test/inventory/fg/fg.service.test.ts`                              | Modify — `mockFGForExport` string IDs → number                                               |

---

## Task 1: Prisma Schema + Migration

**Files:**

- Modify: `prisma/schema.prisma`

**Interfaces:**

- Produces: `Unit.id: Int`, `FinishGoodCategory.id: Int`, `RawMatCategories.id: Int`; FK columns `Int?` pada `FinishGood` + `RawMaterial`

- [ ] **Step 1: Edit `prisma/schema.prisma` — Unit PK**

    Baris 196, ubah:

    ```prisma
    id          String       @id @default(uuid())
    ```

    Menjadi:

    ```prisma
    id          Int          @id @default(autoincrement())
    ```

- [ ] **Step 2: Edit `prisma/schema.prisma` — FinishGoodCategory PK**

    Baris 214, ubah:

    ```prisma
    id          String       @id @default(uuid())
    ```

    Menjadi:

    ```prisma
    id          Int          @id @default(autoincrement())
    ```

- [ ] **Step 3: Edit `prisma/schema.prisma` — RawMatCategories PK**

    Baris 311, ubah:

    ```prisma
    id         String        @id @default(uuid())
    ```

    Menjadi:

    ```prisma
    id         Int           @id @default(autoincrement())
    ```

- [ ] **Step 4: Edit `prisma/schema.prisma` — FinishGood FK columns**

    Baris 229, ubah `category_id String?` → `category_id Int?`

    Baris 231, ubah `unit_id     String?` → `unit_id     Int?`

- [ ] **Step 5: Edit `prisma/schema.prisma` — RawMaterial FK columns**

    Baris 329, ubah `unit_id               String?` → `unit_id               Int?`

    Baris 330, ubah `raw_mat_categories_id String?` → `raw_mat_categories_id Int?`

- [ ] **Step 6: Jalankan migration**

    ```bash
    bunx prisma migrate dev --name int-id-lookup-tables
    ```

    Expected output: `Your database is now in sync with your schema.`

    Kalau ada error FK constraint, pastikan tabel memang kosong:

    ```bash
    bunx prisma studio
    ```

    Atau cek via psql: `SELECT COUNT(*) FROM units; SELECT COUNT(*) FROM finish_good_categories; SELECT COUNT(*) FROM raw_mat_categories;`

- [ ] **Step 7: Regenerate Prisma client**

    ```bash
    bunx prisma generate
    ```

- [ ] **Step 8: Commit**

    ```bash
    rtk git add prisma/schema.prisma prisma/migrations/
    rtk git commit -m "feat(schema): change Unit, FgCategory, RmCategory PK to Int autoincrement"
    ```

---

## Task 2: fg Schema + Service TS Fixes

**Files:**

- Modify: `src/modules/application/inventory/fg/fg.schema.ts:46,48`
- Modify: `src/modules/application/inventory/fg/fg.service.ts:69,71`

**Interfaces:**

- Consumes: `QueryFGSchema` dari `fg.schema.ts`
- Produces: `QueryFGDTO.category_id: number | undefined`, `QueryFGDTO.unit_id: number | undefined`

- [ ] **Step 1: Edit `fg.schema.ts` — QueryFGSchema**

    Baris 46, ubah:

    ```ts
    category_id:    z.string().optional(),
    ```

    Menjadi:

    ```ts
    category_id:    z.number().int().positive().optional(),
    ```

    Baris 48, ubah:

    ```ts
    unit_id:        z.string().optional(),
    ```

    Menjadi:

    ```ts
    unit_id:        z.number().int().positive().optional(),
    ```

    > `z.number()` wajib karena query param masuk sebagai string dari HTTP. `z.number()` saja akan reject.

- [ ] **Step 2: Edit `fg.service.ts` — hapus String() wrapper**

    Baris 69, ubah:

    ```ts
    ...(query.category_id && { category_id: String(query.category_id) }),
    ```

    Menjadi:

    ```ts
    ...(query.category_id && { category_id: query.category_id }),
    ```

    Baris 71, ubah:

    ```ts
    ...(query.unit_id     && { unit_id:     String(query.unit_id) }),
    ```

    Menjadi:

    ```ts
    ...(query.unit_id     && { unit_id:     query.unit_id }),
    ```

- [ ] **Step 3: Typecheck partial**

    ```bash
    rtk tsc --noEmit 2>&1 | grep "fg.schema\|fg.service"
    ```

    Expected: tidak ada error pada dua file ini.

- [ ] **Step 4: Commit**

    ```bash
    rtk git add src/modules/application/inventory/fg/fg.schema.ts src/modules/application/inventory/fg/fg.service.ts
    rtk git commit -m "fix(fg): update QueryFGSchema category_id/unit_id to coerce.number, remove String() cast"
    ```

---

## Task 3: FG Import Pipeline TS Fixes

**Files:**

- Modify: `src/modules/application/inventory/fg/import/bulk/bulk.upsert.ts:16,18`
- Modify: `src/modules/application/inventory/fg/import/queue/import.worker.ts:60,81`

**Interfaces:**

- Consumes: `Unit.id: number`, `FinishGoodCategory.id: number` dari Prisma (Task 1)
- Produces: `BulkFGRow.category_id: number | null`, `BulkFGRow.unit_id: number | null`

- [ ] **Step 1: Edit `fg/import/bulk/bulk.upsert.ts` — BulkFGRow type**

    Baris 16, ubah:

    ```ts
    category_id: string | null;
    ```

    Menjadi:

    ```ts
    category_id: number | null;
    ```

    Baris 18, ubah:

    ```ts
    unit_id: string | null;
    ```

    Menjadi:

    ```ts
    unit_id: number | null;
    ```

    > SQL `${row.category_id}` dan `${row.unit_id}` via `Prisma.sql` tidak diubah — Prisma handle parameterisasi `number | null` ke INTEGER column secara transparan.

- [ ] **Step 2: Edit `fg/import/queue/import.worker.ts` — Map type annotation**

    Baris 60, ubah:

    ```ts
    const categoryMap = new Map<string, string>();
    ```

    Menjadi:

    ```ts
    const categoryMap = new Map<string, number>();
    ```

    Baris 81, ubah:

    ```ts
    const unitMap = new Map<string, string>();
    ```

    Menjadi:

    ```ts
    const unitMap = new Map<string, number>();
    ```

    > Baris 68 (`categoryMap.set(catName, cat.id)`) dan 89 (`unitMap.set(uName, unit.id)`) tidak perlu diubah — `cat.id` dan `unit.id` sudah `number` dari Prisma client yang di-regenerate di Task 1.

- [ ] **Step 3: Typecheck partial**

    ```bash
    rtk tsc --noEmit 2>&1 | grep "import/bulk\|import.worker"
    ```

    Expected: tidak ada error pada dua file ini.

- [ ] **Step 4: Commit**

    ```bash
    rtk git add src/modules/application/inventory/fg/import/bulk/bulk.upsert.ts src/modules/application/inventory/fg/import/queue/import.worker.ts
    rtk git commit -m "fix(fg-import): update BulkFGRow and Map types to number for Int ID"
    ```

---

## Task 4: RM Import Pipeline TS Fixes

**Files:**

- Modify: `src/modules/application/inventory/rm/import/bulk/bulk.upsert.ts:26,27`
- Modify: `src/modules/application/inventory/rm/import/queue/rm-import.worker.ts:74,75`

**Interfaces:**

- Consumes: `Unit.id: number`, `RawMatCategories.id: number` dari Prisma (Task 1)
- Produces: `bulkUpsertRawMaterials(categoryMap: Record<string, number>, unitMap: Record<string, number>)`

- [ ] **Step 1: Edit `rm/import/bulk/bulk.upsert.ts` — function signature**

    Baris 26, ubah:

    ```ts
    categoryMap: Record<string, string>,
    ```

    Menjadi:

    ```ts
    categoryMap: Record<string, number>,
    ```

    Baris 27, ubah:

    ```ts
    unitMap: Record<string, string>,
    ```

    Menjadi:

    ```ts
    unitMap: Record<string, number>,
    ```

    > Baris 49–50 dan 91–92 (`${unitMap[r.unit] ?? null}`, `${categoryMap[r.category] ?? null}`) tidak diubah — `Prisma.sql` handle `number | null` transparan.

- [ ] **Step 2: Edit `rm/import/queue/rm-import.worker.ts` — Record type annotation**

    Baris 74, ubah:

    ```ts
    const categoryMap: Record<string, string> = {};
    ```

    Menjadi:

    ```ts
    const categoryMap: Record<string, number> = {};
    ```

    Baris 75, ubah:

    ```ts
    const unitMap: Record<string, string> = {};
    ```

    Menjadi:

    ```ts
    const unitMap: Record<string, number> = {};
    ```

    > Baris 82 (`categoryMap[name] = id`) dan 86 (`unitMap[name] = id`) tidak perlu diubah — `id` sudah `number` dari Prisma.

- [ ] **Step 3: Typecheck partial**

    ```bash
    rtk tsc --noEmit 2>&1 | grep "rm/import"
    ```

    Expected: tidak ada error.

- [ ] **Step 4: Commit**

    ```bash
    rtk git add src/modules/application/inventory/rm/import/bulk/bulk.upsert.ts src/modules/application/inventory/rm/import/queue/rm-import.worker.ts
    rtk git commit -m "fix(rm-import): update bulkUpsertRawMaterials map types to number for Int ID"
    ```

---

## Task 5: Test Mock Fixes + Final Verification

**Files:**

- Modify: `src/test/inventory/fg/fg.service.test.ts:194-198`

**Interfaces:**

- Consumes: perubahan Prisma types dari Task 1

- [ ] **Step 1: Edit `fg.service.test.ts` — mockFGForExport**

    Baris 194–198, ubah:

    ```ts
    size_id:     "size-1",
    category_id: "cat-1",
    unit_id:     "unit-1",
    size:        { id: "size-1", size: 60 },
    category:    { id: "cat-1", name: "T-Shirt", slug: "t-shirt" },
    unit:        { id: "unit-1", name: "PCS" },
    ```

    Menjadi:

    ```ts
    size_id:     "size-1",
    category_id: 1,
    unit_id:     1,
    size:        { id: "size-1", size: 60 },
    category:    { id: 1, name: "T-Shirt", slug: "t-shirt" },
    unit:        { id: 1, name: "PCS" },
    ```

    > `size_id` dan `size.id` tetap string — `FinishGoodSize` out of scope.

- [ ] **Step 2: Full typecheck**

    ```bash
    rtk tsc --noEmit
    ```

    Expected: zero errors. Kalau masih ada error, baca output dan fix — kemungkinan ada explicit `string` annotation yang terlewat di TS files.

- [ ] **Step 3: Run all tests**

    ```bash
    bun test
    ```

    Expected: semua test pass. Kalau ada failure di integration test (routes), pastikan test DB schema up-to-date:

    ```bash
    bunx prisma migrate dev
    ```

    Lalu jalankan ulang `bun test`.

- [ ] **Step 4: Commit**

    ```bash
    rtk git add src/test/inventory/fg/fg.service.test.ts
    rtk git commit -m "fix(test): update mockFGForExport category_id/unit_id to number"
    ```

---

## Self-Review

**Spec coverage:**

- ✅ 3 PK changes: Task 1 Steps 1–3
- ✅ 4 FK column changes: Task 1 Steps 4–5
- ✅ `fg.schema.ts` z.number: Task 2 Step 1
- ✅ `fg.service.ts` String() removal: Task 2 Step 2
- ✅ `BulkFGRow` type: Task 3 Step 1
- ✅ `import.worker.ts` Map types: Task 3 Step 2
- ✅ `rm.import.worker.ts` Record types: Task 4 Step 2
- ✅ `rm/bulk.upsert.ts` function sig: Task 4 Step 1
- ✅ `fg.service.test.ts` mock fix: Task 5 Step 1
- ✅ tsc green: Task 5 Step 2
- ✅ bun test green: Task 5 Step 3

**Placeholder scan:** Tidak ada TBD/TODO. Semua step ada code konkret.

**Type consistency:**

- `category_id: number | null` di `BulkFGRow` (Task 3) ← dikonsumsi dari `categoryMap.get()` di `import.worker.ts` yang return `number` (Task 3)
- `unitMap: Record<string, number>` di `rm-import.worker.ts` (Task 4) ← matching signature `bulkUpsertRawMaterials(..., unitMap: Record<string, number>)` (Task 4)
- `query.category_id: number | undefined` (Task 2) ← dipakai sebagai `{ category_id: query.category_id }` di `fg.service.ts` yang expect `Int?` dari Prisma (Task 1)
