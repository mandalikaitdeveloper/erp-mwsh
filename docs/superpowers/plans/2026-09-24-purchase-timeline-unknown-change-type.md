# Purchase Timeline Unknown Change Type Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep a PO readable and mutable when its immutable change history contains an unrepresentable change type, while retaining failures for malformed payloads of known types.

**Architecture:** Rewrite only `mapPurchaseOrderTimeline` into an exhaustive `switch`: every known mapped type returns an entry; `ORDERED` explicitly logs and returns `null`; the array filters nulls. No data, enum, wire-union, route, or UI contract changes occur.

**Tech Stack:** Bun, Prisma/Zod, Hono service layer, Bun test.

**Spec:** `docs/superpowers/specs/2026-09-24-purchase-timeline-unknown-change-type-design.md`

## Execution Context
- Execution mode: `FULL EXECUTION`
- Executor: `Codex`
- Branch/base: `feature/purchase-v15-phase2` ← `main`
- Database prerequisite: a read-only count/max-created-at check for historical `ORDERED` rows; no migration.

## Global Constraints
- Do not delete, alter, relabel, or migrate historical `ORDERED` audit rows.
- Unknown type means skip plus structured `logger.warn`; known type with malformed JSON must still throw.
- Keep the public timeline union unchanged; returning an `ORDERED` entry would make `ResponsePurchaseOrderSchema.parse` fail.
- Use a `never` exhaustiveness guard so a new enum value fails typecheck until its behavior is decided.

## SOP Compliance — Backend

| Rule (ID) | Applies? | Plan enforcement |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | N/A | Existing shared timeline union is intentionally unchanged. |
| Schema 4-pair + Iron Law (R005) | N/A | No endpoint contract changes. |
| Mutation handler logActivity (R002) | N/A | Read mapping only. |
| ≥2 mutations → `$transaction` (R003) | N/A | No mutation. |
| Single mutation try/catch (R007) | N/A | No Prisma mutation. |
| ApiResponse not `c.json` (R004) | N/A | No controller edit. |
| Route default export (R006) | N/A | No route edit. |
| DB-isolation — only service touches prisma (D1) | Yes | Only `po.service.ts` changes; the data check is operational read-only evidence. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | No imports or module boundaries change. |
| Index design (backend-database) | N/A | No new query path or schema change. |
| Raw SQL safety (backend-service §B) | N/A | Application code adds no raw SQL. |
| HTTP status codes (backend-controller-routes) | Yes | Unknown history no longer causes detail/mutation 422; known malformed payload behavior remains. |
| Type safety — no `any`, `Record<string, any>`, bare `Function` (R001) | Yes | Switch uses the existing discriminant and `never`, no casts. |
| No `z.coerce.*` (R009/F007) | N/A | No schema/boundary change. |
| Testing — unit + integration (backend-testing) | Yes | RED regression cases precede the mapper edit. |
| Import pipeline (backend-import-pipeline) | N/A | No import. |
| Export CSV (backend-export-csv) | N/A | No export. |

## Frontend SOP Compliance

N/A — no `apps/web/**` file changes. The backend returns the existing valid timeline shape after filtering unsupported entries.

## File Structure

| File | Change |
|---|---|
| `apps/api/src/modules/application/purchase/po/po.service.ts` | Exhaustive timeline mapper and warning. |
| `apps/api/src/test/purchase/po/po.service.test.ts` | ORDERED/unknown skip, known malformed payload and known-entry regressions. |
| `apps/api/prisma/schema.prisma` | Read only; confirm enum values. |

### Task 1: Establish historical-data and RED regression evidence

**REQUIRED SKILL:** `backend-database`, `backend-testing`, `backend-type-safety`

**Files:** Read `apps/api/prisma/schema.prisma`; modify `apps/api/src/test/purchase/po/po.service.test.ts`.

**Verification:** run the approved read-only count/max-created-at query against the intended non-production database; `cd apps/api && bun test src/test/purchase/po/po.service.test.ts` is red for the ORDERED case before Task 2.

- [ ] Query `purchase_order_changes` grouped/count-filtered for `type = 'ORDERED'`; record count and latest timestamp. A later-than-2026-09-22 row is a stop condition because it proves an unidentified writer.
- [ ] Add mapper tests: an ORDERED row maps to no entry without throwing; an unsafe runtime unknown discriminant maps to no entry and emits a warning; malformed known JSON still throws; every existing known variant still maps.
- [ ] Run the focused suite and retain the failure showing the current remainder-cancel fallback throws.

### Task 2: Make mapping exhaustive and resilient only to unknown types

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Files:** Modify `apps/api/src/modules/application/purchase/po/po.service.ts`.

**Verification:** `cd apps/api && bun test src/test/purchase/po/po.service.test.ts && bun run typecheck` → green.

- [ ] Replace sequential branches/fallback with `switch (row.type)`.
- [ ] Preserve all seven current mapping/parsing branches; make `REMAINDER_CANCELLED` explicit.
- [ ] Add explicit `ORDERED` skip and default warning/null branch guarded with `const exhaustive: never = row.type; void exhaustive;`.
- [ ] Filter null mapper results with a type predicate so return type remains `ResponsePurchaseOrderDTO["timeline"]`; run focused tests and typecheck.

### Task 3: Verify PO detail recovery and review

**REQUIRED SKILL:** `backend-testing`, `backend-security-review`, `backend-code-review`, `verification-before-completion`

**Files:** Review `apps/api/src/modules/application/purchase/po/po.service.ts` and its service/route tests.

**Verification:** `cd apps/api && bun test src/test/purchase/po && bun run typecheck`; root `bun run check:arch && bun run check:security && git diff --check` → exit 0.

- [ ] Seed a historical ORDERED row through the database fixture, call the PO detail route, and record the same PO's pre-fix 422 and post-fix 200 response; if the pre-fix response was not captured before the implementation, reproduce it in a temporary test against the old mapper and retain that output as the before evidence.
- [ ] Review that warnings expose no request secrets and malformed known audit data still fails rather than being silently hidden.
- [ ] Record the §4.3 query result for each required environment, affected PO slugs, before/after detail response when rows exist, RED/GREEN output, security evidence, and review results before any completion claim.

## Self-Review

Tasks cover the spec's mapper, data prerequisite, unknown/known distinction, exhaustiveness, and regression evidence. There is no enum retirement (owned by the separate plan), migration, UI change, or audit rewriting.

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-09-24-purchase-timeline-unknown-change-type.md`. Execution mode is `FULL EXECUTION`; executor is `Codex`.
