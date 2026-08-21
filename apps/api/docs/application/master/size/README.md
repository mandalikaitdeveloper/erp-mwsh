# Size (Master)

**Base Path:** `/api/app/master/size`
**Source:** `src/modules/application/master/size/`
**Tests:** `src/modules/application/master/size/*.test.ts`
**Prisma Model:** `FinishGoodSize`

Thin-selector read-only untuk ukuran produk jadi (integer: 28, 30, 32, ...). Dipakai oleh Inventory FG sebagai referensi ukuran saat create/update FG.

> **Note:** `size` (integer) adalah identifier sekaligus nilai — tidak ada `slug`. FE menggunakan nilai integer langsung untuk relasi.

---

## 1. Scope & Fitur

| Fitur      | Method | Endpoint | Deskripsi                                  |
| ---------- | ------ | -------- | ------------------------------------------ |
| List Sizes | GET    | `/`      | Paginated list ukuran, diurutkan ascending |

**Out of scope:**

- CRUD size — manage via seed/migration.
- Search/filter — tidak relevan karena ukuran adalah data kecil dan numerik.

---

## 2. Arsitektur & Flow

```mermaid
sequenceDiagram
    participant FE as Frontend
    participant API as SizeController
    participant Svc as listSizes()
    participant DB as Postgres (finish_good_sizes)

    FE->>API: GET /api/app/master/size?page=1&take=100
    API->>Svc: listSizes(query)
    Svc->>DB: findMany({ orderBy: { size: asc }, select: { size } })
    DB-->>Svc: [{ size: 28 }, { size: 30 }, ...]
    Svc-->>API: PaginatedResponse<ResponseSizeDTO>
    API-->>FE: 200 OK + { items, total, page, take }
```

---

## 3. DTO / Schema (SSOT)

```ts
// size.schema.ts

import { z } from "zod";

export const QuerySizeSchema = z.object({
    page: z.number().int().min(1).default(1).optional(),
    take: z.number().int().min(1).max(100).default(20).optional(),
});
export type QuerySizeDTO = z.input<typeof QuerySizeSchema>;

export const ResponseSizeSchema = z.object({ size: z.number() });
export type ResponseSizeDTO = z.input<typeof ResponseSizeSchema>;
```

| Field  | Type               | Notes                                                                        |
| ------ | ------------------ | ---------------------------------------------------------------------------- |
| `size` | `number` (integer) | Nilai ukuran sekaligus identifier — FE kirim integer ini ke FG create/update |

**`id` TIDAK diekspos.**

---

## 4. Routing

| Method | Path                   | Query            | Status | Errors |
| ------ | ---------------------- | ---------------- | ------ | ------ |
| GET    | `/api/app/master/size` | `page?`, `take?` | 200    | —      |

Response shape:

```json
{
    "data": {
        "items": [{ "size": 28 }, { "size": 30 }, { "size": 32 }],
        "total": 10,
        "page": 1,
        "take": 20
    }
}
```

---

## 5. Database / Index

```prisma
model FinishGoodSize {
  id          Int          @id @default(autoincrement())
  size        Int          @unique
  finishGoods FinishGood[]

  @@map("finish_good_sizes")
}
```

`size @unique` — lookup by value tanpa index tambahan.

---

## 6. Error Catalog

| HTTP | Trigger                   |
| ---- | ------------------------- |
| 400  | Query param tidak valid   |
| 401  | Token tidak ada / expired |

---

## 7. Testing

```bash
bun test src/modules/application/master/size
```

---

## 8. Cross-references

- [Master README](../README.md)
- [Frontend Integration](./frontend-integration.md)
- [Inventory FG](../../inventory/fg/README.md) — consumer size
- [CONVENTIONS.md](../../../CONVENTIONS.md)
