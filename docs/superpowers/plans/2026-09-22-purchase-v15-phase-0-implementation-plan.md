# Purchase V1.5 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` (recommended) or `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the approved Purchase V1.5 contract: persisted approval lifecycle, stable PO numbering at submit, correction history, one destination warehouse, category-specific approval permissions, receipt warehouse authority, and verified reset/seeder behavior.

**Architecture:** Prisma owns the persisted Purchase Order lifecycle and immutable approval/correction records. `@erp/shared` owns all wire schemas and enums; the API re-exports those contracts and keeps all mutation rules in the Purchase service transaction boundary. After the database and shared-contract gates, backend and frontend consumer work proceeds in parallel: Hono routes/controllers call typed services, while TanStack Start services/query hooks/UI consume the same shared DTOs.

**Tech Stack:** Bun, Hono, Prisma/PostgreSQL, Redis where existing Purchase flows require it, Zod in `@erp/shared`, TanStack Query, TanStack Start, React 19, Vitest/Bun tests, existing RBAC and activity-log infrastructure.

---

## Execution Context

- Execution mode: `FULL EXECUTION`
- Executor: `Inline Execution`
- Base branch: `feature/purchase-v15-phase0`
- Contract spec: `docs/superpowers/specs/2026-09-22-purchase-v15-phase-0-contract-freeze-design.md`
- Contract commit: `c6c8744`
- Tracking card: `https://trello.com/c/hIueWbWS/40-purchase-v15phase-0-contract-freeze-impact-analysis`

## Global constraints and evidence

- Follow the canonical order: database gate, shared contract gate, then parallel backend/frontend consumer tracks.
- Treat `packages/shared` as the only wire-schema source. `apps/api` schema files re-export shared schemas; `apps/web` imports them directly.
- Use strict Zod types; no `z.coerce.*`, no explicit `any`, no `as any`, and no lazy `unknown`.
- Backend mutations use functional services, typed `Prisma.TransactionClient`, deterministic lock ordering, and `$transaction` for cross-table writes. Controllers remain thin, log every mutation, use `sendSuccess`, and routes use validation middleware.
- Backend/shared/FE service/query/hook logic follows RED → GREEN → REFACTOR. Presentation-only work uses browser/visual evidence and existing UI checks.
- Every new or changed mutation must retain optimistic locking. Use `STALE_PURCHASE_ORDER_VERSION` consistently for stale PO versions.
- Do not reset data while authoring the plan or during contract/schema work. The reset happens only in the approved implementation step after a verified backup/export or explicit disposable-environment confirmation.
- Required reviews: `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, and `verification-before-completion` before completion claims.

## File map and ownership

| Area | Files | Responsibility |
| --- | --- | --- |
| Database | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20260922120000_purchase_v15_approval_warehouse/migration.sql` | Status, destination warehouse, manual reason, approval/correction entities, indexes, relations |
| Shared contract | `packages/shared/src/enums.ts`, `packages/shared/src/purchase/po/po.schema.ts`, `packages/shared/src/purchase/receipt/receipt.schema.ts`, `packages/shared/src/purchase/approval/approval.schema.ts`, `packages/shared/src/purchase/approval/index.ts`, `packages/shared/src/purchase/index.ts` | Canonical status, approval/correction DTOs, receipt request authority, error-facing enums/types |
| RBAC | `packages/shared/src/rbac/permissions.ts`, `apps/web/src/shared/permissions.ts`, `apps/api/prisma/seed.ts` | Category-specific approve keys and seeded roles |
| Backend PO | `apps/api/src/modules/application/purchase/po/po.schema.ts`, `po.service.ts`, `po.controller.ts`, `po.route.ts` | Re-exports, lifecycle service, thin handlers, route registration |
| Backend receipt | `apps/api/src/modules/application/purchase/po/receipt/receipt.schema.ts`, `receipt.service.ts`, `receipt.controller.ts`, `receipt.route.ts` | Remove client warehouse authority and derive it from PO |
| Backend tests | `apps/api/src/test/purchase/po/po.service.test.ts`, `po.routes.test.ts`, `apps/api/src/test/purchase/receipt/receipt.service.test.ts`, `receipt.routes.test.ts`, migration/RBAC tests | RED/GREEN regression and integration coverage |
| Frontend transport | `apps/web/src/features/purchase/po/po.service.ts`, `po.queries.ts`, `use.po.ts`, receipt service/hooks | Submit/approve/correction API calls and cache behavior |
| Frontend UI | `apps/web/src/features/purchase/po/components/**`, new approval queue route/feature files, form schema files only when form-only extensions are needed | Draft submit, approval queue, correction form/history, read-only pending state, warehouse/manual reason UX |
| Frontend tests | Existing `apps/web/src/test/purchase/po/**` plus focused new service/query/hook tests | Request mapping, permissions, transitions, invalidation, and UI behavior |

## Task 1: Database gate — persist the V1.5 model

**Files:**

- Modify: `apps/api/prisma/schema.prisma`
- Create: `apps/api/prisma/migrations/20260922120000_purchase_v15_approval_warehouse/migration.sql`
- Test: `apps/api/src/test/migration/purchase-database-contract.test.ts`
- Test: `apps/api/src/test/purchase/po/po.database.test.ts`

**REQUIRED SKILL:** `backend-database`, `backend-type-safety`, `backend-testing`

Define these Prisma enums and fields before any service or consumer change:

- Add `PENDING_APPROVAL` to `PurchaseOrderStatus`.
- Add `destination_warehouse_id String?` to `PurchaseOrder`, with a `Warehouse` relation and an index that supports PO warehouse filtering/joining.
- Add `manual_reason String? @db.VarChar(500)` to `PurchaseOrderItem`, because `manual_qty` is item-level; enforce the required rule in service/schema validation when `manual_qty > 0`.
- Add `PurchaseApprovalDecision`: `PENDING`, `APPROVED`, `CORRECTION_REQUESTED`.
- Add `PurchaseApprovalCorrectionScope`: `PO_HEADER`, `PO_ITEM`, `PAYMENT_TERM`, `CHARGE`.
- Add `PurchaseApprovalCorrectionStatus`: `OPEN`, `ADDRESSED`.
- Add `PurchaseApproval` with UUID id, PO relation, `submission_no`, `po_version`, `submitted_by`, `submitted_at`, decision, optional decision actor/time, optional reason, created timestamp, and `@@unique([purchase_order_id, submission_no])` plus `@@index([purchase_order_id, created_at])`.
- Add `PurchaseApprovalCorrection` with approval relation, scope, optional target id/field, optional previous/suggested values as JSON-compatible fields, required reason when created by a correction decision, status, optional addressed timestamp, and an index on approval/status.
- Add relations from `PurchaseOrder` to approvals and from approval to corrections.

Write the migration so existing master rows remain available while the disposable Purchase transaction tables can be reset by the implementation reset step. Do not encode a destructive delete into the normal forward migration. Ensure all new join/filter columns have indexes and that the nullable `destination_warehouse_id` is compatible with existing rows before service enforcement is enabled.

**Verification:**

- `cd apps/api && bunx prisma validate` → schema validates.
- `cd apps/api && bunx prisma generate` → Prisma client contains the new enums/models/relations.
- `cd apps/api && bun test src/test/migration/purchase-database-contract.test.ts src/test/purchase/po/po.database.test.ts` → existing Purchase database contract passes and new status/models/indexes are present.

- [ ] Add the failing database contract assertions for the new enum, fields, relations, unique key, and indexes.
- [ ] Run the focused tests and record the expected RED failures.
- [ ] Add the Prisma schema and migration.
- [ ] Run validation/generation and focused tests until GREEN.
- [ ] Refactor migration SQL for explicit constraints/index names and rerun tests.
- [ ] Commit only the database gate: `git commit -m "feat(purchase): add v1.5 approval persistence"`.

## Task 2: Shared contract and permission gate

**Files:**

- Modify: `packages/shared/src/enums.ts`
- Modify: `packages/shared/src/purchase/po/po.schema.ts`
- Modify: `packages/shared/src/purchase/receipt/receipt.schema.ts`
- Create: `packages/shared/src/purchase/approval/approval.schema.ts`
- Create: `packages/shared/src/purchase/approval/index.ts`
- Modify: `packages/shared/src/purchase/index.ts`
- Modify: `packages/shared/src/rbac/permissions.ts`
- Modify: `apps/web/src/shared/permissions.ts` only if it is a generated/re-exported permission surface rather than a second registry
- Test: `packages/shared/src/purchase/po/po.schema.test.ts`
- Test: new `packages/shared/src/purchase/approval/approval.schema.test.ts`
- Test: `apps/api/src/test/migration/po-permission-cleanup.test.ts` or a focused new RBAC contract test

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `frontend-type-safety`, `rbac-permissions`, `backend-testing`, `frontend-testing`

Author the shared wire contract:

- Add `PENDING_APPROVAL` to the shared Purchase Order status enum.
- Extend the PO response with destination warehouse, manual reason where item data is returned, and approval history/correction data using response schemas.
- Add request schemas for submit, approve, and request-correction, each carrying required `expected_version`; correction carries required `reason` and optional structured corrections.
- Add response schemas for approval attempts and corrections, with `zDate` for dates and strict enums for decision/scope/status.
- Remove `warehouse_slug` from the authoritative receipt request contract. Keep receipt response warehouse fields because they describe the persisted result.
- Add the normalized error code to the shared error catalog/type if the repository exposes one; do not create a second error registry.
- Add three category-specific permission keys with descriptions: `purchase:po:fragrance:approve`, `purchase:po:import:approve`, and `purchase:po:local:approve`.
- Keep backend Purchase schema files as re-exports only; do not add local request/response `z.object` definitions in `apps/api` or `apps/web`.

Test boundary behavior for: valid/invalid status values, required expected version, correction reason, correction scope, optional suggestion values, manual reason boundary, and receipt payload rejection when a client attempts to supply warehouse authority.

**Verification:**

- `bun test packages/shared/src/purchase/po/po.schema.test.ts packages/shared/src/purchase/approval/approval.schema.test.ts` → shared validation, normalization, and boundary tests pass.
- `bun run check` from the affected shared/web package → no schema-source, no-coerce, or permission parity violations.
- `cd apps/api && bun test src/test/migration/po-permission-cleanup.test.ts` → RBAC contract and seed permission expectations pass.

- [ ] Write RED tests for new schemas/enums/permissions and receipt warehouse authority.
- [ ] Add the canonical shared schemas and permission keys.
- [ ] Update barrels and backend re-exports.
- [ ] Run focused shared/RBAC tests to GREEN.
- [ ] Refactor duplicated schema fragments into shared helpers without creating frontend mirrors.
- [ ] Commit the shared-contract handoff: `git commit -m "feat(purchase): define v1.5 approval contract"`.

**Fork gate:** Do not begin backend or frontend consumer work until Tasks 1 and 2 have passing verification and commits recorded in this plan.

## Task 3: Backend lifecycle service — submit, approve, correction

**Files:**

- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts`
- Modify: `apps/api/src/modules/application/purchase/po/po.schema.ts`
- Test: `apps/api/src/test/purchase/po/po.service.test.ts`

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`, `rbac-permissions`

Add typed service functions with these names and responsibilities:

- `submitPurchaseOrder(slug, input, actor, actorEmail)`: lock the PO, require `DRAFT`, validate one valid destination warehouse and manual reasons, allocate the PO document number atomically, create approval attempt `submission_no = next`, update status to `PENDING_APPROVAL`, increment version, and write the Purchase timeline event in one transaction.
- `approvePurchaseOrder(slug, input, actor, actorEmail)`: lock the PO and approval attempt, require `PENDING_APPROVAL`, resolve the category permission, reject creator/submitter approval, set decision/decided metadata, transition to `ORDERED`, set ordered actor/time, increment version, and write the timeline event in one transaction.
- `requestPurchaseOrderCorrection(slug, input, actor, actorEmail)`: lock the PO and pending attempt, require matching category `approve`, require a non-empty reason, persist optional corrections, set decision `CORRECTION_REQUESTED`, transition to `DRAFT`, increment version, and write the timeline event in one transaction.
- Update draft replacement/financial mutation guards to reject `PENDING_APPROVAL` and require `manual_reason` whenever an item has `manual_qty > 0`.
- Use the existing supplier-first/PO-first locking conventions and map stale version failures to `STALE_PURCHASE_ORDER_VERSION`.
- Preserve existing server-side totals, source formula, candidate serialization, document sequencing, receipt idempotency, amend, cancel, payment, and reversal behavior.

Use `PurchaseApproval` as the structured audit source and the existing activity-log helper for user-visible events. Do not mark corrections `ADDRESSED` during approval; mark all open corrections for that attempt addressed only inside the successful resubmit transaction.

**Verification:**

- `cd apps/api && bun test src/test/purchase/po/po.service.test.ts` → service tests cover RED/GREEN lifecycle, numbering, reason, permission, separation of duties, history, and concurrency cases.
- `cd apps/api && bun test src/test/purchase/po/po.service.test.ts src/test/purchase/po/purchase-database-hardening.test.ts` → existing hardening behavior remains green.

- [ ] Add RED service tests for submit, approve, correction, stable numbering, and separation of duties.
- [ ] Implement the smallest transaction-safe service changes.
- [ ] Run focused tests to GREEN.
- [ ] Add RED tests for warehouse-required, manual-reason, stale-version, and open-correction addressing behavior.
- [ ] Implement validation and history writes; rerun focused tests.
- [ ] Refactor shared lock/transition helpers while preserving typed return DTOs.
- [ ] Commit: `git commit -m "feat(purchase): implement approval lifecycle service"`.

## Task 4: Backend controllers/routes and receipt authority

**Files:**

- Modify: `apps/api/src/modules/application/purchase/po/po.controller.ts`
- Modify: `apps/api/src/modules/application/purchase/po/po.route.ts`
- Modify: `apps/api/src/modules/application/purchase/po/receipt/receipt.schema.ts`
- Modify: `apps/api/src/modules/application/purchase/po/receipt/receipt.controller.ts`
- Modify: `apps/api/src/modules/application/purchase/po/receipt/receipt.route.ts`
- Modify: `apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts`
- Test: `apps/api/src/test/purchase/po/po.routes.test.ts`
- Test: `apps/api/src/test/purchase/receipt/receipt.routes.test.ts`
- Test: `apps/api/src/test/purchase/receipt/receipt.service.test.ts`

**REQUIRED SKILL:** `backend-controller-routes`, `backend-service`, `backend-type-safety`, `backend-testing`, `rbac-permissions`, `backend-security-review`

Replace direct publish routing with validated routes:

- `POST /:slug/submit` guarded by category `order` permission.
- `POST /:slug/approve` guarded by matching category `approve` permission.
- `POST /:slug/request-correction` guarded by matching category `approve` permission.
- Remove the target-contract registration for `PATCH /:slug/order` and update all route tests accordingly.

Handlers must use `getValidated`, pass `actorEmail` and `RequestUser`, call the service, log through the existing activity helper, and return `sendSuccess` with explicit status codes. Routes must default-export the Hono instance and validate param/json before handlers.

Receipt service must ignore/remove client warehouse authority and derive `warehouse_id` from the locked PO `destination_warehouse_id`. Reject receipt when the PO has no destination warehouse. Preserve receipt/reversal idempotency and locking.

**Verification:**

- `cd apps/api && bun test src/test/purchase/po/po.routes.test.ts src/test/purchase/receipt/receipt.routes.test.ts src/test/purchase/receipt/receipt.service.test.ts` → 401/403, validation, status transition, stale version, audit, and warehouse derivation cases pass.
- `cd apps/api && bun run check` → route/controller conventions and type safety pass.

- [ ] Add RED route tests for submit/approve/correction and category-specific 403 responses.
- [ ] Implement route/controller registrations and remove direct publish route.
- [ ] Run focused route tests to GREEN.
- [ ] Add RED receipt tests proving a client cannot redirect receipt to another warehouse.
- [ ] Implement PO-derived warehouse selection and update request fixtures.
- [ ] Run receipt tests and refactor handlers to remain thin.
- [ ] Commit: `git commit -m "feat(purchase): expose approval routes"`.

## Task 5: Reset strategy, seeders, and RBAC assignments

**Files:**

- Modify: `apps/api/prisma/seed.ts`
- Modify: existing permission/RBAC seed helpers if referenced by `seed.ts`
- Create: `apps/api/src/test/purchase/po/purchase-v15-seed.test.ts`
- Test: `apps/api/src/test/migration/po-permission-cleanup.test.ts`
- Test: `apps/api/src/test/purchase/po/po.database.test.ts`

**REQUIRED SKILL:** `backend-database`, `rbac-permissions`, `backend-testing`, `backend-type-safety`

Update `ALL_PERM_KEYS`/position seed behavior through the canonical permission registry so Super Admin receives the three approve keys. Add explicit non-system test/development role assignments for Staff Purchase (`order`/`write`/`read` by category) and Kepala Purchasing (`approve`/`read` by category) without granting approve to the submitting Staff role.

Add a documented disposable-environment reset command or seed path that deletes Purchase transactions in foreign-key-safe order, including approval/correction/history rows, receipts/reversals, payment state, and PO rows, while leaving suppliers, raw materials, warehouses, accounts, and other master rows intact. The command must be explicit and non-default; do not hide destructive deletion in normal application startup.

Seed representative valid fixtures: Draft without number, pending approval with stable number and one pending attempt, corrected/resubmittable PO with addressed prior correction, ordered PO, and one PO with manual quantity plus reason. Do not seed a direct-publish-only state.

**Verification:**

- `cd apps/api && bun test src/test/migration/po-permission-cleanup.test.ts src/test/purchase/po/purchase-v15-seed.test.ts` → permission assignments and fixture invariants pass.
- Run the explicit reset/seed command against the disposable test database, then verify supplier/RM/warehouse counts are unchanged and Purchase transaction counts match the seeded fixtures.

- [ ] Add RED seed/permission assertions.
- [ ] Add approve keys and role assignments through the canonical registry.
- [ ] Add the explicit reset/seed path with foreign-key-safe order.
- [ ] Add representative V1.5 fixtures and run focused tests.
- [ ] Refactor seed helpers to remain idempotent.
- [ ] Commit: `git commit -m "chore(purchase): align v1.5 seed data"`.

## Task 6: Frontend service, queries, hooks, and permission state

**Files:**

- Modify: `apps/web/src/features/purchase/po/po.service.ts`
- Modify: `apps/web/src/features/purchase/po/po.queries.ts`
- Modify: `apps/web/src/features/purchase/po/use.po.ts`
- Modify: `apps/web/src/features/purchase/po/po-permissions.ts`
- Test: `apps/web/src/test/purchase/po/po.service.test.ts`
- Test: `apps/web/src/test/purchase/po/po.queries.test.ts`
- Test: `apps/web/src/test/purchase/po/use.po.test.tsx`

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-schema-dto`, `frontend-type-safety`, `frontend-testing`, `rbac-permissions`

Replace `orderPurchaseOrder` with typed `submitPurchaseOrder`, `approvePurchaseOrder`, and `requestPurchaseOrderCorrection` service functions using the shared request/response DTOs. Add one query key/factory for approval queue/history if a distinct read endpoint is introduced; otherwise extend the existing PO detail query and invalidate `purchasePoKeys.all` after every lifecycle mutation.

Extend the permission map with category-specific `approve` keys. Keep the lifecycle mutation hooks in `useActionPurchaseOrder` and any form-submit mutation in `useFormPurchaseOrder`; give every `useMutation` explicit `<ResponseDTO, ApiClientError, RequestDTO>` generics, and preserve conflict reload behavior using the normalized stale-version error.

Remove frontend calls and types for the old direct-publish endpoint. Update request mapping so receipt creation never sends `warehouse_slug`. Convert form strings to strict numeric/boolean values at the form boundary; do not add local wire-schema mirrors.

**Verification:**

- `cd apps/web && bun test src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.queries.test.ts src/test/purchase/po/use.po.test.tsx` → request paths, DTO parsing, query invalidation, permission actions, and conflict state pass.
- `cd apps/web && bun run gate` → frontend architecture, type, schema, and no-coerce gates pass.

- [ ] Add RED tests for submit/approve/correction request mapping and query invalidation.
- [ ] Implement service/query/hook changes using shared DTOs.
- [ ] Run focused tests to GREEN.
- [ ] Add RED tests for category-specific approve permissions and stale-version recovery.
- [ ] Implement permission state and recovery behavior.
- [ ] Refactor duplicate mutation invalidation into the existing typed helper.
- [ ] Commit: `git commit -m "feat(purchase): migrate frontend lifecycle actions"`.

## Task 7: Frontend Draft, approval queue, and correction UI

**Files:**

- Modify: `apps/web/src/features/purchase/po/components/form/po-editor.tsx`
- Modify: `apps/web/src/features/purchase/po/components/form/po-editor-drawer.tsx`
- Modify: `apps/web/src/features/purchase/po/components/form/po-line-editor.tsx`
- Modify: `apps/web/src/features/purchase/po/components/po-detail.tsx`
- Modify: `apps/web/src/features/purchase/po/components/po-detail-page.tsx`
- Modify: `apps/web/src/features/purchase/po/components/po-timeline.tsx`
- Modify: `apps/web/src/features/purchase/po/components/po-status-badge.tsx`
- Create: `apps/web/src/features/purchase/po/components/actions/submit-dialog.tsx`
- Create: `apps/web/src/features/purchase/po/components/actions/approval-dialog.tsx`
- Create: `apps/web/src/features/purchase/po/components/actions/correction-dialog.tsx`
- Create: `apps/web/src/app/(application)/purchase/po/approval/index.tsx`
- Create: `apps/web/src/features/purchase/po/components/approval-queue.tsx`
- Test/update: existing relevant files under `apps/web/src/test/purchase/po/components/`

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `frontend-query-hooks`, `frontend-security-review`, `frontend-testing`

Implement the user flow:

- Draft shows one destination warehouse selector and manual reason when a line has manual quantity.
- Draft action says “Submit for approval”, not “Terbitkan”; submit confirmation explains that a PO number is issued and the PO becomes read-only.
- Pending approval renders read-only fields and shows submitter, number, attempt, correction history, and current decision.
- Approval queue lists pending POs visible to the user’s category-specific read/approve permissions.
- Approval dialog supports approve and correction decision; correction requires a reason and optionally captures scope, target, field, previous value, and suggested value.
- Resubmission shows addressed correction history and reuses the same PO number.
- Timeline renders submit, correction, resubmit, addressed, and approval events without exposing untrusted HTML.
- Invalid/hidden actions are gated by status and permission; frontend gating never substitutes for backend authorization.

Presentation-only changes do not require placeholder component tests. Add component tests only for concrete behavior not covered by service/hooks, such as pending read-only enforcement, correction reason validation, and action visibility. Verify loading, error, empty, responsive, keyboard/focus, contrast, and light/dark states in the browser.

**Verification:**

- `cd apps/web && bun run test:logic` → form/pure-helper/hook logic passes.
- `cd apps/web && bun run test:ui` → existing UI suite and intentional state/action changes pass.
- Browser evidence → Draft submit, pending read-only, approval, correction, resubmit, history, and permission-hidden actions verified at desktop and narrow viewport.

- [ ] Update failing existing tests for renamed submit action and new `PENDING_APPROVAL` state.
- [ ] Implement the draft/approval/correction UI with shared DTOs and existing components.
- [ ] Verify the browser flows and record evidence.
- [ ] Refactor oversized components only when needed to keep each changed component under 400 lines.
- [ ] Commit: `git commit -m "feat(purchase): add approval workflow UI"`.

## Task 8: Receipt, payment, and downstream lifecycle consolidation

**Files:**

- Modify: `apps/web/src/features/purchase/po/receipt/receipt.service.ts`
- Modify: `apps/web/src/features/purchase/po/receipt/use.receipt.ts`
- Modify: `apps/web/src/features/purchase/po/receipt/components/receipt-dialog.tsx`
- Modify: `apps/web/src/features/purchase/po/components/actions/amend-dialog.tsx`
- Modify: `apps/web/src/features/purchase/po/components/actions/cancel-dialog.tsx`
- Modify: `apps/web/src/features/purchase/po/components/po-payment-terms-card.tsx`
- Modify: `apps/web/src/features/purchase/po/components/po-payment-status-badge.tsx`
- Modify: `apps/web/src/features/purchase/po/components/form/po-form-payload.ts`
- Modify: `apps/web/src/features/purchase/po/components/form/po-payment-terms-editor.tsx`
- Test: existing receipt/payment/action tests under `apps/web/src/test/purchase/po/**`
- Test: `apps/api/src/test/purchase/receipt/receipt.service.test.ts`, `receipt.routes.test.ts`, and payment tests

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-testing`, `frontend-service`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`

Update all downstream guards and DTO consumers so:

- receipts can only be posted from `ORDERED`/allowed partial states and always use PO destination warehouse;
- amend/cancel/payment actions cannot operate on `PENDING_APPROVAL`;
- stale-version and idempotency recovery remain consistent;
- payment operations retain the existing contract while the new approval state is treated as non-operational;
- old order dialog/action imports and labels are removed rather than left as dead compatibility paths.

**Verification:**

- `cd apps/api && bun test src/test/purchase/receipt/receipt.service.test.ts src/test/purchase/receipt/receipt.routes.test.ts src/test/purchase/po/po.routes.test.ts` → receipt/downstream backend flows pass.
- `cd apps/web && bun test src/test/purchase/po/receipt src/test/purchase/po/components/po-actions.test.tsx src/test/purchase/po/components/po-detail.test.tsx` → UI/transport downstream flows pass.

- [ ] Add RED tests proving pending approval blocks receipt/amend/cancel/payment.
- [ ] Update backend downstream guards and receipt derivation.
- [ ] Update frontend downstream action visibility and payloads.
- [ ] Run focused backend/frontend tests to GREEN.
- [ ] Refactor stale status assumptions into one typed status helper.
- [ ] Commit: `git commit -m "fix(purchase): consolidate downstream lifecycle guards"`.

## Task 9: Security, review, and full verification gate

**Files:**

- Review all changed files from Tasks 1–8; no new production file is created by this task unless a finding requires a focused fix.
- Update affected documentation only if implementation behavior differs from the approved contract.

**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `verification-before-completion`, `requesting-code-review`

Run the security gates after both consumer tracks are integrated. Review specifically:

- backend permission checks on submit/approve/correction and category resolution;
- separation of duties enforced server-side;
- no client-controlled receipt warehouse or approval actor;
- correction/history values cannot inject rendered HTML or alter immutable records;
- optimistic locking and idempotency cannot be bypassed by replay or concurrent requests;
- reset command cannot run implicitly in production-like startup;
- frontend permission checks do not expose mutation paths or tokens.

**Verification:**

- `cd apps/api && bun run gate` → backend conventions/type/tests pass.
- `cd apps/web && bun run gate` → frontend conventions/type/logic/UI partition checks pass.
- `bun run gate` from repository root → monorepo gate passes.
- `git diff --check` → no whitespace errors.
- `git status --short` → only intended implementation changes remain.
- Full backend and frontend focused suites → lifecycle, approval, correction, warehouse, manual reason, receipt, concurrency, idempotency, and seeder scenarios pass.

- [ ] Run backend security review and resolve every finding.
- [ ] Run frontend security review and resolve every finding.
- [ ] Run backend and frontend code reviews and resolve every finding.
- [ ] Run fresh verification commands after the final change, not from cached prior output.
- [ ] Update the Trello card/checklist only after local evidence exists.
- [ ] Commit the integrated implementation with a Conventional Commit message.

## Spec coverage self-check

- Lifecycle/status/numbering: Tasks 1, 3, 4, 6, 7, 8.
- Approval attempts/corrections/history: Tasks 1–4, 6–7, 9.
- Category-specific permissions and separation of duties: Tasks 2–5, 9.
- Destination warehouse and receipt authority: Tasks 1–4, 7–8.
- Manual quantity/reason: Tasks 2–4, 7.
- Reset/seeder strategy: Task 5.
- API/schema/frontend migration boundary: Tasks 2, 4, 6–8.
- Business-invariant tests and exit evidence: Tasks 1–9.
