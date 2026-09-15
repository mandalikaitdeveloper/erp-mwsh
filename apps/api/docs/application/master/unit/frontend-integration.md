# Frontend Integration: Unit (Master)

**Status:** `Ready` — shared contract and CRUD endpoint are aligned.

Unit dipakai bersama oleh Inventory RM dan Inventory FG. Selector tetap dapat
memakai list endpoint; halaman master memakai CRUD endpoint yang sama.

## Contract

Import langsung dari `@erp/shared/master/unit/unit.schema`; tidak ada wire-schema
mirror lokal.

```ts
RequestUnitSchema = z.object({
  name: z.string().trim().min(1).max(100),
});
```

Response: `{ id: number, slug: string, name: string }`. Slug dibuat backend dan
tidak diminta dari form.

## Endpoints

| Method | Path | Query/body | Status |
| --- | --- | --- | --- |
| GET | `/api/app/master/unit` | `search`, `sortBy`, `sortOrder`, `page`, `take` | 200 |
| POST | `/api/app/master/unit` | `{ name }` | 201 |
| GET | `/api/app/master/unit/:id` | numeric id | 200 |
| PUT | `/api/app/master/unit/:id` | `{ name? }` | 200 |
| DELETE | `/api/app/master/unit/:id` | numeric id | 200 |

The page requires `master:unit:read`; create/update/delete controls require
the corresponding Unit permission. Backend permission middleware remains the
security boundary.

## Query and selector usage

```ts
const { data } = useInventoryUnitQuery({ take: 100, page: 1 });
```

`getOrCreateUnit` remains the backend compatibility path when FG/RM creates a
record from a name. The frontend master form sends only `{ name }`.

## Cross-references

- [BE README](./README.md)
- [Inventory RM frontend integration](../../inventory/rm/frontend-integration.md)
- [Inventory FG frontend integration](../../inventory/fg/frontend-integration.md)
