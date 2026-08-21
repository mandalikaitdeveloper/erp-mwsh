# Frontend Integration: Size (Master)

**Status:** `✅ Ready`
**Diff vs BE:** empty — field `size` (number) identik

> Size tidak punya `slug` — nilai integer `size` sendiri adalah identifier. FE kirim integer ini langsung ke FG create/update.

---

## 1. Schema Mirror

```ts
// features/master/master.size.schema.ts
import { z } from "zod";

export const QuerySizeSchema = z.object({
    page: z.number().int().min(1).default(1).optional(),
    take: z.number().int().min(1).max(100).default(20).optional(),
});
export type QuerySizeDTO = z.input<typeof QuerySizeSchema>;

export const ResponseSizeSchema = z.object({
    size: z.number().int(),
});
export type ResponseSizeDTO = z.infer<typeof ResponseSizeSchema>;

export const PaginatedSizeSchema = z.object({
    items: z.array(ResponseSizeSchema),
    total: z.number(),
    page: z.number(),
    take: z.number(),
});
export type PaginatedSizeDTO = z.infer<typeof PaginatedSizeSchema>;
```

---

## 2. Endpoints

| Method | Path                   | Query            | Res. Code | Response DTO       |
| ------ | ---------------------- | ---------------- | --------- | ------------------ |
| GET    | `/api/app/master/size` | `page?`, `take?` | 200       | `PaginatedSizeDTO` |

---

## 3. Service

```ts
// features/master/master.size.service.ts
import { apiFetch } from "@/lib/api";
import type { QuerySizeDTO, PaginatedSizeDTO } from "./master.size.schema";

export const listSizes = async (
    params: QuerySizeDTO = {},
): Promise<PaginatedSizeDTO> => {
    const { data } = await apiFetch<{ data: PaginatedSizeDTO }>(
        "/api/app/master/size",
        { params },
    );
    return data.data;
};
```

---

## 4. Hooks

```ts
// features/master/master.size.queries.ts
import { useQuery } from "@tanstack/react-query";
import { listSizes } from "./master.size.service";

// READ — load semua ukuran (data kecil, max take: 100)
export const useSizes = () => {
    return useQuery({
        queryKey: ["master.size"],
        queryFn: () => listSizes({ take: 100 }),
        staleTime: 1000 * 60 * 30, // 30 menit — size jarang berubah
    });
};

// WRITE, ACTION, TABLE STATE, QUERY WRAPPER = N/A (read-only selector)
```

---

## 5. Pola Pemakaian

### Dropdown selector (Inventory FG form)

```ts
const { data } = useSizes();
// data.items → [{ size: 28 }, { size: 30 }, { size: 32 }, ...]

// Kirim integer ke create/update FG:
// size: selectedSize.size
```

---

## 6. Edge Cases

- Tidak ada `search` — data size adalah numerik kecil, load-all sekaligus.
- `staleTime` bisa lebih panjang (30 menit) karena size sangat jarang berubah.

---

## Cross-references

- [BE README](./README.md)
- [Inventory FG frontend-integration](../../inventory/fg/frontend-integration.md)
- [Master frontend-integration (module level)](../frontend-integration.md)
