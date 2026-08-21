# Frontend Integration: Unit (Master)

**Status:** `✅ Ready` — slug tersedia di response sejak bugfix/master-category-missing-slug
**Diff vs BE:** empty — field `slug` + `name` identik

> **Dipakai oleh 2 consumer:** Inventory RM (`?unit_slug=` filter) dan Inventory FG (unit produk). Satu hook, dua tempat.

---

## 1. Schema Mirror

```ts
// features/master/master.unit.schema.ts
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
export type ResponseUnitDTO = z.infer<typeof ResponseUnitSchema>;

export const PaginatedUnitSchema = z.object({
    items: z.array(ResponseUnitSchema),
    total: z.number(),
    page: z.number(),
    take: z.number(),
});
export type PaginatedUnitDTO = z.infer<typeof PaginatedUnitSchema>;
```

---

## 2. Endpoints

| Method | Path                   | Query                       | Res. Code | Response DTO       |
| ------ | ---------------------- | --------------------------- | --------- | ------------------ |
| GET    | `/api/app/master/unit` | `search?`, `page?`, `take?` | 200       | `PaginatedUnitDTO` |

---

## 3. Service

```ts
// features/master/master.unit.service.ts
import { apiFetch } from "@/lib/api";
import type { QueryUnitDTO, PaginatedUnitDTO } from "./master.unit.schema";

export const listUnits = async (
    params: QueryUnitDTO,
): Promise<PaginatedUnitDTO> => {
    const { data } = await apiFetch<{ data: PaginatedUnitDTO }>(
        "/api/app/master/unit",
        { params },
    );
    return data.data;
};
```

---

## 4. Hooks

```ts
// features/master/master.unit.queries.ts
import { useQuery } from "@tanstack/react-query";
import { listUnits } from "./master.unit.service";
import type { QueryUnitDTO } from "./master.unit.schema";

// READ — selector / dropdown (shared antara FG dan RM)
export const useUnits = (params: QueryUnitDTO = {}) => {
    return useQuery({
        queryKey: ["master.unit", params],
        queryFn: () => listUnits(params),
        staleTime: 1000 * 60 * 5,
    });
};

// WRITE, ACTION, TABLE STATE, QUERY WRAPPER = N/A (read-only selector)
```

---

## 5. Pola Pemakaian

### Dropdown selector (Inventory RM form)

```ts
const { data } = useUnits({ take: 100 });
// Kirim slug ke create/update RM:
// unit: selectedUnit.slug
```

### Filter tabel Inventory RM

```ts
// ?unit_slug=kg
// slug dari item yang dipilih user di selector ini.
```

### Dropdown selector (Inventory FG form)

```ts
// Sama — reuse hook yang sama
const { data } = useUnits({ take: 100 });
// Kirim slug ke create/update FG.
```

---

## 6. Edge Cases

- `take: 100` direkomendasikan untuk dropdown.
- Hook ini di-share antara FG dan RM — **jangan buat 2 hook terpisah**.
- Jika unit belum ada → items `[]`, jangan crash.

---

## Cross-references

- [BE README](./README.md)
- [Inventory RM frontend-integration](../../inventory/rm/frontend-integration.md)
- [Inventory FG frontend-integration](../../inventory/fg/frontend-integration.md)
- [Master frontend-integration (module level)](../frontend-integration.md)
