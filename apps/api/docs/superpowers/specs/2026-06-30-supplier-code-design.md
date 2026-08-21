# Supplier — Revisi: Field `code` + Slug Immutable Fix

**Date:** 2026-06-30
**Branch:** `feature/supplier-code`
**Status:** Approved — ready for implementation plan
**Revises:** `2026-06-27-suppliers-design.md`

---

## 1. Overview

Revisi module Supplier dengan dua perubahan utama:

1. **Tambah field `code`** — identifier stabil yang dibuat saat create dan bisa diedit manual. Kalau user tidak isi, sistem auto-generate dari 5 huruf pertama nama supplier dengan format `SUP-XXXXX-0001`. Tujuan: identifier yang tidak berubah saat nama supplier diubah, aman dipakai sebagai referensi di export dan dokumen eksternal.

2. **Fix slug immutable bug** — `update()` saat ini meregenerasi `slug` ketika `name` berubah. Ini breaking: consumer yang menyimpan slug lama (mis. RM `supplier_slug`) akan gagal lookup. Fix: slug di-set sekali saat `create()`, tidak pernah diubah lagi.

**Scope: Pendekatan 1 (Minimal)**

- File yang berubah: `prisma/schema.prisma`, `supplier.schema.ts`, `supplier.service.ts`, `supplier.controller.ts`
- File yang **tidak berubah**: `supplier.route.ts`, `rm.schema.ts`, `rm.service.ts`, semua module lain

---

## 2. Key Decisions

| Decision          | Choice                                      | Reason                                                                            |
| ----------------- | ------------------------------------------- | --------------------------------------------------------------------------------- |
| `code` format     | `SUP-XXXXX-0001` (14 chars max)             | ERP standard — readable, sequential per prefix, traceable                         |
| `code` sumber     | User-defined ATAU auto-gen dari 5 char nama | Fleksibel untuk migration data lama + UX cepat                                    |
| `code` mutability | Bisa diedit via update                      | User boleh koreksi kode yang salah input; uniqueness dijaga via P2002             |
| `code` case       | Uppercase always                            | Normalisasi di service, bukan di schema                                           |
| Slug fix scope    | Hanya `supplier.service.ts`                 | Audit: hanya 1 offender di seluruh codebase                                       |
| `id` exposure     | Tidak di-expose                             | Sudah benar di `ResponseSupplierSchema` sejak awal; dikonfirmasi tidak perlu ubah |
| RM layer          | Tidak disentuh                              | Pendekatan 1; `supplier_code` di RM response masuk Pendekatan 2 (scope terpisah)  |

---

## 3. Database — `Supplier` Model

**File:** `api/prisma/schema.prisma`

```prisma
model Supplier {
  id         Int              @id @default(autoincrement())
  code       String           @unique @db.VarChar(15)   // NEW — write-once via service default
  name       String           @db.VarChar(100)
  slug       String           @unique
  addresses  String?
  country    String?          @db.VarChar(100)
  phone      String?          @unique @db.VarChar(20)
  source     SupplierSource   @default(LOCAL)
  currency   SupplierCurrency @default(IDR)
  updated_by String?
  deleted_at DateTime?
  created_at DateTime         @default(now())
  updated_at DateTime         @updatedAt

  supplier_materials SupplierMaterial[]

  @@index([name])
  @@index([country])
  @@index([updated_at])
  @@index([created_at])
  @@index([deleted_at])
  @@index([source])
  @@map("suppliers")
}
```

**Index:** `@unique` pada `code` buat index otomatis — covers `WHERE code = ?` dan `WHERE code LIKE 'SUP-XXXXX-%'`. Tidak butuh `@@index` tambahan.

**`VarChar(15)`** — `SUP-XXXXX-0001` = 14 chars ✅

### 3.1 Migration (3 langkah — aman untuk data existing)

```sql
-- Step 1: Add nullable column
ALTER TABLE "suppliers" ADD COLUMN "code" VARCHAR(15);

-- Step 2: Backfill existing rows
-- Tiap row dapat kode unik berdasarkan 5 char nama + seq per prefix
WITH ranked AS (
  SELECT
    id,
    LPAD(UPPER(LEFT(REGEXP_REPLACE(name, '[^A-Za-z0-9]', '', 'g'), 5)), 5, 'X') AS prefix,
    ROW_NUMBER() OVER (
      PARTITION BY LPAD(UPPER(LEFT(REGEXP_REPLACE(name, '[^A-Za-z0-9]', '', 'g'), 5)), 5, 'X')
      ORDER BY created_at
    ) AS seq
  FROM "suppliers"
)
UPDATE "suppliers" s
SET code = 'SUP-' || r.prefix || '-' || LPAD(r.seq::text, 4, '0')
FROM ranked r
WHERE s.id = r.id;

-- Step 3: Enforce NOT NULL + UNIQUE
ALTER TABLE "suppliers" ALTER COLUMN "code" SET NOT NULL;
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_code_key" UNIQUE ("code");
```

Setelah migration: `bunx prisma generate` wajib dijalankan.

---

## 4. Schema & DTO

**File:** `api/src/modules/application/suppliers/supplier.schema.ts`

### 4.1 `RequestSupplierSchema` — tambah `code` optional

```ts
export const RequestSupplierSchema = z.object({
    code: z
        .string()
        .trim()
        .min(1)
        .max(15)
        .regex(
            /^[A-Za-z0-9-]+$/,
            "Code hanya boleh huruf, angka, dan tanda hubung",
        )
        .optional(), // absent → auto-generate di service
    name: z.string().trim().min(1, "Nama supplier wajib diisi").max(100),
    addresses: z.string().trim().nullable().optional(),
    country: z.string().trim().max(100).nullable().optional(),
    phone: z.string().trim().max(20).nullable().optional(),
    source: z.enum(SupplierSource).default("LOCAL"),
    currency: z.enum(SupplierCurrency).default("IDR"),
});
export type RequestSupplierDTO = z.input<typeof RequestSupplierSchema>;
```

Format validation di schema level; normalisasi uppercase di service. Iron Law: tidak ada `RequestCreate*` / `RequestUpdate*` — consumers apply `.partial()`.

### 4.2 `ResponseSupplierSchema` — tambah `code` required

```ts
export const ResponseSupplierSchema = z.object({
    code: z.string(), // NEW
    name: z.string(),
    slug: z.string(),
    addresses: z.string().nullable(),
    country: z.string().nullable(),
    phone: z.string().nullable(),
    source: z.enum(SupplierSource),
    currency: z.enum(SupplierCurrency),
    updated_by: z.string().nullable(),
    deleted_at: z.date().nullable(),
    created_at: z.date(),
    updated_at: z.date(),
});
export type ResponseSupplierDTO = z.infer<typeof ResponseSupplierSchema>;
```

`QuerySupplierSchema` dan `ParamSupplierSchema` — tidak berubah.

---

## 5. Service

**File:** `api/src/modules/application/suppliers/supplier.service.ts`

### 5.1 Slug immutable fix

```ts
// update() — HAPUS kedua baris ini:
const newSlug = data.name ? normalizeSlug(data.name) : undefined;
...(newSlug && { slug: newSlug }),
```

`normalizeSlug` import tetap (masih dipakai di `create()`).

### 5.2 Helper private `targetIncludes` (DRY)

```ts
const targetIncludes = (target: unknown, field: string): boolean =>
    (Array.isArray(target) && target.includes(field)) ||
    (typeof target === "string" && target.includes(field));
```

### 5.3 Helper private `buildCode`

```ts
const buildCode = async (name: string): Promise<string> => {
    const prefix = name
        .replace(/[^A-Za-z0-9]/g, "")
        .slice(0, 5)
        .padEnd(5, "X")
        .toUpperCase();
    const existing = await prisma.supplier.findMany({
        where: { code: { startsWith: `SUP-${prefix}-` } },
        select: { code: true },
    });
    const maxSeq = existing.reduce((max, s) => {
        const seq = parseInt(s.code.slice(-4), 10);
        return isNaN(seq) ? max : Math.max(max, seq);
    }, 0);
    return `SUP-${prefix}-${String(maxSeq + 1).padStart(4, "0")}`;
};
```

TOCTOU: tiny window antara `buildCode` read dan `create` write. Acceptable — frekuensi supplier creation rendah + P2002 catch jadi safety net. Tidak butuh `$transaction` (1 read + 1 write, bukan ≥2 mutations).

### 5.4 `mapResponse` — tambah `code`

```ts
const mapResponse = (row: Supplier): ResponseSupplierDTO => ({
    code: row.code, // NEW
    name: row.name,
    slug: row.slug,
    addresses: row.addresses,
    country: row.country,
    phone: row.phone,
    source: row.source,
    currency: row.currency,
    updated_by: row.updated_by,
    deleted_at: row.deleted_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
});
```

### 5.5 `create()` — auto-gen code + P2002 handling (R007)

```ts
export const create = async (
    data: RequestSupplierDTO,
    actorEmail: string,
): Promise<ResponseSupplierDTO> => {
    const slug = normalizeSlug(data.name);
    const code = data.code?.toUpperCase() ?? (await buildCode(data.name));

    try {
        const row = await prisma.supplier.create({
            data: { ...data, code, slug, updated_by: actorEmail },
        });
        return mapResponse(row);
    } catch (err: unknown) {
        if (
            err instanceof Prisma.PrismaClientKnownRequestError &&
            err.code === "P2002"
        ) {
            const t = err.meta?.target;
            if (targetIncludes(t, "code"))
                throw new BadRequestError(
                    data.code
                        ? "Code supplier sudah digunakan"
                        : "Gagal generate code unik, coba lagi",
                );
            if (targetIncludes(t, "phone"))
                throw new BadRequestError(
                    "Nomor telepon supplier sudah digunakan",
                );
            throw new BadRequestError("Nama supplier sudah digunakan");
        }
        throw err;
    }
};
```

### 5.6 `update()` — slug immutable + code normalisasi (R007)

```ts
export const update = async (
    slug: string,
    data: Partial<RequestSupplierDTO>,
    actorEmail: string,
): Promise<ResponseSupplierDTO> => {
    const { code: rawCode, ...restData } = data;
    const normalizedCode = rawCode?.toUpperCase();

    try {
        const row = await prisma.supplier.update({
            where: { slug },
            data: {
                ...restData,
                ...(normalizedCode !== undefined && { code: normalizedCode }),
                // slug TIDAK pernah diubah — fix immutable bug
                updated_by: actorEmail,
            },
        });
        return mapResponse(row);
    } catch (err: unknown) {
        if (err instanceof Prisma.PrismaClientKnownRequestError) {
            if (err.code === "P2025")
                throw new NotFoundError("Supplier tidak ditemukan");
            if (err.code === "P2002") {
                const t = err.meta?.target;
                if (targetIncludes(t, "code"))
                    throw new BadRequestError("Code supplier sudah digunakan");
                if (targetIncludes(t, "phone"))
                    throw new BadRequestError(
                        "Nomor telepon supplier sudah digunakan",
                    );
                throw new BadRequestError("Nama supplier sudah digunakan");
            }
        }
        throw err;
    }
};
```

### 5.7 `list()` — tambah `code` ke search OR clause

```ts
OR: [
    { code:    { contains: query.search, mode: "insensitive" } }, // NEW
    { name:    { contains: query.search, mode: "insensitive" } },
    { country: { contains: query.search, mode: "insensitive" } },
    { phone:   { contains: query.search, mode: "insensitive" } },
],
```

---

## 6. Controller

**File:** `api/src/modules/application/suppliers/supplier.controller.ts`

Tidak ada handler baru. Perubahan minimal: update deskripsi `logActivity` di `createHandler` dan `updateHandler` untuk sertakan `code`.

```ts
// createHandler
await logActivity(c, "CREATE", `Supplier: ${data.name} [${data.code}]`);

// updateHandler
await logActivity(c, "UPDATE", `Supplier: ${data.name} [${data.code}]`);
```

`getValidated<RequestSupplierDTO>` otomatis pick up `code` (optional) dari schema yang sudah diupdate. Tidak ada perubahan lain.

**Route file `supplier.route.ts` — tidak berubah.**

---

## 7. Error Catalog (tambahan)

| HTTP | Message                                 | Trigger                                                 |
| ---- | --------------------------------------- | ------------------------------------------------------- |
| 400  | `"Code supplier sudah digunakan"`       | P2002 pada field `code` (user-provided)                 |
| 400  | `"Gagal generate code unik, coba lagi"` | P2002 pada field `code` (auto-gen race — sangat jarang) |

---

## 8. Testing

**Files:**

- `api/src/test/suppliers/supplier.service.test.ts`
- `api/src/test/suppliers/supplier.routes.test.ts`

### 8.1 Unit — `supplier.service.test.ts`

**`create()`**

- User provide `code` → dipakai as-is (uppercase)
- `code` absent → auto-generate, format `/^SUP-[A-Z0-9]{5}-\d{4}$/`
- 2 supplier prefix sama → `SUP-PTSUM-0001` dan `SUP-PTSUM-0002` (sequential)
- Nama < 5 huruf valid → padded `SUP-CVAXX-0001`
- Nama dengan karakter spesial `"PT. Maju & Jaya"` → `SUP-PTMAJ-0001`
- `code` duplikat (user-provided) → `BadRequestError("Code supplier sudah digunakan")`
- `code` duplikat (auto-gen P2002) → `BadRequestError("Gagal generate code unik, coba lagi")`
- `name` duplikat → `BadRequestError("Nama supplier sudah digunakan")`
- `phone` duplikat → `BadRequestError("Nomor telepon supplier sudah digunakan")`
- Response shape include `code` → `ResponseSupplierSchema.safeParse()` passes

**`update()`**

- Update `name` → `slug` TIDAK berubah (immutable bug fix — kunci utama revisi ini)
- Update `code` → `code` berubah, uppercase
- `code` absent di payload → `code` tidak disentuh (Prisma skip undefined)
- Update ke `code` milik supplier lain → `BadRequestError("Code supplier sudah digunakan")`
- `slug` tidak ditemukan → `NotFoundError`

**`list()`**

- Search by `code` → returns supplier yang match
- Search by `name` → masih berfungsi (regression)

### 8.2 Integration — `supplier.routes.test.ts`

**`POST /api/app/suppliers`**

- `201` + response body punya field `code`
- `201` tanpa kirim `code` → auto-generate, format valid
- `201` dengan `code: "CUSTOM-001"` → `response.code === "CUSTOM-001"`
- `400` duplicate `code`
- `401` tanpa Bearer
- `403` non-active account
- Contract: `ResponseSupplierSchema.safeParse(body.data)` passes

**`PUT /api/app/suppliers/:slug`**

- `200` update `name` → `response.slug` IDENTIK dengan sebelumnya (slug immutable)
- `200` update `code` → `response.code` berubah
- `200` payload tanpa `code` → `response.code` tidak berubah
- `400` update ke `code` milik supplier lain

**`GET /api/app/suppliers`**

- `200` `?search=SUP-PTSUM` → returns supplier yang match `code`

**`GET /api/app/suppliers/:slug`**

- `200` response includes `code` field

**Race condition**

- 2 concurrent `POST` dengan `code` manual yang sama → 1 sukses (`201`) + 1 error (`400`)

---

## 9. SOP Compliance

| Rule (ID)                                                        | Applies? | How the design satisfies it                                                                                                                        |
| ---------------------------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema 4-pair + Iron Law (R005)                                  | Yes      | 4 pair base schema; tidak ada `RequestCreate*`/`RequestUpdate*`; `code` optional di base `RequestSupplierSchema`, consumers apply `.partial()`     |
| Mutation handler logActivity (R002)                              | Yes      | `createHandler` dan `updateHandler` sudah punya `logActivity`; deskripsi diupdate sertakan `[code]`                                                |
| ≥2 mutations → $transaction (R003)                               | N/A      | `create()` = 1 write; `update()` = 1 write; `buildCode` = 1 read (bukan mutation)                                                                  |
| Single mutation try/catch (R007)                                 | Yes      | `create()` + `update()` keduanya wrap dalam try/catch P2002/P2025                                                                                  |
| ApiResponse not c.json (R004)                                    | Yes      | Existing controller sudah pakai `sendSuccess`; tidak ada perubahan                                                                                 |
| Route default export (R006)                                      | Yes      | `export default supplierRoute` sudah ada; tidak berubah                                                                                            |
| DB-isolation — only service touches prisma (D1)                  | Yes      | `buildCode` dan semua query di `supplier.service.ts` only                                                                                          |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes      | Tidak ada file baru; tidak ada import cycle baru                                                                                                   |
| Index design (backend-database)                                  | Yes      | `@unique` pada `code` buat index otomatis; `WHERE code LIKE 'SUP-XXXXX-%'` di `buildCode` covered                                                  |
| Raw SQL safety (backend-service §B)                              | N/A      | Tidak ada raw SQL; semua via Prisma ORM                                                                                                            |
| HTTP status codes (backend-controller-routes)                    | Yes      | 201 create, 200 update/read; 400 P2002; 404 P2025 — tidak berubah                                                                                  |
| Type safety — no any (backend-type-safety)                       | Yes      | `z.input<>` untuk Request DTO; `z.infer<>` untuk Response DTO; `targetIncludes` typed `(target: unknown, field: string): boolean`; tidak ada `any` |
| Testing — unit + integration (backend-testing)                   | Yes      | Unit service + integration route; `bun test`; contract `ResponseSupplierSchema.safeParse()`; race condition test; slug immutable regression test   |
| Import pipeline (backend-import-pipeline)                        | N/A      | Tidak ada async import di module ini                                                                                                               |
| Export CSV (backend-export-csv)                                  | N/A      | Tidak ada export di scope Pendekatan 1                                                                                                             |
