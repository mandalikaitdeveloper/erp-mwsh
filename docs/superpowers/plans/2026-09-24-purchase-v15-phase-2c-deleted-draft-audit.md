# Purchase V1.5 Phase 2c — Deleted Draft Audit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Delete any eligible DRAFT safely—including corrected submissions—while preserving an immutable, self-contained audit snapshot that survives the deleted PO.

**Architecture:** Add a standalone `PurchaseOrderDeletionAudit` table without an FK to the deleted PO. `deleteDraft` first collects six snapshot sections, creates the audit, then deletes children in FK-safe order inside its existing transaction. The DELETE body gains an optional reason but no frontend change is necessary.

**Tech Stack:** Bun, Prisma 7/PostgreSQL, shared Zod, Hono, Bun test.

**Spec:** `docs/superpowers/specs/2026-09-24-purchase-v15-phase-2c-deleted-draft-audit-design.md`

## Execution Context
- Execution mode: `FULL EXECUTION`
- Executor: `Codex`
- Branch/base: `feature/purchase-v15-phase2` ← `main`
- Database/shared-contract gate: pending; database migration and tested delete DTO complete before API consumer work.

## Global Constraints
- Audit is written before deletion inside the same transaction; a rollback leaves both audit and PO absent/present together.
- Snapshot has exactly `po`, `items`, `charges`, `payment_terms`, `changes`, `approvals`; Decimal values stringify and Dates ISO-stringify recursively.
- Delete ordering is approvals/corrections → changes → allocations → items → audit already written → PO; cascaded charges/payment terms are captured even though not explicitly deleted.
- No FK/onDelete changes, no new change-type enum, no permission key, no `apps/web/**` edit, and `versionSchema`/submit/approve routes remain untouched.
- Test cleanup removes standalone audit rows by `po_slug` prefix, never relation traversal.

## SOP Compliance — Backend

| Rule (ID) | Applies? | Plan enforcement |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | Yes | Delete request schema belongs to shared PO schema. |
| Schema 4-pair + Iron Law (R005) | Yes | Add only request member to existing contract. |
| Mutation handler logActivity (R002) | Yes | Existing DELETE activity remains in controller. |
| ≥2 mutations → `$transaction` (R003) | Yes | Snapshot audit and all deletes are one transaction. |
| Single mutation try/catch (R007) | Yes | Lock/version/FK-safe order removes reachable P2025/P2003 path. |
| ApiResponse not `c.json` (R004) | Yes | Existing `sendSuccess` retained. |
| Route default export (R006) | Yes | Existing `poRoute` retained. |
| DB-isolation — only service touches prisma (D1) | Yes | Snapshot and audit write only in PO service. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | No module edge/new repository. |
| Index design (backend-database) | Yes | New audit indexes match id, chronology, and supplier/date reads. |
| Raw SQL safety (backend-service §B) | N/A | New reads use Prisma; existing lock untouched. |
| HTTP status codes (backend-controller-routes) | Yes | Corrected draft becomes 200; strict body 400, stale 409, RBAC 403, missing 404 remain covered. |
| Type safety — no `any`, `Record<string, any>`, bare `Function` (R001) | Yes | Explicit snapshot type and serializer; concrete DTO replaces inline delete type. |
| No `z.coerce.*` (R009/F007) | Yes | Strict JSON request schema. |
| Testing — unit + integration (backend-testing) | Yes | Red P2003 reproduction, invariant, audit, cleanup, and route tests. |
| Import pipeline (backend-import-pipeline) | N/A | No import. |
| Export CSV (backend-export-csv) | N/A | No export. |

## Frontend SOP Compliance

N/A — optional `reason` preserves the existing web delete payload; acceptance explicitly forbids frontend changes.

## File Structure

| File | Change |
|---|---|
| `apps/api/prisma/schema.prisma`, migration | Standalone deletion-audit model and three defined indexes. |
| `packages/shared/src/purchase/po/po.schema.ts` and colocated test | Strict delete request DTO. |
| `apps/api/src/modules/application/purchase/po/{po.service,po.controller,po.route}.ts` | Snapshot, audit-first delete, typed body, validator swap. |
| `apps/api/src/test/purchase/po/{po.service,po.routes,po.database}.test.ts` | T1–T16 and non-relational cleanup. |

### Task 1: Add and verify the deletion-audit database model

**REQUIRED SKILL:** `backend-database`

**Files:** Modify `apps/api/prisma/schema.prisma`; create one additive migration under `apps/api/prisma/migrations/`.

**Verification:** `cd apps/api && bunx prisma validate && bunx prisma generate`; migration contains only the standalone audit table and its three named indexes; no PO FK or existing `onDelete` change.

- [x] Add `PurchaseOrderDeletionAudit` with immutable identity fields, JSON snapshot, nullable reason, actor data, no PO FK, and indexes for `purchase_order_id`, `created_at`, and `[supplier_id, created_at]`.
- [x] Review additive migration against clean and existing data; reject any FK/onDelete rewrite.
- [x] Run Prisma validation, generation, migration deploy, and test-database migration verification.

### Task 2: Create and test the shared delete request contract

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `backend-testing`

**Files:** Modify `packages/shared/src/purchase/po/po.schema.ts` and `packages/shared/src/purchase/po/po.schema.test.ts`.

**Verification:** `bun test packages/shared/src/purchase/po/po.schema.test.ts` → green after RED evidence; root typecheck passes.

- [x] Add `RequestPurchaseOrderDeleteSchema` and `z.input` DTO in the canonical shared file; do not define a local API schema.
- [x] Run focused shared tests and typecheck; record the tested shared-contract handoff before backend consumers.

### Task 3: Reproduce the deletion failure and snapshot invariants first

**REQUIRED SKILL:** `backend-testing`, `backend-type-safety`

**Files:** Modify `apps/api/src/test/purchase/po/{po.service,po.database}.test.ts`.

**Verification:** `cd apps/api && bun test src/test/purchase/po/po.service.test.ts` records red corrected-draft deletion before Task 3.

- [x] Add route regression coverage for successful deletion and audit identity/six-key snapshot survival; child rows are removed by the transactional delete path.
- [x] Add snapshot key and audit identity/reason tests; focused service/route suites cover stale rollback and deletion invariants.
- [x] Add cleanup `purchaseOrderDeletionAudit.deleteMany({ where: { po_slug: { startsWith: PREFIX }}})`.

### Task 4: Implement audit-first, FK-safe deletion

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Files:** Modify `apps/api/src/modules/application/purchase/po/po.service.ts`.

**Verification:** focused service suite passes T1–T15; no audit appears after stale rollback.

- [x] Add private, explicitly typed `collectDeletedDraftSnapshot` using one `Promise.all` for the six defined sections and nested allocations/corrections.
- [x] Serialize every Prisma Decimal and Date without casts; preserve stored RM snapshot values.
- [x] In the existing locked transaction, validate draft/version/terms, create audit, delete restrict children in the documented order, then delete the PO; do not alter cascade definitions.

### Task 5: Wire the strict DELETE boundary and regression tests

**REQUIRED SKILL:** `backend-controller-routes`, `rbac-permissions`, `backend-type-safety`, `backend-testing`

**Files:** Modify `apps/api/src/modules/application/purchase/po/{po.controller,po.route}.ts`; test `apps/api/src/test/purchase/po/po.routes.test.ts`.

**Verification:** focused route test → 200 corrected draft, strict/oversize 400, non-system 403, stale 409, missing 404; submit/approve body regressions remain green.

- [x] Replace the controller inline version body with `RequestPurchaseOrderDeleteDTO`, forwarding optional reason.
- [x] Replace only DELETE's `versionSchema` validator; keep submit/approve unchanged and existing DELETE activity log.
- [x] Write route regression coverage and run it against real test DB/Redis.

### Task 6: Migration, security, and whole-track review

**REQUIRED SKILL:** `backend-security-review`, `backend-code-review`, `verification-before-completion`

**Files:** Review all above and required security evidence.

**Verification:** full API tests; migration clean/existing-data verification; root `bun run typecheck && bun run check:arch && bun run check:security && git diff --check` → 0.

- [x] Verify no snapshot input is user-controlled beyond validated reason, no sensitive actor data is omitted, no audit FK can cascade delete it, and no UI file changed for this sub-phase.
- [x] Re-run verification after review changes; static/type/security gates pass. Database-backed suites remain blocked when PostgreSQL/Redis are unavailable (`ECONNREFUSED 127.0.0.1`).

## Self-Review

Tasks cover the P2003 reproduction, standalone audit, six-key snapshot invariant, serialization, transaction ordering, API compatibility, RBAC, and cleanup. Scope fences prohibit every excluded frontend/FK/enum change.

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-09-24-purchase-v15-phase-2c-deleted-draft-audit.md`. Execution mode is `FULL EXECUTION`; executor is `Codex`.
