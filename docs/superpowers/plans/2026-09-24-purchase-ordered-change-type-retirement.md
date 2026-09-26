# Purchase ORDERED Change Type Retirement Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prevent future `ORDERED` change rows without rewriting immutable historical audit data or changing the still-valid `PurchaseOrderStatus.ORDERED` lifecycle state.

**Architecture:** Narrow `transitionDraftPurchaseOrder` to its only live target, `PENDING_APPROVAL`, collapse the dead conditional arms, and document why the Prisma/shared enum value remains. This plan is sequenced after the timeline hardening plan if historical ORDERED rows exist.

**Tech Stack:** Bun, Prisma, shared Zod enum, Bun test.

**Spec:** `docs/superpowers/specs/2026-09-24-purchase-ordered-change-type-retirement-design.md`

## Execution Context
- Execution mode: `FULL EXECUTION`
- Executor: `Codex`
- Branch/base: `feature/purchase-v15-phase2` ← `main`

## Global Constraints
- `PurchaseOrderChangeType.ORDERED` remains in Prisma and `packages/shared/src/enums.ts`; do not attempt destructive enum removal/migration.
- Do not modify `PurchaseOrderStatus.ORDERED`, the timeline mapper, routes, or response contract.
- Before code changes, inspect production-like non-production data for `ORDERED` rows; a post-2026-09-22 row stops execution.

## SOP Compliance — Backend

| Rule (ID) | Applies? | Plan enforcement |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | Yes | Shared enum remains source of truth and is pinned by test. |
| Schema 4-pair + Iron Law (R005) | N/A | No wire schema family changes. |
| Mutation handler logActivity (R002) | N/A | No handler change. |
| ≥2 mutations → `$transaction` (R003) | Yes | Existing transition transaction remains unchanged. |
| Single mutation try/catch (R007) | N/A | No new mutation. |
| ApiResponse not `c.json` (R004) | N/A | No controller change. |
| Route default export (R006) | N/A | No route change. |
| DB-isolation — only service touches prisma (D1) | Yes | Code edit is in PO service; Prisma schema is comment-only. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | No dependency change. |
| Index design (backend-database) | N/A | No data/index/query alteration. |
| Raw SQL safety (backend-service §B) | N/A | No application SQL. |
| HTTP status codes (backend-controller-routes) | N/A | Endpoint behavior unchanged. |
| Type safety — no `any`, `Record<string, any>`, bare `Function` (R001) | Yes | Union narrowing is compiler-enforced. |
| No `z.coerce.*` (R009/F007) | N/A | No request schema change. |
| Testing — unit + integration (backend-testing) | Yes | Shared enum and existing submission regressions are run. |
| Import pipeline (backend-import-pipeline) | N/A | No import. |
| Export CSV (backend-export-csv) | N/A | No export. |

## Frontend SOP Compliance

N/A — no frontend file changes and the enum remains parity-compatible.

### Task 1: Record hard data prerequisite and RED preservation test

**REQUIRED SKILL:** `backend-database`, `backend-testing`

**Files:** Read `apps/api/prisma/schema.prisma`; modify `packages/shared/src/purchase/po/po.schema.test.ts`.

**Verification:** historical ORDERED count/max timestamp recorded; `bun test packages/shared/src/purchase/po/po.schema.test.ts` proves the retained enum value parses.

- [ ] Run/read-only-record the ORDERED data check; stop if a new writer is detected.
- [ ] Add a focused test that `PurchaseOrderChangeTypeEnumSchema.safeParse("ORDERED").success` is true; run it green before service editing.

### Task 2: Remove the dead writer arm without changing historical representation

**REQUIRED SKILL:** `backend-service`, `backend-database`, `backend-type-safety`, `backend-testing`

**Files:** Modify `apps/api/src/modules/application/purchase/po/po.service.ts`, `apps/api/prisma/schema.prisma`, `apps/api/docs/DATABASE.md`, `docs/superpowers/specs/2026-09-24-purchase-timeline-unknown-change-type-design.md`.

**Verification:** `bun run typecheck`; `cd apps/api && bun test src/test/purchase/po`; `bun run check:parity`; Prisma diff is empty.

- [ ] Narrow the private transition target from `"ORDERED" | "PENDING_APPROVAL"` to `"PENDING_APPROVAL"` and collapse six target-status ternaries to their PENDING_APPROVAL values.
- [ ] Add a Prisma enum comment and database-documentation correction explaining that the audit enum value is retained permanently for historical truth.
- [ ] Apply both §7 corrections to the A3-1 spec: replace the false latent/no-production-row claim with the route-history evidence and replace the obsolete test-helper objection with the A3-2 retirement pointer.
- [ ] Confirm `rg 'type: "ORDERED"' apps/api/src` has no production writer; preserve test fixtures that represent history.

### Task 3: Review and sequence with timeline repair

**REQUIRED SKILL:** `backend-code-review`, `backend-security-review`, `verification-before-completion`

**Files:** Review changes above and the companion timeline plan.

**Verification:** `bun run typecheck && bun run check:parity && bun run check:security && git diff --check` → exit 0.

- [ ] Confirm neither `PurchaseOrderStatus.ORDERED` nor shared enum membership was removed.
- [ ] If data contains historical rows, ensure the timeline skip plan is merged/tested first; otherwise record why order is safe.
- [ ] Record review evidence and fresh commands.

## Self-Review

The plan prevents new writes, preserves historical audit semantics, uses compile-time prevention, and deliberately excludes destructive enum/schema work.

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-09-24-purchase-ordered-change-type-retirement.md`. Execution mode is `FULL EXECUTION`; executor is `Codex`.
