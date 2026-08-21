# RM Category (Master)

**Base Path:** `/api/app/master/rm-category`
**Source:** `src/modules/application/master/rm-category/`
**Tests:** `src/modules/application/master/rm-category/*.test.ts`
**Prisma Model:** `RawMatCategories`

Thin-selector read-only untuk kategori bahan baku (Raw Material). Dipakai oleh Inventory RM sebagai filter `?category_slug=` dan sebagai referensi dropdown saat create/update RM.

---

## 1. Scope & Fitur

| Fitur              | Method | Endpoint | Deskripsi                               |
| ------------------ | ------ | -------- | --------------------------------------- |
| List RM Categories | GET    | `/`      | Paginated list dengan optional `search` |

**Out of scope:**

- CRUD kategori (create/update/delete) — belum ada endpoint, manage via seed/migration.
- Relasi langsung ke RM Items — lihat `inventory/rm`.

---

## 2. Arsitektur & Flow

```mermaid
sequenceDiagram
    participant FE as Frontend
    participant API as RMCategoryController
    participant Svc as listRMCategories()
    participant DB as Postgres (raw_mat_categories)

    FE->>API: GET /api/app/master/rm-category?search=kain&page=1&take=20
    API->>Svc: listRMCategories(query)
    Svc->>DB: findMany({ where: { name: contains }, select: { slug, name } })
    DB-->>Svc: [{ slug, name }, ...]
    Svc-->>API: PaginatedResponse<ResponseRMCategoryDTO>
    API-->>FE: 200 OK + { items, total, page, take }
```

---

## 3. DTO / Schema (SSOT)

```ts
// rm-category.schema.ts

import { z } from "zod";

export const QueryRMCategorySchema = z.object({
    search: z.string().trim().optional(),
    page: z.number().int().min(1).default(1).optional(),
    take: z.number().int().min(1).max(100).default(20).optional(),
});
export type QueryRMCategoryDTO = z.input<typeof QueryRMCategorySchema>;

export const ResponseRMCategorySchema = z.object({
    slug: z.string(),
    name: z.string(),
});
export type ResponseRMCategoryDTO = z.input<typeof ResponseRMCategorySchema>;
```

| Field  | Type     | Notes                                                         |
| ------ | -------- | ------------------------------------------------------------- |
| `slug` | `string` | Identifier publik — dipakai FE untuk filter `?category_slug=` |
| `name` | `string` | Label display                                                 |

**`id` TIDAK diekspos** — hanya digunakan untuk relasi internal Prisma.

---

## 4. Routing

| Method | Path                          | Query                       | Status | Errors |
| ------ | ----------------------------- | --------------------------- | ------ | ------ |
| GET    | `/api/app/master/rm-category` | `search?`, `page?`, `take?` | 200    | —      |

Response shape:

```json
{
    "data": {
        "items": [{ "slug": "kain-katun", "name": "Kain Katun" }],
        "total": 10,
        "page": 1,
        "take": 20
    }
}
```

---

## 5. Database / Index

```prisma
model RawMatCategories {
  id         Int           @id @default(autoincrement())
  name       String        @db.VarChar(255)
  slug       String        @unique @db.VarChar(255)
  created_at DateTime      @default(now())
  updated_at DateTime      @updatedAt
  raw_mat    RawMaterial[]

  @@index([name])
  @@index([updated_at])
  @@map("raw_mat_categories")
}
```

`@@index([name])` menopang `contains` search tanpa full-scan.

---

## 6. Error Catalog

| HTTP | Trigger                                   |
| ---- | ----------------------------------------- |
| 400  | Query param tidak valid (e.g. `take=abc`) |
| 401  | Token tidak ada / expired                 |

---

## 7. Testing

```bash
bun test src/modules/application/master/rm-category
```

---

## 8. Add-Feature Checklist

- [ ] Update schema Zod → tambah field baru ke `ResponseRMCategorySchema`
- [ ] Tambah `select` key di service
- [ ] Jalankan `bun run tsc --noEmit`
- [ ] Update doc ini + `frontend-integration.md`
- [ ] Update Postman entry

---

## 9. Cross-references

- [Master README](../README.md)
- [Frontend Integration](./frontend-integration.md)
- [Inventory RM](../../inventory/rm/README.md) — consumer utama `category_slug`
- [CONVENTIONS.md](../../../CONVENTIONS.md)
