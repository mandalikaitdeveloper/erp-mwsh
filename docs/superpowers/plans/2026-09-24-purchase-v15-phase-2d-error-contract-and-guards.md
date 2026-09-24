# Purchase V1.5 Phase 2d — Error Contract and Guards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Emit one usable error envelope with a code, standardize Purchase stale-version recovery, and close payment/cancel state-guard holes without changing frontend files.

**Architecture:** First pin the app-wide Hono error contract in isolated middleware tests, then make every handler branch emit `{ success, error, message, code, details?, requestId? }`. One exported `stalePurchaseOrder(): never` helper becomes the source for all PO/receipt optimistic-lock errors. Pay and cancel share a typed allowlist of post-approval statuses.

**Tech Stack:** Bun, Hono, Prisma, Zod, real API integration tests.

**Spec:** `docs/superpowers/specs/2026-09-24-purchase-v15-phase-2d-error-contract-and-guards-design.md`

## Execution Context
- Execution mode: `FULL EXECUTION`
- Executor: `Codex`
- Branch/base: `feature/purchase-v15-phase2` ← `main`
- Database/shared-contract gate: no schema/database change; recorded no-change inspection required before service work.

## Global Constraints

- Q3 is excluded: preserve each route's current explicit 400/default-422 status; only normalize the body shape.
- Every error branch, including 400 Zod, Hono HTTPException, fallback 500, and notFound, carries `success`, `error`, `message`, `code`; validation issues live at `details`, never `errors`.
- `STALE_PURCHASE_ORDER_VERSION` and `Versi Purchase Order sudah berubah; muat ulang data` are the sole code/message across all 14 PO and 4 receipt stale sites.
- Pay/cancel allow only ORDERED, PARTIALLY_RECEIVED, RECEIVED; preserve guard order after category permission and before version check. The cancelled-pay policy is an explicit accepted assumption requiring user validation in review.
- No `apps/web/**` edit, no activity/timeline code change (A3 plans own those), no change to `errors.ts`, and no unrelated README sweep.

## SOP Compliance — Backend

| Rule (ID) | Applies? | Plan enforcement |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | N/A | No wire Zod schema changes. |
| Schema 4-pair + Iron Law (R005) | N/A | No endpoint DTO changes. |
| Mutation handler logActivity (R002) | Yes | Existing mutation handlers stay unchanged. |
| ≥2 mutations → `$transaction` (R003) | Yes | Guard changes remain inside existing service transactions. |
| Single mutation try/catch (R007) | N/A | No new single DB mutation. |
| ApiResponse not `c.json` (R004) | N/A | Existing controllers not changed. |
| Route default export (R006) | N/A | No route structure change. |
| DB-isolation — only service touches prisma (D1) | Yes | Guard/helper edits are in service; middleware does not touch Prisma. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | Receipt imports sanctioned PO stale helper; no lib→module import. |
| Index design (backend-database) | N/A | No query/schema change. |
| Raw SQL safety (backend-service §B) | N/A | Existing SQL untouched. |
| HTTP status codes (backend-controller-routes) | Yes | Tests pin body envelope while preserving 400/422/409 semantics. |
| Type safety — no `any`, `Record<string, any>`, bare `Function` (R001) | Yes | `never` helper, typed status set, no catch escape hatch. |
| No `z.coerce.*` (R009/F007) | N/A | No schema change. |
| Testing — unit + integration (backend-testing) | Yes | New middleware unit tests plus PO/receipt guards/routes. |
| Import pipeline (backend-import-pipeline) | N/A | No import. |
| Export CSV (backend-export-csv) | N/A | No export. |

## Frontend SOP Compliance

N/A — this plan intentionally changes no web source. Existing `handleApiFormError` already accepts 400/422 and begins working with `details` after backend envelope repair.

## File Structure

| File | Change |
|---|---|
| `apps/api/src/middleware/error.handler.ts`, `apps/api/src/app.ts`, `apps/api/src/lib/validator.ts` | Canonical envelope, notFound code, Indonesian validation message. |
| `apps/api/src/modules/application/purchase/po/po.service.ts`, `po/receipt/receipt.service.ts` | One stale helper and allowlist guards. |
| `apps/api/docs/ERROR_HANDLING.md` | Correct factual error contract documentation. |
| `apps/api/src/test/middleware/error.handler.test.ts` | New eight-branch envelope contract. |
| `apps/api/src/test/{inventory/issuance/fg/issuance.routes,purchase/po/po.{service,routes},purchase/receipt/receipt.routes}.test.ts` | Legacy envelope assertion and stale/guard regressions. |

### Task 1: Write app-wide error-envelope RED tests

**REQUIRED SKILL:** `backend-testing`, `backend-type-safety`

**Files:** Create `apps/api/src/test/middleware/error.handler.test.ts`; modify the one FG issuance route assertion that locks `{ errors }`.

**Verification:** `cd apps/api && bun test src/test/middleware/error.handler.test.ts` → red before Task 2.

- [ ] Build a minimal Hono app mounting the real handler/notFound and routes throwing 400/422 ValidationError, ConflictError custom code, NotFoundError, ForbiddenError, HTTPException, and plain Error.
- [ ] Assert each has the four core fields; validation has `details` and no `errors`; fallback leaks no stack; notFound retains path/method.
- [ ] Change issuance expectation only to `details`/`VALIDATION_ERROR`, not an exact new object-key list.

### Task 2: Normalize boundary serialization and documentation

**REQUIRED SKILL:** `backend-controller-routes`, `backend-type-safety`, `backend-testing`

**Files:** Modify `apps/api/src/middleware/error.handler.ts`, `apps/api/src/app.ts`, `apps/api/src/lib/validator.ts`, `apps/api/docs/ERROR_HANDLING.md`.

**Verification:** middleware suite green; application typecheck green.

- [ ] Remove the special `{ errors }` 400 response; serialize `ValidationError.code` and `details` in the canonical envelope.
- [ ] Add code constants for HTTPException, fallback, and notFound; retain requestId/path/method behavior.
- [ ] Change only validator's emitted default to `Validasi gagal`; correct the three cited documentation facts and explicitly record Q3's 400/422 status split as unchanged.

### Task 3: Add RED stale/guard tests

**REQUIRED SKILL:** `backend-testing`, `backend-type-safety`, `rbac-permissions`

**Files:** Modify PO service/route and receipt route test files.

**Verification:** focused suites fail before Task 4.

- [ ] Assert all PO/receipt stale responses expose the normalized 409 code/message.
- [ ] Assert pay on PENDING_APPROVAL/CANCELLED and cancel on PENDING_APPROVAL return 422 with unchanged database snapshot; corrected approval remains PENDING.
- [ ] Update three exact legacy DRAFT payment messages to the new status-neutral message.

### Task 4: Implement stale source and state allowlist

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Files:** Modify `apps/api/src/modules/application/purchase/po/po.service.ts` and `po/receipt/receipt.service.ts`.

**Verification:** `cd apps/api && bun test src/test/purchase/po src/test/purchase/receipt && bun run typecheck` → green.

- [ ] Export `stalePurchaseOrder(): never` from PO service using the exact normalized code/message and replace every PO literal; import it in receipt service and replace its four literals.
- [ ] Define typed `MUTABLE_ORDERED_PO_STATUSES` with ORDERED/PARTIALLY_RECEIVED/RECEIVED; use it for pay and cancel at existing guard locations.
- [ ] Keep PENDING_APPROVAL and CANCELLED rejected; do not alter mutation transaction/order/RBAC code.

### Task 5: Whole-track review and client-impact evidence

**REQUIRED SKILL:** `backend-security-review`, `backend-code-review`, `verification-before-completion`

**Files:** Review all Phase 2d changes and security evidence.

**Verification:** full API suite, root `bun run typecheck`, `bun run check:arch`, `bun run check:security`, `git diff --check` → 0.

- [ ] Review error response data disclosure, stale error consumer compatibility, and cross-feature service import direction.
- [ ] Run browser/manual evidence for one representative 400 form per affected module only after product owner accepts the broad 43-route UX impact; otherwise record as unavailable risk rather than falsely claim it.
- [ ] Record Q3/A3 debt as deferred, not completed.

## Self-Review

Tasks cover all in-scope envelope branches, stale sites, guard holes, docs, required tests, and scope exclusions. Q3's status split, frontend changes, and A3 activity/timeline work are explicitly excluded.

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-09-24-purchase-v15-phase-2d-error-contract-and-guards.md`. Execution mode is `FULL EXECUTION`; executor is `Codex`.
