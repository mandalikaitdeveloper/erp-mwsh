# Import Pipeline — Reference Implementations and Drift

Nine CSV imports exist (checked 2026-10-19). They share the pipeline but differ in detail.
Copy the standard below, not the nearest neighbor.

## Canonical

| Part | Copy from | Why |
|---|---|---|
| Shared contract | `packages/shared/src/forecast/recipe/import/import.schema.ts` | Zod schemas for every response (preview, enqueue, status, result), `z.uuid()` ids, state enum with 4 values, required-header list, `row_number` on issues |
| Execute, status, worker | `apps/api/src/modules/application/forecast/recipe/import/` | Token-fenced lock released in `finally`, request marker (same request → same job; other mode → 409), payload hash, state mapping, fixed `failed_reason`, resumable chunks, cache cleanup only on final failure |
| Row preview + bulk upsert | `apps/api/src/modules/application/suppliers/import/` | One row → one entity, header map, `errors` + `warnings` per row, batched DB checks, `ON CONFLICT` bulk upsert, code generation per prefix, sheet resync-all |
| FE service, queries, wizard | `apps/web/src/features/forecast/recipe/import/` | Shared schema parse in the service, `skipToken`, polling stop on terminal state and 401/403/429, generation guard, section components, full logic tests |
| FE permission + invalidation | `apps/web/src/features/inventory/issuance/fg/import/` and its route | Dedicated `inventory:fg-issuance:import` key on all four routes and the route guard; invalidation once per `import_id` |

## Inventory

| Import | BE path | Perm (preview / execute) | Max rows | Size error | Lock |
|---|---|---|---|---|---|
| Supplier | `suppliers/import/` | `supplier:read` / `supplier:create` | 10,000 | 400 | 1800 s, simple |
| Fragrance supplier | `suppliers/fragrance/import/` | `supplier:fragrance:read` / `:create` | 10,000 | 400 | 1800 s, simple |
| FG master | `inventory/fg/import/` | `inventory:fg:read` + `:write` + `inventory:fg-forecast:write` (mixed) | none (10 MB file only) | 400 | 1800 s, simple |
| RM master | `inventory/rm/import/` | `inventory:rm:read` / `:write` | 10,000 | 400 | 1800 s, simple |
| FG stock | `inventory/fg/stock/import/` | `inventory:fg-stock:read` / `:write` | 5,000 | 400 | 1800 s, simple |
| RM stock | `inventory/rm/stock/import/` | `inventory:rm-stock:read` / `:write` | 5,000 | 400 | 1800 s, simple |
| FG issuance | `inventory/issuance/fg/import/` | `inventory:fg-issuance:import` (all) | 5,000 | 413 | 1800 s, simple |
| RM issuance | `inventory/issuance/rm/import/` | `inventory:rm-issuance:import` (all) | 5,000 | 400 | 1800 s, simple |
| FG recipe | `forecast/recipe/import/` | `forecast:recipe:write` (all) | 50,000 | 413 | 60 s, token + marker |

All BE paths are under `apps/api/src/modules/application/`.

## Drift

Backend:
1. **Response types.** Supplier, FG, RM, and stock use TypeScript types for preview, status, and
   result. Recipe uses Zod schemas and parses each response. New code uses schemas.
2. **Lock.** The simple form keeps the lock 1800 s. The supplier worker `failed` handler deletes
   the lock on every failed attempt, not only the final one. Recipe uses a 60 s lock fenced by a
   token and a request marker.
3. **State values.** Supplier types allow `delayed`, `waiting-children`, `prioritized`,
   `unknown` and pass BullMQ states through. Recipe maps them to 4 values.
4. **`failedReason`.** Supplier returns `job.failedReason` raw (can leak internal text, E04).
   Recipe returns a fixed message.
5. **Permission keys.** Mixed `read`/`create` per route (supplier, stock), a dedicated
   `:import` key (issuance), one `write` key (recipe). String literals in most import routes;
   `PERMISSIONS.*` in newer routes.
6. **Size status.** `GetUploadedFile(c)` → 400; `GetUploadedFile(c, 413)` → 413 (FG issuance,
   recipe). The playbook expects 413.
7. **Preview log.** Recipe logs the preview; the others do not. Both pass R002.
8. **Result retention (J10).** No import writes its result to Postgres.
9. **Row cap.** FG master import has no `IMPORT_MAX_ROWS`; only the 10 MB file limit applies.

Frontend:
1. **Local mirrors (FD01).** `features/suppliers/import/import.schema.ts` re-exports shared
   types under new names. `features/inventory/fg/import/import.schema.ts` declares
   `ImportMode` and a header array locally.
2. **`enabled` instead of `skipToken` (FD10).** Supplier, fragrance, FG, RM, and stock query
   factories.
3. **Polling interval.** 700 ms (FG, RM stock, FG stock), 1000 ms (recipe), 1500 ms (issuance,
   set in the hook), 2000 ms (supplier, fragrance, RM). Only recipe stops on 401/403/429.
4. **No runtime parse.** Only recipe parses responses with the shared schema in the service.
5. **Route guard.** Supplier route guards with `supplier.read`; execute needs `supplier:create`.
6. **Components.** Every import except recipe uses a native `<input type="file">` (often
   hidden behind a label). Recipe uses `@/components/ui/input`. Recipe also uses a native
   `<progress>`, raw `<button>` option cards, and a `useEffect` that copies the status into
   the step state (FT05). Supplier, FG, and stock use `@/components/ui/progress`.
7. **Error surface.** Supplier and stock push errors to `errorAtom`; recipe shows them inline.

Do not fix drift inside an unrelated task. Name it in the plan as a follow-up.
