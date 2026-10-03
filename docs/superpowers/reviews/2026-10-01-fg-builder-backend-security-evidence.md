# Security evidence — FG Builder backend

Skills: backend-security-review
Scope: apps/api/src/modules/application/inventory/fg/builder/, apps/api/src/modules/application/inventory/fg/fg.route.ts, apps/api/src/modules/application/inventory/shared/, apps/api/src/modules/application/inventory/rm/rm.service.ts, apps/api/prisma/

Task/layer: FG Builder — backend security review gate (plan Task 10)
Base: `main`
Contract commit: `760c2d42`
Mode: FULL EXECUTION (inline)

## Reviewed scope

- `apps/api/src/modules/application/inventory/fg/builder/builder.route.ts`
- `apps/api/src/modules/application/inventory/fg/builder/builder.controller.ts`
- `apps/api/src/modules/application/inventory/fg/builder/builder.service.ts`
- `apps/api/src/modules/application/inventory/fg/builder/builder.schema.ts`
- `apps/api/src/modules/application/inventory/fg/fg.route.ts`
- `apps/api/src/modules/application/inventory/shared/rm-write.shared.ts`
- `apps/api/src/modules/application/inventory/shared/supplier-resolve.shared.ts`
- `apps/api/src/modules/application/inventory/rm/rm.service.ts` (refactor onto shared helpers)
- `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261001000000_add_fg_paired_rm_relation/`

## Checklist results

| # | Check | Result |
|---|---|---|
| 1 | Authorization — explicit `requirePerm` on the route | PASS — `POST /builder` requires `inventory:fg:write`; no sub-routes added. Conditional permissions enforced in the controller via `hasPerm` after validation. |
| 1b | Conditional authorization cannot be bypassed by payload shape | PASS — `inventory:rm:write` when pairing or any `NEW` item; `inventory:rm:read` for `EXISTING`; `forecast:recipe:write` when pairing or any recipe item; `supplier:read`/`supplier:create` per supplier entry form. Covered by 6 route tests. |
| 2 | Raw SQL safety | PASS — the only raw SQL uses `Prisma.sql` tagged templates and `Prisma.join`; `$queryRaw` in `builder.service.ts` binds `existingSlugs` via `Prisma.join`, in `rm-write.shared.ts` binds ids as parameters. No string interpolation. |
| 2b | Dynamic ORDER BY | PASS — none introduced. |
| 3 | Input validation | PASS — route validates with the canonical shared `RequestFGBuilderSchema`; handler reads via `getValidated`, never `c.req.json()`. |
| 4 | Sensitive data exposure | **FINDING — fixed** (see below). |
| 5 | File upload / import | N/A — no upload or file parsing in this feature. |
| 6 | Queue / worker | PASS — enqueue payloads are constructed server-side from created entity ids (`fgId`, `rawMaterialId`), never from raw user input; no new worker created. |

Findings: F1 — FG forecast parameters exposed to callers without `inventory:fg-forecast:read` (one finding, remediated below). No other findings.

### F1 — FG forecast parameters exposed to callers without `inventory:fg-forecast:read`

`fg.controller.createHandler` suppresses `forecast_param` on the FG response
unless the caller holds `inventory:fg-forecast:read` (`stripForecast`). The new
builder handler returned the service payload verbatim, so a caller holding only
`inventory:fg:write` would have received planning parameters that the FG module
otherwise gates.

Impact: information disclosure of planning parameters to a lower-privileged
role. No write capability was exposed.

Remediation: `builder.controller.createHandler` now mirrors the existing FG behaviour. Detail follows.

`builder.controller.createHandler` now mirrors the existing FG behaviour — the
response is passed through unstripped only when
`hasPerm(c, "inventory:fg-forecast:read")` is true; otherwise
`fg.forecast_param` is set to `null`.

Two route tests added:
- `hides forecast parameters from callers without inventory:fg-forecast:read`
- `returns forecast parameters to callers holding inventory:fg-forecast:read`

### Re-review

Re-review: completed after remediation — builder suite is 37 pass / 0 fail;
focused supplier + builder suite is green; API typecheck and architecture
checks exit 0; full API regression is 2379 pass / 0 fail.

## Other property checks

- Composite write is a single `$transaction`; rollback leaves zero rows (proven by 6 rollback tests).
- Pair uniqueness is enforced by a database unique index, not application logic alone.
- `FOR SHARE` lock ordering mirrors `recipe.service.ts`; no new deadlock ordering introduced.
- Sheet-sync enqueues and the activity log run strictly after commit.
- `builder.service.ts` does not import `rm.service.ts`, `recipe.service.ts`, or `supplier.service.ts` (arch test `S1` passes).
- Supplier code generation is centralized in `apps/api/src/lib/supplier-code.ts`; supplier, fragrance, and inventory consumers no longer duplicate or cross-import the generator.
- FG builder now preserves null/omitted FG categories instead of creating literal `null`/`undefined` category records.
- Route tests assert one activity log on success and no activity log on authorization denial; the pair relation unique invariant is covered directly at the database boundary.

## Remaining risk

- Frontend security evidence is owned by the separate frontend track; this file
  covers the backend scope only.

Status: PASS
