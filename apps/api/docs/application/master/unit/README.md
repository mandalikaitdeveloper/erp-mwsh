# Unit (Master)

**Base Path:** `/api/app/master/unit`
**Source:** `src/modules/application/master/unit/`
**Tests:** `src/modules/application/master/unit/*.test.ts`
**Prisma Model:** `Unit`

Thin-selector read-only untuk satuan unit (kg, pcs, meter, dll). Dipakai oleh **dua consumer**: Inventory RM (`?unit_slug=`) dan Inventory FG sebagai referensi unit produk.

---

## 1. Scope & Fitur

| Fitur      | Method | Endpoint | Deskripsi                               |
| ---------- | ------ | -------- | --------------------------------------- |
| List Units | GET    | `/`      | Paginated list dengan optional `search` |

**Out of scope:**

- CRUD unit — manage via seed/migration.
- Validasi stok berbasis unit — logika di service inventory masing-masing.

---

## 2. Arsitektur & Flow

```mermaid
sequenceDiagram
    participant FE as Frontend
    participant API as UnitController
    participant Svc as listUnits()
    participant DB as Postgres (units)

    FE->>API: GET /api/app/master/unit?search=kg&page=1&take=20
    API->>Svc: listUnits(query)
    Svc->>DB: findMany({ where: { name: contains }, select: { slug, name } })
    DB-->>Svc: [{ slug, name }, ...]
    Svc-->>API: PaginatedResponse<ResponseUnitDTO>
    API-->>FE: 200 OK + { items, total, page, take }
```

---

## 3. DTO / Schema (SSOT)

```ts
// unit.schema.ts

import { z } from "zod";

export const QueryUnitSchema = z.object({
    search: z.string().trim().optional(),
    page: z.number().int().min(1).default(1).optional(),
    take: z.number().int().min(1).max(100).default(20).optional(),
});
export type QueryUnitDTO = z.input<typeof QueryUnitSchema>;

export const ResponseUnitSchema = z.object({
    slug: z.string(),
    name: z.string(),
});
export type ResponseUnitDTO = z.input<typeof ResponseUnitSchema>;
```

| Field  | Type     | Notes                                                                  |
| ------ | -------- | ---------------------------------------------------------------------- |
| `slug` | `string` | Identifier publik — dipakai FE untuk filter `?unit_slug=` di RM dan FG |
| `name` | `string` | Label display (misal: "Kilogram", "Pieces")                            |

**`id` TIDAK diekspos** — hanya digunakan untuk relasi internal Prisma (`unit_id` di `RawMaterial` dan `FinishGood`).

---

## 4. Routing

| Method | Path                   | Query                       | Status | Errors |
| ------ | ---------------------- | --------------------------- | ------ | ------ |
| GET    | `/api/app/master/unit` | `search?`, `page?`, `take?` | 200    | —      |

Response shape:

```json
{
    "data": {
        "items": [{ "slug": "kg", "name": "Kilogram" }],
        "total": 8,
        "page": 1,
        "take": 20
    }
}
```

---

## 5. Database / Index

```prisma
model Unit {
  id           Int           @id @default(autoincrement())
  slug         String        @unique @db.VarChar(100)
  name         String        @db.VarChar(100)
  finishGoods  FinishGood[]
  rawMaterials RawMaterial[]

  @@map("units")
}
```

`slug` `@unique` = lookup by slug tanpa index tambahan.

---

## 6. Error Catalog

| HTTP | Trigger                   |
| ---- | ------------------------- |
| 400  | Query param tidak valid   |
| 401  | Token tidak ada / expired |

---

## 7. Testing

```bash
bun test src/modules/application/master/unit
```

---

## 8. Add-Feature Checklist

- [ ] Update schema Zod → tambah field baru ke `ResponseUnitSchema`
- [ ] Tambah `select` key di service
- [ ] Jalankan `bun run tsc --noEmit`
- [ ] Update doc ini + `frontend-integration.md`
- [ ] Update Postman entry

---

## 9. Cross-references

- [Master README](../README.md)
- [Frontend Integration](./frontend-integration.md)
- [Inventory RM](../../inventory/rm/README.md) — consumer `unit_slug`
- [Inventory FG](../../inventory/fg/README.md) — consumer unit
- [CONVENTIONS.md](../../../CONVENTIONS.md)
