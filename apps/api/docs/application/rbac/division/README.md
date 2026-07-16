# RBAC / Division (Divisi)

**Base path**: `/api/app/rbac/divisions`
**Source**: `src/modules/application/rbac/division/`
**Tests**: `src/test/rbac/division/`
**Prisma model**: `Division`

Modul ini mengelola data Divisi (grouping tingkat teratas untuk organisasi). Setiap Division dapat memiliki banyak Position.

---

## 1. Scope & Fitur

| Fitur                | Endpoint                                       | Catatan                                                                                                                        |
| :------------------- | :--------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------- |
| List Division        | `GET /api/app/rbac/divisions`                  | Mendukung paginasi dan pencarian (name).                                                                                       |
| Detail Division      | `GET /api/app/rbac/divisions/:id`              | Menampilkan detail berdasarkan UUID.                                                                                           |
| Create Division      | `POST /api/app/rbac/divisions`                 | Slug **auto-generated** dari `name` (server-side, immutable). Validasi nama duplikat.                                          |
| Update Division      | `PATCH /api/app/rbac/divisions/:id`            | Edit `name` saja — slug tidak pernah berubah. Validasi nama duplikat.                                                          |
| Change Visibility    | `PATCH /api/app/rbac/divisions/:id/visibility` | `?action=hide` soft-delete; `?action=show` restore. 409 jika sudah dalam state tersebut atau masih ada akun aktif (hide only). |
| Hard Delete Division | `DELETE /api/app/rbac/divisions/:id/hard`      | Hapus fisik. Gagal (409) jika masih ada Position.                                                                              |

### Out of scope (tidak dihandle di sini)

- Manajemen hak akses — lihat modul `rbac/position` dan `rbac/permission`.

---

## 2. Arsitektur & Flow

### Layer map

```text
┌────────────── routes/division.route.ts ──────────────┐
│ Hono router + validate('json', RequestDivisionSchema) │
└──────────────────────┬───────────────────────────────┘
                       ▼
┌──────────── controller/division.controller.ts ───────┐
│ - parse Query lewat QueryDivisionSchema.parse        │
│ - panggil divisionService                            │
│ - CreateLogger audit (activity log)                  │
└──────────────────────┬───────────────────────────────┘
                       ▼
┌─────────── service/division.service.ts ──────────────┐
│ - Prisma $transaction (atomic) untuk mutasi          │
│ - Validasi constraint (cek relasi Position)          │
│ - P2002 / P2003 / P2025 catch menjadi AppError(400)  │
└──────────────────────┬───────────────────────────────┘
                       ▼
              Prisma → PostgreSQL
```

### Mermaid: Create flow

```mermaid
sequenceDiagram
    autonumber
    actor FE as Frontend
    participant R as division.routes
    participant C as DivisionController
    participant S as DivisionService
    participant DB as Prisma/PG

    FE->>R: POST /api/app/rbac/divisions
    R->>R: validate('json', RequestDivisionSchema)
    R->>C: create(c)
    C->>S: DivisionService.create(body)
    S->>DB: findFirst({ name, insensitive }) — cek duplikat nama
    alt nama sudah dipakai
        DB-->>S: existing row
        S-->>C: throw ConflictError(409)
        C-->>FE: 409 "Nama Division sudah digunakan"
    else nama tersedia
        S->>S: slug = normalizeSlug(name)
        S->>DB: create({ data: { name, slug } })
        DB-->>S: row | P2002 (race backstop)
        S-->>C: dto
        C->>DB: CreateLogger (audit)
        C-->>FE: 201 Created
    end
```

---

## 3. DTO / Schemas (end-to-end SSOT)

**Source**: `src/modules/application/rbac/division/division.schema.ts`. Semua DTO ditarik dari Zod schema yang sama (Single Source of Truth). **FE wajib mirror schema ini 1:1** — lihat `../frontend-integration.md` untuk peta mirror.

> **Aturan dokumentasi**: setiap schema **wajib** ditulis dalam tiga bentuk: (a) block Zod verbatim, (b) tabel field, (c) tipe TS yang di-export. Diff antara ketiganya = bug yang harus difix di kode atau dokumen.

### 3.1 `RequestDivisionSchema` — POST / & PATCH /:id (partial)

**Zod chain (verbatim dari `division.schema.ts`)**:

```ts
export const RequestDivisionSchema = z.object({
    name: z
        .string({ message: "Nama wajib diisi" })
        .min(1, "Nama wajib diisi")
        .max(100, "Nama maksimal 100 karakter"),
});
```

**Field detail**:

| Field  | Type     | Required | Default | Constraint           | Error msg            | Catatan                                                            |
| :----- | :------- | :------- | :------ | :------------------- | :------------------- | :----------------------------------------------------------------- |
| `name` | `string` | ✅       | —       | `min(1)`, `max(100)` | `"Nama wajib diisi"` | Slug **tidak** ada di body — auto-generated di service, immutable. |

> **`slug` write-once**: `slug` bukan input klien. Service men-generate dari `name` via `normalizeSlug()` saat `create`, dan tidak pernah menulis ulang `slug` saat `update` — jika klien tetap mengirim `slug` di body, field itu di-strip oleh Zod (unknown key) sebelum sampai ke service.

**TS DTO**:

```ts
export type RequestDivisionDTO = z.input<typeof RequestDivisionSchema>;
```

### 3.2 `ResponseDivisionSchema` / `ResponseDivisionDTO`

**Zod chain (verbatim)**:

```ts
export const ResponseDivisionSchema = RequestDivisionSchema.extend({
    id: z.string().guid(),
    slug: z.string(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
    deleted_at: z.coerce.date().nullable(),
});

export type ResponseDivisionDTO = z.infer<typeof ResponseDivisionSchema>;
```

**Catatan transformasi service**: `slug` ditambahkan eksplisit di sini (bukan lagi warisan dari `RequestDivisionSchema`, karena request tidak membawa `slug`).
Tidak ada post-processing spesifik; mapping dilakukan 1:1 dari object Prisma ke Schema via type assertion jika sesuai (tidak ada relasi kompleks yang diformat).

### 3.3 `<DetailResponse>` — GET /:id

Untuk `Division`, `<DetailResponse>` bernilai sama dengan `ResponseDivisionDTO` karena belum ada nested relations yang diekspos di level detail ini.

### 3.4 `QueryDivisionSchema` — GET /

**Zod chain (verbatim)**:

```ts
export const QueryDivisionSchema = z.object({
    page: z.coerce.number().int().min(1).default(1).optional(),
    take: z.coerce.number().int().min(1).max(100).default(20).optional(),
    search: z.string().optional(),
});

export type QueryDivisionDTO = z.infer<typeof QueryDivisionSchema>;
```

**Field detail**:

| Param    | Type     | Default | Constraint | Catatan            |
| :------- | :------- | :------ | :--------- | :----------------- |
| `page`   | `number` | `1`     | `> 0`      | —                  |
| `take`   | `number` | `20`    | `1..100`   | —                  |
| `search` | `string` | —       | —          | ILIKE pada `name`. |

### 3.5 `ChangeVisibilityQuerySchema` — PATCH /:id/visibility

**Zod chain (verbatim)**:

```ts
export const ChangeVisibilityQuerySchema = z.object({
    action: z.enum(["hide", "show"]),
});

export type ChangeVisibilityQueryDTO = z.infer<
    typeof ChangeVisibilityQuerySchema
>;
```

**Field detail**:

| Param    | Type               | Required | Catatan                                                                          |
| :------- | :----------------- | :------- | :------------------------------------------------------------------------------- |
| `action` | `"hide" \| "show"` | ✅       | `hide` = soft-delete (set `deleted_at`); `show` = restore (`deleted_at = null`). |

### 3.7 Enum referensi (Prisma)

Tidak ada enum spesifik untuk Division.

### 3.8 Catatan integrasi FE

Schema di atas adalah kontrak. FE mirror di:

- Schema: `app/src/features/rbac/division/division.schema.ts`
- DTO export: `RequestDivisionDTO`, `ResponseDivisionDTO`, `QueryDivisionDTO`, `ChangeVisibilityQueryDTO`

Detail mirror ada di [./frontend-integration.md](./frontend-integration.md).

---

## 4. Routing untuk integrasi Frontend

Semua endpoint terproteksi `authMiddleware` (**PASETO Bearer, stateless**).

### 4.1 Daftar endpoint

| #   | Method | Path              | Body / Query                       | Body type | Response (status)               | Error utama                     |
| :-- | :----- | :---------------- | :--------------------------------- | :-------- | :------------------------------ | :------------------------------ |
| 1   | GET    | `/`               | `QueryDivisionDTO`                 | —         | `{ data, len }` (**200**)       | 422                             |
| 2   | POST   | `/`               | `RequestDivisionDTO`               | JSON      | `ResponseDivisionDTO` (**201**) | 422 / 409 (nama duplikat)       |
| 3   | GET    | `/:id`            | —                                  | —         | `ResponseDivisionDTO` (**200**) | 404                             |
| 4   | PATCH  | `/:id`            | `Partial<RequestDivisionDTO>`      | JSON      | `ResponseDivisionDTO` (**200**) | 422 / 404 / 409 (nama duplikat) |
| 5   | PATCH  | `/:id/visibility` | `ChangeVisibilityQueryDTO` (query) | —         | `{ message }` (**200**)         | 404 / 409 (state/akun aktif)    |
| 6   | DELETE | `/:id/hard`       | —                                  | —         | `{ message }` (**200**)         | 404 / 409 (positions exist)     |

### 4.2 Konvensi response

```jsonc
{ "query": null | <echo>, "status": "success", "data": <payload> }
```

Error:

```jsonc
{ "status": "error", "message": "<pesan>" }
```

### 4.3 Contoh integrasi frontend

Snippet ringkasan ada di [./frontend-integration.md](./frontend-integration.md).

### 4.4 Header & auth

- `Authorization: Bearer <accessToken>`
- `Content-Type: application/json` untuk mutasi.

---

## 5. Database / Indexes

Model `Division` di `prisma/schema.prisma`:

```prisma
model Division {
  id         String     @id @default(uuid()) @db.Uuid
  name       String     @db.VarChar(100)
  slug       String     @unique @db.VarChar(100)
  created_at DateTime   @default(now()) @db.Timestamptz(3)
  updated_at DateTime   @updatedAt @db.Timestamptz(3)
  deleted_at DateTime?  @db.Timestamptz(3)

  positions  Position[]

  @@map("divisions")
}
```

---

## 6. Error catalog

| HTTP | Pesan                                          | Trigger                                                                                                                                                |
| :--- | :--------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 422  | `Validation failed`                            | Body/query gagal Zod (`ValidationError`).                                                                                                              |
| 409  | `Nama Division sudah digunakan`                | `create`/`update` — nama duplikat (case-insensitive), termasuk terhadap Division yang sudah di-hide (soft-deleted). Dicek **sebelum** slug digenerate. |
| 409  | `Slug sudah digunakan`                         | Prisma `P2002` — race backstop kalau dua request paralel lolos cek nama lalu tabrakan slug (jarang terjadi setelah app-level guard).                   |
| 404  | `Division tidak ditemukan`                     | ID tidak ada di DB (semua endpoint).                                                                                                                   |
| 409  | `Divisi sudah disembunyikan`                   | `PATCH /:id/visibility?action=hide` saat `deleted_at` sudah ada.                                                                                       |
| 409  | `Divisi sudah terlihat`                        | `PATCH /:id/visibility?action=show` saat `deleted_at` sudah null.                                                                                      |
| 409  | `Divisi memiliki {n} akun aktif`               | `PATCH /:id/visibility?action=hide` — ada akun aktif di division.                                                                                      |
| 409  | `Hapus {n} position dulu sebelum hapus divisi` | `DELETE /:id/hard` — masih ada Position (termasuk soft-deleted).                                                                                       |
| 500  | `Internal Server Error`                        | Kesalahan backend tidak terduga.                                                                                                                       |

---

## 7. Testing

Lokasi: `src/test/rbac/`.

### 7.1 Setup global

Mocking ENV, Prisma, Logger, dan Redis.

### 7.2 Service test (`division.service.test.ts`)

| Suite                        | Test cases                                                                                                                                                           |
| :--------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createDivision`             | Insert OK + slug auto-generated dari `name`; duplicate name (case-insensitive) → ConflictError; duplicate name terhadap Division yang sudah di-hide → ConflictError. |
| `listDivisions`              | Paginated, exclude soft-deleted.                                                                                                                                     |
| `getDivision`                | Found by ID, NotFoundError.                                                                                                                                          |
| `updateDivision`             | Update name → slug **tidak berubah** (immutability assertion); rename ke nama yang sudah dipakai Division lain → ConflictError.                                      |
| `changeVisibilitiesDivision` | hide sets deleted_at; show clears deleted_at; hide-again → ConflictError; show-visible → ConflictError.                                                              |
| `hardDeleteDivision`         | Delete tanpa positions OK; ada positions → ConflictError.                                                                                                            |

### 7.3 Routes test (`division.route.test.ts`)

Simulasi HTTP `app.request()`: JWT PASETO valid, Zod validation gagal (422), 201 create dengan slug server-generated, slug yang dikirim klien di body **diabaikan** (response tetap pakai slug hasil `normalizeSlug`), 409 duplicate name, sukses operasi CRUD.

### 7.4 Menjalankan test

```bash
bun test src/test/rbac/
```

---

## 8. Postman testing

Folder `RBAC -> Division` dalam `api/docs/postman/erp-flamboyan.postman_collection.json`.

---

## 9. Activity log

Setiap mutasi sukses men-trigger `CreateLogger`:

```ts
{
  activity:    "CREATE" | "UPDATE" | "DELETE",
  description: "Division {slug}: {name}",
  email:       <account.email>
}
```

---

## 10. Checklist saat menambah fitur ke Division

- [ ] Tambah field di `RequestDivisionSchema`.
- [ ] Update frontend schema.
- [ ] Sesuaikan service.
- [ ] `bun test` hijau.
- [ ] **Jangan** tambahkan `slug` kembali ke `RequestDivisionSchema` — slug immutable, write-once, di-generate service layer dari `name`. Lihat design spec [`docs/superpowers/specs/2026-07-08-rbac-slug-immutable-design.md`](../../../superpowers/specs/2026-07-08-rbac-slug-immutable-design.md).

---

## 11. Referensi silang

- Arsitektur global: [ARCHITECTURE.md](../../../ARCHITECTURE.md)
- Konvensi SOP: [CONVENTIONS.md](../../../CONVENTIONS.md)
