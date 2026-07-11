# SOP Design Rules — Design-Time Checklist

Load this when brainstorming, or writing a spec/plan, for backend work under
`apps/api/src/modules/**`. Every backend spec MUST include the **SOP Compliance**
section (template at the bottom) addressing each applicable rule. The gate ID in
each rule links to its commit-time enforcer in
[architecture-tests.md](./architecture-tests.md) /
[check-conventions.md](./check-conventions.md) — design rule and commit gate are
the same rule. Rules without a gate ID are objective SOPs checked at design +
manual review (not yet machine-gated); the spec must still address them.

## Database (backend-database)
- New columns used in `where` / `orderBy` / join MUST have `@@index` / `@unique`
  + a migration. The spec names the columns and the index.

## Schema (backend-schema-dto)
- Export exactly the base pairs: `Request<F>Schema`+`DTO`, `Response<F>Schema`+`DTO`,
  `Query<F>Schema`+`DTO`, `Param<F>Schema`+`DTO`. **(R005)**
- **Iron Law:** NO derived `RequestCreate*` / `RequestUpdate*` exports — consumers
  apply `.partial()`/`.pick()`/`.omit()`. **(R005)**
- `z.input` for Request/Query/Param DTOs; `z.infer` for Response. List =
  `Array<Response<F>DTO>` at the consumer, not a separate schema.

## Service (backend-service)
- Functional exports (`export const create = async ...`), NOT a static class.
- ONLY layer that imports `config/prisma`. **(D1)**
- ≥2 DB mutations in one function → wrap in `prisma.$transaction`. **(R003)**
- Single `update`/`delete`/`upsert` → try/catch mapping P2025/P2002 via
  `src/lib/prisma-errors.ts`. **(R007)**
- No N+1 (use `include`/batch `IN`, never loop-`await`); no TOCTOU (catch P2002
  or atomic `{ increment }` + `where` guard); cross-table writes in one
  `$transaction`; no floating promises.

## Raw SQL (backend-service §B)
- Parametrized tagged templates; never `$queryRawUnsafe` with interpolation.
- Explicit row types (no `any[]`); identifier whitelist via `z.enum` before
  interpolation; array params via `Prisma.join` / `unnest`; multi-statement
  inside `$transaction`.

## Controller (backend-controller-routes)
- Thin — no business logic.
- Every POST/PUT/PATCH/DELETE handler calls `logActivity` / `logActivityFor`. **(R002)**
- Return `ApiResponse.sendSuccess(c, data, status)`, never raw `c.json`. **(R004)**
- Explicit status codes: 200 read / 201 create / 202 async; 4xx matrix
  (P2002 dup → 400 project standard; lock conflict / FK RESTRICT → 409); never
  throw 500 manually.

## Routes (backend-controller-routes)
- `export default` the Hono instance. **(R006)**
- `validate("json"|"query"|"param", <F>Schema)` middleware before each handler.

## Structure (backend-dev-flow)
- Files: `modules/application/<feature>/<feature>.{schema,service,controller,route}.ts`;
  approved suffixes only; no repository layer. **(N1/N2)**
- Layer import direction: route → controller → service → schema; lower layers
  never import upper. **(L1, L2, L3)**
- `src/lib/**` business-agnostic — never imports `src/modules/**`. **(B1)**
- No cross-feature service import (share via `lib`). **(S1)**
- No import cycles in `src/modules/**` or `src/lib/**`. **(C1, C2)**

## Import pipeline (backend-import-pipeline) — if applicable
- BullMQ + Redis lock `SET NX`, release in `finally`; chunked `$transaction`
  with explicit timeout; worker registered in `src/worker.ts`.

## Export CSV (backend-export-csv) — if applicable
- Default CSV (not XLSX); header identical to the import schema (round-trip);
  `text/csv` + UTF-8 BOM + CRLF; `EXPORT_MAX_ROWS` cap.

## Type safety (backend-type-safety)
- No explicit/implicit `any`; no lazy `unknown`; `tx: Prisma.TransactionClient`;
  typed `$queryRaw` rows; narrow errors via `instanceof`.

## Testing (backend-testing)
- Unit service (business rule + race) + integration routes (`app.request`,
  assert `res.status`); global mocks in `src/test/setup.ts`;
  `TEST_SUPERADMIN_ID` / `TEST_STAFF_ID` for `requireActive` endpoints.

---

## SOP Compliance (paste into every backend spec; carry gate rules into the plan's Global Constraints)

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema 4-pair + Iron Law (R005) | | |
| Mutation handler logActivity (R002) | | |
| ≥2 mutations → $transaction (R003) | | |
| Single mutation try/catch (R007) | | |
| ApiResponse not c.json (R004) | | |
| Route default export (R006) | | |
| DB-isolation — only service touches prisma (D1) | | |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | | |
| Index design (backend-database) | | |
| Raw SQL safety (backend-service §B) | | |
| HTTP status codes (backend-controller-routes) | | |
| Type safety — no any (backend-type-safety) | | |
| Testing — unit + integration (backend-testing) | | |
| Import pipeline (backend-import-pipeline) | | |
| Export CSV (backend-export-csv) | | |

Fill **every** row: `yes` + how, or `N/A` + reason. A blank row blocks finalizing the spec/plan.
