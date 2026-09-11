# Forecast Others (RM) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Halaman forecast manual terpisah untuk Raw Material dengan `is_others = true`, dengan rumus safety stock `(Σ pemakaian aktual N bulan / N) × % Safety`.

**Architecture:** Backend memperluas modul `forecast/rm` yang sudah ada (bukan modul baru) — filter `is_others` di read layer, cabang upsert + propagasi 12 bulan di mutation layer, cabang rumus safety stock di mapper, dan satu endpoint baru untuk menyimpan `% Safety` per-RM. Frontend mendapat modul & halaman baru `/forecast/others` yang memanggil ulang service milik `features/forecast/rm`.

**Tech Stack:** Bun · Hono · Prisma 7 (PostgreSQL) · Zod (`@erp/shared`) · TanStack Start + React 19 + TanStack Query/Table · `bun test` (BE) · Vitest + RTL (FE)

**Spec:** `docs/superpowers/specs/2026-09-10-forecast-others-rm-design.md`

---

## Global Constraints

Aturan yang berlaku di **setiap** task. Melanggar salah satunya = gate gagal saat commit.

1. **Schema hanya di `@erp/shared`.** Tidak boleh ada `z.object({...})` untuk Request/Response/Query/Param di `apps/api/` atau `apps/web/`. (R005/CS1, F005)
2. **Dilarang `z.coerce.*`** di seluruh production TS/TSX. Query/param string pakai `zQueryNumber`/`zQueryBool` dari `@erp/shared/lib/boundary`; body JSON pakai `z.number()`/`z.boolean()` strict; FE mengonversi di form boundary. (R009/F007, machine-gated)
3. **Dilarang `any`, `as any`, `Record<string, any>`, bare `Function`.** (R001, F001)
4. **Tidak ada derived export baru** seperti `RequestCreateX` — consumer pakai `.pick()`/`.omit()`/`.required()`. (Iron Law R005)
5. **Setiap handler mutasi (POST/PATCH/PUT/DELETE) memanggil `logActivity`.** GET tidak pernah. (R002)
6. **Setiap route memanggil `requirePerm` eksplisit** — tidak mewarisi dari parent router.
7. **Fixture test 403 wajib `is_system: false`.** Token `is_system: true` mem-bypass `requirePerm` sehingga test tidak membuktikan apa pun.
8. **Handler mengembalikan `sendSuccess(c, data, status)`**, bukan `c.json`. (R004)
9. **Hook FE yang memanggil `useMutation` dinamai `useForm*`/`useAction*`**, dan wajib punya generic eksplisit `<ResponseDTO, ApiClientError, RequestDTO>`. (F002, F004)
10. **Penamaan file FE leaf-prefix**: `others.queries.ts`, bukan `forecast.others.queries.ts`. (FN1)

### Fork point contract-first

**Task 1 (kontrak `@erp/shared`) adalah satu-satunya fork point.** Setelah Task 1 di-commit, BE track (Task 2–9) dan FE track (Task 10–15) berjalan **paralel**. FE **tidak** menunggu migrasi, `prisma generate`, atau perubahan service BE — FE hanya mengimpor dari `@erp/shared`.

```
Task 1: Kontrak @erp/shared                    ← fork point
        │
   ┌────┴─────────────────────────────┐
   ▼                                    ▼
BE track (Task 2–9)                   FE track (Task 10–15)
2. Migrasi + RM_SELECT ← gate BE-only  10. others.queries.ts
3. Filter is_others (read)             11. use.others.ts
4. Sumber pemakaian non-BOM            12. columns.tsx
5. Rumus SS Others (mapper)            13. safety-percentage-popover
6. Upsert Others (mutation)            14. index.tsx + route + sidebar
7. Propagasi 12 bulan                  15. Test FE
8. Endpoint PATCH /safety-percentage
9. Test integrasi BE
```

Task 2 adalah gate **BE-only**: `prisma generate` harus menghasilkan tipe `safety_percentage` sebelum Task 3–8 dapat dikompilasi. Ia **tidak** menghambat FE track.

Di dalam BE track: Task 3 dan 4 menyentuh file yang sama (`read.shared.ts`) → berurutan. Task 6 dan 7 dan 8 menyentuh `mutation.shared.ts` → berurutan. Task 5 (`mapper.utils.ts`) dapat berjalan paralel dengan Task 6–8.

### Perintah verifikasi

| Lingkup | Perintah |
|---|---|
| Test BE satu file | `cd apps/api && NODE_ENV=test bun test --serial src/test/forecast/rm/<file>.test.ts` |
| Gate BE penuh | `cd apps/api && bun run gate` |
| Test FE satu file | `cd apps/web && bunx vitest run src/test/forecast/<path>` |
| Gate FE penuh | `cd apps/web && bun run gate` |
| Kontrak shared | `cd packages/shared && bun run check` |

---

## File Structure

**Dibuat (7 file):**

| File | Tanggung jawab |
|---|---|
| `apps/api/prisma/migrations/20260910000000_add_rm_safety_percentage/migration.sql` | Kolom `safety_percentage` |
| `apps/web/src/app/(application)/forecast/others.tsx` | Route entry `/forecast/others` |
| `apps/web/src/features/forecast/others/others.queries.ts` | queryKey + queryOptions + normalisasi query |
| `apps/web/src/features/forecast/others/use.others.ts` | READ hook, table state, WRITE hooks |
| `apps/web/src/features/forecast/others/components/index.tsx` | `ForecastOthersList` |
| `apps/web/src/features/forecast/others/components/columns.tsx` | Definisi kolom Others |
| `apps/web/src/features/forecast/others/components/safety-percentage-popover.tsx` | Input `% Safety` per-RM |

**Diubah (10 file):**

| File | Perubahan |
|---|---|
| `packages/shared/src/forecast/rm/rm-forecast.schema.ts` | +3 field (Task 1) |
| `apps/api/prisma/schema.prisma` | +1 kolom (Task 2) |
| `apps/api/src/modules/.../rm/internal/rm-forecast.types.shared.ts` | `RM_SELECT` +2 field (Task 2) |
| `apps/api/src/modules/.../rm/internal/rm-forecast.read.shared.ts` | Filter `is_others` (Task 3), sumber non-BOM (Task 4) |
| `apps/api/src/modules/.../rm/internal/rm-forecast.mapper.utils.ts` | Rumus SS Others (Task 5) |
| `apps/api/src/modules/.../rm/internal/rm-forecast.mutation.shared.ts` | Upsert (Task 6), propagasi (Task 7), setter `%Safety` (Task 8) |
| `apps/api/src/modules/.../rm/rm-forecast.service.ts` | +1 fungsi (Task 8) |
| `apps/api/src/modules/.../rm/rm-forecast.controller.ts` | +1 handler (Task 8) |
| `apps/api/src/modules/.../rm/rm-forecast.route.ts` | +1 route (Task 8) |
| `apps/web/src/components/layout/sidebar.config.ts` | +1 item nav (Task 14) |
| `apps/web/src/features/forecast/rm/rm.service.ts` | +1 fungsi service (Task 10) |

**Test yang diperluas (6 file):** `rm-forecast.read.shared.test.ts`, `rm-forecast.mapper.test.ts`, `rm-forecast.mutation.shared.test.ts`, `rm-forecast.routes.test.ts`, `apps/web/src/test/forecast/rbac.test.ts`, plus file test FE baru di `apps/web/src/test/forecast/others/`.

---

# BE + FE: Fork Point

### TASK 1: Kontrak `@erp/shared` — tiga field baru

**REQUIRED SKILL:** `backend-schema-dto` (+ `backend-type-safety`)

**Files:**
- Modify: `packages/shared/src/forecast/rm/rm-forecast.schema.ts`
- Modify: `apps/api/src/modules/application/forecast/rm/rm-forecast.schema.ts`

Ini fork point. Setelah task ini commit, BE track dan FE track jalan paralel.

- [ ] **Step 1: Tambah `is_others` ke `QueryForecastRmSchema`**

Buka `packages/shared/src/forecast/rm/rm-forecast.schema.ts`. Di baris 7, import `zQueryBool`:

```ts
import { zDate, zQueryBool, zQueryNumber } from "../../lib/boundary.js";
```

Lalu di dalam `QueryForecastRmSchema`, tambahkan field **setelah** `po_months` (baris terakhir sebelum `});`):

```ts
  // Filter kelompok RM. Tidak dikirim / false = RM reguler (perilaku lama, backward
  // compatible). true = hanya RM Others (halaman /forecast/others).
  is_others: zQueryBool.optional(),
```

- [ ] **Step 2: Tambah `safety_percentage` ke `RequestForecastRmSchema`**

Di dalam `RequestForecastRmSchema`, tambahkan setelah `work_order_quantity`:

```ts
  // Persentase safety stock per-RM (25 = 25%). Dipakai rumus safety stock RM Others:
  // SS = (Σ pemakaian aktual N bulan / N) × safety_percentage / 100.
  safety_percentage: z.number().min(0).max(999.99).optional(),
```

Strict `z.number()`, bukan `z.coerce.number()` — ini body JSON, FE mengonversi di form boundary.

- [ ] **Step 3: Tambah `safety_percentage` ke `ResponseForecastRmSchema`**

Di dalam `ResponseForecastRmSchema`, tambahkan setelah `add_ss_ratio: z.number(),`:

```ts
  safety_percentage: z.number(),
```

- [ ] **Step 4: Re-export nama baru di BE schema**

Buka `apps/api/src/modules/application/forecast/rm/rm-forecast.schema.ts`. File ini murni re-export — tidak ada nama baru yang perlu ditambah karena `RequestForecastRmSchema` dan `QueryForecastRmSchema` sudah di-re-export. Verifikasi saja isinya tidak berubah; tidak ada edit di step ini.

- [ ] **Step 5: Verifikasi gate kontrak**

```bash
cd packages/shared && bun run check
```

Expected: PASS, 0 error. Terutama R009 (no `z.coerce.*`) harus hijau.

- [ ] **Step 6: Verifikasi typecheck BE + FE masih hijau**

```bash
cd apps/api && bun run typecheck
```

Expected: FAIL dengan error di `rm-forecast.mapper.utils.ts` — `safety_percentage` wajib di `ResponseForecastRmDTO` tapi belum diisi mapper. Ini **diharapkan**; Task 5 yang memperbaikinya.

Untuk membuat typecheck hijau sementara agar commit ini tidak merah, tambahkan di `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts`, di dalam objek yang di-`return` fungsi `buildForecastRmResponse`, setelah baris `add_ss_ratio: addSsRatioTop,`:

```ts
        // Diisi sebenarnya di Task 5 bersama rumus safety stock Others.
        safety_percentage: 0,
```

Jalankan ulang:

```bash
cd apps/api && bun run typecheck
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add packages/shared/src/forecast/rm/rm-forecast.schema.ts apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts
git commit -m "feat(forecast): add is_others filter and safety_percentage to RM contract"
```

---

# BE Track (Task 2–9)

### TASK 2: Migrasi kolom `safety_percentage` + `RM_SELECT`

**REQUIRED SKILL:** `backend-database` (+ `backend-type-safety`)

**Files:**
- Modify: `apps/api/prisma/schema.prisma`
- Create: `apps/api/prisma/migrations/20260910000000_add_rm_safety_percentage/migration.sql`
- Modify: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.types.shared.ts`

Gate BE-only. Task 3–8 tidak dapat dikompilasi sebelum ini selesai. **Tidak menghambat FE track.**

- [ ] **Step 1: Tambah kolom di `schema.prisma`**

Cari `model RawMaterialForecastParam`. Tambahkan satu baris setelah `total_need_horizon`:

```prisma
model RawMaterialForecastParam {
  rm_id              String   @id
  z_value            Decimal? @default(1.65) @db.Decimal(5, 2)
  total_need_horizon Int?     @db.SmallInt
  safety_percentage  Decimal  @default(0) @db.Decimal(5, 2)
  created_at         DateTime @default(now())
  updated_at         DateTime @updatedAt

  rm RawMaterial @relation(fields: [rm_id], references: [id], onDelete: Cascade)

  @@map("raw_material_forecast_params")
}
```

Non-nullable dengan default `0`, meniru `FinishGoodForecastParam.safety_percentage`. **Tanpa `@@index`** — kolom ini tidak pernah muncul di `where`/`orderBy`/join; dibaca lewat relasi `forecast_param` yang ter-join via primary key.

- [ ] **Step 2: Buat file migrasi**

```bash
mkdir -p apps/api/prisma/migrations/20260910000000_add_rm_safety_percentage
```

Isi `apps/api/prisma/migrations/20260910000000_add_rm_safety_percentage/migration.sql`:

```sql
ALTER TABLE "raw_material_forecast_params"
  ADD COLUMN "safety_percentage" DECIMAL(5,2) NOT NULL DEFAULT 0;
```

- [ ] **Step 3: Terapkan migrasi ke DB test dan generate client**

```bash
cd apps/api && bun run test:setup
```

Expected: `prisma generate` sukses, lalu `migrate deploy` melaporkan 1 migrasi diterapkan.

- [ ] **Step 4: Tambah dua field ke `RM_SELECT`**

Buka `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.types.shared.ts`. Ganti `RM_SELECT` (baris 3–9) menjadi:

```ts
export const RM_SELECT = {
    id: true,
    slug: true,
    barcode: true,
    name: true,
    // Dipakai mapper untuk memilih cabang rumus safety stock (Others vs reguler).
    is_others: true,
    forecast_param: {
        select: {
            z_value: true,
            total_need_horizon: true,
            safety_percentage: true,
        },
    },
} as const;
```

`SelectedRM` diturunkan dari `RM_SELECT` via `Prisma.RawMaterialGetPayload`, jadi tipenya ikut otomatis — tidak ada tipe yang perlu ditulis manual.

- [ ] **Step 5: Verifikasi typecheck**

```bash
cd apps/api && bun run typecheck
```

Expected: FAIL di `rm-forecast.mapper.test.ts` dan `rm-forecast.read.shared.test.ts` — fixture `SelectedRM` di test belum punya `is_others`. Ini **diharapkan**.

- [ ] **Step 6: Perbaiki fixture test yang rusak**

Di `apps/api/src/test/forecast/rm/rm-forecast.mapper.test.ts`, setiap literal `const rm: SelectedRM = { ... }` perlu `is_others: false`. Cari semua kemunculannya:

```bash
cd apps/api && grep -n "const rm: SelectedRM" src/test/forecast/rm/rm-forecast.mapper.test.ts
```

Untuk setiap kemunculan, tambahkan `is_others: false,` setelah baris `name: ...`. Contoh:

```ts
        const rm: SelectedRM = {
            id: "rm-1",
            slug: "kain-katun",
            barcode: null,
            name: "Kain Katun",
            is_others: false,
            forecast_param: null,
        };
```

Jalankan lagi:

```bash
cd apps/api && bun run typecheck
```

Expected: PASS.

- [ ] **Step 7: Verifikasi test lama masih hijau**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/forecast/rm/
```

Expected: semua PASS. Belum ada perubahan perilaku.

- [ ] **Step 8: Commit**

```bash
git add apps/api/prisma/schema.prisma apps/api/prisma/migrations/20260910000000_add_rm_safety_percentage apps/api/src/modules/application/forecast/rm/internal/rm-forecast.types.shared.ts apps/api/src/test/forecast/rm/rm-forecast.mapper.test.ts
git commit -m "feat(forecast): add safety_percentage column to RM forecast params"
```

---

### TASK 3: Filter `is_others` di read layer

**REQUIRED SKILL:** `backend-service` (+ `backend-type-safety`)

**Files:**
- Modify: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:170-183`
- Test: `apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts`

- [ ] **Step 1: Tulis test yang gagal**

Buka `apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts`. Di dalam `describe("buildRMSearchWhere", ...)`, tambahkan dua test setelah test yang sudah ada:

```ts
    test("keeps is_others:false when the query does not ask for Others", () => {
        expect(buildRMSearchWhere({})).toHaveProperty("is_others", false);
        expect(buildRMSearchWhere({ is_others: false })).toHaveProperty("is_others", false);
    });

    test("filters is_others:true when the query asks for Others", () => {
        const where = buildRMSearchWhere({ is_others: true });
        expect(where).toHaveProperty("is_others", true);
        expect(where.deleted_at).toBeNull();
    });
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/forecast/rm/rm-forecast.read.shared.test.ts
```

Expected: FAIL pada test kedua — `expected true, received false` (hardcode `is_others: false` masih aktif).

- [ ] **Step 3: Parametrized `buildRMSearchWhere`**

Di `rm-forecast.read.shared.ts`, ganti baris `is_others: false,` (baris 174) menjadi:

```ts
    is_others: query.is_others ?? false,
```

Hasil akhir fungsi:

```ts
export const buildRMSearchWhere = (
    query: QueryForecastRmDTO,
): Prisma.RawMaterialWhereInput => ({
    deleted_at: null,
    // Default false = RM reguler, menjaga perilaku lama untuk semua konsumen yang
    // tidak mengirim filter ini (halaman /forecast/rm, export CSV).
    is_others: query.is_others ?? false,
    ...(query.search && {
        OR: [
            { name: { contains: query.search, mode: "insensitive" as const } },
            {
                barcode: { startsWith: query.search, mode: "insensitive" as const },
            },
        ],
    }),
});
```

Tidak ada perubahan lain di `getForecastRm` — ketiga cabangnya (`sortBy=need_produce`, `status`, default) sudah memakai `rmWhere` dari fungsi ini.

- [ ] **Step 4: Jalankan test, pastikan lulus**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/forecast/rm/rm-forecast.read.shared.test.ts
```

Expected: PASS, semua test termasuk yang lama.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts
git commit -m "feat(forecast): make is_others a query filter on RM forecast list"
```

---

### TASK 4: Sumber pemakaian non-BOM untuk Others

**REQUIRED SKILL:** `backend-service` (+ `backend-type-safety`)

**Files:**
- Modify: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts`
- Test: `apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts`

**Kenapa:** `fetchRmAvgSales` dan `fetchSalesHistory` menghitung pemakaian lewat ledakan BOM (`fetchBomSalesMap` — issuance FG × resep). Others tidak punya resep FG→RM, jadi keduanya **selalu 0** untuk Others. Akibatnya rumus Task 5 selalu menghasilkan `0 × %Safety = 0` dan kolom Riwayat Pemakaian kosong.

- [ ] **Step 1: Tulis test yang gagal**

Di `rm-forecast.read.shared.test.ts`, tambahkan `describe` baru di akhir file:

```ts
describe("fetchDirectIssuanceMap", () => {
    test("sums rm_issuances per rm/period across all channels", async () => {
        const db = {
            rMIssuance: {
                groupBy: async () => [
                    { rm_id: "rm-1", year: 2026, month: 8, _sum: { qty: new Prisma.Decimal(40) } },
                    { rm_id: "rm-1", year: 2026, month: 7, _sum: { qty: new Prisma.Decimal(60) } },
                ],
            },
        } as unknown as ForecastRmReadDb;

        const map = await fetchDirectIssuanceMap(db, ["rm-1"], [
            { month: 7, year: 2026 },
            { month: 8, year: 2026 },
        ]);

        expect(map.get("rm-1|2026|8")).toBe(40);
        expect(map.get("rm-1|2026|7")).toBe(60);
    });

    test("returns an empty map when there are no rm ids", async () => {
        const db = {
            rMIssuance: { groupBy: async () => { throw new Error("must not query"); } },
        } as unknown as ForecastRmReadDb;

        const map = await fetchDirectIssuanceMap(db, [], [{ month: 8, year: 2026 }]);
        expect(map.size).toBe(0);
    });
});
```

Tambahkan `fetchDirectIssuanceMap` ke daftar import dari `rm-forecast.read.shared.js` di bagian atas file test.

- [ ] **Step 2: Jalankan test, pastikan gagal**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/forecast/rm/rm-forecast.read.shared.test.ts
```

Expected: FAIL — `fetchDirectIssuanceMap is not a function` / error import.

- [ ] **Step 3: Implementasi `fetchDirectIssuanceMap`**

Di `rm-forecast.read.shared.ts`, tambahkan fungsi ini **sebelum** `fetchRmAvgSales` (sebelum baris 227):

```ts
// RM Others tidak punya resep FG→RM, jadi jalur BOM (fetchBomSalesMap) selalu
// menghasilkan 0 untuk mereka. Pemakaian aktual Others dibaca langsung dari
// rm_issuances, diagregasi lintas semua channel. Bentuk key sengaja identik
// dengan fetchBomSalesMap agar kedua sumber dapat dipertukarkan.
export const fetchDirectIssuanceMap = async (
    db: ForecastRmReadDb,
    rmIds: string[],
    periods: ForecastRmPeriod[],
): Promise<Map<string, number>> => {
    const map = new Map<string, number>();
    if (rmIds.length === 0 || periods.length === 0) return map;

    const rows = await db.rMIssuance.groupBy({
        by: ["rm_id", "year", "month"] as ["rm_id", "year", "month"],
        _sum: { qty: true },
        where: {
            rm_id: { in: rmIds },
            OR: periods.map((period) => ({
                year: period.year,
                month: period.month,
            })),
        },
    });
    for (const row of rows) {
        map.set(`${row.rm_id}|${row.year}|${row.month}`, Number(row._sum.qty ?? 0));
    }
    return map;
};
```

- [ ] **Step 4: Jalankan test, pastikan lulus**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/forecast/rm/rm-forecast.read.shared.test.ts
```

Expected: PASS.

- [ ] **Step 5: Alirkan pilihan sumber ke `fetchRmAvgSales` dan `fetchSalesHistory`**

Kedua fungsi menerima parameter baru `useDirectIssuance`. Ganti `fetchRmAvgSales` (baris 227–246) menjadi:

```ts
const fetchRmAvgSales = async (
    db: ForecastRmReadDb,
    rmIds: string[],
    anchorYear: number,
    anchorMonth: number,
    months: number,
    useDirectIssuance: boolean,
): Promise<Map<string, number>> => {
    if (rmIds.length === 0) return new Map();
    const periods = Array.from({ length: months }, (_, i) => shiftMonth(anchorYear, anchorMonth, -(i + 1)));
    const sourceMap = useDirectIssuance
        ? await fetchDirectIssuanceMap(db, rmIds, periods)
        : await fetchBomSalesMap(db, rmIds, periods);
    const result = new Map<string, number>();
    for (const rmId of rmIds) {
        const total = periods.reduce(
            (acc, p) => acc + (sourceMap.get(`${rmId}|${p.year}|${p.month}`) ?? 0),
            0,
        );
        result.set(rmId, total / months);
    }
    return result;
};
```

Dan `fetchSalesHistory` (baris 248–273) menjadi:

```ts
const fetchSalesHistory = async (
    db: ForecastRmReadDb,
    rmIds: string[],
    startYear: number,
    startMonth: number,
    months: number,
    useDirectIssuance: boolean,
): Promise<Map<string, SalesHistory>> => {
    const periods: ForecastRmPeriod[] = Array.from(
        { length: months },
        (_, i) => shiftMonth(startYear, startMonth, -(months - i)),
    );
    if (rmIds.length === 0) return new Map();
    const sourceMap = useDirectIssuance
        ? await fetchDirectIssuanceMap(db, rmIds, periods)
        : await fetchBomSalesMap(db, rmIds, periods);
    const result = new Map<string, SalesHistory>();
    for (const rmId of rmIds) {
        result.set(
            rmId,
            periods.map((period) => ({
                month: period.month,
                year: period.year,
                actual_sales: sourceMap.get(`${rmId}|${period.year}|${period.month}`) ?? 0,
            })),
        );
    }
    return result;
};
```

- [ ] **Step 6: Teruskan flag dari `getForecastRm`**

Di `getForecastRm`, tepat setelah baris `const rmWhere = buildRMSearchWhere(query);`, tambahkan:

```ts
    // Others tidak punya resep FG→RM: jalur BOM selalu 0 untuk mereka.
    const useDirectIssuance = query.is_others === true;
```

Lalu di blok `Promise.all` yang memanggil kedua fungsi, ubah kedua pemanggilannya:

```ts
            fetchSalesHistory(db, rmIds, anchorYear, anchorMonth, salesHistoryMonths, useDirectIssuance),
            fetchPreferredSupplierMap(db, rmIds),
            fetchRmAvgSales(db, rmIds, anchorYear, anchorMonth, safetyWindowMonths, useDirectIssuance),
```

- [ ] **Step 7: Teruskan flag dari `getForecastRmDetail`**

`getForecastRmDetail` memfilter `is_others: false` (baris 462) sehingga selalu RM reguler. Pemanggilan `fetchSalesHistory` dan `fetchRmAvgSales` di dalamnya diberi `false` eksplisit:

```ts
            fetchSalesHistory(db, [rm_id], year, month, salesHistoryMonths, false),
```

dan cari pemanggilan `fetchRmAvgSales` di fungsi yang sama, tambahkan argumen `false` di akhir.

- [ ] **Step 8: Verifikasi typecheck + seluruh test read**

```bash
cd apps/api && bun run typecheck && NODE_ENV=test bun test --serial src/test/forecast/rm/rm-forecast.read.shared.test.ts
```

Expected: typecheck PASS, test PASS. Jalur RM reguler tidak berubah perilaku (tetap BOM).

- [ ] **Step 9: Commit**

```bash
git add apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts
git commit -m "feat(forecast): read Others RM usage from rm_issuances instead of BOM"
```

---

### TASK 5: Rumus safety stock Others di mapper

**REQUIRED SKILL:** `backend-service` (+ `backend-type-safety`)

**Files:**
- Modify: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts:59-66,131-149`
- Test: `apps/api/src/test/forecast/rm/rm-forecast.mapper.test.ts`

Dapat berjalan **paralel** dengan Task 6–8 (file berbeda).

- [ ] **Step 1: Tulis test yang gagal**

Di `apps/api/src/test/forecast/rm/rm-forecast.mapper.test.ts`, tambahkan `describe` baru di akhir file:

```ts
describe("buildForecastRmResponse — safety stock Others", () => {
    const othersRm = (safetyPercentage: number | null) => ({
        id: "rm-others-1",
        slug: "box-kemasan",
        barcode: null,
        name: "Box Kemasan",
        is_others: true,
        forecast_param: safetyPercentage === null
            ? null
            : {
                  z_value: null,
                  total_need_horizon: null,
                  safety_percentage: new Prisma.Decimal(safetyPercentage),
              },
    }) as unknown as SelectedRM;

    const emptyHistory = [
        { month: 11, year: 2025, actual_sales: 0 },
        { month: 12, year: 2025, actual_sales: 0 },
        { month: 1, year: 2026, actual_sales: 0 },
    ];

    test("computes SS = avgUsage x safety_percentage / 100", () => {
        const response = buildForecastRmResponse(
            othersRm(25),
            [{ month: 1, year: 2026 }],
            [],
            new Map(),
            emptyHistory,
            0,      // currentStock
            null,   // leadTime
            0,      // moq
            100,    // recipeSafetyStockAvg — untuk Others ini adalah avgUsage dari rm_issuances
        );
        expect(response.effective_safety_stock).toBe(25);
        expect(response.safety_percentage).toBe(25);
    });

    test("yields zero safety stock when safety_percentage is unset — no hidden 25% default", () => {
        const response = buildForecastRmResponse(
            othersRm(null),
            [{ month: 1, year: 2026 }],
            [],
            new Map(),
            emptyHistory,
            0,
            null,
            0,
            100,
        );
        expect(response.effective_safety_stock).toBe(0);
        expect(response.safety_percentage).toBe(0);
    });

    test("flows the Others safety stock into net_stock and recommendation_quantity", () => {
        const response = buildForecastRmResponse(
            othersRm(25),
            [{ month: 1, year: 2026 }],
            [],
            new Map(),
            emptyHistory,
            200,    // currentStock
            null,
            0,
            100,    // avgUsage → SS 25
        );
        expect(response.net_stock).toBe(175);
        expect(response.available_stock).toBe(175);
    });

    test("regression: a regular RM ignores safety_percentage entirely", () => {
        const regularRm = {
            id: "rm-1",
            slug: "kain-katun",
            barcode: null,
            name: "Kain Katun",
            is_others: false,
            forecast_param: {
                z_value: null,
                total_need_horizon: null,
                safety_percentage: new Prisma.Decimal(25),
            },
        } as unknown as SelectedRM;

        const response = buildForecastRmResponse(
            regularRm,
            [{ month: 1, year: 2026 }],
            [],
            new Map(),
            emptyHistory,
            0,
            null,
            0,
            30,     // recipeSafetyStockAvg
            null,   // workOrder
            false,  // fgForecastActive → cabang recipeSafetyStockAvg
        );
        // 30, bukan 30 x 25% = 7.5 — rumus Others tidak berlaku untuk RM reguler.
        expect(response.effective_safety_stock).toBe(30);
        expect(response.safety_percentage).toBe(25);
    });
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/forecast/rm/rm-forecast.mapper.test.ts
```

Expected: FAIL — `expected 25, received 100` pada test pertama (`effective_safety_stock` masih memakai `recipeSafetyStockAvg` mentah), dan `expected 25, received 0` untuk `safety_percentage` (placeholder Task 1).

- [ ] **Step 3: Implementasi cabang rumus**

Di `rm-forecast.mapper.utils.ts`, cari blok `effectiveSafetyStock` (baris 63–66):

```ts
    const effectiveSafetyStock = fgForecastActive
        ? Number(ssByPeriod.get(`${monthsWindow[0]!.month}|${monthsWindow[0]!.year}`)?.safety_stock_quantity ?? 0)
        : recipeSafetyStockAvg;
```

Ganti dengan:

```ts
    const safetyPercentage = Number(rm.forecast_param?.safety_percentage ?? 0);
    // RM Others tidak pernah punya model ter-fit, jadi rumus zValue × MAE × √(LT/30)
    // tidak berlaku. Untuk mereka `recipeSafetyStockAvg` berisi rata-rata pemakaian
    // aktual N bulan dari rm_issuances (bukan BOM) — lihat fetchDirectIssuanceMap.
    const effectiveSafetyStock = rm.is_others
        ? (recipeSafetyStockAvg * safetyPercentage) / 100
        : fgForecastActive
          ? Number(ssByPeriod.get(`${monthsWindow[0]!.month}|${monthsWindow[0]!.year}`)?.safety_stock_quantity ?? 0)
          : recipeSafetyStockAvg;
```

- [ ] **Step 4: Ganti placeholder `safety_percentage` dengan nilai sebenarnya**

Di objek `return` fungsi yang sama, ganti baris placeholder dari Task 1:

```ts
        // Diisi sebenarnya di Task 5 bersama rumus safety stock Others.
        safety_percentage: 0,
```

menjadi:

```ts
        safety_percentage: safetyPercentage,
```

- [ ] **Step 5: Jalankan test, pastikan lulus**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/forecast/rm/rm-forecast.mapper.test.ts
```

Expected: PASS, termasuk semua test lama (RM reguler tidak berubah).

- [ ] **Step 6: Verifikasi typecheck**

```bash
cd apps/api && bun run typecheck
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts apps/api/src/test/forecast/rm/rm-forecast.mapper.test.ts
git commit -m "feat(forecast): compute Others RM safety stock from usage average"
```

---

### TASK 6: Upsert forecast untuk Others tanpa baris

**REQUIRED SKILL:** `backend-service` (+ `backend-type-safety`)

**Files:**
- Modify: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mutation.shared.ts:34-49,51-153,155-248`
- Test: `apps/api/src/test/forecast/rm/rm-forecast.mutation.shared.test.ts`

**Gap yang diperbaiki:** `lockRmForecast` mensyaratkan baris `rm_forecasts` sudah ada dan melempar `NotFoundError` bila belum. Others tidak pernah di-auto-run, jadi barisnya tidak pernah tercipta.

**Catatan makna field:** untuk RM reguler, `body.final_forecast` adalah override langsung kolom `final_forecast` dan **tidak** menyentuh `base_forecast`. Untuk Others, angka yang diketik planner adalah **base** — jadi cabang Others menulis keduanya.

- [ ] **Step 1: Tulis test yang gagal**

Di `apps/api/src/test/forecast/rm/rm-forecast.mutation.shared.test.ts`, tambahkan helper dan `describe` baru di akhir file:

```ts
type CapturedForecastCreate = {
    rm_id: string;
    month: number;
    year: number;
    base_forecast: number;
    final_forecast: number;
    is_actionable: boolean;
    status: string;
};

function fakeOthersDb(options: { existingRow: boolean; captured: CapturedForecastCreate[] }): ForecastRmMutationDb {
    return {
        rawMaterial: {
            findFirst: async () => ({ id: "rm-others-1", is_others: true }),
        } as never,
        rawMaterialForecastParam: { upsert: async () => ({}) } as never,
        $transaction: (async (fn: (tx: unknown) => unknown) =>
            fn({
                $queryRaw: async () =>
                    options.existingRow
                        ? [{ base_forecast: 100, additional_ratio: 0, is_actionable: true, status: "DRAFT" }]
                        : [],
                rMSafetyStock: {
                    findFirst: async () => null,
                    findUnique: async () => null,
                    upsert: async () => ({}),
                    updateMany: async () => ({ count: 1 }),
                },
                rMStock: { aggregate: async () => ({ _sum: { qty: 0 } }) },
                rMForecast: {
                    updateMany: async () => ({ count: 1 }),
                    upsert: async (args: { create: CapturedForecastCreate }) => {
                        options.captured.push(args.create);
                        return {};
                    },
                },
            })) as never,
    };
}

describe("updateManualRmForecast — Others without an existing row", () => {
    test("creates the target row instead of throwing NotFoundError", async () => {
        const captured: CapturedForecastCreate[] = [];
        const result = await updateManualRmForecast(
            fakeOthersDb({ existingRow: false, captured }),
            { rm_slug: "box-kemasan", month: 3, year: 2026, final_forecast: 250 },
            "actor@test.local",
        );
        expect(result.message).toContain("berhasil");
        const target = captured.find((row) => row.month === 3 && row.year === 2026);
        expect(target).toBeDefined();
        expect(target?.base_forecast).toBe(250);
        expect(target?.is_actionable).toBe(true);
        expect(target?.status).toBe("ADJUSTED");
    });

    test("writes base_forecast from the planner input, not just final_forecast", async () => {
        const captured: CapturedForecastCreate[] = [];
        await updateManualRmForecast(
            fakeOthersDb({ existingRow: false, captured }),
            { rm_slug: "box-kemasan", month: 3, year: 2026, final_forecast: 250 },
            "actor@test.local",
        );
        const target = captured.find((row) => row.month === 3 && row.year === 2026);
        expect(target?.base_forecast).toBe(250);
        expect(target?.final_forecast).toBe(250);
    });

    test("creates a zero-base row when only additional_ratio is sent", async () => {
        const captured: CapturedForecastCreate[] = [];
        await updateManualRmForecast(
            fakeOthersDb({ existingRow: false, captured }),
            { rm_slug: "box-kemasan", month: 3, year: 2026, additional_ratio: 10 },
            "actor@test.local",
        );
        const target = captured.find((row) => row.month === 3 && row.year === 2026);
        expect(target?.base_forecast).toBe(0);
    });
});

describe("updateManualRmForecast — regular RM regression", () => {
    test("still throws NotFoundError when a regular RM has no row", async () => {
        const db = {
            rawMaterial: { findFirst: async () => ({ id: "rm-1", is_others: false }) } as never,
            rawMaterialForecastParam: { upsert: async () => ({}) } as never,
            $transaction: (async (fn: (tx: unknown) => unknown) =>
                fn({
                    $queryRaw: async () => [],
                    rMSafetyStock: { findFirst: async () => null, updateMany: async () => ({ count: 0 }) },
                    rMStock: { aggregate: async () => ({ _sum: { qty: 0 } }) },
                    rMForecast: { updateMany: async () => ({ count: 0 }) },
                })) as never,
        } satisfies ForecastRmMutationDb;

        await expect(
            updateManualRmForecast(db, { rm_slug: "kain-katun", month: 3, year: 2026, final_forecast: 250 }, "actor@test.local"),
        ).rejects.toBeInstanceOf(NotFoundError);
    });
});
```

Tambahkan `NotFoundError` ke import `../../../lib/errors.js` di bagian atas file test.

- [ ] **Step 2: Jalankan test, pastikan gagal**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/forecast/rm/rm-forecast.mutation.shared.test.ts
```

Expected: FAIL — `NotFoundError: Forecast RM untuk periode ini belum di-run` pada test Others.

- [ ] **Step 3: Ambil `is_others` saat lookup RM**

Di `rm-forecast.mutation.shared.ts`, di **dua** fungsi (`updateManualRmForecast` baris 56–59 dan `updateSafetyRatioRm` baris 160–163), ubah `select`:

```ts
    const rm = await db.rawMaterial.findFirst({
        where: { slug: body.rm_slug, deleted_at: null },
        select: { id: true, is_others: true },
    });
```

Lalu setelah `const rm_id = rm.id;` di masing-masing fungsi, tambahkan:

```ts
    const isOthers = rm.is_others;
```

- [ ] **Step 4: Tambah helper penulis baris Others**

Tambahkan tepat setelah fungsi `lockRmForecast` (setelah baris 49):

```ts
type OthersForecastRowInput = {
    rm_id: string;
    month: number;
    year: number;
    base: number;
    final: number;
    additionalRatio: number;
    isActionable: boolean;
    needProduce: number;
    status: "DRAFT" | "ADJUSTED";
    trend: ForecastTrend;
    actorEmail: string;
};

// RM Others tidak pernah punya baris hasil run, jadi setiap edit planner harus
// bisa membuat barisnya sendiri. Field yang bermakna hanya untuk engine statistik
// (system_ratio, absolute_error, mape) sengaja nol/null: tidak ada model ter-fit.
const upsertOthersForecastRow = async (
    tx: Prisma.TransactionClient,
    input: OthersForecastRowInput,
): Promise<void> => {
    const forecastFor = monthDate(input.year, input.month);
    await tx.rMForecast.upsert({
        where: {
            rm_id_month_year: {
                rm_id: input.rm_id,
                month: input.month,
                year: input.year,
            },
        },
        create: {
            rm_id: input.rm_id,
            month: input.month,
            year: input.year,
            base_forecast: input.base,
            final_forecast: input.final,
            additional_ratio: input.additionalRatio,
            trend: input.trend,
            status: input.status,
            system_ratio: 0,
            absolute_error: null,
            mape: null,
            is_actionable: input.isActionable,
            need_produce: input.needProduce,
            forecast_for: forecastFor,
            generated_in: forecastFor,
            updated_by: input.actorEmail,
        },
        update: {
            base_forecast: input.base,
            final_forecast: input.final,
            additional_ratio: input.additionalRatio,
            trend: input.trend,
            status: input.status,
            is_actionable: input.isActionable,
            need_produce: input.needProduce,
            adjusted_at: new Date(),
            updated_by: input.actorEmail,
        },
    });
};
```

Tambahkan `ForecastTrend` ke import dari `../../internal/forecast.formula.utils.js`:

```ts
import {
    calculateNeedProduce,
    getTrend,
    resolveFinalForecast,
    type ForecastTrend,
} from "../../internal/forecast.formula.utils.js";
```

- [ ] **Step 5: Cabang Others di `updateManualRmForecast`**

Ganti blok di dalam `db.$transaction` (baris 75–141) — bagian dari `const existing = ...` sampai sebelum `await tx.rMSafetyStock.updateMany(...)` — menjadi:

```ts
            const existing = await lockRmForecast(tx, rm_id, month, year);
            // RM reguler wajib punya baris hasil run. Others tidak pernah di-run,
            // jadi baris yang belum ada bukan error — ia dibuat di sini.
            if (!existing && !isOthers)
                throw new NotFoundError("Forecast RM untuk periode ini belum di-run");
            if (existing?.status === "FINALIZED") {
                throw new ConflictError(
                    `Periode ${month}/${year} sudah di-finalize, reopen dulu`,
                );
            }
            const ss = await tx.rMSafetyStock.findFirst({
                where: { rm_id, month, year },
            });
            const ssRatio = ss ? Number(ss.safety_stock_ratio) : 0;
            const addSsRatio = ss ? Number(ss.additional_ratio) : 0;
            const stockAgg = await tx.rMStock.aggregate({
                where: { rm_id, period_month: monthDate(year, month) },
                _sum: { qty: true },
            });
            const currentStock = Number(stockAgg._sum.qty ?? 0);

            if (isOthers) {
                // Untuk Others, angka yang diketik planner adalah BASE, bukan override
                // final_forecast — beda makna dari jalur RM reguler di bawah.
                const resolvedBase =
                    final_forecast ?? Number(existing?.base_forecast ?? 0);
                const resolvedRatio =
                    additional_ratio ?? Number(existing?.additional_ratio ?? 0);
                const resolvedFinal = resolveFinalForecast(
                    true,
                    resolvedBase,
                    ssRatio,
                    addSsRatio,
                    resolvedRatio,
                );
                const needProduce = calculateNeedProduce(true, resolvedFinal, currentStock);
                await upsertOthersForecastRow(tx, {
                    rm_id,
                    month,
                    year,
                    base: resolvedBase,
                    final: resolvedFinal,
                    additionalRatio: resolvedRatio,
                    isActionable: true,
                    needProduce,
                    status: "ADJUSTED",
                    trend: getTrend(resolvedFinal, resolvedBase),
                    actorEmail,
                });
                await tx.rMSafetyStock.updateMany({
                    where: { rm_id, month, year },
                    data: { need_produce: needProduce },
                });
                return;
            }

            const resolvedBase = Number(existing!.base_forecast);
            const resolvedRatio =
                additional_ratio ?? Number(existing!.additional_ratio ?? 0);
            const resolvedFinal =
                final_forecast !== undefined
                    ? final_forecast
                    : resolveFinalForecast(
                          existing!.is_actionable,
                          resolvedBase,
                          ssRatio,
                          addSsRatio,
                          resolvedRatio,
                      );
            const needProduce = calculateNeedProduce(
                existing!.is_actionable,
                resolvedFinal,
                currentStock,
            );
            const adjustedAt = new Date();
            const updateData: Prisma.RMForecastUpdateManyMutationInput =
                final_forecast !== undefined
                    ? {
                          final_forecast: resolvedFinal,
                          status: "ADJUSTED",
                          need_produce: needProduce,
                          adjusted_at: adjustedAt,
                          updated_by: actorEmail,
                      }
                    : {
                          final_forecast: resolvedFinal,
                          additional_ratio: resolvedRatio,
                          status: "ADJUSTED",
                          need_produce: needProduce,
                          trend: getTrend(resolvedFinal, resolvedBase),
                          adjusted_at: adjustedAt,
                          updated_by: actorEmail,
                      };
            const result = await tx.rMForecast.updateMany({
                where: { rm_id, month, year, status: { not: "FINALIZED" } },
                data: updateData,
            });
            if (result.count === 0)
                throw new ConflictError(
                    `Periode ${month}/${year} sudah di-finalize, reopen dulu`,
                );
            await tx.rMSafetyStock.updateMany({
                where: { rm_id, month, year },
                data: { need_produce: needProduce },
            });
```

- [ ] **Step 6: Cabang Others di `updateSafetyRatioRm`**

Di `updateSafetyRatioRm`, ganti dua baris guard (baris 172–179):

```ts
            const existing = await lockRmForecast(tx, rm_id, month, year);
            if (!existing)
                throw new NotFoundError("Forecast RM untuk periode ini belum di-run");
            if (existing.status === "FINALIZED") {
```

menjadi:

```ts
            const existing = await lockRmForecast(tx, rm_id, month, year);
            if (!existing && !isOthers)
                throw new NotFoundError("Forecast RM untuk periode ini belum di-run");
            if (existing?.status === "FINALIZED") {
```

Lalu ganti dua baris berikutnya yang membaca `existing`:

```ts
            const resolvedBase = Number(existing.base_forecast);
```
→
```ts
            const resolvedBase = Number(existing?.base_forecast ?? 0);
```

dan:

```ts
            const manualRatio = Number(existing.additional_ratio ?? 0);
            const resolvedFinal = resolveFinalForecast(
                existing.is_actionable,
                resolvedBase,
                ssRatio,
                add_ss_ratio,
                manualRatio,
            );
```
→
```ts
            const manualRatio = Number(existing?.additional_ratio ?? 0);
            // Baris Others yang baru dibuat lewat jalur ini selalu actionable (K6).
            const isActionable = existing?.is_actionable ?? true;
            const resolvedFinal = resolveFinalForecast(
                isActionable,
                resolvedBase,
                ssRatio,
                add_ss_ratio,
                manualRatio,
            );
```

dan `calculateNeedProduce(existing.is_actionable, ...)` → `calculateNeedProduce(isActionable, ...)`.

Terakhir, ganti blok `updateMany` di akhir (baris 223–236) menjadi:

```ts
            if (isOthers && !existing) {
                await upsertOthersForecastRow(tx, {
                    rm_id,
                    month,
                    year,
                    base: resolvedBase,
                    final: resolvedFinal,
                    additionalRatio: manualRatio,
                    isActionable: true,
                    needProduce,
                    status: "ADJUSTED",
                    trend: getTrend(resolvedFinal, resolvedBase),
                    actorEmail,
                });
            } else {
                const result = await tx.rMForecast.updateMany({
                    where: { rm_id, month, year, status: { not: "FINALIZED" } },
                    data: {
                        final_forecast: resolvedFinal,
                        need_produce: needProduce,
                        status: "ADJUSTED",
                        adjusted_at: new Date(),
                        updated_by: actorEmail,
                    },
                });
                if (result.count === 0)
                    throw new ConflictError(
                        `Periode ${month}/${year} sudah di-finalize, reopen dulu`,
                    );
            }
```

- [ ] **Step 7: Jalankan test, pastikan lulus**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/forecast/rm/rm-forecast.mutation.shared.test.ts
```

Expected: PASS, termasuk dua test lama (`FINALIZED lock` dan `DRAFT`).

- [ ] **Step 8: Verifikasi typecheck**

```bash
cd apps/api && bun run typecheck
```

Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mutation.shared.ts apps/api/src/test/forecast/rm/rm-forecast.mutation.shared.test.ts
git commit -m "feat(forecast): allow manual forecast on Others RM without a run row"
```

---

### TASK 7: Propagasi base 12 bulan ke depan

**REQUIRED SKILL:** `backend-service` (+ `backend-type-safety`)

**Files:**
- Modify: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mutation.shared.ts`
- Test: `apps/api/src/test/forecast/rm/rm-forecast.mutation.shared.test.ts`

Aktif **hanya** saat `is_others === true` **dan** `final_forecast` dikirim. Baris `ADJUSTED` dan `FINALIZED` tidak tertimpa.

- [ ] **Step 1: Tulis test yang gagal**

Tambahkan `describe` baru di akhir `rm-forecast.mutation.shared.test.ts`:

```ts
describe("updateManualRmForecast — Others 12-month propagation", () => {
    function fakePropagationDb(existingRows: Array<{ month: number; year: number; status: string }>, captured: CapturedForecastCreate[]): ForecastRmMutationDb {
        return {
            rawMaterial: { findFirst: async () => ({ id: "rm-others-1", is_others: true }) } as never,
            rawMaterialForecastParam: { upsert: async () => ({}) } as never,
            $transaction: (async (fn: (tx: unknown) => unknown) =>
                fn({
                    $queryRaw: async () => [],
                    rMSafetyStock: {
                        findFirst: async () => null,
                        findUnique: async () => null,
                        upsert: async () => ({}),
                        updateMany: async () => ({ count: 1 }),
                    },
                    rMStock: { aggregate: async () => ({ _sum: { qty: 0 } }) },
                    rMForecast: {
                        updateMany: async () => ({ count: 1 }),
                        findMany: async () => existingRows,
                        upsert: async (args: { create: CapturedForecastCreate }) => {
                            captured.push(args.create);
                            return {};
                        },
                    },
                })) as never,
        };
    }

    test("writes 12 rows: target ADJUSTED/actionable, the rest DRAFT/non-actionable", async () => {
        const captured: CapturedForecastCreate[] = [];
        await updateManualRmForecast(
            fakePropagationDb([], captured),
            { rm_slug: "box-kemasan", month: 3, year: 2026, final_forecast: 250 },
            "actor@test.local",
        );
        expect(captured).toHaveLength(12);

        const target = captured.find((row) => row.month === 3 && row.year === 2026);
        expect(target?.status).toBe("ADJUSTED");
        expect(target?.is_actionable).toBe(true);

        const propagated = captured.filter((row) => !(row.month === 3 && row.year === 2026));
        expect(propagated).toHaveLength(11);
        for (const row of propagated) {
            expect(row.status).toBe("DRAFT");
            expect(row.is_actionable).toBe(false);
            expect(row.base_forecast).toBe(250);
        }
    });

    test("rolls the window across the year boundary", async () => {
        const captured: CapturedForecastCreate[] = [];
        await updateManualRmForecast(
            fakePropagationDb([], captured),
            { rm_slug: "box-kemasan", month: 12, year: 2026, final_forecast: 100 },
            "actor@test.local",
        );
        expect(captured.some((row) => row.month === 1 && row.year === 2027)).toBe(true);
        expect(captured.some((row) => row.month === 11 && row.year === 2027)).toBe(true);
    });

    test("skips months already ADJUSTED or FINALIZED", async () => {
        const captured: CapturedForecastCreate[] = [];
        await updateManualRmForecast(
            fakePropagationDb(
                [
                    { month: 5, year: 2026, status: "ADJUSTED" },
                    { month: 6, year: 2026, status: "FINALIZED" },
                ],
                captured,
            ),
            { rm_slug: "box-kemasan", month: 3, year: 2026, final_forecast: 250 },
            "actor@test.local",
        );
        expect(captured.some((row) => row.month === 5 && row.year === 2026)).toBe(false);
        expect(captured.some((row) => row.month === 6 && row.year === 2026)).toBe(false);
        expect(captured).toHaveLength(10);
    });

    test("does not propagate when only additional_ratio is sent", async () => {
        const captured: CapturedForecastCreate[] = [];
        await updateManualRmForecast(
            fakePropagationDb([], captured),
            { rm_slug: "box-kemasan", month: 3, year: 2026, additional_ratio: 10 },
            "actor@test.local",
        );
        expect(captured).toHaveLength(1);
        expect(captured[0]?.month).toBe(3);
    });
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/forecast/rm/rm-forecast.mutation.shared.test.ts
```

Expected: FAIL — `expected length 12, received 1` (propagasi belum ada).

- [ ] **Step 3: Implementasi fungsi propagasi**

Di `rm-forecast.mutation.shared.ts`, tambahkan setelah `upsertOthersForecastRow`:

```ts
const OTHERS_PROPAGATION_MONTHS = 12;

// Menulis base yang sama ke 11 bulan berikutnya. Bulan yang sudah pernah diedit
// planner (ADJUSTED) atau sudah dikunci (FINALIZED) TIDAK tertimpa — hanya bulan
// kosong dan DRAFT yang ikut. Baris propagasi non-actionable: need_produce 0.
const propagateOthersBaseForward = async (
    tx: Prisma.TransactionClient,
    rm_id: string,
    anchorMonth: number,
    anchorYear: number,
    base: number,
    actorEmail: string,
): Promise<void> => {
    const periods = Array.from({ length: OTHERS_PROPAGATION_MONTHS - 1 }, (_, i) =>
        shiftMonth(anchorYear, anchorMonth, i + 1),
    );
    const existing = await tx.rMForecast.findMany({
        where: {
            rm_id,
            OR: periods.map((p) => ({ month: p.month, year: p.year })),
        },
        select: { month: true, year: true, status: true },
    });
    const blocked = new Set(
        existing
            .filter((row) => row.status !== "DRAFT")
            .map((row) => `${row.year}|${row.month}`),
    );
    for (const period of periods) {
        if (blocked.has(`${period.year}|${period.month}`)) continue;
        await upsertOthersForecastRow(tx, {
            rm_id,
            month: period.month,
            year: period.year,
            base,
            // Ratio hanya berlaku di bulan target, jadi final == base di sini.
            final: base,
            additionalRatio: 0,
            isActionable: false,
            needProduce: 0,
            status: "DRAFT",
            trend: "STABLE",
            actorEmail,
        });
    }
};
```

Tambahkan `shiftMonth` ke import dari `../../internal/forecast.period.utils.js`:

```ts
import { monthDate, shiftMonth } from "../../internal/forecast.period.utils.js";
```

- [ ] **Step 4: Panggil propagasi dari cabang Others**

Di `updateManualRmForecast`, di dalam blok `if (isOthers) { ... }`, tambahkan tepat sebelum `await tx.rMSafetyStock.updateMany(...)`:

```ts
                if (final_forecast !== undefined) {
                    await propagateOthersBaseForward(
                        tx,
                        rm_id,
                        month,
                        year,
                        resolvedBase,
                        actorEmail,
                    );
                }
```

Loop 11× `upsert` dipilih ketimbang satu `INSERT … ON CONFLICT` raw SQL karena batasnya konstan (11, bukan fungsi dari jumlah data) sehingga bukan N+1, dan jauh lebih mudah dibaca serta di-review.

- [ ] **Step 5: Jalankan test, pastikan lulus**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/forecast/rm/rm-forecast.mutation.shared.test.ts
```

Expected: PASS, semua test termasuk Task 6 dan yang lama.

- [ ] **Step 6: Verifikasi typecheck**

```bash
cd apps/api && bun run typecheck
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mutation.shared.ts apps/api/src/test/forecast/rm/rm-forecast.mutation.shared.test.ts
git commit -m "feat(forecast): propagate Others RM base forecast 12 months forward"
```

---

### TASK 8: Endpoint `PATCH /forecast/rm/safety-percentage`

**REQUIRED SKILL:** `backend-controller-routes` + `rbac-permissions` (+ `backend-service`)

**Files:**
- Modify: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mutation.shared.ts`
- Modify: `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts:143-147`
- Modify: `apps/api/src/modules/application/forecast/rm/rm-forecast.controller.ts:112-124`
- Modify: `apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts:135-145`
- Test: `apps/api/src/test/forecast/rm/rm-forecast.mutation.shared.test.ts`

Meniru persis pola `PATCH /forecast/rm/total-need-horizon` yang sudah ada — sama-sama menulis satu field per-RM ke `raw_material_forecast_params` tanpa periode.

- [ ] **Step 1: Tulis test yang gagal**

Tambahkan di akhir `rm-forecast.mutation.shared.test.ts`:

```ts
describe("upsertSafetyPercentageRm", () => {
    test("upserts the RM forecast param row", async () => {
        let captured: { where: unknown; create: unknown; update: unknown } | null = null;
        const db = {
            rawMaterial: { findFirst: async () => ({ id: "rm-others-1" }) } as never,
            rawMaterialForecastParam: {
                upsert: async (args: { where: unknown; create: unknown; update: unknown }) => {
                    captured = args;
                    return {};
                },
            } as never,
            $transaction: (async () => undefined) as never,
        } satisfies ForecastRmMutationDb;

        const result = await upsertSafetyPercentageRm(
            db,
            { rm_slug: "box-kemasan", safety_percentage: 25 },
            "actor@test.local",
        );

        expect(result.message).toContain("berhasil");
        expect(captured).not.toBeNull();
        expect(captured!.where).toEqual({ rm_id: "rm-others-1" });
        expect(captured!.create).toEqual({ rm_id: "rm-others-1", safety_percentage: 25 });
        expect(captured!.update).toEqual({ safety_percentage: 25 });
    });

    test("throws NotFoundError when the RM does not exist", async () => {
        const db = {
            rawMaterial: { findFirst: async () => null } as never,
            rawMaterialForecastParam: { upsert: async () => ({}) } as never,
            $transaction: (async () => undefined) as never,
        } satisfies ForecastRmMutationDb;

        await expect(
            upsertSafetyPercentageRm(db, { rm_slug: "tidak-ada", safety_percentage: 25 }, "actor@test.local"),
        ).rejects.toBeInstanceOf(NotFoundError);
    });
});
```

Tambahkan `upsertSafetyPercentageRm` ke import dari `rm-forecast.mutation.shared.js`.

- [ ] **Step 2: Jalankan test, pastikan gagal**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/forecast/rm/rm-forecast.mutation.shared.test.ts
```

Expected: FAIL — `upsertSafetyPercentageRm is not a function`.

- [ ] **Step 3: Implementasi mutation**

Di `rm-forecast.mutation.shared.ts`, tambahkan di akhir file (setelah `upsertTotalNeedHorizonRm`):

```ts
export type SafetyPercentageRmRequest = Required<
    Pick<RequestForecastRmDTO, "rm_slug" | "safety_percentage">
>;

// Persentase safety stock per-RM. Dipakai rumus safety stock RM Others:
// SS = (Σ pemakaian aktual N bulan / N) × safety_percentage / 100.
// Endpoint ini sengaja TIDAK memeriksa is_others — kolomnya generik, sama seperti
// total_need_horizon. Yang membatasi pemakaiannya adalah buildForecastRmResponse,
// yang hanya membacanya di cabang rm.is_others.
export const upsertSafetyPercentageRm = async (
    db: ForecastRmMutationDb,
    body: SafetyPercentageRmRequest,
    actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> => {
    const rm = await db.rawMaterial.findFirst({
        where: { slug: body.rm_slug, deleted_at: null },
        select: { id: true },
    });
    if (!rm) throw new NotFoundError("RM tidak ditemukan / sudah dihapus");
    const safetyPercentage = Number(body.safety_percentage);
    await db.rawMaterialForecastParam.upsert({
        where: { rm_id: rm.id },
        create: { rm_id: rm.id, safety_percentage: safetyPercentage },
        update: { safety_percentage: safetyPercentage },
    });
    return { message: "% Safety berhasil disimpan." };
};
```

`actorEmail` tidak dipakai di body karena `raw_material_forecast_params` tidak punya kolom `updated_by` — persis seperti `upsertTotalNeedHorizonRm`. Jejak audit ditulis `logActivity` di controller.

- [ ] **Step 4: Jalankan test, pastikan lulus**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/forecast/rm/rm-forecast.mutation.shared.test.ts
```

Expected: PASS.

- [ ] **Step 5: Tambah fungsi service**

Di `rm-forecast.service.ts`, tambahkan `upsertSafetyPercentageRm` ke import dari `./internal/rm-forecast.mutation.shared.js`, lalu tambahkan fungsi setelah `upsertTotalNeedHorizon` (baris 147):

```ts
export const upsertSafetyPercentage = async (
    body: Required<Pick<RequestForecastRmDTO, "rm_slug" | "safety_percentage">>,
    actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> =>
    upsertSafetyPercentageRm(prisma, body, actorEmail);
```

- [ ] **Step 6: Tambah handler controller**

Di `rm-forecast.controller.ts`, tambahkan setelah `totalNeedHorizonHandler` (baris 124):

```ts
export const safetyPercentageHandler = async (c: Context) => {
    const body = getValidated<
        Required<Pick<RequestForecastRmDTO, "rm_slug" | "safety_percentage">>
    >(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await rmForecastService.upsertSafetyPercentage(body, actorEmail);
    await logActivity(
        c,
        "UPDATE",
        `Forecast RM % Safety: RM ${body.rm_slug} -> ${body.safety_percentage}%`,
    );
    return sendSuccess(c, result, 200);
};
```

- [ ] **Step 7: Daftarkan route**

Di `rm-forecast.route.ts`, tambahkan `safetyPercentageHandler` ke import dari `./rm-forecast.controller.js`, lalu tambahkan route tepat setelah blok `/total-need-horizon` (setelah baris 145) — **sebelum** route parameterized `/:rm_slug`:

```ts
rmForecastRoute.patch(
    "/safety-percentage",
    requirePerm("forecast:rm:adjust"),
    validate(
        "json",
        RequestForecastRmSchema
            .pick({ rm_slug: true, safety_percentage: true })
            .required({ rm_slug: true, safety_percentage: true }),
    ),
    safetyPercentageHandler,
);
```

- [ ] **Step 8: Verifikasi typecheck + gate BE**

```bash
cd apps/api && bun run gate
```

Expected: PASS — check:conventions 0 error (R002 `logActivity`, R004 `sendSuccess`, R006 default export), check:arch PASS, typecheck PASS.

- [ ] **Step 9: Commit**

```bash
git add apps/api/src/modules/application/forecast/rm/
git commit -m "feat(forecast): add PATCH /forecast/rm/safety-percentage endpoint"
```

---

### TASK 9: Test integrasi route BE

**REQUIRED SKILL:** `backend-testing` + `rbac-permissions`

**Files:**
- Test: `apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts`

- [ ] **Step 1: Tambah endpoint baru ke matriks auth**

Di `rm-forecast.routes.test.ts`, di dalam array `endpointAuthCases`, tambahkan setelah baris `total need horizon`:

```ts
    { name: "safety percentage", path: "/api/app/forecast/rm/safety-percentage", method: "PATCH" as const, body: { rm_slug: "kain-katun-route", safety_percentage: 25 }, deniedToken: () => readToken },
```

Matriks ini sudah menghasilkan test 401 (tanpa token) dan 403 (`deniedToken`, semuanya `is_system: false` — lihat `beforeAll`).

- [ ] **Step 2: Jalankan test, pastikan lulus**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/forecast/rm/rm-forecast.routes.test.ts
```

Expected: PASS — endpoint baru menghasilkan 401 tanpa token dan 403 dengan token `read`.

- [ ] **Step 3: Tulis test alur Others end-to-end**

Tambahkan `describe` baru di akhir file:

```ts
describe("Forecast Others RM — end-to-end", () => {
    async function seedOthersRm(suffix: string) {
        const rm = await prisma.rawMaterial.create({
            data: {
                barcode: `${RM_PREFIX}OTH-${suffix}`,
                slug: `box-kemasan-${suffix}`,
                name: `Box Kemasan ${suffix}`,
                is_others: true,
                updated_by: ROUTE_ACTOR_EMAIL,
            },
        });
        const channel = await prisma.issuanceChannel.create({
            data: { code: `${CH_PREFIX}OTH${suffix}`, name: `OTH ${suffix}`, created_by: ROUTE_ACTOR_EMAIL },
        });
        // 4 bulan pemakaian @100 sebelum anchor Maret 2026 → rata-rata 100.
        for (const period of [
            { year: 2025, month: 11 },
            { year: 2025, month: 12 },
            { year: 2026, month: 1 },
            { year: 2026, month: 2 },
        ]) {
            await prisma.rMIssuance.create({
                data: { rm_id: rm.id, channel_id: channel.id, year: period.year, month: period.month, qty: 100, created_by: ROUTE_ACTOR_EMAIL },
            });
        }
        return rm;
    }

    test("Others RM is excluded from the regular list and returned by is_others=true", async () => {
        const rm = await seedOthersRm("L1");

        const regular = await app.request("/api/app/forecast/rm?start_month=3&start_year=2026", { headers: auth(superToken) });
        expect(regular.status).toBe(200);
        const regularBody = (await regular.json()) as { data: { items: ResponseForecastRmDTO[] } };
        expect(regularBody.data.items.some((item) => item.rm_slug === rm.slug)).toBe(false);

        const others = await app.request("/api/app/forecast/rm?is_others=true&start_month=3&start_year=2026", { headers: auth(superToken) });
        expect(others.status).toBe(200);
        const othersBody = (await others.json()) as { data: { items: ResponseForecastRmDTO[] } };
        expect(othersBody.data.items.some((item) => item.rm_slug === rm.slug)).toBe(true);
    });

    test("manual update on an Others RM with no run row returns 200 and creates 12 rows", async () => {
        const rm = await seedOthersRm("L2");

        const res = await app.request("/api/app/forecast/rm/manual-update", {
            method: "PATCH",
            headers: json(superToken),
            body: JSON.stringify({ rm_slug: rm.slug, month: 3, year: 2026, final_forecast: 250 }),
        });
        expect(res.status).toBe(200);

        const rows = await prisma.rMForecast.findMany({ where: { rm_id: rm.id } });
        expect(rows).toHaveLength(12);
        const anchor = rows.find((row) => row.month === 3 && row.year === 2026);
        expect(anchor?.status).toBe("ADJUSTED");
        expect(anchor?.is_actionable).toBe(true);
        expect(Number(anchor?.base_forecast)).toBe(250);
    });

    test("the XOR constraint still applies to Others RM", async () => {
        const rm = await seedOthersRm("L3");

        const both = await app.request("/api/app/forecast/rm/manual-update", {
            method: "PATCH",
            headers: json(superToken),
            body: JSON.stringify({ rm_slug: rm.slug, month: 3, year: 2026, final_forecast: 250, additional_ratio: 10 }),
        });
        expect(both.status).toBe(400);

        const neither = await app.request("/api/app/forecast/rm/manual-update", {
            method: "PATCH",
            headers: json(superToken),
            body: JSON.stringify({ rm_slug: rm.slug, month: 3, year: 2026 }),
        });
        expect(neither.status).toBe(400);
    });

    test("saving % Safety changes the Others RM effective safety stock", async () => {
        const rm = await seedOthersRm("L4");

        const before = await app.request(`/api/app/forecast/rm?is_others=true&search=${rm.name}&start_month=3&start_year=2026`, { headers: auth(superToken) });
        const beforeBody = (await before.json()) as { data: { items: ResponseForecastRmDTO[] } };
        const beforeRow = beforeBody.data.items.find((item) => item.rm_slug === rm.slug);
        expect(beforeRow?.effective_safety_stock).toBe(0);
        expect(beforeRow?.safety_percentage).toBe(0);

        const saved = await app.request("/api/app/forecast/rm/safety-percentage", {
            method: "PATCH",
            headers: json(superToken),
            body: JSON.stringify({ rm_slug: rm.slug, safety_percentage: 25 }),
        });
        expect(saved.status).toBe(200);

        const after = await app.request(`/api/app/forecast/rm?is_others=true&search=${rm.name}&start_month=3&start_year=2026`, { headers: auth(superToken) });
        const afterBody = (await after.json()) as { data: { items: ResponseForecastRmDTO[] } };
        const afterRow = afterBody.data.items.find((item) => item.rm_slug === rm.slug);
        expect(afterRow?.safety_percentage).toBe(25);
        // avgUsage 100 (4 bulan @100, safety_window_months default 4) x 25% = 25.
        expect(afterRow?.effective_safety_stock).toBe(25);
    });

    test("Others RM usage history comes from rm_issuances even without a BOM recipe", async () => {
        const rm = await seedOthersRm("L5");

        const res = await app.request(`/api/app/forecast/rm?is_others=true&search=${rm.name}&start_month=3&start_year=2026`, { headers: auth(superToken) });
        const body = (await res.json()) as { data: { items: ResponseForecastRmDTO[] } };
        const row = body.data.items.find((item) => item.rm_slug === rm.slug);
        expect(row?.sales_history.some((entry) => entry.actual_sales > 0)).toBe(true);
    });

    test("rejects a % Safety outside the 0..999.99 range", async () => {
        const rm = await seedOthersRm("L6");

        const res = await app.request("/api/app/forecast/rm/safety-percentage", {
            method: "PATCH",
            headers: json(superToken),
            body: JSON.stringify({ rm_slug: rm.slug, safety_percentage: 1500 }),
        });
        expect(res.status).toBe(400);
    });
});
```

`cleanupRouteFixtures` sudah menghapus `rawMaterialForecastParam`, `rMIssuance`, `rMForecast`, `issuanceChannel`, dan `rawMaterial` dengan prefix yang dipakai di sini — tidak ada penambahan cleanup.

- [ ] **Step 4: Jalankan test, pastikan lulus**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/forecast/rm/rm-forecast.routes.test.ts
```

Expected: PASS, semua test termasuk yang lama.

- [ ] **Step 5: Jalankan seluruh suite forecast BE**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/forecast/
```

Expected: PASS. Terutama `rm-forecast.run.shared.test.ts` dan `rm-forecast.run.service.test.ts` harus tetap hijau — perubahan Others tidak boleh menyentuh perilaku run engine.

- [ ] **Step 6: Gate BE penuh**

```bash
cd apps/api && bun run gate
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts
git commit -m "test(forecast): cover Others RM list, manual update and % Safety routes"
```

---

# FE Track (Task 10–15)

**Mulai bersamaan dengan Task 2** — hanya butuh Task 1 (kontrak) sudah commit.

### TASK 10: Service `% Safety` + `others.queries.ts`

**REQUIRED SKILL:** `frontend-service` + `frontend-query-hooks` (+ `frontend-type-safety`)

**Files:**
- Modify: `apps/web/src/features/forecast/rm/rm.service.ts`
- Create: `apps/web/src/features/forecast/others/others.queries.ts`
- Test: `apps/web/src/test/forecast/others/others.queries.test.ts`

- [ ] **Step 1: Tambah fungsi service `% Safety`**

Di `apps/web/src/features/forecast/rm/rm.service.ts`, tambahkan setelah `upsertTotalNeedHorizon`:

```ts
export const upsertSafetyPercentage = (
    body: Required<Pick<RequestForecastRmDTO, "rm_slug" | "safety_percentage">>,
): Promise<ResponseForecastRmMutationDTO> =>
    apiFetch<ResponseForecastRmMutationDTO>(`${BASE}/safety-percentage`, { method: "PATCH", json: body }).then((response) => ResponseForecastRmMutationSchema.parse(response));
```

- [ ] **Step 2: Teruskan `is_others` di `toParams`**

Di fungsi `toParams` pada file yang sama, tambahkan setelah `year: parsed.year,`:

```ts
        is_others: parsed.is_others,
```

Tanpa ini, filter Others tidak pernah sampai ke backend.

- [ ] **Step 3: Tulis test yang gagal**

Buat `apps/web/src/test/forecast/others/others.queries.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";

vi.mock("@/features/forecast/rm/rm.service", () => ({
    list: vi.fn(),
}));

import * as forecastRmService from "@/features/forecast/rm/rm.service";
import {
    forecastOthersQueries,
    forecastOthersKeys,
    normalizeForecastOthersQuery,
} from "@/features/forecast/others/others.queries";

const listMock = vi.mocked(forecastRmService.list);

describe("normalizeForecastOthersQuery", () => {
    it("always forces is_others to true", () => {
        expect(normalizeForecastOthersQuery({}).is_others).toBe(true);
        expect(normalizeForecastOthersQuery({ is_others: false }).is_others).toBe(true);
    });

    it("applies the same defaults as the RM page", () => {
        const now = new Date(2026, 2, 15);
        const result = normalizeForecastOthersQuery({}, now);
        expect(result.page).toBe(1);
        expect(result.take).toBe(25);
        expect(result.sortBy).toBe("code");
        expect(result.sortOrder).toBe("asc");
        expect(result.horizon).toBe(4);
        expect(result.start_month).toBe(3);
        expect(result.start_year).toBe(2026);
    });

    it("keeps values the user already chose", () => {
        const result = normalizeForecastOthersQuery({ page: 3, take: 50, horizon: 6 });
        expect(result.page).toBe(3);
        expect(result.take).toBe(50);
        expect(result.horizon).toBe(6);
    });
});

describe("forecastOthersKeys", () => {
    it("uses a namespace separate from forecast-rm so the two pages do not share cache", () => {
        const params = { is_others: true, page: 1 };
        expect(forecastOthersKeys.list(params)).toEqual(["forecast-others", "list", params]);
    });
});

describe("forecastOthersQueries", () => {
    it("delegates list to the shared RM service", async () => {
        const params = { is_others: true, page: 1, take: 25 };
        listMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: params } as never);

        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await queryClient.fetchQuery(forecastOthersQueries.list(params));
        expect(listMock).toHaveBeenCalledWith(params);
    });
});
```

- [ ] **Step 4: Jalankan test, pastikan gagal**

```bash
cd apps/web && bunx vitest run src/test/forecast/others/others.queries.test.ts
```

Expected: FAIL — modul `@/features/forecast/others/others.queries` tidak ditemukan.

- [ ] **Step 5: Implementasi `others.queries.ts`**

Buat `apps/web/src/features/forecast/others/others.queries.ts`:

```ts
import { queryOptions } from "@tanstack/react-query";
import * as forecastRmService from "@/features/forecast/rm/rm.service";
import { getCurrentPeriod } from "@/features/forecast/rm/rm.queries";
import type { QueryForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

// Namespace sengaja dipisah dari forecastRmKeys agar cache dua halaman tidak
// saling menabrak. Konsekuensinya mutasi harus meng-invalidate KEDUA key —
// lihat useInvalidateForecastOthers di use.others.ts.
export const forecastOthersKeys = {
    all: ["forecast-others"] as const,
    list: (params: QueryForecastRmDTO) => [...forecastOthersKeys.all, "list", params] as const,
};

// Halaman Others SELALU mengirim is_others: true — tidak ada toggle di UI.
export function normalizeForecastOthersQuery(
    params: QueryForecastRmDTO,
    now: Date = new Date(),
): QueryForecastRmDTO {
    const current = getCurrentPeriod(now);
    return {
        ...params,
        is_others: true,
        page: params.page ?? 1,
        take: params.take ?? 25,
        sortBy: params.sortBy ?? "code",
        sortOrder: params.sortOrder ?? "asc",
        horizon: params.horizon ?? 4,
        start_month: params.start_month ?? current.month,
        start_year: params.start_year ?? current.year,
    };
}

export const forecastOthersQueries = {
    list: (params: QueryForecastRmDTO) =>
        queryOptions({
            queryKey: forecastOthersKeys.list(params),
            queryFn: () => forecastRmService.list(params),
        }),
};
```

Import `rm.service` lintas sub-folder **lolos gate FS1**: gate mendefinisikan "feature" sebagai segmen pertama setelah `src/features/` (`fs1-no-cross-feature-service-import.ts:4-7`), jadi `forecast/others` dan `forecast/rm` adalah feature `forecast` yang sama.

- [ ] **Step 6: Jalankan test, pastikan lulus**

```bash
cd apps/web && bunx vitest run src/test/forecast/others/others.queries.test.ts
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/forecast/rm/rm.service.ts apps/web/src/features/forecast/others/others.queries.ts apps/web/src/test/forecast/others/others.queries.test.ts
git commit -m "feat(forecast): add Others RM query factory and % Safety service call"
```

---

### TASK 11: Hooks `use.others.ts`

**REQUIRED SKILL:** `frontend-query-hooks` (+ `frontend-type-safety`)

**Files:**
- Create: `apps/web/src/features/forecast/others/use.others.ts`
- Test: `apps/web/src/test/forecast/others/use.others.test.tsx`

- [ ] **Step 1: Tulis test yang gagal**

Buat `apps/web/src/test/forecast/others/use.others.test.tsx`:

```tsx
/** @vitest-environment jsdom */
import { describe, test, expect, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const upsertSafetyPercentageMock = vi.fn();
vi.mock("@/features/forecast/rm/rm.service", () => ({
    list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} }),
    manualUpdate: vi.fn(),
    upsertSafetyRatio: vi.fn(),
    upsertSafetyPercentage: (...args: unknown[]) => upsertSafetyPercentageMock(...args),
}));
// Pola yang sama dengan use.rm.test.tsx: atom notifikasi/error tidak relevan
// untuk assertion di sini, jadi useSetAtom di-stub agar test tidak butuh store.
vi.mock("jotai", async (importOriginal) => {
    const actual = await importOriginal<typeof import("jotai")>();
    return { ...actual, useSetAtom: () => vi.fn() };
});
vi.mock("@tanstack/react-router", () => ({
    useNavigate: () => vi.fn(),
    useSearch: () => ({}),
}));

import { useFormForecastOthersSafetyPercentage } from "@/features/forecast/others/use.others";

describe("useFormForecastOthersSafetyPercentage", () => {
    test("invalidates both the Others and the RM cache namespaces", async () => {
        upsertSafetyPercentageMock.mockResolvedValue({ message: "ok" });

        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
        const wrapper = ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
        );

        const { result } = renderHook(() => useFormForecastOthersSafetyPercentage(), { wrapper });
        result.current.mutate({ rm_slug: "box-kemasan", safety_percentage: 25 });

        await waitFor(() => expect(result.current.isSuccess).toBe(true));

        const invalidatedKeys = invalidateSpy.mock.calls.map((call) => JSON.stringify(call[0]));
        expect(invalidatedKeys.some((key) => key.includes("forecast-others"))).toBe(true);
        expect(invalidatedKeys.some((key) => key.includes("forecast-rm"))).toBe(true);
    });
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

```bash
cd apps/web && bunx vitest run src/test/forecast/others/use.others.test.tsx
```

Expected: FAIL — modul `use.others` tidak ditemukan.

- [ ] **Step 3: Implementasi `use.others.ts`**

Buat `apps/web/src/features/forecast/others/use.others.ts`:

```ts
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom, errorAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";
import {
    QueryForecastRmSchema,
    type QueryForecastRmDTO,
    type RequestForecastRmDTO,
    type ResponseForecastRmMutationDTO,
} from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { z } from "zod";
import { forecastOthersQueries, forecastOthersKeys } from "./others.queries";
import { forecastRmKeys, getCurrentPeriod } from "@/features/forecast/rm/rm.queries";
import * as forecastRmService from "@/features/forecast/rm/rm.service";

const ROUTE_ID = "/(application)/forecast/others";
const ROUTE_PATH = "/forecast/others";

/* ─── READ ──────────────────────────────────────────────────────────────── */

export function useForecastOthers(params: QueryForecastRmDTO) {
    const list = useQuery(forecastOthersQueries.list(params));
    return {
        forecasts: list.data,
        isLoading: list.isLoading,
        isError: list.isError,
        isFetching: list.isFetching,
        refetch: list.refetch,
    };
}

export function useForecastOthersQuery(params: QueryForecastRmDTO) {
    const query = useForecastOthers(params);
    return {
        data: query.forecasts?.items ?? [],
        meta: query.forecasts,
        ...query,
    };
}

/* ─── TABLE STATE ─────────────────────────────────────────────────────────── */

export function useForecastOthersTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID }) as z.infer<typeof QueryForecastRmSchema>;

    const patch = useCallback(
        (next: Partial<QueryForecastRmDTO>) =>
            navigate({ search: (prev) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const urlSearch = search.search ?? "";
    const [searchInput, setSearchInput] = useState(urlSearch);
    const observedUrlSearch = useRef(urlSearch);
    const debouncedSearch = useDebounce(searchInput, 500);
    const setSearch = useCallback((value: string) => setSearchInput(value), []);

    useEffect(() => {
        if (urlSearch === observedUrlSearch.current) return;
        observedUrlSearch.current = urlSearch;
        setSearchInput(urlSearch);
    }, [urlSearch]);

    useEffect(() => {
        if (debouncedSearch === urlSearch) return;
        patch({ search: debouncedSearch || undefined, page: 1 });
    }, [debouncedSearch, urlSearch, patch]);

    const sortBy = search.sortBy ?? "code";
    const sortOrder = search.sortOrder ?? "asc";
    const onSort = useCallback(
        (key: string) => {
            const nextSortBy = key as QueryForecastRmDTO["sortBy"];
            const nextSortOrder = sortBy === key && sortOrder === "asc" ? "desc" : "asc";
            patch({ sortBy: nextSortBy, sortOrder: nextSortOrder, page: 1 });
        },
        [sortBy, sortOrder, patch],
    );

    const horizon = search.horizon ?? 4;
    const currentPeriod = getCurrentPeriod();
    const start_month = search.start_month ?? currentPeriod.month;
    const start_year = search.start_year ?? currentPeriod.year;

    const setStatus = useCallback(
        (status: QueryForecastRmDTO["status"] | null) => patch({ status: status ?? undefined, page: 1 }),
        [patch],
    );
    const setPageSize = useCallback((take: number) => patch({ take, page: 1 }), [patch]);
    const setHorizon = useCallback((h: number) => patch({ horizon: h, page: 1 }), [patch]);
    const setStartPeriod = useCallback(
        (m: number, y: number) => patch({ start_month: m, start_year: y, page: 1 }),
        [patch],
    );

    const queryParams = useMemo<z.infer<typeof QueryForecastRmSchema>>(
        () => ({
            is_others: true,
            page: search.page ?? 1,
            take: search.take ?? 25,
            search: search.search ?? undefined,
            sortBy,
            sortOrder,
            horizon,
            start_month,
            start_year,
            status: search.status,
        }),
        [search, sortBy, sortOrder, horizon, start_month, start_year],
    );

    return {
        search: searchInput,
        setSearch,
        sortBy,
        sortOrder,
        onSort,
        status: search.status,
        setStatus,
        queryParams,
        horizon,
        start_month,
        start_year,
        setPage: (p: number) => patch({ page: p }),
        setPageSize,
        setHorizon,
        setStartPeriod,
    };
}

/* ─── CACHE INVALIDATION ──────────────────────────────────────────────────── */

// Halaman Others dan halaman RM membaca tabel yang sama tapi memakai namespace
// cache berbeda, jadi setiap mutasi harus meng-invalidate keduanya.
function useInvalidateForecastOthers() {
    const qc = useQueryClient();
    return useCallback(() => {
        void qc.invalidateQueries({ queryKey: forecastOthersKeys.all });
        void qc.invalidateQueries({ queryKey: forecastRmKeys.all });
    }, [qc]);
}

/* ─── WRITE ───────────────────────────────────────────────────────────────── */

export function useFormForecastOthersManualUpdate() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecastOthers();
    return useMutation<
        ResponseForecastRmMutationDTO,
        ApiClientError,
        Required<Pick<RequestForecastRmDTO, "rm_slug" | "month" | "year">> &
            (
                | {
                      final_forecast: NonNullable<RequestForecastRmDTO["final_forecast"]>;
                      additional_ratio?: never;
                  }
                | {
                      final_forecast?: never;
                      additional_ratio: NonNullable<RequestForecastRmDTO["additional_ratio"]>;
                  }
            )
    >({
        mutationFn: (body) => forecastRmService.manualUpdate(body),
        onSuccess: () => {
            setNotif({ title: "Forecast Others", message: "Forecast Others diperbarui" });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal memperbarui forecast Others" }),
    });
}

export function useFormForecastOthersSafetyRatio() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecastOthers();
    return useMutation<
        ResponseForecastRmMutationDTO,
        ApiClientError,
        Required<Pick<RequestForecastRmDTO, "rm_slug" | "month" | "year" | "add_ss_ratio">>
    >({
        mutationFn: (body) => forecastRmService.upsertSafetyRatio(body),
        onSuccess: () => {
            setNotif({ title: "Rasio Tambahan", message: "Rasio tambahan diperbarui" });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal memperbarui rasio tambahan" }),
    });
}

export function useFormForecastOthersSafetyPercentage() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecastOthers();
    return useMutation<
        ResponseForecastRmMutationDTO,
        ApiClientError,
        Required<Pick<RequestForecastRmDTO, "rm_slug" | "safety_percentage">>
    >({
        mutationFn: (body) => forecastRmService.upsertSafetyPercentage(body),
        onSuccess: () => {
            setNotif({ title: "% Safety", message: "% Safety disimpan" });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal menyimpan % Safety" }),
    });
}
```

- [ ] **Step 4: Jalankan test, pastikan lulus**

```bash
cd apps/web && bunx vitest run src/test/forecast/others/use.others.test.tsx
```

Expected: PASS.

- [ ] **Step 5: Verifikasi konvensi FE**

```bash
cd apps/web && bun run check:conventions
```

Expected: PASS — F002 (nama hook mutasi `useForm*`), F004 (generic eksplisit), FS1 (import service lintas sub-folder dalam feature yang sama) semuanya hijau.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/forecast/others/use.others.ts apps/web/src/test/forecast/others/use.others.test.tsx
git commit -m "feat(forecast): add Others RM hooks with dual cache invalidation"
```

---

### TASK 12: Popover `% Safety`

**REQUIRED SKILL:** `frontend-ui-design` + `rbac-permissions` (+ `frontend-type-safety`)

**Files:**
- Create: `apps/web/src/features/forecast/others/components/safety-percentage-popover.tsx`
- Test: `apps/web/src/test/forecast/others/components/safety-percentage-popover.test.tsx`

- [ ] **Step 1: Tulis test yang gagal**

Buat `apps/web/src/test/forecast/others/components/safety-percentage-popover.test.tsx`:

```tsx
// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;

// <Can> membaca usePermissions — pola mock yang sama dipakai seluruh test komponen
// forecast RM (lihat columns.test.tsx, work-order-dialog.test.tsx).
const hasPermission = vi.fn(() => true);
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: hasPermission, hasAny: () => true }),
}));

const savePercentage = vi.fn();
vi.mock("@/features/forecast/others/use.others", () => ({
    useFormForecastOthersSafetyPercentage: () => ({ mutate: savePercentage, isPending: false }),
}));

import { SafetyPercentagePopover } from "@/features/forecast/others/components/safety-percentage-popover";

const row = {
    rm_slug: "box-kemasan",
    rm_name: "Box Kemasan",
    safety_percentage: 25,
} as ResponseForecastRmDTO;

describe("SafetyPercentagePopover", () => {
    test("shows the stored percentage", () => {
        hasPermission.mockReturnValue(true);
        render(<SafetyPercentagePopover row={row} safetyWindowMonths={4} />);
        expect(screen.getByText("25.0%")).toBeTruthy();
    });

    test("renders a read-only value without the adjust permission", () => {
        hasPermission.mockReturnValue(false);
        render(<SafetyPercentagePopover row={row} safetyWindowMonths={4} />);
        expect(screen.getByText("25.0%")).toBeTruthy();
        expect(screen.queryByRole("button", { name: /ubah % safety/i })).toBeNull();
    });

    test("shows the formula with N from the forecast settings", async () => {
        hasPermission.mockReturnValue(true);
        render(<SafetyPercentagePopover row={row} safetyWindowMonths={6} />);
        fireEvent.click(screen.getByRole("button", { name: /ubah % safety/i }));
        // N harus berasal dari prop (Pengaturan Forecast), bukan angka hardcoded.
        expect(await screen.findByText(/Total Pemakaian 6 bulan/)).toBeTruthy();
    });

    test("converts the input to a number before calling the mutation", async () => {
        hasPermission.mockReturnValue(true);
        render(<SafetyPercentagePopover row={row} safetyWindowMonths={4} />);
        fireEvent.click(screen.getByRole("button", { name: /ubah % safety/i }));
        fireEvent.change(await screen.findByLabelText("Nilai % Safety"), { target: { value: "30" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan/i }));
        expect(savePercentage).toHaveBeenCalledWith(
            { rm_slug: "box-kemasan", safety_percentage: 30 },
            expect.anything(),
        );
    });
});
```

`toBeTruthy()`/`toBeNull()`, bukan `toBeInTheDocument()` — repo ini tidak memuat `@testing-library/jest-dom` (lihat `apps/web/src/test/setup.ts`, isinya hanya stub `localStorage`).

- [ ] **Step 2: Jalankan test, pastikan gagal**

```bash
cd apps/web && bunx vitest run src/test/forecast/others/components/safety-percentage-popover.test.tsx
```

Expected: FAIL — modul `safety-percentage-popover` tidak ditemukan.

- [ ] **Step 3: Implementasi komponen**

Buat `apps/web/src/features/forecast/others/components/safety-percentage-popover.tsx`:

```tsx
import { useEffect, useState } from "react";
import { Percent } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { useFormForecastOthersSafetyPercentage } from "../use.others";

export function SafetyPercentagePopover({
    row,
    safetyWindowMonths,
}: {
    row: ResponseForecastRmDTO;
    safetyWindowMonths: number;
}) {
    const [open, setOpen] = useState(false);
    const [value, setValue] = useState<string>(String(row.safety_percentage));
    const save = useFormForecastOthersSafetyPercentage();

    useEffect(() => {
        if (open) setValue(String(row.safety_percentage));
    }, [open, row.safety_percentage]);

    const display = (
        <span className="font-mono text-[10px] font-black tabular-nums text-primary">
            {row.safety_percentage.toFixed(1)}%
        </span>
    );

    const handleSave = () => {
        // Konversi string → number DI SINI, sebelum apiFetch: schema request tetap
        // strict z.number() (F007, dilarang z.coerce).
        const parsed = Number(value);
        if (!Number.isFinite(parsed) || parsed < 0 || parsed > 999.99) return;
        save.mutate(
            { rm_slug: row.rm_slug, safety_percentage: parsed },
            { onSuccess: () => setOpen(false) },
        );
    };

    return (
        <Can perm={PERMISSIONS.forecastRm.adjust} fallback={display}>
            <Popover open={open} onOpenChange={setOpen}>
                <PopoverTrigger asChild>
                    <button
                        type="button"
                        aria-label={`Ubah % Safety ${row.rm_name}`}
                        className="flex items-center gap-1"
                    >
                        {display}
                        <Percent className="size-2.5 text-muted-foreground" />
                    </button>
                </PopoverTrigger>
                <PopoverContent className="w-72">
                    <div className="flex flex-col gap-3">
                        <div>
                            <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">
                                % Safety — {row.rm_name}
                            </Label>
                            <Input
                                type="number"
                                step="0.01"
                                min={0}
                                max={999.99}
                                value={value}
                                onChange={(e) => setValue(e.target.value)}
                                className="mt-1 h-9 text-xs font-bold"
                                aria-label="Nilai % Safety"
                            />
                        </div>
                        <div className="rounded border border-info/25 bg-info/5 px-3 py-2 font-mono text-[10px] text-info">
                            <div className="font-bold">
                                SS = (Total Pemakaian {safetyWindowMonths} bulan / {safetyWindowMonths}) × %Safety
                            </div>
                            <div className="mt-1 text-muted-foreground">
                                N = {safetyWindowMonths} bulan (dari Pengaturan Forecast)
                            </div>
                        </div>
                        <Button size="sm" className="font-bold" onClick={handleSave} disabled={save.isPending}>
                            Simpan
                        </Button>
                    </div>
                </PopoverContent>
            </Popover>
        </Can>
    );
}
```

- [ ] **Step 4: Jalankan test, pastikan lulus**

```bash
cd apps/web && bunx vitest run src/test/forecast/others/components/safety-percentage-popover.test.tsx
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/forecast/others/components/safety-percentage-popover.tsx apps/web/src/test/forecast/others/components/safety-percentage-popover.test.tsx
git commit -m "feat(forecast): add % Safety popover for Others RM"
```

---

### TASK 13: Kolom tabel Others

**REQUIRED SKILL:** `frontend-ui-design` (+ `frontend-type-safety`)

**Files:**
- Create: `apps/web/src/features/forecast/others/components/columns.tsx`
- Test: `apps/web/src/test/forecast/others/components/columns.test.ts`

Kolom yang **tidak** dirender (berbeda dari halaman RM): Model, Trend, MAPE, System Ratio, Work Order.

- [ ] **Step 1: Tulis test yang gagal**

Buat `apps/web/src/test/forecast/others/components/columns.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { getForecastOthersColumns } from "@/features/forecast/others/components/columns";

const columns = () =>
    getForecastOthersColumns({
        periods: [{ month: 3, year: 2026 }],
        safetyWindowMonths: 4,
        salesHistoryMonths: 3,
        onEditBase: () => {},
        onResetRow: () => {},
    });

describe("getForecastOthersColumns", () => {
    it("does not render engine-only columns", () => {
        const ids = columns().map((column) => column.id);
        expect(ids).not.toContain("mape");
        expect(ids).not.toContain("work_order");
        expect(ids).not.toContain("safety_stock");
    });

    it("renders the Others-specific columns", () => {
        const ids = columns().map((column) => column.id);
        expect(ids).toContain("safety_percentage");
        expect(ids).toContain("effective_safety_stock");
        expect(ids).toContain("sales-history");
        expect(ids).toContain("forecast-values");
    });
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

```bash
cd apps/web && bunx vitest run src/test/forecast/others/components/columns.test.ts
```

Expected: FAIL — modul tidak ditemukan.

- [ ] **Step 3: Implementasi kolom**

Buat `apps/web/src/features/forecast/others/components/columns.tsx`:

```tsx
import type { ColumnDef } from "@tanstack/react-table";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { FormulaHint } from "@/features/forecast/rm/components/column-cells";
import {
    formatForecastPeriod,
    formatQty,
} from "@/features/forecast/components/period-label";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { SafetyPercentagePopover } from "./safety-percentage-popover";

type Period = { month: number; year: number };

export function getForecastOthersColumns({
    periods,
    safetyWindowMonths,
    salesHistoryMonths,
    onEditBase,
    onResetRow,
}: {
    periods: Period[];
    safetyWindowMonths: number;
    salesHistoryMonths: number;
    onEditBase: (row: ResponseForecastRmDTO, period: Period) => void;
    onResetRow: (row: ResponseForecastRmDTO) => void;
}): ColumnDef<ResponseForecastRmDTO>[] {
    return [
        {
            id: "rm_code",
            enableHiding: false,
            header: () => <span className="text-[9px] uppercase">Kode</span>,
            cell: ({ row }) => (
                <span className="font-mono text-[10px] font-bold">{row.original.rm_code ?? "-"}</span>
            ),
        },
        {
            id: "rm_name",
            enableHiding: false,
            header: () => <span className="text-[9px] uppercase">Nama RM</span>,
            cell: ({ row }) => (
                <span className="font-medium text-foreground">{row.original.rm_name}</span>
            ),
        },
        {
            id: "sales-history",
            header: () => (
                <span className="text-[9px] uppercase">
                    Riwayat Pemakaian ({salesHistoryMonths} bln)
                </span>
            ),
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
        {
            id: "forecast-values",
            header: () => <span className="text-[9px] uppercase">Forecast</span>,
            cell: ({ row }) => (
                <div className="flex items-center gap-2">
                    {periods.map((period) => {
                        const found = row.original.monthly_data.find(
                            (m) => m.month === period.month && m.year === period.year,
                        );
                        const locked = found?.status === "FINALIZED";
                        return (
                            <div key={`${period.year}-${period.month}`} className="flex min-w-[64px] flex-col items-center gap-1">
                                <span className="text-[9px] font-medium text-muted-foreground">
                                    {formatForecastPeriod(period.month, period.year)}
                                </span>
                                <Can
                                    perm={PERMISSIONS.forecastRm.adjust}
                                    fallback={
                                        <div className="flex h-9 w-full items-center justify-center rounded-md border border-border bg-muted/20">
                                            <span className="text-[10px] font-bold tabular-nums">
                                                {formatQty(found?.base_forecast ?? 0)}
                                            </span>
                                        </div>
                                    }
                                >
                                    <button
                                        type="button"
                                        disabled={locked}
                                        aria-label={`Ubah base forecast ${row.original.rm_name} ${formatForecastPeriod(period.month, period.year)}`}
                                        onClick={() => onEditBase(row.original, period)}
                                        className="flex h-9 w-full items-center justify-center rounded-md border border-border bg-card hover:border-primary disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                        <span className="text-[10px] font-bold tabular-nums">
                                            {formatQty(found?.base_forecast ?? 0)}
                                        </span>
                                    </button>
                                </Can>
                            </div>
                        );
                    })}
                </div>
            ),
        },
        {
            id: "safety_percentage",
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    %Safety
                    <FormulaHint
                        title="% Safety Stock — Others"
                        formula={`SS = (Total Pemakaian ${safetyWindowMonths} bulan ÷ ${safetyWindowMonths}) × %Safety`}
                        description={`Persentase per-RM. N = ${safetyWindowMonths} bulan, diatur di Pengaturan Forecast. Kosong (0%) berarti safety stock 0 — tidak ada default tersembunyi.`}
                    />
                </span>
            ),
            cell: ({ row }) => (
                <SafetyPercentagePopover row={row.original} safetyWindowMonths={safetyWindowMonths} />
            ),
        },
        {
            id: "effective_safety_stock",
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    Safety Stok
                    <FormulaHint
                        title="Safety Stock — Others"
                        formula={`SS = (Σ pemakaian aktual ${safetyWindowMonths} bulan ÷ ${safetyWindowMonths}) × %Safety`}
                        description="Pemakaian aktual dibaca langsung dari pengeluaran RM, bukan dari resep (BOM) — RM Others tidak punya resep."
                    />
                </span>
            ),
            cell: ({ row }) => (
                <span className="font-mono text-sm tabular-nums">
                    {formatQty(row.original.effective_safety_stock)}
                </span>
            ),
        },
        {
            id: "total_forecast",
            header: () => <span className="text-[9px] uppercase">Total Fc</span>,
            cell: ({ row }) => (
                <span className="font-mono text-sm tabular-nums">
                    {formatQty(row.original.total_forecast)}
                </span>
            ),
        },
        {
            id: "current_stock",
            header: () => <span className="text-[9px] uppercase">Stok</span>,
            cell: ({ row }) => (
                <span className="font-mono text-sm tabular-nums">
                    {formatQty(row.original.current_stock)}
                </span>
            ),
        },
        {
            id: "open_po_quantity",
            header: () => <span className="text-[9px] uppercase">Open PO</span>,
            cell: ({ row }) => (
                <span className="font-mono text-sm tabular-nums">
                    {formatQty(row.original.open_po_quantity)}
                </span>
            ),
        },
        {
            id: "recommendation_quantity",
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    Rekomendasi
                    <FormulaHint
                        title="Rekomendasi Pembelian"
                        formula="Rekomendasi = max(0, Total Need − (Stok − Safety Stock + Open PO))"
                        description="Kebutuhan beli setelah memperhitungkan stok tersedia dan PO yang masih terbuka."
                    />
                </span>
            ),
            cell: ({ row }) => (
                <span className="font-mono text-sm font-bold tabular-nums text-warning">
                    {row.original.recommendation_quantity > 0
                        ? formatQty(row.original.recommendation_quantity)
                        : "-"}
                </span>
            ),
        },
        {
            id: "need_produce",
            header: () => <span className="text-[9px] uppercase">Need Purch.</span>,
            cell: ({ row }) => (
                <span className="font-mono text-sm font-bold tabular-nums text-warning">
                    {row.original.need_produce > 0 ? formatQty(row.original.need_produce) : "-"}
                </span>
            ),
        },
        {
            id: "actions",
            header: "AKSI",
            cell: ({ row }) => (
                <Can perm={PERMISSIONS.forecastRm.adjust}>
                    <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Reset forecast ${row.original.rm_name}`}
                        className="h-8 text-destructive hover:bg-destructive/10"
                        onClick={() => onResetRow(row.original)}
                    >
                        <RotateCcw className="size-3.5" />
                    </Button>
                </Can>
            ),
        },
    ];
}
```

- [ ] **Step 4: Jalankan test, pastikan lulus**

```bash
cd apps/web && bunx vitest run src/test/forecast/others/components/columns.test.ts
```

Expected: PASS.

- [ ] **Step 5: Verifikasi batas 400 baris (F003)**

```bash
cd apps/web && wc -l src/features/forecast/others/components/columns.tsx
```

Expected: di bawah 400. Bila melewati, pecah kolom `forecast-values` ke file `forecast-cell.tsx` terpisah.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/forecast/others/components/columns.tsx apps/web/src/test/forecast/others/components/columns.test.ts
git commit -m "feat(forecast): add Others RM table columns"
```

---

### TASK 14: Halaman, dialog base, route, sidebar

**REQUIRED SKILL:** `frontend-ui-design` + `frontend-dev-flow` + `rbac-permissions`

**Files:**
- Create: `apps/web/src/features/forecast/others/components/base-forecast-dialog.tsx`
- Create: `apps/web/src/features/forecast/others/components/index.tsx`
- Create: `apps/web/src/app/(application)/forecast/others.tsx`
- Modify: `apps/web/src/components/layout/sidebar.config.ts`

**Constraint XOR:** route `/manual-update` menolak body yang mengirim `final_forecast` **dan** `additional_ratio` sekaligus. Dialog base karena itu hanya mengirim `final_forecast`; growth ratio per-bulan dipakai lewat `AddRatioPopover` milik halaman RM yang sudah ada.

- [ ] **Step 1: Buat dialog base forecast**

Buat `apps/web/src/features/forecast/others/components/base-forecast-dialog.tsx`:

```tsx
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatForecastPeriod } from "@/features/forecast/components/period-label";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { useFormForecastOthersManualUpdate } from "../use.others";

export type BaseForecastTarget = {
    row: ResponseForecastRmDTO;
    month: number;
    year: number;
};

export function BaseForecastDialog({
    target,
    onOpenChange,
}: {
    target: BaseForecastTarget | null;
    onOpenChange: (open: boolean) => void;
}) {
    const [value, setValue] = useState("0");
    const manualUpdate = useFormForecastOthersManualUpdate();

    const current = target
        ? target.row.monthly_data.find((m) => m.month === target.month && m.year === target.year)
        : undefined;

    useEffect(() => {
        if (target) setValue(String(current?.base_forecast ?? 0));
    }, [target, current?.base_forecast]);

    const handleSave = () => {
        if (!target) return;
        // Konversi string → number sebelum apiFetch (F007).
        const parsed = Number(value);
        if (!Number.isFinite(parsed) || parsed < 0) return;
        manualUpdate.mutate(
            { rm_slug: target.row.rm_slug, month: target.month, year: target.year, final_forecast: parsed },
            { onSuccess: () => onOpenChange(false) },
        );
    };

    return (
        <Dialog open={!!target} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle className="text-sm font-bold uppercase">
                        Base Forecast — {target?.row.rm_name}
                    </DialogTitle>
                </DialogHeader>
                <div className="flex flex-col gap-4">
                    <div>
                        <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">
                            {target ? formatForecastPeriod(target.month, target.year) : ""}
                        </Label>
                        <Input
                            type="number"
                            step="0.01"
                            min={0}
                            value={value}
                            onChange={(e) => setValue(e.target.value)}
                            className="mt-1 h-9 text-xs font-bold"
                            aria-label="Nilai base forecast"
                        />
                    </div>
                    <div className="flex flex-col gap-1 text-[10px]">
                        <span className="rounded border border-info/25 bg-info/5 px-2 py-1 text-info">
                            Simpan = base ditulis ke 12 bulan ke depan
                        </span>
                        <span className="rounded border border-warning/25 bg-warning/5 px-2 py-1 text-warning">
                            Bulan Adjusted / Finalized tidak tertimpa
                        </span>
                    </div>
                    <Button className="font-bold" onClick={handleSave} disabled={manualUpdate.isPending}>
                        Simpan
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
```

- [ ] **Step 2: Buat halaman `ForecastOthersList`**

Buat `apps/web/src/features/forecast/others/components/index.tsx`:

```tsx
import { useMemo, useState } from "react";
import { Search, Download } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SelectFilter } from "@/components/ui/form/select";
import { Label } from "@/components/ui/label";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { useForecastOthersQuery, useForecastOthersTableState } from "../use.others";
import { useGlobalSettings } from "@/features/forecast/settings/use.settings";
import { getForecastOthersColumns } from "./columns";
import { BaseForecastDialog, type BaseForecastTarget } from "./base-forecast-dialog";
import { ResetConfirmDialog } from "@/features/forecast/rm/components/reset-confirm-dialog";
import { FORECAST_MONTH_NAMES, YEAR_OPTIONS } from "@/features/forecast/components/period-label";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import * as forecastRmService from "@/features/forecast/rm/rm.service";
import { downloadCsv } from "@/features/forecast/components/forecast-print";

const STATUS_OPTIONS = [
    { label: "Draft", value: "DRAFT" },
    { label: "Adjusted", value: "ADJUSTED" },
    { label: "Finalized", value: "FINALIZED" },
];

export function ForecastOthersList() {
    usePageTitle("Forecast Others");
    const table = useForecastOthersTableState();
    const { data: forecasts, meta, isLoading, isError } = useForecastOthersQuery(table.queryParams);
    const { data: settings } = useGlobalSettings();
    const safetyWindowMonths = settings?.safety_window_months ?? 4;
    const salesHistoryMonths = settings?.sales_history_months ?? 3;

    const [baseTarget, setBaseTarget] = useState<BaseForecastTarget | null>(null);
    const [resetRow, setResetRow] = useState<ResponseForecastRmDTO | null>(null);

    const periods = useMemo(
        () => Array.from({ length: table.horizon }, (_, i) => {
            const d = new Date(table.start_year, table.start_month - 1 + i, 1);
            return { month: d.getMonth() + 1, year: d.getFullYear() };
        }),
        [table.horizon, table.start_month, table.start_year],
    );

    const columns = useMemo(
        () => getForecastOthersColumns({
            periods,
            safetyWindowMonths,
            salesHistoryMonths,
            onEditBase: (row, period) => setBaseTarget({ row, month: period.month, year: period.year }),
            onResetRow: setResetRow,
        }),
        [periods, safetyWindowMonths, salesHistoryMonths],
    );

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                        Forecast Others
                    </h1>
                    <p className="text-sm text-muted-foreground font-medium">
                        Forecast manual untuk Raw Material pendukung — tanpa engine otomatis.
                    </p>
                </div>
                <Button
                    size="sm"
                    variant="outline"
                    className="font-bold"
                    onClick={() => void forecastRmService.exportCsv(table.queryParams).then((blob) => downloadCsv(blob, `forecast-others-${new Date().toISOString().slice(0, 10)}.csv`))}
                >
                    <Download className="h-4 w-4 mr-2" /> CSV
                </Button>
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6">
                    <div role="group" aria-label="Filter Forecast Others" className="flex flex-col gap-4 rounded-md border border-border bg-muted/50 p-4 lg:flex-row lg:items-end">
                        <div className="flex w-full flex-col gap-3 sm:flex-row lg:w-auto lg:items-end">
                            <InputGroup className="w-full bg-card sm:min-w-64 lg:w-72">
                                <InputGroupAddon><Search className="h-4 w-4 text-muted-foreground" /></InputGroupAddon>
                                <InputGroupInput aria-label="Cari Forecast Others" placeholder="Cari kode atau nama RM..." value={table.search} className="h-9 text-xs font-medium" onChange={(e) => table.setSearch(e.target.value)} />
                            </InputGroup>
                            <div className="w-full sm:w-40">
                                <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Status</Label>
                                <SelectFilter value={table.status} options={STATUS_OPTIONS} placeholder="Semua Status" onChange={(value) => table.setStatus(value as ResponseForecastRmDTO["monthly_data"][number]["status"])} onReset={() => table.setStatus(undefined)} />
                            </div>
                        </div>
                        <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-end lg:ml-auto lg:w-auto">
                            <div className="w-full sm:w-auto">
                                <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Periode Mulai</Label>
                                <div className="flex">
                                    <Select value={String(table.start_month)} onValueChange={(v) => table.setStartPeriod(Number(v), table.start_year)}>
                                        <SelectTrigger className="h-9 w-full rounded-r-none bg-card text-xs font-bold sm:w-24"><SelectValue /></SelectTrigger>
                                        <SelectContent>{FORECAST_MONTH_NAMES.map((name, i) => <SelectItem key={i + 1} value={String(i + 1)}>{name}</SelectItem>)}</SelectContent>
                                    </Select>
                                    <Select value={String(table.start_year)} onValueChange={(v) => table.setStartPeriod(table.start_month, Number(v))}>
                                        <SelectTrigger className="h-9 w-full rounded-l-none border-l-0 bg-card text-xs font-bold sm:w-24"><SelectValue /></SelectTrigger>
                                        <SelectContent>{YEAR_OPTIONS.map((option) => <SelectItem key={option.value} value={String(option.value)}>{option.label}</SelectItem>)}</SelectContent>
                                    </Select>
                                </div>
                            </div>
                            <div className="w-full sm:w-32">
                                <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Horizon</Label>
                                <Select value={String(table.horizon)} onValueChange={(v) => table.setHorizon(Number(v))}>
                                    <SelectTrigger className="h-9 w-full bg-card text-xs font-bold"><SelectValue /></SelectTrigger>
                                    <SelectContent>{Array.from({ length: 12 }, (_, i) => i + 1).map((h) => <SelectItem key={h} value={String(h)}>{h} Bulan</SelectItem>)}</SelectContent>
                                </Select>
                            </div>
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    {isLoading ? (
                        <div className="p-6"><TableSkeleton /></div>
                    ) : isError ? (
                        <p className="text-sm text-destructive">Gagal memuat data Forecast Others.</p>
                    ) : !forecasts || forecasts.length === 0 ? (
                        <p className="text-sm text-muted-foreground text-center py-10">Tidak ada RM Others untuk periode ini.</p>
                    ) : (
                        <DataTable
                            tableId="forecast-others-table-v1"
                            columns={columns}
                            data={forecasts}
                            page={table.queryParams.page ?? 1}
                            pageSize={table.queryParams.take ?? 25}
                            total={meta?.total ?? 0}
                            onPageChange={table.setPage}
                            onPageSizeChange={table.setPageSize}
                            getRowId={(row: ResponseForecastRmDTO) => row.rm_slug}
                        />
                    )}
                </CardContent>
            </Card>

            <BaseForecastDialog target={baseTarget} onOpenChange={(open) => !open && setBaseTarget(null)} />
            <ResetConfirmDialog
                open={!!resetRow}
                onOpenChange={(o) => !o && setResetRow(null)}
                rm_slug={resetRow?.rm_slug ?? ""}
                rm_name={resetRow?.rm_name ?? ""}
                month={table.start_month}
                year={table.start_year}
            />
        </div>
    );
}
```

- [ ] **Step 3: Buat route entry**

Buat `apps/web/src/app/(application)/forecast/others.tsx`:

```tsx
import { createFileRoute } from "@tanstack/react-router";
import { forecastOthersQueries, normalizeForecastOthersQuery } from "@/features/forecast/others/others.queries";
import { QueryForecastRmSchema } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { ForecastOthersList } from "@/features/forecast/others/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/forecast/others")({
    validateSearch: (search) => normalizeForecastOthersQuery(QueryForecastRmSchema.parse(search)),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => context.queryClient.ensureQueryData(forecastOthersQueries.list(deps.search)),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.forecastRm.read),
    component: ForecastOthersListPage,
});

function ForecastOthersListPage() {
    return <ForecastOthersList />;
}
```

- [ ] **Step 4: Tambah entry sidebar**

Di `apps/web/src/components/layout/sidebar.config.ts`, di dalam grup Forecast, tambahkan item setelah "Forecast RM" (setelah baris 277):

```ts
          {
            title: "Forecast Others",
            url: "/forecast/others",
            icon: Boxes,
            perm: PERMISSIONS.forecastRm.read,
          },
```

`Boxes` sudah di-import di baris 4 — tidak perlu import baru. `perm` grup Forecast (baris 259–264) sudah memuat `PERMISSIONS.forecastRm.read`, jadi tidak berubah.

- [ ] **Step 5: Tambah `others` ke `BLOCKED_SUBMODULES`**

Di file yang sama, di dalam `const BLOCKED_SUBMODULES = new Set([...])`, tambahkan setelah entry `"recipe"`:

```ts
  // "Forecast FG" (/forecast) inside the Forecast group must not stay
  // active on its /others child — that child has its own "Forecast Others" nav item.
  "others",
```

Tanpa ini, item "Forecast FG" ikut tersorot saat berada di `/forecast/others`.

- [ ] **Step 6: Perluas invalidasi cache milik halaman RM**

`ResetConfirmDialog` dipakai ulang dari halaman RM dan memanggil `useActionResetForecastRm`, yang meng-invalidate lewat `useInvalidateForecastRm`. Predikatnya hanya cocok dengan namespace `forecast-rm`, jadi setelah reset dari halaman Others tabel Others **tidak** akan refresh.

Di `apps/web/src/features/forecast/rm/use.rm.ts`, tambahkan import:

```ts
import { forecastOthersKeys } from "@/features/forecast/others/others.queries";
```

Lalu ganti `useInvalidateForecastRm`:

```ts
function useInvalidateForecastRm() {
    const qc = useQueryClient();
    return useCallback(
        () => qc.invalidateQueries({
            // Halaman RM dan halaman Others membaca tabel yang sama lewat dua
            // namespace cache berbeda. Dialog seperti ResetConfirmDialog dipakai
            // ulang di kedua halaman, jadi invalidasi harus mengenai keduanya.
            predicate: (query) =>
                (query.queryKey[0] === forecastRmKeys.all[0] ||
                    query.queryKey[0] === forecastOthersKeys.all[0]) &&
                query.queryKey[1] !== "run",
        }),
        [qc],
    );
}
```

Import `.queries` lintas sub-folder diizinkan — FS1 hanya melarang import `.service.ts` lintas feature, dan `forecast/rm` serta `forecast/others` adalah feature `forecast` yang sama.

- [ ] **Step 7: Verifikasi typecheck**

```bash
cd apps/web && bun run typecheck
```

Expected: PASS. Route baru terdaftar otomatis oleh file-based routing TanStack Start.

- [ ] **Step 8: Commit**

```bash
git add apps/web/src/features/forecast/others/components/ "apps/web/src/app/(application)/forecast/others.tsx" apps/web/src/components/layout/sidebar.config.ts apps/web/src/features/forecast/rm/use.rm.ts
git commit -m "feat(forecast): add Forecast Others page, route and sidebar entry"
```

---

### TASK 15: Test RBAC + gate FE penuh

**REQUIRED SKILL:** `frontend-testing` + `rbac-permissions`

**Files:**
- Modify: `apps/web/src/test/forecast/rbac.test.ts`

- [ ] **Step 1: Tambah test route guard**

Di `apps/web/src/test/forecast/rbac.test.ts`, tambahkan import route baru setelah import route yang sudah ada:

```ts
import { Route as ForecastOthersRoute } from "@/app/(application)/forecast/others";
```

Lalu tambahkan `describe` baru di akhir file:

```ts
type OthersBeforeLoadContext = Parameters<
    NonNullable<typeof ForecastOthersRoute.options.beforeLoad>
>[0];

describe("forecast RBAC — Forecast Others route guard", () => {
    it("allows a holder of forecast:rm:read", () => {
        const context = routeContext(
            makeUser({ permissions: [PERMISSIONS.forecastRm.read] }),
        ) as OthersBeforeLoadContext;

        expect(() => ForecastOthersRoute.options.beforeLoad?.(context)).not.toThrow();
    });

    it("redirects a user lacking forecast:rm:read", () => {
        const context = routeContext(makeUser({ permissions: [] })) as OthersBeforeLoadContext;

        expectDashboardRedirect(() => ForecastOthersRoute.options.beforeLoad?.(context));
    });

    it("guards on a key that is registered in the shared catalog", () => {
        expect(PERMISSIONS.forecastRm.read).toBe("forecast:rm:read");
        expect(isValidPermissionKey(PERMISSIONS.forecastRm.read)).toBe(true);
    });
});
```

Menggunakan helper `makeUser`, `routeContext`, dan `expectDashboardRedirect` yang sudah ada di file itu — jangan tulis ulang.

- [ ] **Step 2: Jalankan test, pastikan lulus**

```bash
cd apps/web && bunx vitest run src/test/forecast/rbac.test.ts
```

Expected: PASS.

- [ ] **Step 3: Jalankan seluruh test forecast FE**

```bash
cd apps/web && bunx vitest run src/test/forecast/
```

Expected: PASS, termasuk test halaman RM yang sudah ada (tidak boleh ada regresi dari perubahan `rm.service.ts`).

- [ ] **Step 4: Gate FE penuh**

```bash
cd apps/web && bun run gate
```

Expected: PASS — check:conventions (F001–F007, FS1), check:arch (FL1–FL3, FN1), typecheck, dan seluruh vitest hijau.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/test/forecast/rbac.test.ts
git commit -m "test(forecast): cover the Forecast Others route permission guard"
```

---

### TASK 16: Verifikasi akhir lintas track

**REQUIRED SKILL:** `verification-before-completion`

Jalankan setelah **semua** task BE dan FE selesai. Tidak ada perubahan kode di task ini — hanya verifikasi bahwa kedua track menyatu tanpa regresi.

- [ ] **Step 1: Gate seluruh monorepo**

```bash
cd /Users/mandalika/Documents/ERP-FLAMBOYAN && bunx turbo run gate
```

Expected: PASS untuk `@erp/shared`, `@erp/api`, dan `@erp/web`.

- [ ] **Step 2: Seluruh test BE**

```bash
cd apps/api && NODE_ENV=test bun test --serial
```

Expected: PASS. Perhatikan khusus suite `forecast/` — engine run, finalize, dan reset tidak boleh berubah perilaku.

- [ ] **Step 3: Seluruh test FE**

```bash
cd apps/web && bunx vitest run
```

Expected: PASS.

- [ ] **Step 4: Verifikasi parity BE↔FE**

```bash
cd /Users/mandalika/Documents/ERP-FLAMBOYAN && bun scripts/parity/module-parity.ts
```

Expected: 0 error. Modul BE tidak bertambah (Others menumpang `forecast/rm`), jadi parity tidak berubah.

- [ ] **Step 5: Review manual di browser**

```bash
cd apps/web && bun run dev
```

Buka `http://localhost:3001/forecast/others` dan verifikasi:
1. Halaman muncul di sidebar sebagai "Forecast Others" dan item "Forecast FG" **tidak** ikut tersorot.
2. Tidak ada tombol Run di manapun.
3. Sel bulan dapat diklik walau RM belum punya data forecast.
4. Mengisi base menghasilkan angka yang sama di bulan-bulan berikutnya.
5. Mengisi `%SAFETY` mengubah kolom Safety Stok.
6. Kolom Riwayat Pemakaian menampilkan angka bukan nol untuk RM Others yang punya pengeluaran.

- [ ] **Step 6: Tandai spec sebagai implemented**

Di `docs/superpowers/specs/2026-09-10-forecast-others-rm-design.md`, ubah baris status:

```markdown
**Status:** design — belum diimplementasikan
```

menjadi:

```markdown
**Status:** implemented; reviewed against SOP and security gates
```

- [ ] **Step 7: Commit**

```bash
git add docs/superpowers/specs/2026-09-10-forecast-others-rm-design.md
git commit -m "docs(forecast): mark Forecast Others RM spec as implemented"
```

- [ ] **Step 8: Review kode seluruh branch**

Jalankan `superpowers:requesting-code-review` untuk review whole-branch sebelum `finishing-a-development-branch`. Gate tambahan yang relevan: `backend-security-review` (endpoint baru) dan `frontend-security-review` (halaman baru).

---

## Coverage Matrix — spec → task

| Bagian spec | Task |
|---|---|
| §4.1 Query `is_others` | Task 1, 3 |
| §4.2 Request `safety_percentage` | Task 1, 8 |
| §4.3 Response `safety_percentage` | Task 1, 5 |
| §5.1 Filter read layer | Task 3 |
| §5.2 Cabang upsert mutation | Task 6 |
| §5.2.1a Constraint XOR | Task 9 (test), Task 14 (bentuk UI) |
| §5.2.1b Makna `final_forecast` untuk Others | Task 6 |
| §5.3 Propagasi 12 bulan | Task 7 |
| §5.4 Service/controller/route | Task 8 |
| §5.5 Sumber pemakaian non-BOM (K14) | Task 4 |
| §5.6 Rumus safety stock + migrasi + endpoint (K11–K13) | Task 2, 5, 8 |
| §6.1 Run engine tidak disentuh | Task 9 Step 5 (regresi) |
| §6.2 Export CSV | Task 10 Step 2 (`is_others` di `toParams`) |
| §6.4 Finalize/reset mengenai Others (K10) | tanpa perubahan kode — diverifikasi Task 16 Step 2 |
| §7 RBAC | Task 8 (route), Task 12–14 (`<Can>`, guard, sidebar), Task 9 + 15 (test) |
| §8.1–8.3 Struktur FE, route, query key | Task 10, 11, 14 |
| §8.4 Perbedaan UI | Task 13, 14 |
| §8.5 Sidebar + `BLOCKED_SUBMODULES` | Task 14 |
| §8.6 Batas 400 baris | Task 13 Step 5 |
| §9.1 `model_used` tidak bermakna | Task 6 (ditulis default), Task 13 (tidak dirender) |
| §9.2 Detail tidak mendukung Others | Task 4 Step 7 (flag `false` eksplisit) |
| §9.4 `% Safety` generik | Task 8 (tanpa guard `is_others`) |
| §12.1 Test BE | Task 3, 4, 5, 6, 7, 8, 9 |
| §12.2 Test FE | Task 10, 11, 12, 13, 15 |
| §13 Urutan eksekusi | Global Constraints → Fork point |
| §10.1 Follow-up penamaan file | **Di luar ruang lingkup** — PR terpisah `refactor/forecast-rm-file-naming` |

### Follow-up pengguna: proteksi Reset terhadap PO (10 September 2026)
**REQUIRED SKILL:** `backend-service`, `backend-testing`, `frontend-ui-design`

- Pertahankan guard allocation PO pada reset periode, per-RM, bulk, dan Work Order sesuai tambahan spec §6.4.
- Verifikasi HTTP 409 untuk DRAFT/ORDERED/PARTIALLY_RECEIVED/RECEIVED dan data tetap utuh.
- Verifikasi exact-period tidak memblokir bulan lain; forward melindungi bulan berikutnya namun tidak bulan sebelumnya; bulk hanya memeriksa RM pilihan; tanpa allocation reset tetap berhasil.
- Perjelas label Reset Forecast / Hapus Work Order dan pesan hasil kosong.
- SOP: transaksi dan lock Work Order berurutan, SQL berparameter, tipe hasil eksplisit, permission endpoint existing tetap berlaku; database operasional hanya dibaca.
