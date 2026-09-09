# Forecast RM — Open PO per Bulan & Total PO Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menampilkan breakdown Open PO per bulan dan kolom Total PO pada Forecast RM, plus dialog drill-down read-only daftar PO per sel bulan.

**Architecture:** Perluasan modul `forecast/rm` yang sudah ada — bukan modul baru, dan **tanpa** menghidupkan kembali endpoint `purchase/po/open-*` yang sudah dipensiunkan commit `16d6fad`. Satu helper raw-SQL baru (`fetchOpenPoMonthlyMap`) memakai predikat Open PO yang **identik** dengan `fetchOpenPoQuantityMap` yang sudah ada, sehingga `Σ open_po_monthly = open_po_quantity`. Satu endpoint read-only baru `GET /forecast/rm/:rm_slug/open-po` untuk drill-down. **Nol migration** — semua tabel dan index sudah ada.

**Tech Stack:** Bun, Hono, Prisma 7 (`$queryRaw` + `Prisma.sql`/`Prisma.join`), Zod (`@erp/shared`), Vite 8 + TanStack Start/Query/Table + React 19, `bun test` (BE/shared) + `vitest` (FE).

**Spec:** `docs/superpowers/specs/2026-09-09-forecast-rm-open-po-monthly-design.md`

---

## Global Constraints

Baca sebelum mengerjakan task apa pun. Melanggar salah satunya = task ditolak review.

1. **Arch test PO Open TIDAK BOLEH disentuh.** `apps/api/src/test/arch/purchase-po-contract-boundary.test.ts` menegaskan `purchase/po/open-lines` dan `purchase/po/open-by-rm` tidak ada. Jangan membuat direktori itu, jangan mengubah test itu, jangan menyentuh modul `purchase` sama sekali.
2. **Nol migration.** Jangan mengubah `apps/api/prisma/schema.prisma`. Semua index yang dipakai sudah terpasang (`purchase_orders(status, po_date)`, `purchase_order_items(rm_id, po_id)`, `purchase_receipt_items(po_item_id)`).
3. **Nol `z.coerce.*`** di seluruh TypeScript produksi (gate R009 untuk `apps/api`+`packages/shared`, F007 untuk `apps/web`). Pakai `zQueryNumber` / `zDate` dari `@erp/shared/lib/boundary`.
4. **Iron Law schema (R005):** hanya `Request<F>` / `Response<F>` / `Query<F>` / `Param<F>` + DTO-nya. Tidak ada export derivatif. Consumer pakai `.pick()` / `.omit()`.
5. **Semua schema di `packages/shared`.** `apps/api/.../rm-forecast.schema.ts` hanya re-export.
6. **Raw SQL:** hanya `Prisma.sql` tagged template + `Prisma.join` untuk array. Dilarang `$queryRawUnsafe`. Row type wajib eksplisit — dilarang `any`.
7. **Tanpa field harga** di endpoint drill-down: tidak ada `unit_price`, `total_amount`, `currency`, `exchange_rate`. Guard-nya `forecast:rm:read`, bukan permission purchase.
8. **`logActivity` tidak dipakai** — seluruh permukaan yang dibangun read-only (R002 hanya untuk POST/PUT/PATCH/DELETE).
9. **Fixture 403 wajib `is_system: false`.** Token `is_system: true` melewati semua guard dan menghasilkan test hijau palsu.

### Fork Point BE/FE (WAJIB dibaca sebelum dispatch)

```
TASK 1 (kontrak @erp/shared) di-commit   ← SATU-SATUNYA fork point
        │
   ┌────┴────────────────────────────────┐
   ▼                                      ▼
BE track: TASK 2 → 3 → 4 → 5 → 6        FE track: TASK 7 → 8 → 9 → 10 → 11 → 12
                                         (mulai bersamaan dengan TASK 2)
```

- Setelah TASK 1 commit, **TASK 7 boleh langsung jalan paralel dengan TASK 2.** FE hanya meng-import dari `@erp/shared`, tidak pernah dari `apps/api`.
- Nomor task berurutan **di dalam satu track** untuk keterbacaan, bukan rantai global.
- **Tidak ada task DB/migration** di plan ini, jadi tidak ada gate yang bisa keliru dianggap mendahului FE.

---

## File Structure

| File | Aksi | Tanggung jawab |
|---|---|---|
| `packages/shared/src/forecast/rm/rm-forecast.schema.ts` | Modify | `po_months`, `open_po_monthly`, 3 schema drill-down |
| `packages/shared/src/forecast/rm/rm-forecast.schema.test.ts` | Modify | Validasi kontrak baru |
| `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts` | Modify | `fetchOpenPoMonthlyMap`, `getForecastRmOpenPo`, wiring ke list + detail |
| `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts` | Modify | Argumen ke-13 `openPoMonthly` |
| `apps/api/src/modules/application/forecast/rm/rm-forecast.schema.ts` | Modify | Re-export schema drill-down |
| `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts` | Modify | `listOpenPo` |
| `apps/api/src/modules/application/forecast/rm/rm-forecast.controller.ts` | Modify | `listOpenPoHandler` |
| `apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts` | Modify | `GET /:rm_slug/open-po` **sebelum** `GET /:rm_slug` |
| `apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts` | Modify | Test helper bulanan + drill-down |
| `apps/api/src/test/forecast/rm/rm-forecast.mapper.test.ts` | Modify | Test argumen ke-13 |
| `apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts` | Modify | Test route + 401/403 + tanpa harga |
| `apps/web/src/features/forecast/rm/rm.service.ts` | Modify | `toParams` tidak meneruskan state UI `po_months`; tambah `listOpenPo` |
| `apps/web/src/features/forecast/rm/rm.queries.ts` | Modify | key + `queryOptions` `openPo`, normalize `po_months` |
| `apps/web/src/features/forecast/rm/use.rm.ts` | Modify | `po_months` di table state |
| `apps/web/src/features/forecast/rm/components/open-po-columns.ts` | **Create** | Derivasi periode kolom (pure function) |
| `apps/web/src/features/forecast/rm/components/planning-columns.tsx` | Modify | Kolom grid bulanan + `Total PO`, cabut sub-baris `Open PO:` |
| `apps/web/src/features/forecast/rm/components/columns.tsx` | Modify | Teruskan props baru ke `getPlanningColumns` |
| `apps/web/src/features/forecast/rm/components/open-po-dialog.tsx` | **Create** | Dialog drill-down read-only berpaginasi |
| `apps/web/src/features/forecast/rm/components/index.tsx` | Modify | State dialog, kontrol `po_months`, derivasi periode |
| `apps/web/src/test/forecast/rm/rm.service.test.ts` | Modify | Test `listOpenPo` |
| `apps/web/src/test/forecast/rm/components/open-po-columns.test.ts` | **Create** | Test derivasi periode |
| `apps/web/src/test/forecast/rm/components/planning-columns.test.tsx` | Modify | Test kolom baru + sub-baris lama hilang |
| `apps/web/src/test/forecast/rm/components/open-po-dialog.test.tsx` | **Create** | Test dialog |

---

# TRACK 0 — KONTRAK (fork point)

### TASK 1: Kontrak `@erp/shared`

**REQUIRED SKILL:** `backend-schema-dto`, `backend-type-safety`

**Files:**
- Modify: `packages/shared/src/forecast/rm/rm-forecast.schema.ts`
- Test: `packages/shared/src/forecast/rm/rm-forecast.schema.test.ts`

- [ ] **Step 1: Tulis test yang gagal**

Tambahkan di akhir `packages/shared/src/forecast/rm/rm-forecast.schema.test.ts`, **sebelum** kurung tutup `});` terakhir file:

```ts
  test("QueryForecastRm menerima po_months 1..12 dan menolak di luar rentang", () => {
    expect(QueryForecastRmSchema.safeParse({ po_months: 3 }).success).toBe(true);
    expect(QueryForecastRmSchema.safeParse({ po_months: "3" }).success).toBe(true);
    expect(QueryForecastRmSchema.safeParse({ po_months: 0 }).success).toBe(false);
    expect(QueryForecastRmSchema.safeParse({ po_months: 13 }).success).toBe(false);
    expect(QueryForecastRmSchema.safeParse({ po_months: "abc" }).success).toBe(false);
  });

  test("open_po_monthly menolak kuantitas negatif, bulan invalid, dan array > 36", () => {
    const entry = { month: 7, year: 2026, quantity: 100 };
    const shape = ResponseForecastRmSchema.shape.open_po_monthly;
    expect(shape.safeParse([entry]).success).toBe(true);
    expect(shape.safeParse([]).success).toBe(true);
    expect(shape.safeParse([{ ...entry, quantity: -1 }]).success).toBe(false);
    expect(shape.safeParse([{ ...entry, month: 13 }]).success).toBe(false);
    expect(shape.safeParse(Array.from({ length: 37 }, () => entry)).success).toBe(false);
  });

  test("QueryForecastRmOpenPo mewajibkan month dan year, take maksimal 100", () => {
    expect(QueryForecastRmOpenPoSchema.safeParse({ month: 7, year: 2026 }).success).toBe(true);
    expect(QueryForecastRmOpenPoSchema.safeParse({ month: "7", year: "2026", page: "2", take: "50" }).success).toBe(true);
    expect(QueryForecastRmOpenPoSchema.safeParse({ month: 7 }).success).toBe(false);
    expect(QueryForecastRmOpenPoSchema.safeParse({ month: 7, year: 2026, take: 101 }).success).toBe(false);
  });

  test("ResponseForecastRmOpenPo tidak mengizinkan status di luar Open PO", () => {
    const base = {
      po_slug: "po-2026-07-001",
      po_number: "PO-2607001",
      po_status: "ORDERED" as const,
      po_date: "2026-07-04",
      expected_delivery_date: null,
      supplier_name: "PT Contoh",
      ordered_qty: 100,
      received_qty: 20,
      open_qty: 80,
      uom: "KG",
    };
    const parsed = ResponseForecastRmOpenPoSchema.safeParse(base);
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.po_date).toBeInstanceOf(Date);
    expect(ResponseForecastRmOpenPoSchema.safeParse({ ...base, po_status: "DRAFT" }).success).toBe(false);
    expect(ResponseForecastRmOpenPoSchema.safeParse({ ...base, po_number: null }).success).toBe(true);
  });
```

Lalu tambahkan import yang dibutuhkan pada blok import di **atas** file yang sama (gabungkan ke daftar import `@erp/shared` yang sudah ada di file itu — jangan membuat statement import kedua dari modul yang sama):

```ts
  QueryForecastRmOpenPoSchema,
  ResponseForecastRmOpenPoSchema,
```

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

Run: `bun test packages/shared/src/forecast/rm/rm-forecast.schema.test.ts`
Expected: FAIL — `QueryForecastRmOpenPoSchema is not defined` / `Cannot find name 'QueryForecastRmOpenPoSchema'`.

- [ ] **Step 3: Tambah `po_months` ke `QueryForecastRmSchema`**

Di `packages/shared/src/forecast/rm/rm-forecast.schema.ts`, ganti baris terakhir field pada `QueryForecastRmSchema`:

```ts
  year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional(),
});
```

menjadi:

```ts
  year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional(),
  // Jumlah kolom bulan Open PO yang dirender, inklusif bulan anchor. Murni state UI:
  // `QueryForecastRmSchema` juga dipakai sebagai `validateSearch` route FE, jadi field ini
  // hidup di URL. Backend sengaja MENGABAIKANNYA — window bulanan ditentukan cap 24 bulan
  // historis di SQL, bukan oleh nilai ini. Default 3 diterapkan di FE `normalizeForecastRmQuery`.
  po_months: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
});
```

- [ ] **Step 4: Tambah `open_po_monthly` ke `ResponseForecastRmSchema`**

Tepat **sebelum** `export const ResponseForecastRmSchema = z.object({`, sisipkan:

```ts
const forecastRmOpenPoMonthSchema = z.object({
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2100),
  quantity: z.number().nonnegative(),
});
```

Lalu di dalam `ResponseForecastRmSchema`, ganti:

```ts
  open_po_quantity: z.number().nonnegative(),
```

menjadi:

```ts
  open_po_quantity: z.number().nonnegative(),
  // Sparse: hanya bulan dengan quantity > 0, dibatasi 24 bulan historis + 12 horizon.
  open_po_monthly: z.array(forecastRmOpenPoMonthSchema).max(36),
```

- [ ] **Step 5: Tambah schema drill-down**

Tepat **sebelum** `export const ResponseForecastRmRunSchema = z.object({`, sisipkan:

```ts
export const QueryForecastRmOpenPoSchema = z.object({
  month: zQueryNumber.pipe(z.number().int().min(1).max(12)),
  year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)),
  page: zQueryNumber.pipe(z.number().int().positive()).optional(),
  take: zQueryNumber.pipe(z.number().int().positive().max(100)).optional(),
});
export type QueryForecastRmOpenPoDTO = z.infer<typeof QueryForecastRmOpenPoSchema>;

export const ParamForecastRmOpenPoSchema = z.object({
  rm_slug: z.string().trim().min(1).max(150),
});
export type ParamForecastRmOpenPoDTO = z.infer<typeof ParamForecastRmOpenPoSchema>;

export const ResponseForecastRmOpenPoSchema = z.object({
  po_slug: z.string(),
  po_number: z.string().nullable(),
  po_status: z.enum(["ORDERED", "PARTIALLY_RECEIVED"]),
  po_date: zDate,
  expected_delivery_date: zDate.nullable(),
  supplier_name: z.string(),
  // ordered_qty sudah net dari cancelled_qty. open_qty adalah angka otoritatif;
  // selisih (ordered - received - open) adalah missing_qty yang tidak diekspos.
  ordered_qty: z.number().nonnegative(),
  received_qty: z.number().nonnegative(),
  open_qty: z.number().nonnegative(),
  uom: z.string().nullable(),
});
export type ResponseForecastRmOpenPoDTO = z.infer<typeof ResponseForecastRmOpenPoSchema>;
```

- [ ] **Step 6: Jalankan test untuk memastikan lulus**

Run: `bun test packages/shared/src/forecast/rm/rm-forecast.schema.test.ts`
Expected: PASS, semua test.

- [ ] **Step 7: Verifikasi tidak ada `z.coerce` dan typecheck bersih**

Run: `grep -rn "z\.coerce" packages/shared/src apps/api/src apps/web/src --include="*.ts" --include="*.tsx" | grep -v "\.test\." ; bun run --cwd packages/shared check`
Expected: grep tidak mengeluarkan baris apa pun; `check` exit 0.

- [ ] **Step 8: Commit**

```bash
git add packages/shared/src/forecast/rm/rm-forecast.schema.ts packages/shared/src/forecast/rm/rm-forecast.schema.test.ts
git commit -m "feat(shared): add Open PO monthly breakdown contract for Forecast RM"
```

> **Setelah commit ini, TRACK BE (TASK 2) dan TRACK FE (TASK 7) berjalan paralel.**

---

# TRACK BE

### TASK 2: Helper `fetchOpenPoMonthlyMap`

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Files:**
- Modify: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts` (sisipkan setelah `fetchOpenPoQuantityMap`, sekitar baris 79)
- Test: `apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts`

- [ ] **Step 1: Tulis test yang gagal**

Di `apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts`, di dalam `describe("Forecast RM Open PO batched read", ...)`, tambahkan test berikut **setelah** test `"feeds page-wide Open PO aggregate into list rows with one aggregate query"`:

```ts
    test("breaks Open PO down by po_date month and reconciles with the total", async () => {
        await seedOpenForecast();
        const result = await getForecastRm(prisma, {
            page: 1,
            take: 25,
            start_year: ANCHOR.year,
            start_month: ANCHOR.month,
        });
        const bySlug = new Map(result.items.map((row) => [row.rm_slug, row]));

        const rowA = bySlug.get("rm-open-a");
        expect(rowA?.open_po_monthly).toEqual([
            { month: 5, year: 2026, quantity: 20 },
            { month: 7, year: 2026, quantity: 70 },
        ]);
        expect(rowA?.open_po_monthly.reduce((sum, m) => sum + m.quantity, 0)).toBe(
            rowA?.open_po_quantity,
        );

        const rowB = bySlug.get("rm-open-b");
        expect(rowB?.open_po_monthly).toEqual([
            { month: 7, year: 2026, quantity: 35 },
        ]);
        expect(rowB?.open_po_monthly.reduce((sum, m) => sum + m.quantity, 0)).toBe(
            rowB?.open_po_quantity,
        );
    });

    test("keeps monthly buckets aligned with the total after missing and reversal netting", async () => {
        await seedOpenForecast({ withMissingReversal: true });
        const result = await getForecastRmDetail(
            prisma,
            "rm-open-a",
            ANCHOR.month,
            ANCHOR.year,
        );
        // Juli: 100 - 10 cancelled - 20 received - (20 missing - 5 reversed) = 55. Mei: 20.
        expect(result.open_po_monthly).toEqual([
            { month: 5, year: 2026, quantity: 20 },
            { month: 7, year: 2026, quantity: 55 },
        ]);
        expect(
            result.open_po_monthly.reduce((sum, m) => sum + m.quantity, 0),
        ).toBe(result.open_po_quantity);
    });

    test("drops PO older than the 24 month history cap from the breakdown but not from the total", async () => {
        const { rmA } = await seedOpenForecast();
        // Geser PO Mei 2026 ke Mei 2023 — di luar cap 24 bulan dari anchor Agu 2026.
        await prisma.purchaseOrder.update({
            where: { slug: "po-open-a-old" },
            data: { po_date: new Date("2023-05-01T00:00:00.000Z") },
        });
        expect(rmA).toBe("rm-open-a");

        const result = await getForecastRmDetail(
            prisma,
            "rm-open-a",
            ANCHOR.month,
            ANCHOR.year,
        );
        expect(result.open_po_quantity).toBe(90);
        expect(result.open_po_monthly).toEqual([
            { month: 7, year: 2026, quantity: 70 },
        ]);
    });
```

- [ ] **Step 1b: Perbarui assertion `rawCalls` pada test yang sudah ada**

`getForecastRm` saat ini mengeluarkan **satu** query raw (`fetchOpenPoQuantityMap`); `fetchBomSalesMap`
memakai `findMany`/`groupBy` saja. Task ini menambahkan raw query kedua ke `Promise.all` yang sama,
sehingga test **yang sekarang hijau** akan gagal bila assertion-nya tidak ikut diperbarui.

Di test `"feeds page-wide Open PO aggregate into list rows with one aggregate query"`
(`apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts:311`), ganti:

```ts
        expect(rawCalls).toBe(1);
```

menjadi:

```ts
        // 1 = agregat Open PO total, 1 = agregat Open PO per bulan. Keduanya batched per halaman.
        expect(rawCalls).toBe(2);
```

Ganti juga judul test agar tidak menyesatkan:

```ts
    test("feeds page-wide Open PO aggregates into list rows with two batched queries", async () => {
```

> Jangan menaikkan angka ini lagi di task berikutnya. Bila suatu saat `rawCalls` bertambah tanpa
> alasan batching yang jelas, itu sinyal N+1 — perbaiki query-nya, bukan assertion-nya.

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

Run: `bun run --cwd apps/api test src/test/forecast/rm/rm-forecast.read.shared.test.ts -t "breaks Open PO down"`
Expected: FAIL — `open_po_monthly` `undefined` (belum ada di response).

- [ ] **Step 3a: Ekstrak predikat Open PO menjadi fragment bersama**

Setelah task ini, ekspresi "Open PO" hidup di tiga query (`fetchOpenPoQuantityMap`,
`fetchOpenPoMonthlyMap`, dan `getForecastRmOpenPo` di TASK 4). Invariant
`Σ open_po_monthly == open_po_quantity` hanya benar selama ketiganya identik, dan drift tidak
akan memunculkan test merah pada query manapun secara individual. Ekstrak dulu, baru tulis query baru.

Di `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts`, sisipkan
**tepat sebelum** `const fetchOpenPoQuantityMap = async (`:

```ts
/**
 * Definisi tunggal "Open PO". Dipakai `fetchOpenPoQuantityMap`, `fetchOpenPoMonthlyMap`,
 * dan `getForecastRmOpenPo` — ketiganya wajib memakai fragment ini agar
 * `Σ open_po_monthly == open_po_quantity` dan baris drill-down tetap rekonsiliasi.
 * Alias yang diasumsikan: `po` = purchase_orders, `pri` = purchase_receipt_items,
 * `si` = scoped_items, `rt` = receipt_totals.
 */
const OPEN_PO_STATUS = Prisma.sql`po.status IN ('ORDERED', 'PARTIALLY_RECEIVED')`;

const RECEIPT_NET_TOTALS = Prisma.sql`
    COALESCE(SUM(
        CASE
            WHEN pri.type = 'RECEIPT' THEN pri.qty
            WHEN pri.type = 'REVERSAL' THEN -pri.qty
            ELSE 0
        END
    ), 0) AS net_received_qty,
    COALESCE(SUM(
        CASE
            WHEN pri.type = 'RECEIPT' THEN pri.missing_qty
            WHEN pri.type = 'REVERSAL' THEN -pri.missing_qty
            ELSE 0
        END
    ), 0) AS net_missing_qty`;

const OPEN_QTY_EXPR = Prisma.sql`GREATEST(
    si.ordered_qty - si.cancelled_qty - COALESCE(rt.net_received_qty, 0)
    - COALESCE(rt.net_missing_qty, 0),
    0
)`;
```

Lalu ubah `fetchOpenPoQuantityMap` yang sudah ada agar memakai ketiganya — ganti
`AND po.status IN ('ORDERED', 'PARTIALLY_RECEIVED')` menjadi `AND ${OPEN_PO_STATUS}`, ganti kedua
blok `COALESCE(SUM(CASE ...))` di `receipt_totals` menjadi `${RECEIPT_NET_TOTALS}`, dan ganti blok
`GREATEST(...)` di `SELECT` menjadi `${OPEN_QTY_EXPR}`. Perilaku tidak berubah; test yang ada
harus tetap hijau.

Run: `bun run --cwd apps/api test src/test/forecast/rm/rm-forecast.read.shared.test.ts`
Expected: PASS — refactor murni, sebelum helper baru ditambahkan.

- [ ] **Step 3: Implementasi helper**

Di file yang sama, sisipkan **tepat setelah** penutup `fetchOpenPoQuantityMap` (setelah baris `};` yang mengakhiri fungsi itu):

```ts
const OPEN_PO_HISTORY_MONTHS = 24;

type OpenPoMonthlyRow = {
    rm_id: string;
    year: number;
    month: number;
    open_po_quantity: Prisma.Decimal;
};

type OpenPoMonthly = ResponseForecastRmDTO["open_po_monthly"];

const fetchOpenPoMonthlyMap = async (
    db: ForecastRmReadDb,
    rmIds: string[],
    anchorYear: number,
    anchorMonth: number,
): Promise<Map<string, OpenPoMonthly>> => {
    if (rmIds.length === 0) return new Map();

    const floor = shiftMonth(anchorYear, anchorMonth, -OPEN_PO_HISTORY_MONTHS);
    const historyFloor = monthDate(floor.year, floor.month);

    const rows = await db.$queryRaw<OpenPoMonthlyRow[]>(Prisma.sql`
        WITH scoped_items AS (
            SELECT
                poi.id,
                poi.rm_id,
                poi.ordered_qty,
                poi.cancelled_qty,
                EXTRACT(YEAR FROM po.po_date)::int AS po_year,
                EXTRACT(MONTH FROM po.po_date)::int AS po_month
            FROM purchase_order_items poi
            JOIN purchase_orders po ON po.id = poi.po_id
            WHERE poi.rm_id IN (${Prisma.join(rmIds)})
              AND ${OPEN_PO_STATUS}
              AND po.po_date >= ${historyFloor}
        ),
        receipt_totals AS (
            SELECT
                pri.po_item_id,
                ${RECEIPT_NET_TOTALS}
            FROM purchase_receipt_items pri
            JOIN scoped_items si ON si.id = pri.po_item_id
            GROUP BY pri.po_item_id
        ),
        monthly AS (
            SELECT
                si.rm_id,
                si.po_year AS year,
                si.po_month AS month,
                COALESCE(SUM(${OPEN_QTY_EXPR}), 0) AS open_po_quantity
            FROM scoped_items si
            LEFT JOIN receipt_totals rt ON rt.po_item_id = si.id
            GROUP BY si.rm_id, si.po_year, si.po_month
        )
        SELECT monthly.rm_id, monthly.year, monthly.month, monthly.open_po_quantity
        FROM monthly
        WHERE monthly.open_po_quantity > 0
        ORDER BY monthly.rm_id, monthly.year, monthly.month
    `);

    const result = new Map<string, OpenPoMonthly>();
    for (const row of rows) {
        const bucket = result.get(row.rm_id) ?? [];
        bucket.push({
            month: Number(row.month),
            year: Number(row.year),
            quantity: Number(row.open_po_quantity),
        });
        result.set(row.rm_id, bucket);
    }
    return result;
};
```

- [ ] **Step 4: Panggil helper di `getForecastRm`**

Di `getForecastRm`, ubah destructuring dan isi `Promise.all` (sekitar baris 288). Ganti:

```ts
    const [forecasts, safetyStocks, currentStockRows, salesHistoryMap, preferredMap, recipeAvgMap, workOrders, openPoByRm] =
        await Promise.all([
```

menjadi:

```ts
    const [forecasts, safetyStocks, currentStockRows, salesHistoryMap, preferredMap, recipeAvgMap, workOrders, openPoByRm, openPoMonthlyByRm] =
        await Promise.all([
```

Lalu ganti elemen terakhir array:

```ts
            fetchOpenPoQuantityMap(db, rmIds),
        ]);
```

menjadi:

```ts
            fetchOpenPoQuantityMap(db, rmIds),
            fetchOpenPoMonthlyMap(db, rmIds, anchorYear, anchorMonth),
        ]);
```

Dan pada pemanggilan `buildForecastRmResponse` di fungsi yang sama, ganti:

```ts
            openPoByRm.get(rm.id) ?? 0,
        ),
    );
```

menjadi:

```ts
            openPoByRm.get(rm.id) ?? 0,
            openPoMonthlyByRm.get(rm.id) ?? [],
        ),
    );
```

- [ ] **Step 5: Panggil helper di `getForecastRmDetail`**

Di `getForecastRmDetail`, ganti:

```ts
    const [forecasts, safetyStocks, currentStockRows, salesHistoryMap, preferredMap, recipeAvgMap, workOrder, openPoByRm] =
        await Promise.all([
```

menjadi:

```ts
    const [forecasts, safetyStocks, currentStockRows, salesHistoryMap, preferredMap, recipeAvgMap, workOrder, openPoByRm, openPoMonthlyByRm] =
        await Promise.all([
```

Ganti elemen terakhir array:

```ts
            fetchOpenPoQuantityMap(db, [rm_id]),
        ]);
```

menjadi:

```ts
            fetchOpenPoQuantityMap(db, [rm_id]),
            fetchOpenPoMonthlyMap(db, [rm_id], year, month),
        ]);
```

Dan pada `return buildForecastRmResponse(...)`, ganti:

```ts
        openPoByRm.get(rm_id) ?? 0,
    );
};
```

menjadi:

```ts
        openPoByRm.get(rm_id) ?? 0,
        openPoMonthlyByRm.get(rm_id) ?? [],
    );
};
```

> Argumen ke-13 belum diterima mapper — TASK 3 yang menambahkannya. Test masih merah setelah step ini; itu diharapkan.

- [ ] **Step 6: Verifikasi test masih gagal karena mapper, bukan karena SQL**

Run: `bun run --cwd apps/api test src/test/forecast/rm/rm-forecast.read.shared.test.ts -t "breaks Open PO down"`
Expected: FAIL — TypeScript menolak argumen ke-13 (`Expected 12 arguments, but got 13`). SQL tidak boleh melempar error.

- [ ] **Step 7: Commit (WIP diizinkan, dilanjutkan TASK 3)**

Jangan commit di sini. Lanjut langsung ke TASK 3, commit bersama di TASK 3 Step 5.

---

### TASK 3: `buildForecastRmResponse` argumen ke-13

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Files:**
- Modify: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts:46-59` dan blok `return`
- Test: `apps/api/src/test/forecast/rm/rm-forecast.mapper.test.ts`

- [ ] **Step 1: Tulis test yang gagal**

Di `apps/api/src/test/forecast/rm/rm-forecast.mapper.test.ts`, tambahkan test berikut sebagai test terakhir di dalam `describe("buildForecastRmResponse", ...)`:

```ts
    test("passes open_po_monthly through and defaults it to an empty array", () => {
        const rm: SelectedRM = {
            id: "rm-monthly",
            slug: "rm-monthly",
            barcode: null,
            name: "RM Monthly",
            forecast_param: null,
        };
        // Argumen ditulis eksplisit, bukan lewat spread. `f(...args, 35)` gagal compile:
        // dengan `as const` → TS4104 (readonly tuple ke parameter mutable), tanpa `as const`
        // → TS2556 (spread wajib bertipe tuple).
        const build = (
            openPoQuantity: number,
            openPoMonthly?: ResponseForecastRmDTO["open_po_monthly"],
        ) =>
            buildForecastRmResponse(
                rm,
                [{ month: 8, year: 2026 }],
                [],
                new Map(),
                [{ month: 7, year: 2026, actual_sales: 0 }],
                50,     // currentStock
                null,   // leadTime
                0,      // moq
                0,      // recipeSafetyStockAvg
                null,   // workOrder
                false,  // fgForecastActive
                openPoQuantity,
                ...(openPoMonthly === undefined ? [] : [openPoMonthly] as const),
            );

        const withoutMonthly = build(35);
        expect(withoutMonthly.open_po_monthly).toEqual([]);
        expect(withoutMonthly.open_po_quantity).toBe(35);

        const monthly = [
            { month: 5, year: 2026, quantity: 20 },
            { month: 7, year: 2026, quantity: 15 },
        ];
        const withMonthly = build(35, monthly);
        expect(withMonthly.open_po_monthly).toEqual(monthly);
        // available_stock tetap berasal dari open_po_quantity, bukan dari jumlah bulanan.
        expect(withMonthly.available_stock).toBe(withMonthly.net_stock + 35);
    });
```

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

Run: `bun run --cwd apps/api test src/test/forecast/rm/rm-forecast.mapper.test.ts -t "passes open_po_monthly"`
Expected: FAIL — `Expected 12 arguments, but got 13`.

- [ ] **Step 3: Tambah parameter ke-13**

Di `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts`, ganti:

```ts
    fgForecastActive = false,
    openPoQuantity = 0,
): ResponseForecastRmDTO {
```

menjadi:

```ts
    fgForecastActive = false,
    openPoQuantity = 0,
    openPoMonthly: ResponseForecastRmDTO["open_po_monthly"] = [],
): ResponseForecastRmDTO {
```

- [ ] **Step 4: Tambah field ke objek return**

Di file yang sama, pada objek `return`, ganti:

```ts
        open_po_quantity: openPoQuantity,
```

menjadi:

```ts
        open_po_quantity: openPoQuantity,
        open_po_monthly: openPoMonthly,
```

- [ ] **Step 5: Jalankan seluruh test unit BE terkait**

Run: `bun run --cwd apps/api test src/test/forecast/rm/rm-forecast.mapper.test.ts src/test/forecast/rm/rm-forecast.read.shared.test.ts`
Expected: PASS semua, termasuk tiga test dari TASK 2.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts apps/api/src/test/forecast/rm/rm-forecast.mapper.test.ts
git commit -m "feat(forecast-rm): break Open PO quantity down by po_date month"
```

---

### TASK 4: Query drill-down `getForecastRmOpenPo`

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Files:**
- Modify: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts` (fungsi baru diekspor di akhir file)
- Test: `apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts`

- [ ] **Step 1: Tulis test yang gagal**

Tambahkan `describe` baru di akhir `apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts`:

```ts
describe("getForecastRmOpenPo drill-down", () => {
    test("lists only open PO lines inside the requested month", async () => {
        await seedOpenForecast();
        const result = await getForecastRmOpenPo(prisma, "rm-open-a", {
            month: 7,
            year: 2026,
            page: 1,
            take: 25,
        });

        expect(result.total).toBe(1);
        expect(result.items).toHaveLength(1);
        const line = result.items[0]!;
        expect(line.po_slug).toBe("po-open-a");
        expect(line.po_status).toBe("PARTIALLY_RECEIVED");
        expect(line.supplier_name).toBe("Open Supplier");
        expect(line.ordered_qty).toBe(90);
        expect(line.received_qty).toBe(20);
        expect(line.open_qty).toBe(70);
        expect(line.po_date).toBeInstanceOf(Date);
        expect(line).not.toHaveProperty("unit_price");
        expect(line).not.toHaveProperty("currency");
    });

    test("returns an empty page for a month without open PO", async () => {
        await seedOpenForecast();
        const result = await getForecastRmOpenPo(prisma, "rm-open-a", {
            month: 6,
            year: 2026,
            page: 1,
            take: 25,
        });
        expect(result.total).toBe(0);
        expect(result.items).toEqual([]);
    });

    test("throws NotFoundError for an unknown RM slug", async () => {
        await seedOpenForecast();
        await expect(
            getForecastRmOpenPo(prisma, "rm-tidak-ada", { month: 7, year: 2026 }),
        ).rejects.toThrow("RM tidak ditemukan / tidak eligible forecast");
    });
});
```

Tambahkan `getForecastRmOpenPo` ke daftar import dari `rm-forecast.read.shared.js` di kepala file test.

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

Run: `bun run --cwd apps/api test src/test/forecast/rm/rm-forecast.read.shared.test.ts -t "drill-down"`
Expected: FAIL — `getForecastRmOpenPo is not a function` / error TypeScript export tidak ditemukan.

- [ ] **Step 3: Implementasi fungsi**

Tambahkan di **akhir** `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts`:

```ts
type OpenPoLineRow = {
    po_slug: string;
    po_number: string | null;
    po_status: "ORDERED" | "PARTIALLY_RECEIVED";
    po_date: Date;
    expected_delivery_date: Date | null;
    supplier_name: string;
    ordered_qty: Prisma.Decimal;
    received_qty: Prisma.Decimal;
    open_qty: Prisma.Decimal;
    uom: string | null;
    total_count: number;
};

export const getForecastRmOpenPo = async (
    db: ForecastRmReadDb,
    rmSlug: string,
    query: QueryForecastRmOpenPoDTO,
): Promise<
    PaginatedResponse<ResponseForecastRmOpenPoDTO, QueryForecastRmOpenPoDTO>
> => {
    const rm = await db.rawMaterial.findFirst({
        where: { slug: rmSlug, deleted_at: null, is_others: false },
        select: { id: true },
    });
    if (!rm) throw new NotFoundError("RM tidak ditemukan / tidak eligible forecast");

    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 25));
    const monthStart = monthDate(query.year, query.month);
    const next = shiftMonth(query.year, query.month, 1);
    const monthEnd = monthDate(next.year, next.month);

    const rows = await db.$queryRaw<OpenPoLineRow[]>(Prisma.sql`
        WITH scoped_items AS (
            SELECT
                poi.id,
                poi.ordered_qty,
                poi.cancelled_qty,
                poi.rm_uom_snapshot,
                po.slug AS po_slug,
                po.po_number,
                po.status::text AS po_status,
                po.po_date,
                -- Tanggal per baris lebih spesifik daripada tanggal header; dialog menampilkan
                -- baris item, jadi baris yang punya tanggalnya sendiri harus menang.
                COALESCE(poi.expected_delivery_date, po.expected_delivery_date)
                    AS expected_delivery_date,
                s.name AS supplier_name
            FROM purchase_order_items poi
            JOIN purchase_orders po ON po.id = poi.po_id
            JOIN suppliers s ON s.id = po.supplier_id
            WHERE poi.rm_id = ${rm.id}
              AND ${OPEN_PO_STATUS}
              AND po.po_date >= ${monthStart}
              AND po.po_date < ${monthEnd}
        ),
        receipt_totals AS (
            SELECT
                pri.po_item_id,
                ${RECEIPT_NET_TOTALS}
            FROM purchase_receipt_items pri
            JOIN scoped_items si ON si.id = pri.po_item_id
            GROUP BY pri.po_item_id
        ),
        lines AS (
            SELECT
                si.id AS po_item_id,
                si.po_slug,
                si.po_number,
                si.po_status,
                si.po_date,
                si.expected_delivery_date,
                si.supplier_name,
                si.rm_uom_snapshot AS uom,
                si.ordered_qty - si.cancelled_qty AS ordered_qty,
                COALESCE(rt.net_received_qty, 0) AS received_qty,
                ${OPEN_QTY_EXPR} AS open_qty
            FROM scoped_items si
            LEFT JOIN receipt_totals rt ON rt.po_item_id = si.id
        )
        SELECT
            lines.po_slug,
            lines.po_number,
            lines.po_status,
            lines.po_date,
            lines.expected_delivery_date,
            lines.supplier_name,
            lines.uom,
            lines.ordered_qty,
            lines.received_qty,
            lines.open_qty,
            COUNT(*) OVER()::int AS total_count
        FROM lines
        WHERE lines.open_qty > 0
        -- `po_item_id` sebagai tiebreaker: `po_number` nullable, jadi dua PO di tanggal yang sama
        -- tanpa nomor akan berurutan non-deterministik dan baris bisa dobel/hilang antar halaman.
        ORDER BY lines.po_date ASC, lines.po_number ASC NULLS LAST, lines.po_item_id ASC
        LIMIT ${take} OFFSET ${skip}
    `);

    const items: ResponseForecastRmOpenPoDTO[] = rows.map((row) => ({
        po_slug: row.po_slug,
        po_number: row.po_number,
        po_status: row.po_status,
        po_date: row.po_date,
        expected_delivery_date: row.expected_delivery_date,
        supplier_name: row.supplier_name,
        ordered_qty: Number(row.ordered_qty),
        received_qty: Number(row.received_qty),
        open_qty: Number(row.open_qty),
        uom: row.uom,
    }));

    return {
        items,
        total: rows[0]?.total_count ?? 0,
        page,
        take,
        query,
    };
};
```

- [ ] **Step 4: Tambah import type yang dibutuhkan**

Di kepala `rm-forecast.read.shared.ts`, ganti blok import type dari `@erp/shared`:

```ts
import type {
    QueryForecastRmDTO,
    ResponseForecastRmDTO,
} from "@erp/shared/forecast/rm/rm-forecast.schema";
```

menjadi:

```ts
import type {
    QueryForecastRmDTO,
    QueryForecastRmOpenPoDTO,
    ResponseForecastRmDTO,
    ResponseForecastRmOpenPoDTO,
} from "@erp/shared/forecast/rm/rm-forecast.schema";
```

- [ ] **Step 5: Jalankan test untuk memastikan lulus**

Run: `bun run --cwd apps/api test src/test/forecast/rm/rm-forecast.read.shared.test.ts`
Expected: PASS semua.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts
git commit -m "feat(forecast-rm): add paginated Open PO drill-down read query"
```

---

### TASK 5: Service, controller, dan route drill-down

**REQUIRED SKILL:** `backend-controller-routes`, `rbac-permissions`, `backend-type-safety`

**Files:**
- Modify: `apps/api/src/modules/application/forecast/rm/rm-forecast.schema.ts`
- Modify: `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts`
- Modify: `apps/api/src/modules/application/forecast/rm/rm-forecast.controller.ts`
- Modify: `apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts`

- [ ] **Step 1: Re-export schema di layer API**

Di `apps/api/src/modules/application/forecast/rm/rm-forecast.schema.ts`, tambahkan ke daftar export yang sudah ada (sebelum `} from "@erp/shared/...";`):

```ts
    QueryForecastRmOpenPoSchema,
    ParamForecastRmOpenPoSchema,
    ResponseForecastRmOpenPoSchema,
    type QueryForecastRmOpenPoDTO,
    type ParamForecastRmOpenPoDTO,
    type ResponseForecastRmOpenPoDTO,
```

- [ ] **Step 2: Tambah fungsi service**

Di `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts`, tambahkan **tepat setelah** `export const detail = ...`:

```ts
export const listOpenPo = async (
    rm_slug: string,
    query: QueryForecastRmOpenPoDTO,
): Promise<
    PaginatedResponse<ResponseForecastRmOpenPoDTO, QueryForecastRmOpenPoDTO>
> => getForecastRmOpenPo(prisma, rm_slug, query);
```

Tambahkan `getForecastRmOpenPo` ke import dari `./internal/rm-forecast.read.shared.js`, serta `QueryForecastRmOpenPoDTO` dan `ResponseForecastRmOpenPoDTO` ke import type dari `./rm-forecast.schema.js` di file yang sama.

- [ ] **Step 3: Tambah handler controller**

Di `apps/api/src/modules/application/forecast/rm/rm-forecast.controller.ts`, tambahkan **tepat setelah** `detailHandler`:

```ts
export const listOpenPoHandler = async (c: Context) => {
    const { rm_slug } = getValidated<ParamForecastRmOpenPoDTO>(c, "param");
    const query = getValidated<QueryForecastRmOpenPoDTO>(c, "query");
    return sendSuccess(c, await rmForecastService.listOpenPo(rm_slug, query), 200);
};
```

Tambahkan `ParamForecastRmOpenPoDTO` dan `QueryForecastRmOpenPoDTO` ke blok `import type { ... } from "./rm-forecast.schema.js";` yang sudah ada.

- [ ] **Step 4: Daftarkan route SEBELUM `/:rm_slug`**

Di `apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts`, sisipkan blok berikut **tepat sebelum** komentar `// Parameterized routes last`:

```ts
// Lebih spesifik daripada GET /:rm_slug — wajib didaftarkan lebih dulu.
rmForecastRoute.get(
    "/:rm_slug/open-po",
    requirePerm("forecast:rm:read"),
    validate("param", ParamForecastRmOpenPoSchema, 400),
    validate("query", QueryForecastRmOpenPoSchema, 400),
    listOpenPoHandler,
);

```

Tambahkan `ParamForecastRmOpenPoSchema` dan `QueryForecastRmOpenPoSchema` ke import dari `@erp/shared/forecast/rm/rm-forecast.schema`, dan `listOpenPoHandler` ke import dari `./rm-forecast.controller.js`.

- [ ] **Step 5: Verifikasi typecheck**

Run: `bun run --cwd apps/api gate`
Expected: exit 0, tanpa error TypeScript. (`check` = `check:conventions && check:arch` saja — tidak menjalankan `tsc`; `gate` menambahkan `typecheck`.)

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/modules/application/forecast/rm/rm-forecast.schema.ts apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts apps/api/src/modules/application/forecast/rm/rm-forecast.controller.ts apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts
git commit -m "feat(forecast-rm): expose GET /forecast/rm/:rm_slug/open-po"
```

---

### TASK 6: Test integrasi route

**REQUIRED SKILL:** `backend-testing`, `rbac-permissions`

**Files:**
- Test: `apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts`

- [ ] **Step 1: Daftarkan endpoint baru ke matriks auth**

Di `apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts`, tambahkan entri berikut ke array `endpointAuthCases`, **setelah** entri `work orders`:

```ts
    { name: "open po drill-down", path: "/api/app/forecast/rm/kain-katun-route/open-po?month=1&year=2026", method: "GET" as const, deniedToken: () => noPermToken },
```

- [ ] **Step 2: Tulis test perilaku endpoint**

Tambahkan `describe` baru di akhir file:

```ts
describe("GET /api/app/forecast/rm/:rm_slug/open-po", () => {
    test("200 with a canonical paginated envelope and no price fields", async () => {
        // Maks 8 karakter: `Supplier.code` = `FC-RMS-` + suffix dan kolomnya `@db.VarChar(15)`.
        const suffix = "OPODRIL";
        const rm = await seedRmWithHistory(suffix);
        const supplier = await prisma.supplier.findUnique({
            where: { code: `${SUPPLIER_PREFIX}${suffix}` },
        });
        if (!supplier) throw new Error("Open PO drill-down fixture supplier was not seeded");

        await prisma.purchaseOrder.create({
            data: {
                slug: `${PO_PREFIX}${suffix}`,
                po_number: "PO-FRM-DRILL",
                supplier_id: supplier.id,
                source: "MANUAL",
                status: "ORDERED",
                currency: "IDR",
                exchange_rate: 1,
                po_date: new Date("2026-01-02T00:00:00.000Z"),
                total_amount: 40_000,
                total_amount_idr: 40_000,
                created_by: ROUTE_ACTOR_EMAIL,
                updated_by: ROUTE_ACTOR_EMAIL,
                items: {
                    create: [{
                        slug: `${PO_PREFIX}${suffix}-ITEM`,
                        rm_id: rm.id,
                        rm_code_snapshot: rm.barcode,
                        rm_name_snapshot: rm.name,
                        rm_uom_snapshot: "KG",
                        ordered_qty: 40,
                        cancelled_qty: 0,
                        manual_qty: 40,
                        unit_price: 1000,
                    }],
                },
            },
        });

        const res = await app.request(
            `/api/app/forecast/rm/${rm.slug}/open-po?month=1&year=2026&page=1&take=25`,
            { headers: auth(readToken) },
        );
        expect(res.status).toBe(200);

        const body = await res.json();
        expect(body.data.total).toBe(1);
        expect(body.data.page).toBe(1);
        expect(
            ResponseForecastRmOpenPoSchema.array().safeParse(body.data.items).success,
        ).toBe(true);
        expect(QueryForecastRmOpenPoSchema.safeParse(body.data.query).success).toBe(true);

        const serialized = JSON.stringify(body.data.items);
        expect(serialized).not.toContain("unit_price");
        expect(serialized).not.toContain("total_amount");
        expect(serialized).not.toContain("currency");
    });

    test("400 when month or year is missing", async () => {
        const res = await app.request(
            "/api/app/forecast/rm/kain-katun-route/open-po?month=1",
            { headers: auth(readToken) },
        );
        expect(res.status).toBe(400);
    });

    test("404 for an unknown RM slug — the route is not swallowed by GET /:rm_slug", async () => {
        const res = await app.request(
            "/api/app/forecast/rm/rm-yang-tidak-ada/open-po?month=1&year=2026",
            { headers: auth(readToken) },
        );
        expect(res.status).toBe(404);
    });
});
```

Tambahkan `QueryForecastRmOpenPoSchema` dan `ResponseForecastRmOpenPoSchema` ke import dari `@erp/shared/forecast/rm/rm-forecast.schema` di kepala file.

> Cakupan spec §7.1 baris "`GET /forecast/rm` mengembalikan `open_po_monthly` valid terhadap schema"
> sudah terpenuhi tanpa test baru: file ini memvalidasi tiap row list dengan
> `ResponseForecastRmSchema.safeParse(row)` (baris ~259) dan `items: ResponseForecastRmSchema.array()`
> (baris ~38). Setelah `open_po_monthly` menjadi field wajib di TASK 1, assertion itu otomatis
> menjadi gagal bila service tidak mengirimnya. Jangan menambah test duplikat.

- [ ] **Step 3: Jalankan test**

Run: `bun run --cwd apps/api test src/test/forecast/rm/rm-forecast.routes.test.ts`
Expected: PASS semua, termasuk `open po drill-down: 401 without a token` dan `open po drill-down: 403 without its exact permission (is_system: false)` yang dihasilkan otomatis oleh loop `endpointAuthCases`.

- [ ] **Step 4: Jalankan gate BE penuh**

Run: `bun run --cwd apps/api test src/test/forecast/rm/ src/test/arch/`
Expected: PASS. `purchase-po-contract-boundary.test.ts` tetap hijau tanpa dimodifikasi.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts
git commit -m "test(forecast-rm): cover Open PO drill-down route auth, shape, and 404"
```

---

# TRACK FE — mulai paralel dengan TASK 2, setelah TASK 1 di-commit

### TASK 7: Service layer

**REQUIRED SKILL:** `frontend-service`, `frontend-type-safety`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/forecast/rm/rm.service.ts`
- Modify: 6 fixture test yang mendeklarasikan `ResponseForecastRmDTO` (lihat Step 0)
- Test: `apps/web/src/test/forecast/rm/rm.service.test.ts`

- [ ] **Step 0: Perbaiki fixture FE yang rusak oleh field wajib `open_po_monthly`**

`open_po_monthly` wajib (bukan `.optional()`), dan `apps/web/tsconfig.json` meng-include
`**/*.ts` + `**/*.tsx`, jadi setiap fixture bertipe `ResponseForecastRmDTO` langsung gagal
`tsc --noEmit` begitu TASK 1 di-commit. `vitest` tidak typecheck, sehingga kerusakan ini baru
muncul di gate TASK 13 kalau tidak dikerjakan sekarang.

Tambahkan `open_po_monthly: [],` tepat setelah baris `open_po_quantity:` pada **enam** file berikut:

| File | Baris `open_po_quantity` |
|---|---|
| `apps/web/src/test/forecast/rm/components/columns.test.tsx` | ~29 |
| `apps/web/src/test/forecast/rm/components/safety-ratio-dialog.test.tsx` | ~28 |
| `apps/web/src/test/forecast/rm/components/safety-ratio-state.test.ts` | ~31 |
| `apps/web/src/test/forecast/rm/components/forecast-month-cell.test.tsx` | ~72 |
| `apps/web/src/test/forecast/rm/components/work-order-dialog.test.tsx` | ~45 |
| `apps/web/src/test/forecast/rm/components/planning-columns.test.tsx` | ~45 |

`index.test.tsx` ditangani TASK 12 (mock-nya
objek polos tanpa anotasi tipe, jadi tidak memutus `tsc` — tetap butuh field itu agar
`deriveOpenPoPeriods` tidak menerima `undefined` saat runtime).

Verifikasi cakupannya lengkap sebelum lanjut:

```bash
grep -rln "ResponseForecastRmDTO" apps/web/src | xargs grep -Ln "open_po_monthly" | grep test
```
Expected **setelah Step 0**: tersisa tepat satu file — `add-ratio-popover.test.tsx` (hanya memakai
`ResponseForecastRmDTO["monthly_data"][number]`, tidak terpengaruh). Sebelum Step 0 perintah ini
mengeluarkan tujuh file.

Run: `bun run --cwd apps/web typecheck`
Expected: exit 0.

- [ ] **Step 1: Tulis test yang gagal**

Tambahkan di dalam `describe("forecastRmService", ...)` pada `apps/web/src/test/forecast/rm/rm.service.test.ts`:

```ts
    test("list() does not send po_months over the wire — it is UI-only state", async () => {
        apiFetchMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} } as never);
        await forecastRmService.list({ page: 1, take: 25, po_months: 3 });
        const [, options] = apiFetchMock.mock.calls.at(-1)!;
        expect(options.searchParams).not.toHaveProperty("po_months");
    });

    test("listOpenPo() GETs the drill-down endpoint with the period", async () => {
        apiFetchMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} } as never);
        await forecastRmService.listOpenPo("kain-katun", { month: 7, year: 2026, page: 1, take: 25 });
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/forecast/rm/kain-katun/open-po",
            expect.objectContaining({ searchParams: expect.objectContaining({ month: 7, year: 2026 }) }),
        );
    });

    test("listOpenPo() rejects items that violate the shared response schema", async () => {
        apiFetchMock.mockResolvedValue({ items: [{ po_slug: "x" }], total: 1, page: 1, take: 25, query: {} } as never);
        await expect(
            forecastRmService.listOpenPo("kain-katun", { month: 7, year: 2026 }),
        ).rejects.toThrow();
    });
```

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

Run: `bun run --cwd apps/web test rm.service.test.ts`
Expected: FAIL — `forecastRmService.listOpenPo is not a function`.

- [ ] **Step 3: Jangan tambahkan `po_months` ke `toParams`**

`toParams` **tidak diubah**. `po_months` hanya mengatur jumlah kolom yang dirender FE; backend
tidak membacanya (window bulanan dibatasi cap 24 bulan historis di SQL). Mengirimnya sebagai
query string akan membuat kontrak API berbohong — parameter diterima validator lalu dibuang.

Nilainya tetap ikut ke `queryKey` lewat `forecastRmKeys.list(params)` (key memakai objek params
utuh, bukan `searchParams`), jadi tidak ada cache yang salah. Tambahkan komentar satu baris di atas
`toParams` supaya keputusan ini tidak dibalik tanpa sengaja:

```ts
// `po_months` sengaja tidak diteruskan: murni state kolom UI, backend mengabaikannya.
```

- [ ] **Step 4: Tambah `listOpenPo`**

Tambahkan di **akhir** `apps/web/src/features/forecast/rm/rm.service.ts`:

```ts
export const listOpenPo = (
    rm_slug: string,
    params: QueryForecastRmOpenPoDTO,
): Promise<PaginatedResponse<ResponseForecastRmOpenPoDTO, QueryForecastRmOpenPoDTO>> => {
    const parsed = QueryForecastRmOpenPoSchema.parse(params);
    return apiFetch<PaginatedResponse<ResponseForecastRmOpenPoDTO, QueryForecastRmOpenPoDTO>>(
        `${BASE}/${encodeURIComponent(rm_slug)}/open-po`,
        {
            searchParams: {
                month: parsed.month,
                year: parsed.year,
                page: parsed.page,
                take: parsed.take,
            },
        },
    ).then((response) => ({
        ...response,
        items: ResponseForecastRmOpenPoSchema.array().parse(response.items),
    }));
};
```

Tambahkan ke blok import `@erp/shared/forecast/rm/rm-forecast.schema` yang sudah ada di file itu:

```ts
    QueryForecastRmOpenPoSchema,
    ResponseForecastRmOpenPoSchema,
    type QueryForecastRmOpenPoDTO,
    type ResponseForecastRmOpenPoDTO,
```

- [ ] **Step 5: Jalankan test untuk memastikan lulus**

Run: `bun run --cwd apps/web test rm.service.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/forecast/rm/rm.service.ts apps/web/src/test/forecast/rm/
git commit -m "feat(web): add Forecast RM Open PO drill-down service call"
```

---

### TASK 8: Query hooks

**REQUIRED SKILL:** `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/forecast/rm/rm.queries.ts`
- Modify: `apps/web/src/features/forecast/rm/use.rm.ts`
- Test: `apps/web/src/test/forecast/rm/rm.queries.test.ts`

- [ ] **Step 1: Tulis test yang gagal**

Tambahkan di `apps/web/src/test/forecast/rm/rm.queries.test.ts`:

```ts
test("normalizeForecastRmQuery defaults po_months to 3", () => {
    const normalized = normalizeForecastRmQuery({}, new Date("2026-09-01T00:00:00.000Z"));
    expect(normalized.po_months).toBe(3);
});

test("normalizeForecastRmQuery keeps an explicit po_months", () => {
    const normalized = normalizeForecastRmQuery({ po_months: 6 }, new Date("2026-09-01T00:00:00.000Z"));
    expect(normalized.po_months).toBe(6);
});

test("openPo query key is scoped by rm slug and period", () => {
    const options = forecastRmQueries.openPo("kain-katun", { month: 7, year: 2026, page: 1, take: 25 });
    expect(options.queryKey).toEqual([
        "forecast-rm",
        "open-po",
        "kain-katun",
        { month: 7, year: 2026, page: 1, take: 25 },
    ]);
});
```

Pastikan `forecastRmQueries` dan `normalizeForecastRmQuery` ada di import file test (tambahkan jika belum).

- [ ] **Step 1b: Sesuaikan expected object yang menerima default baru**

Di dua assertion `normalizeForecastRmQuery(...).toEqual(...)` yang sudah ada
di `apps/web/src/test/forecast/rm/rm.queries.test.ts`, tambahkan field berikut
setelah `start_year` pada setiap expected object:

```ts
po_months: 3,
```

Keduanya menguji input tanpa `po_months`, sehingga default baru harus tercermin
di expected value. Jangan menambahkan `po_months` ke test yang memeriksa key
atau parameter service drill-down.

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

Run: `bun run --cwd apps/web test rm.queries.test.ts`
Expected: FAIL — `forecastRmQueries.openPo is not a function` dan `po_months` `undefined`.

- [ ] **Step 3: Tambah key, default, dan queryOptions**

Di `apps/web/src/features/forecast/rm/rm.queries.ts`:

Ganti objek `forecastRmKeys`:

```ts
export const forecastRmKeys = {
    all: ["forecast-rm"] as const,
    list: (params: QueryForecastRmDTO) => [...forecastRmKeys.all, "list", params] as const,
    runStatus: (jobId: string) => [...forecastRmKeys.all, "run", jobId] as const,
    workOrders: (params: ForecastRmWorkOrderQueryDTO) => [...forecastRmKeys.all, "workorders", params] as const,
    openPo: (rm_slug: string, params: QueryForecastRmOpenPoDTO) =>
        [...forecastRmKeys.all, "open-po", rm_slug, params] as const,
};
```

Di `normalizeForecastRmQuery`, ganti:

```ts
        start_year: params.start_year ?? current.year,
    };
}
```

menjadi:

```ts
        start_year: params.start_year ?? current.year,
        po_months: params.po_months ?? 3,
    };
}
```

Di objek `forecastRmQueries`, tambahkan setelah `workOrders`:

```ts
    openPo: (rm_slug: string, params: QueryForecastRmOpenPoDTO) =>
        queryOptions({
            queryKey: forecastRmKeys.openPo(rm_slug, params),
            queryFn: () => forecastRmService.listOpenPo(rm_slug, params),
        }),
```

Dan tambahkan `QueryForecastRmOpenPoDTO` ke import type dari `@erp/shared/forecast/rm/rm-forecast.schema`.

- [ ] **Step 4: Teruskan `po_months` di table state**

Di `apps/web/src/features/forecast/rm/use.rm.ts`:

Setelah `const horizon = search.horizon ?? 4;` tambahkan:

```ts
    const po_months = search.po_months ?? 3;
```

Setelah `const setHorizon = useCallback(...)` tambahkan:

```ts
    const setPoMonths = useCallback((po_months: number) => patch({ po_months, page: 1 }), [patch]);
```

Di dalam objek `queryParams` (`useMemo`), tambahkan setelah `year: search.year,`:

```ts
            po_months: search.po_months ?? 3,
```

Di objek return `useForecastRmTableState`, tambahkan setelah `horizon,`:

```ts
        po_months,
```

dan setelah `setHorizon,`:

```ts
        setPoMonths,
```

- [ ] **Step 5: Jalankan test untuk memastikan lulus**

Run: `bun run --cwd apps/web test rm.queries.test.ts use.rm.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/forecast/rm/rm.queries.ts apps/web/src/features/forecast/rm/use.rm.ts apps/web/src/test/forecast/rm/rm.queries.test.ts
git commit -m "feat(web): wire po_months and Open PO drill-down query options"
```

---

### TASK 9: Derivasi periode kolom

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`

**Files:**
- Create: `apps/web/src/features/forecast/rm/components/open-po-columns.ts`
- Test: `apps/web/src/test/forecast/rm/components/open-po-columns.test.ts`

- [ ] **Step 1: Tulis test yang gagal**

Buat `apps/web/src/test/forecast/rm/components/open-po-columns.test.ts`:

```ts
import { describe, expect, test } from "vitest";
import { deriveOpenPoPeriods } from "@/features/forecast/rm/components/open-po-columns";

const anchor = { month: 9, year: 2026 };

describe("deriveOpenPoPeriods", () => {
    test("always renders the horizon columns even when every row is empty", () => {
        expect(deriveOpenPoPeriods([], anchor, 3)).toEqual([
            { month: 9, year: 2026 },
            { month: 10, year: 2026 },
            { month: 11, year: 2026 },
        ]);
    });

    test("prepends historical months found on the active page, sorted ascending and deduplicated", () => {
        const periods = deriveOpenPoPeriods(
            [
                [{ month: 7, year: 2026, quantity: 10 }, { month: 12, year: 2025, quantity: 5 }],
                [{ month: 7, year: 2026, quantity: 20 }],
            ],
            anchor,
            2,
        );
        expect(periods).toEqual([
            { month: 12, year: 2025 },
            { month: 7, year: 2026 },
            { month: 9, year: 2026 },
            { month: 10, year: 2026 },
        ]);
    });

    test("never duplicates a month that is already in the horizon", () => {
        const periods = deriveOpenPoPeriods(
            [[{ month: 10, year: 2026, quantity: 30 }]],
            anchor,
            3,
        );
        expect(periods).toEqual([
            { month: 9, year: 2026 },
            { month: 10, year: 2026 },
            { month: 11, year: 2026 },
        ]);
    });

    test("rolls the horizon over a year boundary", () => {
        expect(deriveOpenPoPeriods([], { month: 11, year: 2026 }, 3)).toEqual([
            { month: 11, year: 2026 },
            { month: 12, year: 2026 },
            { month: 1, year: 2027 },
        ]);
    });
});
```

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

Run: `bun run --cwd apps/web test open-po-columns.test.ts`
Expected: FAIL — modul tidak ditemukan.

- [ ] **Step 3: Implementasi helper**

Buat `apps/web/src/features/forecast/rm/components/open-po-columns.ts`:

```ts
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

export type OpenPoPeriod = { month: number; year: number };

type OpenPoMonthly = ResponseForecastRmDTO["open_po_monthly"];

const periodKey = (period: OpenPoPeriod): number => period.year * 12 + (period.month - 1);

const shift = (period: OpenPoPeriod, delta: number): OpenPoPeriod => {
    const index = periodKey(period) + delta;
    return { month: (index % 12) + 1, year: Math.floor(index / 12) };
};

/**
 * Kolom historis diturunkan dari baris yang tampil pada halaman aktif — daftar
 * periode global tidak dikirim backend (PaginatedResponse tidak punya slot meta),
 * jadi lebar tabel dapat berubah saat ganti halaman. Kolom horizon selalu tampil.
 */
export function deriveOpenPoPeriods(
    rows: OpenPoMonthly[],
    anchor: OpenPoPeriod,
    poMonths: number,
): OpenPoPeriod[] {
    const horizon = Array.from({ length: poMonths }, (_, index) => shift(anchor, index));
    const anchorKey = periodKey(anchor);

    const historical = new Map<number, OpenPoPeriod>();
    for (const row of rows) {
        for (const entry of row) {
            const key = periodKey(entry);
            if (key >= anchorKey) continue;
            historical.set(key, { month: entry.month, year: entry.year });
        }
    }

    return [
        ...[...historical.entries()].sort(([a], [b]) => a - b).map(([, period]) => period),
        ...horizon,
    ];
}
```

- [ ] **Step 4: Jalankan test untuk memastikan lulus**

Run: `bun run --cwd apps/web test open-po-columns.test.ts`
Expected: PASS, 4 test.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/forecast/rm/components/open-po-columns.ts apps/web/src/test/forecast/rm/components/open-po-columns.test.ts
git commit -m "feat(web): derive Open PO monthly column periods from the active page"
```

---

### TASK 10: Kolom grid bulanan + `Total PO`

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/forecast/rm/components/planning-columns.tsx`
- Modify: `apps/web/src/features/forecast/rm/components/columns.tsx`
- Test: `apps/web/src/test/forecast/rm/components/planning-columns.test.tsx`

- [ ] **Step 1: Tulis ulang test yang gagal**

Ganti **seluruh** blok `describe("getPlanningColumns Open PO cell", ...)` di `apps/web/src/test/forecast/rm/components/planning-columns.test.tsx` dengan:

```ts
describe("getPlanningColumns Open PO grid", () => {
    test("renders Total PO and no longer duplicates it inside the Stok + Open PO cell", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <PlanningTable openPoQuantity={15} />
            </QueryClientProvider>,
        );
        expect(screen.getByLabelText("Total PO RM Open: 15")).toBeTruthy();
        expect(screen.queryByText(/^Open PO:/)).toBeNull();
    });

    test("renders every derived period, using 0 for months without an entry", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <PlanningTable
                    openPoQuantity={15}
                    openPoMonthly={[{ month: 7, year: 2026, quantity: 15 }]}
                    openPoPeriods={[
                        { month: 7, year: 2026 },
                        { month: 9, year: 2026 },
                    ]}
                />
            </QueryClientProvider>,
        );
        expect(screen.getByLabelText("Open PO RM Open Jul 2026: 15")).toBeTruthy();
        expect(screen.getByLabelText("Open PO RM Open Sep 2026: 0")).toBeTruthy();
    });

    test("opens the drill-down only for months with a positive quantity", async () => {
        const onOpenPoCell = vi.fn();
        render(
            <QueryClientProvider client={new QueryClient()}>
                <PlanningTable
                    openPoQuantity={15}
                    openPoMonthly={[{ month: 7, year: 2026, quantity: 15 }]}
                    openPoPeriods={[
                        { month: 7, year: 2026 },
                        { month: 9, year: 2026 },
                    ]}
                    onOpenPoCell={onOpenPoCell}
                />
            </QueryClientProvider>,
        );

        const positive = screen.getByLabelText("Open PO RM Open Jul 2026: 15");
        expect(positive.tagName).toBe("BUTTON");
        fireEvent.click(positive);
        expect(onOpenPoCell).toHaveBeenCalledWith(
            expect.objectContaining({ rm_slug: "rm-open" }),
            { month: 7, year: 2026 },
        );

        expect(screen.getByLabelText("Open PO RM Open Sep 2026: 0").tagName).not.toBe("BUTTON");
    });
});
```

Lalu ganti komponen `PlanningTable` di file test yang sama menjadi:

```tsx
function PlanningTable({
    openPoQuantity,
    openPoMonthly = [],
    openPoPeriods = [],
    onOpenPoCell,
}: {
    openPoQuantity: number;
    openPoMonthly?: ResponseForecastRmDTO["open_po_monthly"];
    openPoPeriods?: { month: number; year: number }[];
    onOpenPoCell?: (row: ResponseForecastRmDTO, period: { month: number; year: number }) => void;
}) {
    const columns = getPlanningColumns({
        periodsLength: 1,
        onWorkOrder: vi.fn(),
        openPoPeriods,
        onOpenPoCell,
    });
    const table = useReactTable({
        data: [{
            ...row,
            open_po_quantity: openPoQuantity,
            open_po_monthly: openPoMonthly,
            available_stock: 40 + openPoQuantity,
        }],
        columns,
        getCoreRowModel: getCoreRowModel(),
    });

    return (
        <table>
            <tbody>
                {table.getRowModel().rows.map((tableRow) => (
                    <tr key={tableRow.id}>
                        {tableRow.getVisibleCells().map((cell) => (
                            <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
                        ))}
                    </tr>
                ))}
            </tbody>
        </table>
    );
}
```

Dan tambahkan `open_po_monthly: [],` ke objek fixture `row` di file itu (tepat setelah `open_po_quantity: 15,`), serta `fireEvent` ke import `@testing-library/react` di kepala file (idiom yang sudah dipakai `add-ratio-popover.test.tsx`).

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

Run: `bun run --cwd apps/web test planning-columns.test.tsx`
Expected: FAIL — `getByLabelText("Total PO RM Open: 15")` tidak ditemukan.

- [ ] **Step 3: Ubah signature dan kolom lama**

Di `apps/web/src/features/forecast/rm/components/planning-columns.tsx`, ganti signature fungsi:

```tsx
export function getPlanningColumns({
  periodsLength,
  onWorkOrder,
}: {
  periodsLength: number;
  onWorkOrder: (row: ResponseForecastRmDTO) => void;
}): ColumnDef<ResponseForecastRmDTO>[] {
```

menjadi:

```tsx
export function getPlanningColumns({
  periodsLength,
  onWorkOrder,
  openPoPeriods = [],
  onOpenPoCell,
}: {
  periodsLength: number;
  onWorkOrder: (row: ResponseForecastRmDTO) => void;
  openPoPeriods?: OpenPoPeriod[];
  onOpenPoCell?: (row: ResponseForecastRmDTO, period: OpenPoPeriod) => void;
}): ColumnDef<ResponseForecastRmDTO>[] {
```

Lalu ganti **seluruh** `cell` pada kolom `current_stock_open_po` (mencabut sub-baris `Open PO:` yang kini duplikat dengan kolom `Total PO`):

```tsx
      cell: ({ row }) => (
        <span className="font-mono text-sm font-bold tabular-nums text-info">
          {formatQty(row.original.available_stock)}
        </span>
      ),
```

- [ ] **Step 4: Tambah kolom grid bulanan dan `Total PO`**

Di file yang sama, sisipkan dua kolom berikut **tepat sebelum** kolom `current_stock_open_po` (mengikuti idiom kolom-tunggal-berisi-flex yang sudah dipakai `sales-history` dan `forecast-values`):

```tsx
    {
      id: "open_po_monthly",
      header: () => (
        <span className="flex items-center gap-1 text-[9px] uppercase">
          Open PO / Bulan
          <FormulaHint
            title="Open PO per Bulan"
            formula="Open PO = Σ max(0, ordered − cancelled − diterima − missing)"
            description="Dikelompokkan menurut bulan PO diterbitkan (po_date), untuk PO berstatus ORDERED atau PARTIALLY_RECEIVED. Rincian dibatasi 24 bulan ke belakang."
          />
        </span>
      ),
      cell: ({ row }) => {
        if (openPoPeriods.length === 0) return null;
        return (
          <div className="flex items-center gap-2">
            {openPoPeriods.map((period) => {
              const quantity =
                row.original.open_po_monthly.find(
                  (entry) => entry.month === period.month && entry.year === period.year,
                )?.quantity ?? 0;
              const label = `Open PO ${row.original.rm_name} ${formatForecastPeriod(period.month, period.year)}: ${formatQty(quantity)}`;
              return (
                <div
                  key={`${period.year}-${period.month}`}
                  className="flex min-w-[64px] flex-col items-center gap-1"
                >
                  <span className="text-[9px] font-medium text-muted-foreground">
                    {formatForecastPeriod(period.month, period.year)}
                  </span>
                  {quantity > 0 && onOpenPoCell ? (
                    <button
                      type="button"
                      aria-label={label}
                      onClick={() => onOpenPoCell(row.original, period)}
                      className="flex h-9 w-full items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-[10px] font-bold tabular-nums text-primary hover:bg-primary/20"
                    >
                      {formatQty(quantity)}
                    </button>
                  ) : (
                    <span
                      aria-label={label}
                      className="flex h-9 w-full items-center justify-center rounded-md border border-border bg-muted/40 text-[10px] font-bold tabular-nums text-muted-foreground"
                    >
                      {formatQty(quantity)}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        );
      },
    },
    {
      id: "total_po",
      header: () => (
        <span className="flex items-center gap-1 text-[9px] uppercase">
          Total PO
          <FormulaHint
            title="Total PO"
            formula="Total PO = Open PO Quantity (seluruh periode)"
            description="Angka otoritatif dari backend. Jumlah kolom bulanan bisa lebih kecil bila RM punya PO lebih tua dari 24 bulan."
          />
        </span>
      ),
      cell: ({ row }) => (
        <span
          className="font-mono text-sm font-bold tabular-nums text-primary"
          aria-label={`Total PO ${row.original.rm_name}: ${formatQty(row.original.open_po_quantity)}`}
        >
          {formatQty(row.original.open_po_quantity)}
        </span>
      ),
    },
```

Lalu tambahkan import di kepala file:

```tsx
import { formatForecastPeriod } from "@/features/forecast/components/period-label";
import type { OpenPoPeriod } from "./open-po-columns";
```

(Gabungkan `formatForecastPeriod` ke import `period-label` yang sudah ada — jangan buat statement import kedua dari modul yang sama.)

- [ ] **Step 5: Teruskan props melalui `columns.tsx`**

Di `apps/web/src/features/forecast/rm/components/columns.tsx`, tambahkan dua field ke destructuring parameter `getForecastRmColumns` (setelah `salesHistoryMonths = 3,`):

```tsx
  openPoPeriods = [],
  onOpenPoCell,
```

dan ke type annotation-nya (setelah `salesHistoryMonths?: number;`):

```tsx
  openPoPeriods?: OpenPoPeriod[];
  onOpenPoCell?: (row: ResponseForecastRmDTO, period: OpenPoPeriod) => void;
```

Lalu ganti:

```tsx
    ...getPlanningColumns({ periodsLength: periods.length, onWorkOrder }),
```

menjadi:

```tsx
    ...getPlanningColumns({ periodsLength: periods.length, onWorkOrder, openPoPeriods, onOpenPoCell }),
```

Dan tambahkan import:

```tsx
import type { OpenPoPeriod } from "./open-po-columns";
```

> Props opsional dengan default menjaga `columns.test.tsx` yang ada tetap hijau tanpa diubah.

- [ ] **Step 6: Jalankan test untuk memastikan lulus**

Run: `bun run --cwd apps/web test planning-columns.test.tsx columns.test.tsx`
Expected: PASS semua.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/forecast/rm/components/planning-columns.tsx apps/web/src/features/forecast/rm/components/columns.tsx apps/web/src/test/forecast/rm/components/planning-columns.test.tsx
git commit -m "feat(web): add Open PO monthly grid and Total PO columns to Forecast RM"
```

---

### TASK 11: Dialog drill-down

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`

**Files:**
- Create: `apps/web/src/features/forecast/rm/components/open-po-dialog.tsx`
- Test: `apps/web/src/test/forecast/rm/components/open-po-dialog.test.tsx`

- [ ] **Step 1: Tulis test yang gagal**

Buat `apps/web/src/test/forecast/rm/components/open-po-dialog.test.tsx`:

```tsx
// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import { OpenPoDialog } from "@/features/forecast/rm/components/open-po-dialog";

const apiFetchMock = vi.mocked(apiFetch);

const renderDialog = () =>
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <OpenPoDialog
                target={{ rm_slug: "rm-open", rm_name: "RM Open", month: 7, year: 2026 }}
                onOpenChange={vi.fn()}
            />
        </QueryClientProvider>,
    );

describe("OpenPoDialog", () => {
    beforeEach(() => apiFetchMock.mockReset());

    test("lists Open PO lines without any price information", async () => {
        apiFetchMock.mockResolvedValue({
            items: [{
                po_slug: "po-open-a",
                po_number: "PO-2607001",
                po_status: "PARTIALLY_RECEIVED",
                po_date: "2026-07-04",
                expected_delivery_date: null,
                supplier_name: "Open Supplier",
                ordered_qty: 90,
                received_qty: 20,
                open_qty: 70,
                uom: "KG",
            }],
            total: 1,
            page: 1,
            take: 25,
            query: { month: 7, year: 2026 },
        } as never);

        await waitFor(() => expect(screen.getByText("PO-2607001")).toBeTruthy());
        expect(screen.getByText("Open Supplier")).toBeTruthy();
        expect(screen.getByRole("dialog").textContent ?? "").not.toMatch(/Rp|Harga|IDR/);
    });

    test("shows an empty state when the month has no open PO", async () => {
        apiFetchMock.mockResolvedValue({
            items: [], total: 0, page: 1, take: 25, query: { month: 7, year: 2026 },
        } as never);

        renderDialog();
        await waitFor(() =>
            expect(screen.getByText("Tidak ada Open PO pada periode ini.")).toBeTruthy(),
        );
    });
});
```

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

Run: `bun run --cwd apps/web test open-po-dialog.test.tsx`
Expected: FAIL — modul `open-po-dialog` tidak ditemukan.

- [ ] **Step 3: Implementasi dialog**

Buat `apps/web/src/features/forecast/rm/components/open-po-dialog.tsx`:

```tsx
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PackageSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { formatForecastPeriod, formatQty } from "@/features/forecast/components/period-label";
import { forecastRmQueries } from "../rm.queries";

const TAKE = 25;

export type OpenPoTarget = {
    rm_slug: string;
    rm_name: string;
    month: number;
    year: number;
};

const formatDate = (value: Date | null): string =>
    value === null ? "-" : value.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });

export function OpenPoDialog({
    target,
    onOpenChange,
}: {
    target: OpenPoTarget | null;
    onOpenChange: (open: boolean) => void;
}) {
    const [page, setPage] = useState(1);

    useEffect(() => setPage(1), [target?.rm_slug, target?.month, target?.year]);

    const query = useQuery({
        ...forecastRmQueries.openPo(target?.rm_slug ?? "", {
            month: target?.month ?? 1,
            year: target?.year ?? 2000,
            page,
            take: TAKE,
        }),
        enabled: target !== null,
    });

    if (!target) return null;

    const total = query.data?.total ?? 0;
    const lastPage = Math.max(1, Math.ceil(total / TAKE));

    return (
        <Dialog open onOpenChange={onOpenChange}>
            <DialogContent className="max-w-3xl">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5">
                        <PackageSearch className="size-5 text-primary" />
                    </div>
                    <div>
                        <DialogTitle>Open PO — {target.rm_name}</DialogTitle>
                        <DialogDescription>
                            Periode {formatForecastPeriod(target.month, target.year)} · {total} PO
                        </DialogDescription>
                    </div>
                </DialogHeader>

                {query.isLoading ? (
                    <p className="py-8 text-center text-sm text-muted-foreground">Memuat…</p>
                ) : query.isError ? (
                    <p className="py-8 text-center text-sm text-destructive">Gagal memuat Open PO.</p>
                ) : total === 0 ? (
                    <p className="py-8 text-center text-sm text-muted-foreground">
                        Tidak ada Open PO pada periode ini.
                    </p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead className="text-[9px] uppercase text-muted-foreground">
                                <tr className="border-b border-border">
                                    <th className="p-2 text-left">No. PO</th>
                                    <th className="p-2 text-left">Supplier</th>
                                    <th className="p-2 text-left">Tgl PO</th>
                                    <th className="p-2 text-left">ETA</th>
                                    <th className="p-2 text-left">Status</th>
                                    <th className="p-2 text-right">Ordered</th>
                                    <th className="p-2 text-right">Diterima</th>
                                    <th className="p-2 text-right">Open</th>
                                    <th className="p-2 text-left">UOM</th>
                                </tr>
                            </thead>
                            <tbody>
                                {(query.data?.items ?? []).map((line) => (
                                    <tr key={line.po_slug} className="border-b border-border/60">
                                        <td className="p-2 font-semibold">{line.po_number ?? "-"}</td>
                                        <td className="p-2">{line.supplier_name}</td>
                                        <td className="p-2 tabular-nums">{formatDate(line.po_date)}</td>
                                        <td className="p-2 tabular-nums">{formatDate(line.expected_delivery_date)}</td>
                                        <td className="p-2">{line.po_status}</td>
                                        <td className="p-2 text-right tabular-nums">{formatQty(line.ordered_qty)}</td>
                                        <td className="p-2 text-right tabular-nums">{formatQty(line.received_qty)}</td>
                                        <td className="p-2 text-right font-bold tabular-nums text-primary">
                                            {formatQty(line.open_qty)}
                                        </td>
                                        <td className="p-2">{line.uom ?? "-"}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                {lastPage > 1 && (
                    <div className="flex items-center justify-end gap-2">
                        <span className="text-[10px] font-semibold text-muted-foreground">
                            Halaman {page} / {lastPage}
                        </span>
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={page <= 1}
                            onClick={() => setPage((current) => Math.max(1, current - 1))}
                        >
                            Sebelumnya
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={page >= lastPage}
                            onClick={() => setPage((current) => Math.min(lastPage, current + 1))}
                        >
                            Berikutnya
                        </Button>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
```

- [ ] **Step 4: Jalankan test untuk memastikan lulus**

Run: `bun run --cwd apps/web test open-po-dialog.test.tsx`
Expected: PASS, 2 test.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/forecast/rm/components/open-po-dialog.tsx apps/web/src/test/forecast/rm/components/open-po-dialog.test.tsx
git commit -m "feat(web): add read-only Open PO drill-down dialog"
```

---

### TASK 12: Wiring halaman

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/forecast/rm/components/index.tsx`
- Test: `apps/web/src/test/forecast/rm/components/index.test.tsx`

- [ ] **Step 1: Tulis test yang gagal**

Tambahkan test berikut ke `apps/web/src/test/forecast/rm/components/index.test.tsx`, di dalam `describe` terluar yang sudah ada:

```tsx
    test("renders the Open PO horizon control", async () => {
        renderList();
        expect(await screen.findByLabelText("Horizon Open PO")).toBeTruthy();
    });
```

> Helper `renderList()` dan seluruh mock sudah ada di file itu — jangan membuat harness baru, dan jangan menambah import `waitFor` (pakai `findBy*` seperti test lain di file ini).

Tambahkan juga `open_po_monthly: [],` ke objek item pada `vi.mock("@/features/forecast/rm/rm.service", ...)` di kepala file (tepat setelah `open_po_quantity: 0,`). Tanpa ini `deriveOpenPoPeriods` menerima `undefined` dan melempar saat iterasi.

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

Run: `bun run --cwd apps/web test index.test.tsx`
Expected: FAIL — label `Horizon Open PO` tidak ditemukan.

- [ ] **Step 3: Tambah state dialog dan derivasi periode**

Di `apps/web/src/features/forecast/rm/components/index.tsx`:

Tambahkan import:

```tsx
import { OpenPoDialog, type OpenPoTarget } from "./open-po-dialog";
import { deriveOpenPoPeriods } from "./open-po-columns";
```

Di dalam `ForecastRmList`, setelah `const [rowSelection, setRowSelection] = useState<RowSelectionState>({});`, tambahkan:

```tsx
    const [openPoTarget, setOpenPoTarget] = useState<OpenPoTarget | null>(null);
```

Setelah `const periods = useMemo(...)`, tambahkan:

```tsx
    const openPoPeriods = useMemo(
        () => deriveOpenPoPeriods(
            (forecasts ?? []).map((row) => row.open_po_monthly),
            { month: table.start_month, year: table.start_year },
            table.po_months,
        ),
        [forecasts, table.start_month, table.start_year, table.po_months],
    );
```

- [ ] **Step 4: Teruskan ke kolom**

Ganti pemanggilan `getForecastRmColumns` — tambahkan dua argumen setelah `salesHistoryMonths,`:

```tsx
            openPoPeriods,
            onOpenPoCell: (row, period) =>
                setOpenPoTarget({
                    rm_slug: row.rm_slug,
                    rm_name: row.rm_name,
                    month: period.month,
                    year: period.year,
                }),
```

dan tambahkan `openPoPeriods` ke array dependensi `useMemo` kolom tersebut.

- [ ] **Step 5: Tambah kontrol `po_months` dan render dialog**

Di blok filter, sisipkan **tepat setelah** `<div className="w-full sm:w-32">` yang berisi kontrol Horizon (setelah `</div>` penutupnya):

```tsx
                            <div className="w-full sm:w-36">
                                <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Horizon Open PO</Label>
                                <Select value={String(table.po_months)} onValueChange={(v) => table.setPoMonths(Number(v))}>
                                    <SelectTrigger aria-label="Horizon Open PO" className="h-9 w-full bg-card text-xs font-bold"><SelectValue /></SelectTrigger>
                                    <SelectContent>{Array.from({ length: 12 }, (_, i) => i + 1).map((m) => <SelectItem key={m} value={String(m)}>{m} Bulan</SelectItem>)}</SelectContent>
                                </Select>
                            </div>
```

Dan tambahkan render dialog tepat sebelum `</div>` penutup komponen, setelah `<WorkOrderDialog ... />`:

```tsx
            <OpenPoDialog target={openPoTarget} onOpenChange={(open) => !open && setOpenPoTarget(null)} />
```

- [ ] **Step 6: Jalankan seluruh test FE Forecast RM**

Run: `bun run --cwd apps/web test forecast/rm`
Expected: PASS semua.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/forecast/rm/components/index.tsx apps/web/src/test/forecast/rm/components/index.test.tsx
git commit -m "feat(web): wire Open PO horizon control and drill-down dialog"
```

---

# GATE AKHIR

### TASK 13: Verifikasi seluruh repo

**REQUIRED SKILL:** `backend-code-review`, `frontend-code-review` (atau `requesting-code-review` untuk pass seluruh branch)

- [ ] **Step 1: Gate monorepo**

Run: `bun run gate`
Expected: exit 0 — typecheck, lint, arch tests, dan seluruh test suite hijau.

- [ ] **Step 2: Verifikasi batasan yang tidak boleh dilanggar**

```bash
test ! -d apps/api/src/modules/application/purchase/po/open-lines && echo "open-lines absent OK"
test ! -d apps/api/src/modules/application/purchase/po/open-by-rm && echo "open-by-rm absent OK"
git diff main --stat -- apps/api/prisma/ | grep . && echo "MIGRATION LEAK" || echo "no prisma changes OK"
git diff main --stat -- apps/api/src/test/arch/ | grep . && echo "ARCH TEST TOUCHED" || echo "arch tests untouched OK"
grep -rn "z\.coerce" apps/api/src apps/web/src packages/shared/src --include="*.ts" --include="*.tsx" | grep -v "\.test\." && echo "COERCE LEAK" || echo "no z.coerce OK"
```

Expected: `open-lines absent OK`, `open-by-rm absent OK`, `no prisma changes OK`, `arch tests untouched OK`, `no z.coerce OK`.

- [ ] **Step 3: Review branch**

Jalankan `requesting-code-review` untuk pass seluruh branch, lalu `finishing-a-development-branch` untuk membuka PR ke `dev`.

---

## Catatan risiko yang sudah diterima (jangan "diperbaiki" tanpa izin user)

| Perilaku | Status |
|---|---|
| Lebar tabel berubah saat ganti halaman/search | **Diterima sadar** — konsekuensi kolom historis diturunkan per-halaman (spec §6.2). Jangan menambah endpoint periode global. |
| `Σ kolom bulanan < Total PO` untuk RM dengan PO > 24 bulan | **Diterima sadar** — cap 24 bulan (spec §3.4). `Total PO` tetap angka otoritatif. |
| `ordered_qty − received_qty ≠ open_qty` saat ada `missing_qty` | **Diterima** — `missing_qty` sengaja tidak diekspos; `open_qty` otoritatif. |
| Argumen ke-12 dan ke-13 mapper bersebelahan dan sama-sama punya default | **Diterima** — user menolak refactor ke objek parameter; dikunci test mapper TASK 3. |
