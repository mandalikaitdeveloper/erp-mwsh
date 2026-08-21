# Frontend Integration: RM Category (Master)

**Status:** `✅ Ready` — slug tersedia di response sejak bugfix/master-category-missing-slug
**Diff vs BE:** empty — field `slug` + `name` identik

---

## 1. Schema Mirror

```ts
// features/master/master.rm-category.schema.ts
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
export type ResponseRMCategoryDTO = z.infer<typeof ResponseRMCategorySchema>;

export const PaginatedRMCategorySchema = z.object({
    items: z.array(ResponseRMCategorySchema),
    total: z.number(),
    page: z.number(),
    take: z.number(),
});
export type PaginatedRMCategoryDTO = z.infer<typeof PaginatedRMCategorySchema>;
```

---

## 2. Endpoints

| Method | Path                          | Query                       | Res. Code | Response DTO             |
| ------ | ----------------------------- | --------------------------- | --------- | ------------------------ |
| GET    | `/api/app/master/rm-category` | `search?`, `page?`, `take?` | 200       | `PaginatedRMCategoryDTO` |

---

## 3. Service

```ts
// features/master/master.rm-category.service.ts
import { apiFetch } from "@/lib/api";
import type {
    QueryRMCategoryDTO,
    PaginatedRMCategoryDTO,
} from "./master.rm-category.schema";

export const listRMCategories = async (
    params: QueryRMCategoryDTO,
): Promise<PaginatedRMCategoryDTO> => {
    const { data } = await apiFetch<{ data: PaginatedRMCategoryDTO }>(
        "/api/app/master/rm-category",
        { params },
    );
    return data.data;
};
```

---

## 4. Hooks

```ts
// features/master/master.rm-category.queries.ts
import { useQuery } from "@tanstack/react-query";
import { listRMCategories } from "./master.rm-category.service";
import type { QueryRMCategoryDTO } from "./master.rm-category.schema";

// READ — selector / dropdown
export const useRMCategories = (params: QueryRMCategoryDTO = {}) => {
    return useQuery({
        queryKey: ["master.rm-category", params],
        queryFn: () => listRMCategories(params),
        staleTime: 1000 * 60 * 5, // 5 menit — data master jarang berubah
    });
};

// WRITE, ACTION, TABLE STATE, QUERY WRAPPER = N/A (read-only selector)
```

---

## 5. Pola Pemakaian

### Dropdown selector (Inventory RM form)

```ts
const { data } = useRMCategories({ take: 100 });
// data.items → [{ slug: "kain-katun", name: "Kain Katun" }, ...]

// Kirim slug ke create/update RM:
// raw_mat_category: selectedCategory.slug
```

### Filter tabel Inventory RM

```ts
// Query param ke endpoint RM:
// ?category_slug=kain-katun
// Slug yang dipakai adalah slug dari item yang dipilih user di selector ini.
```

---

## 6. Edge Cases

- `search` kosong → semua kategori dikembalikan, paginated.
- `take: 100` direkomendasikan untuk load-all di dropdown (max Zod: 100).
- Jika kategori belum ada di DB → kosongkan dropdown, jangan crash.

---

## Cross-references

- [BE README](./README.md)
- [Inventory RM frontend-integration](../../inventory/rm/frontend-integration.md)
- [Master frontend-integration (module level)](../frontend-integration.md)
