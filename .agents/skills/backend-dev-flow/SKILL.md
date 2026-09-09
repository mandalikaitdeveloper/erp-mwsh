---
name: backend-dev-flow
description: "Use when starting a new backend feature or adding endpoints in ERP Flamboyan (apps/api/src/modules/application/[module]/[feature]/ — Hono + Prisma + Bun). Orchestrator for the end-to-end backend SOP: Database → Schema → Service → Controller/Routes → Testing."
---

# Backend Dev Flow (SOP Orchestrator)

Stack: Hono + Prisma 7 (PostgreSQL) + Bun. Auth: PASETO Bearer + httpOnly refresh cookie. Async: BullMQ + Redis. Tests: `bun test`.

Build order is **contract-first, then parallel**: do Layer A (Database) → Layer B (Schema, authored in `packages/shared`) in order — they decide the shape. **Once Layer B is committed, `frontend-dev-flow` can start in parallel** (it imports the same `@erp/shared` schema) while the backend continues Layer C (Service) → D/E (Controller/Routes) → F (Testing).

## Layer → Skill Map

| Step | Layer | Skill |
|------|-------|-------|
| A | Prisma model + index | `backend-database` |
| B | Zod Schema & DTO (source in `packages/shared`, BE re-exports) | `backend-schema-dto` |
| C | Service / business logic | `backend-service` |
| D | Controller (HTTP handler) | `backend-controller-routes` |
| E | Routes (Hono + validate) | `backend-controller-routes` |
| opt | Import pipeline (BullMQ) | `backend-import-pipeline` |
| opt | Export CSV | `backend-export-csv` |
| gate | Security review | `backend-security-review` |
| F | Testing | `backend-testing` |

## Directory Structure

```
apps/api/src/modules/application/[module]/[feature]/
├── [feature].schema.ts       # Zod Request/Response/Query + DTO
├── [feature].service.ts      # business logic, Prisma, raw SQL
├── [feature].controller.ts   # thin HTTP handler
├── [feature].route.ts        # Hono routes + validate(...)
└── import/                   # optional — backend-import-pipeline
    ├── import.schema.ts
    ├── import.service.ts
    ├── import.controller.ts
    ├── import.route.ts
    ├── queue/{[feature]-import.queue.ts, [feature]-import.worker.ts}
    └── bulk/bulk.upsert.ts

apps/api/prisma/schema.prisma
apps/api/src/test/[feature]/       # tests — separate from module
```

> Auth/infra modules (auth, health) live at `apps/api/src/modules/[name]/` — outside `application/`.

## Cross-Cutting Rules (all steps)

- **No `z.coerce.*` in any schema** — strict types at the JSON-body contract; explicit `z.string().transform(...).pipe(<strict>)` only at URL query/param string boundaries and for wire dates → `backend-schema-dto` "Strict Schemas — NO `z.coerce()`"
- **No `any`/lazy `unknown`** → `backend-type-safety`
- **Index every new `where`/`orderBy` column** → `backend-database`
- **Audit log** — every mutating handler (POST/PATCH/PUT/DELETE) must call `await logActivity(c, activity, description)` after service success; GET is never logged → `backend-controller-routes §D`
- **Integration tokens** — routes under `/api/app/*` require `requireActive`; use `TEST_SUPERADMIN_ID` / `TEST_STAFF_ID` from `src/test/setup.ts`

## Pre-Commit Checklist

- [ ] Model + relations + enum correct; new `where`/`orderBy` columns have `@@index` + migration
- [ ] Request/Response/Query schemas exported as DTOs
- [ ] No `z.coerce.*` — strict request types; explicit `.transform().pipe()` only at query/param string boundaries and wire dates
- [ ] Business rules + `ApiError`; single `$transaction`; no N+1 / race / floating promise
- [ ] Raw SQL: parameterized, explicit row types, identifier whitelist, inside transaction
- [ ] Controller thin; explicit status (201 create / 202 async / 200 read)
- [ ] Routes: `validate("json", RequestSchema)` on every mutating route
- [ ] `logActivity` on every POST/PATCH/PUT/DELETE handler
- [ ] Import pipeline: BullMQ, Redis lock released in `finally`, worker registered in `worker.ts`
- [ ] Export: CSV default, headers match import schema, `text/csv`
- [ ] `bun run typecheck` green; no `any`/lazy `unknown`
- [ ] `requirePerm` explicit on every route; raw SQL via `Prisma.sql`
- [ ] Unit service tests + integration route tests; `bun test` green
- [ ] Self code-review (`backend-code-review`)
