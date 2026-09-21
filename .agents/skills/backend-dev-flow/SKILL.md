---
name: backend-dev-flow
description: "Use when starting a new backend feature or adding endpoints in ERP (apps/api/src/modules/application/[module]/[feature]/ — Hono + Prisma + Bun). Orchestrator for the end-to-end backend SOP: Database → Schema → Service → Controller/Routes → Testing."
---

# Backend Dev Flow (SOP Orchestrator)

Stack: Hono + Prisma 7 (PostgreSQL) + Bun. Auth: PASETO Bearer + httpOnly refresh cookie. Async: BullMQ + Redis. Tests: `bun test`.

Build order is **contract-first, then parallel**: do Layer A (Database) → Layer B (Schema, authored in `packages/shared`) in order — they decide the shape. **Once Layer B is committed, `frontend-dev-flow` can start in parallel** (it imports the same `@erp/shared` schema) while the backend continues Layer C (Service) → D/E (Controller/Routes) → F (Testing).

## Preflight And Fork

- Load `feature-context-load` before substantial module work.
- Load `module-documentation` before a new or changed BE↔FE contract.
- Verify the database prerequisite before the shared-contract handoff. If the
  existing model is sufficient, record the inspected no-change decision; do not
  invent a migration.
- The tested shared contract commit is the consumer fork gate. After it,
  frontend and backend consumers may proceed in parallel; FE does not wait for
  backend service, controller, route, or a running API.

## Execution Mode

Before Layer A, record an explicit user choice: "Execution mode? 1 = Full execution, 2 = Step-by-step." A bare `1` selects **Full execution**; a bare `2` selects **Step-by-step**. A missing or `PENDING` mode stops execution until the user chooses; do not infer it from the CLI, executor, prior session, or silence.

- **Full execution** — before starting each row of the table below, state one line: `Invoking <skill> for <Layer>.` (for the two gate rows, `<Layer>` is the Layer-column text exactly as written, e.g. `Invoking backend-security-review for Security review.` — no extra prefix). Then proceed immediately — do not wait for a reply. At the two **fixed gate** rows: run the review, present its findings, then stop and wait for the user's explicit go-ahead before starting the next layer or applying any fix the review surfaced.
- **Step-by-step** — the same announce line before EVERY row of the table, gates included, with no exception: stop and wait for the user's explicit go-ahead before writing any file for that row — for every row, not just the two fixed-gate rows. Full execution's "proceed immediately" does not apply to any row in this mode. At the two fixed-gate rows this means TWO separate pauses in this mode: one right after the announce line (before running the review), and the fixed-gate pause again after the review presents its findings (before moving to the next row) — both apply, they are not the same pause.

The **Checkpoint** column below marks every layer `announce` (behavior above) or **fixed gate — always pause** (stops in both modes, no exception, with the timing described above).

## Layer → Skill Map

| Step | Layer | Required skill(s) | Checkpoint |
|------|-------|-------------------|------------|
| A | Prisma model + index | `backend-database`, `backend-type-safety` | announce |
| B | Shared Zod schema & DTO | `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `backend-testing` RED/GREEN | announce |
| C | Service / business logic | `backend-service`, `backend-type-safety`, `backend-testing` RED/GREEN | announce |
| D/E | Controller and routes | `backend-controller-routes`, `backend-type-safety`, `backend-testing` RED/GREEN | announce |
| opt | Import pipeline (BullMQ) | `backend-import-pipeline`, `backend-service`, `backend-testing` | announce |
| opt | Export CSV | `backend-export-csv`, `backend-controller-routes`, `backend-testing` | announce |
| opt | Google Sheets mirror | `backend-sheet-sync`, `backend-service`, `backend-testing` | announce |
| opt | Permission or route gate | `rbac-permissions`, `backend-controller-routes`, `backend-testing` | announce |
| gate | Security review | `backend-security-review` | **fixed gate — always pause** |
| F | Testing | `backend-testing` | announce |
| review | Backend quality review | `backend-code-review` | **fixed gate — always pause** |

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
- **TDD scope** — shared contracts, services, and routes require RED → GREEN → REFACTOR under `docs/conventions/testing-policy.md`; presentation-only UI is verified visually by the frontend flow.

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
- [ ] Self code-review (`backend-code-review`) — fixed gate, see Layer → Skill Map
