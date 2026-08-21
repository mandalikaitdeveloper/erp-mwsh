# FG Category (Master)

**Base Path:** `/api/app/master/fg-category`
**Source:** `src/modules/application/master/fg-category/`
**Tests:** `src/modules/application/master/fg-category/*.test.ts`
**Prisma Model:** `FinishGoodCategory`

Thin-selector read-only untuk kategori produk jadi (Finished Good). Dipakai oleh Inventory FG sebagai referensi dropdown saat create/update FG dan sebagai filter `?category_slug=`.

---

## 1. Scope & Fitur

| Fitur              | Method | Endpoint | Deskripsi                               |
| ------------------ | ------ | -------- | --------------------------------------- |
| List FG Categories | GET    | `/`      | Paginated list dengan optional `search` |

**Out of scope:**

- CRUD kategori — manage via seed/migration.
- Relasi langsung ke FG Items — lihat `inventory/fg`.

---

## 2. Arsitektur & Flow

```mermaid
sequenceDiagram
    participant FE as Frontend
    participant API as FGCategoryController
    participant Svc as listCategories()
    participant DB as Postgres (finish_good_categories)

    FE->>API: GET /api/app/master/fg-category?search=kaos&page=1&take=20
    API->>Svc: listCategories(query)
    Svc->>DB: findMany({ where: { name: contains }, select: { slug, name } })
    DB-->>Svc: [{ slug, name }, ...]
    Svc-->>API: PaginatedResponse<ResponseCategoryDTO>
    API-->>FE: 200 OK + { items, total, page, take }
```

---

## 3. DTO / Schema (SSOT)

```ts
// fg-category.schema.ts

import { z } from "zod";

export const QueryCategorySchema = z.object({
    search: z.string().trim().optional(),
    page: z.number().int().min(1).default(1).optional(),
    take: z.number().int().min(1).max(100).default(20).optional(),
});
export type QueryCategoryDTO = z.input<typeof QueryCategorySchema>;

export const ResponseCategorySchema = z.object({
    slug: z.string(),
    name: z.string(),
});
export type ResponseCategoryDTO = z.input<typeof ResponseCategorySchema>;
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
| GET    | `/api/app/master/fg-category` | `search?`, `page?`, `take?` | 200    | —      |

Response shape:

```json
{
    "data": {
        "items": [{ "slug": "kaos", "name": "Kaos" }],
        "total": 5,
        "page": 1,
        "take": 20
    }
}
```

---

## 5. Database / Index

```prisma
model FinishGoodCategory {
  id          Int          @id @default(autoincrement())
  slug        String       @unique @db.VarChar(100)
  name        String       @db.VarChar(100)
  finishGoods FinishGood[]

  @@map("finish_good_categories")
}
```

---

## 6. Error Catalog

| HTTP | Trigger                   |
| ---- | ------------------------- |
| 400  | Query param tidak valid   |
| 401  | Token tidak ada / expired |

---

## 7. Testing

```bash
bun test src/modules/application/master/fg-category
```

---

## 8. Add-Feature Checklist

- [ ] Update schema Zod → tambah field baru ke `ResponseCategorySchema`
- [ ] Tambah `select` key di service
- [ ] Jalankan `bun run tsc --noEmit`
- [ ] Update doc ini + `frontend-integration.md`
- [ ] Update Postman entry

---

## 9. Cross-references

- [Master README](../README.md)
- [Frontend Integration](./frontend-integration.md)
- [Inventory FG](../../inventory/fg/README.md) — consumer utama `category_slug`
- [CONVENTIONS.md](../../../CONVENTIONS.md)
