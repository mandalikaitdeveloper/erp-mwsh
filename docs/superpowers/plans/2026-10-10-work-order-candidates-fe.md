# Work Order Candidates, Correction, RBAC, dan History — Frontend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement FE scopes for Work Order candidate integration in Purchase PO and Recommendation Correction & Work Order History in Forecast RM.

**Architecture:** TanStack Start frontend (`apps/web`) consuming `@erp/shared` Zod contracts, TanStack Query for server state cache invalidation, and shadcn UI components aligned with the operational blue palette.

**Tech Stack:** React 19, TanStack Start, TanStack Query, Zod (`@erp/shared`), Tailwind CSS, Vitest / bun:test.

## Execution Context
- Execution mode: FULL EXECUTION
- Executor: Google Antigravity (AGY CLI)
- Spec: `docs/superpowers/specs/2026-10-10-work-order-correction-design.md`
- Branch: `feature/work-order-candidates`

---

### Task 0: Shared Contract Gate Fix & Typecheck

**Files:**
- Modify: `packages/shared/src/purchase/po/candidates/candidates.schema.test.ts`

**REQUIRED SKILL:** `frontend-schema-dto`, `frontend-type-safety`

**Verification:** `bun run --filter @erp/shared test` & `bun run typecheck` → Exit code 0, all shared tests pass.

- [x] **Step 1: Update test fixture in `candidates.schema.test.ts` to include WO fields**
- [x] **Step 2: Run shared package test to confirm contract passes**
- [x] **Step 3: Run monorepo typecheck to verify contract gate**

---

### Task 1: Purchase Candidates Service & Hook Updates

**Files:**
- Modify: `apps/web/src/features/purchase/po/candidates/candidates.service.ts`
- Modify: `apps/web/src/features/purchase/po/candidates/use.candidates.ts`
- Modify: `apps/web/src/test/purchase/po/candidates/candidates.service.test.ts`
- Modify: `apps/web/src/test/purchase/po/candidates/use.candidates.test.tsx`

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`

**Verification:** `bun test apps/web/src/test/purchase/po/candidates` → All candidate service/hook tests pass.

- [x] **Step 1: Write/update failing unit tests in `candidates.service.test.ts` for `addCandidateToDraft` passing `work_order_id`, `expected_work_order_version`, `month`, `year`**
- [x] **Step 2: Update `candidates.service.ts` with strict DTO typing**
- [x] **Step 3: Update `use.candidates.ts` mutation hook to handle new payload and query invalidation**
- [x] **Step 4: Run candidates tests and verify GREEN**

---

### Task 2: Purchase Candidates UI — Badge & Approval Guard

**Files:**
- Modify: `apps/web/src/features/purchase/po/candidates/components/candidates-list.tsx`
- Modify: `apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx`
- Modify: `apps/web/src/test/purchase/po/candidates/components/candidates-list.test.tsx`

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`

**Verification:** `bun test apps/web/src/test/purchase/po/candidates/components/candidates-list.test.tsx` → UI rendering and guards pass.

- [x] **Step 1: Write/update failing tests in `candidates-list.test.tsx` for DRAFT/APPROVED badge and `work_order_quantity` display**
- [x] **Step 2: In `candidates-list.tsx`, render status badge (`DRAFT` vs `APPROVED`) using semantic tokens, and display `work_order_quantity`**
- [x] **Step 3: In `rm-supplier-compare-dialog.tsx`, pass WO status/id/version. If WO is `DRAFT`, disable supplier selection and draft submission with clear guidance that WO must be approved first**
- [x] **Step 4: Run candidate component tests and verify GREEN**

---

### Task 3: Forecast RM Correction & History Service and Hooks

**Files:**
- Modify: `apps/web/src/features/forecast/rm/rm.service.ts`
- Modify: `apps/web/src/features/forecast/rm/rm.queries.ts`
- Modify: `apps/web/src/features/forecast/rm/use.rm.ts`
- Modify: `apps/web/src/test/forecast/rm/rm.service.test.ts`
- Modify: `apps/web/src/test/forecast/rm/rm.queries.test.ts`
- Modify: `apps/web/src/test/forecast/rm/use.rm.test.tsx`

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`

**Verification:** `bun test apps/web/src/test/forecast/rm/rm.service.test.ts apps/web/src/test/forecast/rm/rm.queries.test.ts apps/web/src/test/forecast/rm/use.rm.test.tsx` → All service/query/hook tests pass.

- [x] **Step 1: Write failing tests for `saveCorrection` and `getWorkOrderHistory` service and queries**
- [x] **Step 2: Implement `saveCorrection` (`PUT /forecast/rm/correction/:rm_slug`) and `getWorkOrderHistory` (`GET /forecast/rm/workorder/:rm_slug/history`) in `rm.service.ts`**
- [x] **Step 3: Implement queryOptions in `rm.queries.ts` and mutation/query hooks in `use.rm.ts` with explicit cache invalidation**
- [x] **Step 4: Run tests and verify GREEN**

---

### Task 4: Forecast RM UI — Correction Column, Correction Dialog, Work Order Dialog & History

**Files:**
- Modify: `apps/web/src/features/forecast/rm/components/recommendation-columns.tsx`
- Create: `apps/web/src/features/forecast/rm/components/correction-dialog.tsx`
- Modify: `apps/web/src/features/forecast/rm/components/work-order-dialog.tsx`
- Create: `apps/web/src/features/forecast/rm/components/work-order-history-dialog.tsx`
- Modify: `apps/web/src/features/forecast/rm/components/index.tsx`
- Modify: `apps/web/src/test/forecast/rm/components/recommendation-columns.test.tsx`
- Modify: `apps/web/src/test/forecast/rm/components/work-order-dialog.test.tsx`

**REQUIRED SKILL:** `frontend-ui-design`, `rbac-permissions`, `component-refactoring`, `frontend-type-safety`

**Verification:** `bun test apps/web/src/test/forecast/rm/components/recommendation-columns.test.tsx apps/web/src/test/forecast/rm/components/work-order-dialog.test.tsx` → All component tests pass.

- [x] **Step 1: Write/update component tests for Recommendation Correction column & Work Order dialog**
- [x] **Step 2: Add Correction column in `recommendation-columns.tsx` (displays value or dash; button to open dialog)**
- [x] **Step 3: Create `correction-dialog.tsx` with quantity, optional reason, save, and clear actions gated by `forecast:rm:workorder-correction`**
- [x] **Step 4: Update `work-order-dialog.tsx` to handle versioning, correction reference, revert-to-draft warning when editing approved WO, and new permissions (`forecast:rm:workorder-write`, `forecast:rm:workorder-approve`)**
- [x] **Step 5: Create `work-order-history-dialog.tsx` timeline view for audit events**
- [x] **Step 6: Wire dialogs into `apps/web/src/features/forecast/rm/components/index.tsx`**
- [x] **Step 7: Run component tests and verify GREEN**

---

### Task 5: Security Review Gate

**Files:**
- Review all touched frontend files

**REQUIRED SKILL:** `frontend-security-review`

**Verification:** Security review checklist completed, no sensitive token exposure, no XSS, no open redirects.

- [x] **Step 1: Check token persistence, redirect safety, user input rendering, and env vars**
- [x] **Step 2: Present security findings and pause if any issues found**

---

### Task 6: Comprehensive Verification & Code Review Gate

**Files:**
- Monorepo full checks

**REQUIRED SKILL:** `frontend-code-review`, `frontend-type-safety`, `verification-before-completion`

**Verification:**
- `bun run typecheck`
- `bun run --filter @erp/web test`
- `bun run check:conventions` (or project linting)

- [x] **Step 1: Run typecheck across all packages**
- [x] **Step 2: Run full web tests**
- [x] **Step 3: Run architecture & convention checks**
- [x] **Step 4: Present final review findings**
