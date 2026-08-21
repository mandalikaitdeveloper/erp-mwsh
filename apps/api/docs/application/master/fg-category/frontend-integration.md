# Frontend Integration: FG Category (Master)

**Status:** `✅ Ready` — slug tersedia di response sejak bugfix/master-category-missing-slug
**Diff vs BE:** empty — field `slug` + `name` identik

---

## 1. Schema Mirror

```ts
// features/master/master.fg-category.schema.ts
import { z } from "zod";

export const QueryFGCategorySchema = z.object({
    search: z.string().trim().optional(),
    page: z.number().int().min(1).default(1).optional(),
    take: z.number().int().min(1).max(100).default(20).optional(),
});
export type QueryFGCategoryDTO = z.input<typeof QueryFGCategorySchema>;

export const ResponseFGCategorySchema = z.object({
    slug: z.string(),
    name: z.string(),
});
export type ResponseFGCategoryDTO = z.infer<typeof ResponseFGCategorySchema>;

export const PaginatedFGCategorySchema = z.object({
    items: z.array(ResponseFGCategorySchema),
    total: z.number(),
    page: z.number(),
    take: z.number(),
});
export type PaginatedFGCategoryDTO = z.infer<typeof PaginatedFGCategorySchema>;
```

---

## 2. Endpoints

| Method | Path                          | Query                       | Res. Code | Response DTO             |
| ------ | ----------------------------- | --------------------------- | --------- | ------------------------ |
| GET    | `/api/app/master/fg-category` | `search?`, `page?`, `take?` | 200       | `PaginatedFGCategoryDTO` |

---

## 3. Service

```ts
// features/master/master.fg-category.service.ts
import { apiFetch } from "@/lib/api";
import type {
    QueryFGCategoryDTO,
    PaginatedFGCategoryDTO,
} from "./master.fg-category.schema";

export const listFGCategories = async (
    params: QueryFGCategoryDTO,
): Promise<PaginatedFGCategoryDTO> => {
    const { data } = await apiFetch<{ data: PaginatedFGCategoryDTO }>(
        "/api/app/master/fg-category",
        { params },
    );
    return data.data;
};
```

---

## 4. Hooks

```ts
// features/master/master.fg-category.queries.ts
import { useQuery } from "@tanstack/react-query";
import { listFGCategories } from "./master.fg-category.service";
import type { QueryFGCategoryDTO } from "./master.fg-category.schema";

// READ — selector / dropdown
export const useFGCategories = (params: QueryFGCategoryDTO = {}) => {
    return useQuery({
        queryKey: ["master.fg-category", params],
        queryFn: () => listFGCategories(params),
        staleTime: 1000 * 60 * 5,
    });
};

// WRITE, ACTION, TABLE STATE, QUERY WRAPPER = N/A (read-only selector)
```

---

## 5. Pola Pemakaian

### Dropdown selector (Inventory FG form)

```ts
const { data } = useFGCategories({ take: 100 });
// data.items → [{ slug: "kaos", name: "Kaos" }, ...]

// Kirim slug ke create/update FG:
// category: selectedCategory.slug
```

### Filter tabel Inventory FG

```ts
// Query param ke endpoint FG:
// ?category_slug=kaos
```

---

## 6. Edge Cases

- `take: 100` direkomendasikan untuk dropdown (max schema: 100).
- Jika tidak ada kategori → items `[]`, jangan crash.

---

## Cross-references

- [BE README](./README.md)
- [Inventory FG frontend-integration](../../inventory/fg/frontend-integration.md)
- [Master frontend-integration (module level)](../frontend-integration.md)
