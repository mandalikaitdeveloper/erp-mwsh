# Unit (Master)

**Base Path:** `/api/app/master/unit`
**Source:** `src/modules/application/master/unit/`
**Tests:** `src/test/master/unit/`
**Prisma Model:** `Unit`

Master Unit adalah canonical CRUD surface untuk satuan bersama (kg, pcs, meter,
dan seterusnya) yang dipakai Inventory FG dan RM. FG/RM tetap dapat auto-create
atau reuse Unit melalui `getOrCreateUnit`.

## Endpoint dan permission

| Method | Path | Input | Status |
| --- | --- | --- | --- |
| GET | `/` | `search?`, `sortBy?`, `sortOrder?`, `page?`, `take?` | 200 |
| POST | `/` | `{ name }` | 201 |
| GET | `/:id` | numeric `id` | 200 |
| PUT | `/:id` | `{ name? }` | 200 |
| DELETE | `/:id` | numeric `id` | 200 |

Every route has explicit `requirePerm`: `master:unit:read`,
`master:unit:create`, `master:unit:update`, or `master:unit:delete`.
Mutations write activity logs. Delete returns 409 when Finish Good or Raw
Material still references the Unit.

## Contract

The single source of truth is `@erp/shared/master/unit/unit.schema`:

```ts
RequestUnitSchema = z.object({
  name: z.string().trim().min(1).max(100),
});
```

The backend generates a normalized unique slug (`name`, `name-2`, ...). Query
sorting is restricted to `name`, `slug`, and `id`, with `asc`/`desc` order.
Responses contain `{ id, slug, name }`.

## Database

`Unit.slug` remains unique. `Unit.name` has B-tree and PostgreSQL trigram
indexes for supported list sorting/search. Migration:
`20260914100000_add_unit_name_indexes`.

## Compatibility

`getOrCreateUnit(tx, name)` remains the compatibility path for FG/RM creation:
it normalizes the name and upserts by slug inside the existing transaction.

## Testing

```bash
cd apps/api
NODE_ENV=test bun test src/test/master/unit/unit.service.test.ts
NODE_ENV=test bun test src/test/master/unit/unit.routes.test.ts
```
