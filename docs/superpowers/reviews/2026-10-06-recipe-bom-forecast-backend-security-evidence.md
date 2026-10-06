# Recipes BOM Forecast — backend security evidence

Scope: apps/api/src/modules/application/forecast/recipe (backend) and the canonical
contract in packages/shared/src/forecast/recipe. Reviewed range `c839ed67..HEAD`
on `feature/recipe-bom-forecast`.

Skills: backend-security-review; backend-controller-routes; rbac-permissions; backend-service

Findings: No blocking security issue found in the reviewed backend changes.

Remediation: The user-approved 2026-10-06 correctness fixes add native supplier currency to the commercial contract and move the RM/deletion/supplier read inside the existing RepeatableRead transaction. Authorization, commercial omission, parameterized SQL and read-only behavior remain verified.

Re-review: Reviewed the actual diff of `recipe.route.ts`, `materials.route.ts`,
`materials.controller.ts`, `materials.service.ts`, `recipe.service.ts`,
`recipe-bom.shared.ts`, `recipe-bom.utils.ts`, the shared schemas and the new
route/service tests. `bun run check:security` reported no scan findings for the
changed backend files.

Status: PASS

## Checklist results

### 1. Authorization (per route)

- `GET /api/app/forecast/recipe/materials/:rm_slug` declares
  `requirePerm("forecast:recipe:read")` directly on the route in
  `materials.route.ts`. The parent mount `recipeRoute.route("/materials", ...)`
  does not replace this; the sub-route is gated independently, so a non-system
  actor without the key receives 403 (covered by
  `materials.routes.test.ts`: no-token 401, no-perm 403, recipe-read 200).
- Existing recipe routes keep their original `requirePerm` declarations; the new
  mount is registered before the dynamic `/:fg_slug` route and does not alter
  their authorization.
- Supplier/price metadata is data-gated with `hasPerm(c, "inventory:rm:read")` in
  the controller. `hasPerm` mirrors `requirePerm`'s `is_system` bypass, so access
  decisions stay consistent. The commercial object is omitted from the payload
  (not merely hidden client-side) when the actor lacks the key; the shared
  `ResponseRecipeMaterialSchema` is a discriminated union on `commercial_access`
  and rejects a smuggled `commercial` field.

### 2. Database safety

- The only new raw SQL is the RM stock read in `materials.service.ts`. It uses a
  `Prisma.sql` tagged template with `Prisma.join`-free `${rm.id}` and
  `${monthDate(...)}` bindings; no string interpolation, dynamic identifiers, or
  `$queryRawUnsafe`. No new ORDER BY from user input (fixed `location_id,
  period_month DESC`).
- All ORM filters use validated values from the shared Zod query/param schemas.

### 3. Input validation

- The route applies `validate("param", ParamRecipeMaterialSchema)` (trimmed,
  nonempty, ≤255 `rm_slug`) and `validate("query", QueryRecipeMaterialSchema)`
  (required integer `start_month` 1–12, `start_year` 2000–2100, `horizon` 1–12
  plus the `isForecastPeriodRangeValid` refinement). Invalid/missing periods
  return 422.
- The list route keeps `validate("query", QueryFGRecipeSchema)` with the new
  optional period fields; the service resolves defaults and re-validates the
  resolved range with `assertForecastPeriodRange`.
- No controller reads `c.req.json()`; `materials.controller.ts` uses
  `getValidated`.

### 4. Sensitive data exposure

- Responses expose only public identity (`slug`, `barcode`, `name`, `unit`) plus
  computed stock/requirement figures. No raw FKs, credentials, tokens, or
  `deleted_at` are returned. Deleted RMs return 404 (`RM tidak ditemukan`).
- The shared schema gate (BSEC004) found no credential/token field.
- Read-only: no writes, no activity-log writes on the GET endpoints.

### 5. File upload / 6. Queue / worker

- N/A: this change introduces no file upload, import pipeline, queue, or worker
  path. Existing import/export routes are untouched and still regression-tested.

## Business and safety boundaries

- `forecast:recipe:read` authorizes calculations and stock summaries; supplier and
  price metadata additionally require `inventory:rm:read`. No new permission key
  was added.
- The calculation reuses the canonical Forecast read projection and its FG stock
  allocation; it does not mutate Forecast, Safety Stock, inventory, or recipe
  timestamps (covered by read-only regression tests).
- Decimal arithmetic runs to the wire boundary; overflow is rejected with a
  Bahasa Indonesia `BadRequestError` instead of serializing a non-finite number.

## Verification evidence

- Shared `bun test src/forecast/recipe/`: 40 passed, 0 failed.
- API focused suites (`src/test/forecast/recipe/`): 118 passed, 0 failed.
- API `bun run check`: 0 convention errors; 21 architecture tests passed.
- API `tsc --noEmit`: exit 0.
- `bun run check:security`: no scan findings for the changed backend files;
  evidence gate satisfied.

## Fresh approved remediation review — 2026-10-06

Reviewed current working-tree changes after `7bc7dc13`: shared material DTO, material service and service/HTTP tests. Currency uses the canonical five-value supplier enum and remains inside the permission-gated commercial object. Existing 401/403, restricted actor omission and authorized response parsing pass with the updated contract. SQL stays parameterized; transaction now includes identity, soft-delete check and preferred supplier metadata. No credentials, upload, mutation or queue behavior added. No blocking backend security finding remains. See deep-review remediation evidence for fresh checks and resource restoration.

## Superseding legacy parity correction review — 2026-10-06

Current calculation/UI correction reviewed after explicit legacy-rule approval. Canonical shared query normalizes short horizon to four and validates year overflow. ACTIVE eligibility, chronological BOM stock allocation, per-line flooring and actual-derived Safety remain read-only, batched and inside the existing RepeatableRead response boundary. RM stock uses typed Prisma aggregate for exact anchor month. Raw identifier interpolation was not added. Fixed typed internal redirects normalize URL horizon; React renders supplier/material text safely. Existing per-route permission and commercial omission gates remain enforced; no token storage, secret/env, upload or write path changes. No blocking security finding found. Fresh scoped suites and gates appear in the deep-review report; previous evidence remains historical. Booking deduction and live KTP-PEL/browser parity remain explicitly unverified/unavailable.
