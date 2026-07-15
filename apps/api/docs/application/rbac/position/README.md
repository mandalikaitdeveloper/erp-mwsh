# RBAC / Position (Posisi Jabatan)

**Base path**: `/api/app/rbac/positions`
**Source**: `src/modules/application/rbac/position/`
**Tests**: `src/test/rbac/position/`
**Prisma model**: `Position`

Modul ini mengelola data Posisi Jabatan, yang bernaung di bawah sebuah Division. Position berfungsi sebagai pemegang himpunan peran (roles) dan izin akses (_permissions_) berbentuk array string PASETO yang melekat kepada user.

---

## 1. Scope & Fitur

| Fitur                | Endpoint                                      | Catatan                                                                                                                                                                       |
| :------------------- | :-------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| List Position        | `GET /api/app/rbac/positions`                 | Mendukung paginasi, pencarian, dan filter by `division_id`.                                                                                                                   |
| Detail Position      | `GET /api/app/rbac/positions/:id`             | Menampilkan detail berdasarkan UUID.                                                                                                                                          |
| Create Position      | `POST /api/app/rbac/positions`                | Slug **auto-generated** dari `name` (server-side, immutable). Termasuk inisialisasi daftar `permissions` opsional. Validasi nama duplikat **global** (lihat catatan di §3.1). |
| Update Position      | `PATCH /api/app/rbac/positions/:id`           | Edit `name` saja — slug tidak pernah berubah. Validasi nama duplikat global.                                                                                                  |
| Update Permissions   | `PUT /api/app/rbac/positions/:id/permissions` | Replace keseluruhan himpunan _permissions keys_.                                                                                                                              |
| Soft Delete Position | `DELETE /api/app/rbac/positions/:id`          | Blokir jika masih di-assign ke User aktif.                                                                                                                                    |
| Hard Delete Position | `DELETE /api/app/rbac/positions/:id/hard`     | Hapus fisik permanen.                                                                                                                                                         |

### Out of scope (tidak dihandle di sini)

- Referensi permission apa saja yang valid — lihat modul `rbac/permission`.
- **Assign position ke account** — handler `assignPositionToAccount` (`position.controller.ts:71`, route belum di-wire). UI memilih account/user lewat **thin master/user selector** (`GET /api/app/master/users`), bukan list user admin. Kontrak: [master/user README](../../master/user/README.md).

---

## 2. Arsitektur & Flow

### Layer map

```text
┌────────────── routes/position.route.ts ──────────────┐
│ Hono router + validate('json', RequestPositionSchema) │
└──────────────────────┬───────────────────────────────┘
                       ▼
┌──────────── controller/position.controller.ts ───────┐
│ - parse Query lewat QueryPositionSchema.parse        │
│ - panggil positionService                            │
│ - CreateLogger audit (activity log)                  │
└──────────────────────┬───────────────────────────────┘
                       ▼
┌─────────── service/position.service.ts ──────────────┐
│ - Prisma $transaction (atomic)                       │
│ - Cek keberadaan Division dan FK constraints         │
│ - Proteksi terhadap penghapusan Position "is_system" │
└──────────────────────┬───────────────────────────────┘
                       ▼
              Prisma → PostgreSQL
```

### Mermaid: Create flow

```mermaid
sequenceDiagram
    autonumber
    actor FE as Frontend
    participant R as position.routes
    participant C as PositionController
    participant S as PositionService
    participant DB as Prisma/PG

    FE->>R: POST /api/app/rbac/positions
    R->>R: validate('json', RequestPositionSchema)
    R->>C: create(c)
    C->>S: PositionService.create(body)
    S->>DB: findFirst({ name, insensitive }) — cek duplikat nama (global)
    alt nama sudah dipakai
        DB-->>S: existing row
        S-->>C: throw ConflictError(409)
        C-->>FE: 409 "Nama Position sudah digunakan"
    else nama tersedia
        S->>S: slug = normalizeSlug(name)
        S->>DB: create({ data: { ...body, slug } })
        DB-->>S: row | P2002 (race backstop) | P2003 (division_id invalid)
        S-->>C: dto
        C->>DB: CreateLogger (audit)
        C-->>FE: 201 Created
    end
```

---

## 3. DTO / Schemas (end-to-end SSOT)

**Source**: `src/modules/application/rbac/position/position.schema.ts`. Semua DTO ditarik dari Zod schema yang sama (Single Source of Truth). **FE wajib mirror schema ini 1:1** — lihat `../frontend-integration.md` untuk peta mirror.

> **Aturan dokumentasi**: setiap schema **wajib** ditulis dalam tiga bentuk: (a) block Zod verbatim, (b) tabel field, (c) tipe TS yang di-export. Diff antara ketiganya = bug yang harus difix di kode atau dokumen.

### 3.1 `RequestPositionSchema` — POST / & PATCH /:id (partial)

**Zod chain (verbatim dari `position.schema.ts`)**:

```ts
export const RequestPositionSchema = z.object({
    division_id: z
        .string({ message: "Division ID wajib diisi" })
        .guid("Division ID tidak valid"),
    name: z
        .string({ message: "Nama wajib diisi" })
        .min(1, "Nama wajib diisi")
        .max(100, "Nama maksimal 100 karakter"),
    is_system: z.boolean().default(false),
    permissions: z
        .array(z.string({ message: "Permission harus berupa teks" }), {
            message: "Permissions harus berupa array",
        })
        .default([]),
});
```

**Field detail**:

| Field         | Type      | Required | Default | Constraint           | Error msg          | Catatan                                                 |
| :------------ | :-------- | :------- | :------ | :------------------- | :----------------- | :------------------------------------------------------ |
| `division_id` | `string`  | ✅       | —       | `uuid()`             | `"Division ID..."` | Reference ke tabel divisions.                           |
| `name`        | `string`  | ✅       | —       | `min(1)`, `max(100)` | `"Nama wajib..."`  | Slug **tidak** ada di body — auto-generated, immutable. |
| `is_system`   | `boolean` | ❌       | `false` | —                    | —                  | Position bawaan sistem — tidak bisa dihapus.            |
| `permissions` | `array`   | ❌       | `[]`    | —                    | —                  | Disimpan sebagai JSON/String[].                         |

> **`slug` write-once**: sama seperti Division — di-generate dari `name` via `normalizeSlug()` saat `create`, tidak pernah ditulis ulang saat `update`. `slug` **globally unique** (bukan per-`division_id`) karena juga dipakai sebagai system identifier di flow lain (mis. `auth.service.ts` mencari default registration Position via `findUniqueOrThrow({ where: { slug: "staff" } })`). Konsekuensinya: **duplicate-name check juga global** — dua Position tidak boleh punya nama sama walau beda `division_id`.

**TS DTO**:

```ts
export type RequestPositionDTO = z.input<typeof RequestPositionSchema>;
```

### 3.2 `RequestPositionPermissionSchema`

Untuk endpoint PUT permissions, kita hanya membutuhkan array permissions.

```ts
export const RequestPositionPermissionSchema = z.object({
    permissions: z.array(z.string()),
});
export type RequestPositionPermissionDTO = z.input<
    typeof RequestPositionPermissionSchema
>;
```

### 3.3 `ResponsePositionSchema` / `ResponsePositionDTO`

**Zod chain (verbatim)**:

```ts
export const ResponsePositionSchema = RequestPositionSchema.extend({
    id: z.string().guid(),
    slug: z.string(),
    is_system: z.boolean(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
    deleted_at: z.coerce.date().nullable(),
});

export type ResponsePositionDTO = z.infer<typeof ResponsePositionSchema>;
```

**Catatan transformasi service**:
`slug` ditambahkan eksplisit di sini (bukan lagi warisan dari `RequestPositionSchema`, karena request tidak membawa `slug`).

### 3.4 `<DetailResponse>` — GET /:id

Untuk `Position`, detail dikembalikan dengan schema `ResponsePositionDTO`. Saat dipanggil bersama relasi division (jika include digunakan di service), ia ditambahkan field `division` (opsional di response mapping UI).

### 3.5 `QueryPositionSchema` — GET /

**Zod chain (verbatim)**:

```ts
export const QueryPositionSchema = z.object({
    page: z.coerce.number().int().min(1).default(1).optional(),
    take: z.coerce.number().int().min(1).max(100).default(20).optional(),
    search: z.string().optional(),
    division_id: z.string().guid().optional(),
});

export type QueryPositionDTO = z.infer<typeof QueryPositionSchema>;
```

**Field detail**:

| Param         | Type     | Default | Constraint | Catatan                        |
| :------------ | :------- | :------ | :--------- | :----------------------------- |
| `page`        | `number` | `1`     | `> 0`      | —                              |
| `take`        | `number` | `20`    | `1..100`   | —                              |
| `search`      | `string` | —       | —          | ILIKE pada `name` atau `slug`. |
| `division_id` | `string` | —       | `uuid()`   | Filter posisition by divisi.   |

### 3.6 Enum referensi (Prisma)

Tidak ada enum spesifik untuk Position.

### 3.7 Catatan integrasi FE

Schema di atas adalah kontrak. FE mirror di:

- Schema: `app/src/features/rbac/position/position.schema.ts`
- DTO export: `RequestPositionDTO`, `ResponsePositionDTO`, `QueryPositionDTO`, dll.

Detail mirror ada di [./frontend-integration.md](./frontend-integration.md).

---

## 4. Routing untuk integrasi Frontend

Semua endpoint terproteksi `authMiddleware` (**PASETO Bearer, stateless**).

### 4.1 Daftar endpoint

| #   | Method | Path               | Body / Query                   | Body type | Response (status)               | Error utama                       |
| :-- | :----- | :----------------- | :----------------------------- | :-------- | :------------------------------ | :-------------------------------- |
| 1   | GET    | `/`                | `QueryPositionDTO`             | —         | `{ data, len }` (**200**)       | 422                               |
| 2   | POST   | `/`                | `RequestPositionDTO`           | JSON      | `ResponsePositionDTO` (**201**) | 422 / 409 (nama duplikat, global) |
| 3   | GET    | `/:id`             | —                              | —         | `ResponsePositionDTO` (**200**) | 404                               |
| 4   | PATCH  | `/:id`             | `Partial<RequestPositionDTO>`  | JSON      | `ResponsePositionDTO` (**200**) | 422 / 404 / 409 (nama duplikat)   |
| 5   | PUT    | `/:id/permissions` | `RequestPositionPermissionDTO` | JSON      | `ResponsePositionDTO` (**200**) | 422 / 404                         |
| 6   | DELETE | `/:id`             | —                              | —         | `{ message }` (**200**)         | 404 / 409 (System)                |
| 7   | DELETE | `/:id/hard`        | —                              | —         | `{ message }` (**200**)         | 404 / 409                         |

### 4.2 Konvensi response

```jsonc
{ "query": null | <echo>, "status": "success", "data": <payload> }
```

Error:

```jsonc
{ "status": "error", "message": "<pesan>" }
```

### 4.3 Header & auth

- `Authorization: Bearer <accessToken>`
- `Content-Type: application/json` untuk mutasi.

---

## 5. Database / Indexes

Model `Position` di `prisma/schema.prisma`:

```prisma
model Position {
  id          String     @id @default(uuid()) @db.Uuid
  division_id String     @db.Uuid
  name        String     @db.VarChar(100)
  slug        String     @unique @db.VarChar(100)
  is_system   Boolean    @default(false)
  permissions String[]   @default([])

  created_at  DateTime   @default(now()) @db.Timestamptz(3)
  updated_at  DateTime   @updatedAt @db.Timestamptz(3)
  deleted_at  DateTime?  @db.Timestamptz(3)

  division    Division   @relation(fields: [division_id], references: [id])
  accounts    Account[]

  @@index([division_id])
  @@index([deleted_at])
  @@map("positions")
}
```

> **GIN trigram index** (raw SQL, di luar Prisma migration): pencarian `search` pakai `contains insensitive` → butuh GIN trgm:
>
> ```sql
> CREATE INDEX "positions_name_trgm" ON "positions" USING GIN (name gin_trgm_ops);
> ```

---

## 6. Error catalog

| HTTP | Pesan                                              | Trigger                                                                                                                                                                                                                                                                                                                                   |
| :--- | :------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 422  | `Validation failed`                                | Body/query gagal Zod (`ValidationError`).                                                                                                                                                                                                                                                                                                 |
| 409  | `Nama Position sudah digunakan`                    | `create`/`update` — nama duplikat (case-insensitive), **global** (bukan per-`division_id` — lihat catatan §3.1). Dicek sebelum slug digenerate.                                                                                                                                                                                           |
| 409  | `Slug sudah digunakan`                             | Prisma `P2002` — race backstop kalau dua request paralel lolos cek nama lalu tabrakan slug.                                                                                                                                                                                                                                               |
| 404  | `Position tidak ditemukan`                         | ID tidak cocok di `findUnique`.                                                                                                                                                                                                                                                                                                           |
| 409  | `Tidak dapat menghapus posisi system`              | Menghapus record dengan `is_system=true`.                                                                                                                                                                                                                                                                                                 |
| 409  | `Tidak dapat menghapus posisi yang digunakan user` | Ada relasi User di soft delete.                                                                                                                                                                                                                                                                                                           |
| 500  | `Internal Server Error`                            | Kesalahan backend tidak terduga. ⚠️ **Gap pre-existing**: `division_id` invalid (Prisma `P2003`) juga jatuh ke sini — tidak ditangkap eksplisit di `createPosition` meski `isPrismaForeignKeyError` sudah tersedia di `lib/prisma-errors.ts`. Di luar scope perubahan slug-immutable; dicatat sebagai technical debt, bukan regresi baru. |

---

## 7. Testing

Lokasi: `src/test/rbac/`.

### 7.1 Setup global

Mocking ENV, Prisma, Logger, dan Redis.

### 7.2 Service test (`position.service.test.ts`)

| Suite                       | Test cases                                                                                                                                                                                      |
| :-------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createPosition`            | Insert OK + slug auto-generated dari `name`; duplicate name (case-insensitive) → ConflictError; duplicate name di **division berbeda** juga → ConflictError (global scope, bukan per-division). |
| `listPositions`             | Paginated, exclude soft-deleted; filter by `division_id`.                                                                                                                                       |
| `getPosition`               | Found by ID, NotFoundError.                                                                                                                                                                     |
| `updatePosition`            | Update name → slug **tidak berubah** (immutability assertion); rename ke nama yang sudah dipakai (di mana pun) → ConflictError.                                                                 |
| `updatePositionPermissions` | Overwrite permissions OK; invalid permission key → ValidationError.                                                                                                                             |
| `softDeletePosition`        | Sets `deleted_at`; block jika `is_system=true` → ForbiddenError.                                                                                                                                |
| `hardDeletePosition`        | Delete tanpa active accounts OK.                                                                                                                                                                |

### 7.3 Routes test (`position.route.test.ts`)

Simulasi HTTP `app.request()`: JWT PASETO valid, Zod validation gagal (422), 201 create dengan slug server-generated, slug yang dikirim klien di body **diabaikan**, 409 duplicate name, sukses operasi CRUD.

### 7.4 Menjalankan test

```bash
bun test src/test/rbac/
```

---

## 8. Postman testing

Folder `RBAC -> Position` dalam `api/docs/postman/erp-mandalika.postman_collection.json`.

---

## 9. Activity log

Setiap mutasi sukses men-trigger `CreateLogger`:

```ts
{
  activity:    "CREATE" | "UPDATE" | "DELETE",
  description: "Position {slug}: {name}",
  email:       <account.email>
}
```

---

## 10. Checklist saat menambah fitur ke Position

- [ ] Tambah field di `RequestPositionSchema`.
- [ ] Update frontend schema.
- [ ] Sesuaikan service.
- [ ] `bun test` hijau.
- [ ] **Jangan** tambahkan `slug` kembali ke `RequestPositionSchema` — slug immutable, write-once, di-generate service layer dari `name`, **global unique** (bukan per-division). Lihat design spec [`docs/superpowers/specs/2026-07-08-rbac-slug-immutable-design.md`](../../../superpowers/specs/2026-07-08-rbac-slug-immutable-design.md).

---

## 11. Referensi silang

- Arsitektur global: [ARCHITECTURE.md](../../../ARCHITECTURE.md)
- Konvensi SOP: [CONVENTIONS.md](../../../CONVENTIONS.md)
