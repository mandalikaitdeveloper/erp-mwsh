# Purchase V1.5 Phase 2a — Payment-Term Unpay Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Allow an authorised user to reverse a paid PO payment term, with a mandatory reason, transactional audit trail, and correct aggregate payment status.

**Architecture:** Add the enum value and tested shared request/timeline contract first. The API then changes only the PO service/controller/route; the UI consumes the committed shared contract through the existing PO service and action hook. `recalculatePaymentStatus` is a pure helper shared by amend, pay, and unpay, while unpay's term update, PO version update, and change row remain in one transaction.

**Tech Stack:** Bun, Hono, Prisma 7/PostgreSQL, Zod 4 in `@erp/shared`, TanStack Query/React 19, Bun test, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-09-24-purchase-v15-phase-2a-payment-unpay-design.md`

## Execution Context

- Execution mode: `FULL EXECUTION`
- Executor: `Codex`
- Branch/base: `feature/purchase-v15-phase2` ← `main`
- Database gate: enum migration/generated client verified; additive migration `20260924090000_purchase_v15_payment_term_unpaid` applied to local dev DB on 2026-09-24 before browser QA.
- Shared-contract fork: user explicitly approved proceeding without a commit; consumer work starts only after the shared contract is tested in this checkout. Record the tested working-tree handoff; no commit/push/PR.
- Status-contract clarification: user chose HTTP 422 `ValidationError` for the DRAFT domain rule; spec, docs, and route verification are updated accordingly.

## Global Constraints

- JSON request fields are strict: `expected_version` is a positive integer and `reason` is trimmed, required, and at most 500 characters. Do not use `z.coerce.*`.
- The API endpoint is exactly `PATCH /purchase/po/:slug/payment-terms/:term_slug/unpay`; encode both path segments in the web service.
- The route's coarse `pay` permission and service's locked category-specific `assertPurchaseOrderPermission(..., "pay")` are both required. No permission key is added.
- Unpay permits only mutable ordered states (`ORDERED`, `PARTIALLY_RECEIVED`, `RECEIVED`). `DRAFT`, `PENDING_APPROVAL`, and `CANCELLED` are rejected with the domain validation contract. A term that is not `PAID` returns `PAYMENT_TERM_NOT_PAID`.
- Lock order remains PO then payment term. The term update, paid-term count, versioned PO update, and `PAYMENT_TERM_UNPAID` change insert are one `$transaction`; snapshot `paid_at`/`paid_by` before clearing them.
- Backend/shared/FE logic follows RED → GREEN → REFACTOR. The new dialog/card are presentation wiring and require browser evidence, not invented component coverage.

## SOP Compliance — Backend

| Rule (ID) | Applies? | Plan enforcement |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | Yes | Task 2 authors the request/timeline contract and enum in `packages/shared`; API `po.schema.ts` remains a re-export. |
| Schema 4-pair + Iron Law (R005) | Yes | Only the request member is added to the existing PO contract; no create/update schema family. |
| Mutation handler logActivity (R002) | Yes | Task 5 keeps one awaited `logActivity(c, "UPDATE", ...)` in `unpayHandler`. |
| ≥2 mutations → `$transaction` (R003) | Yes | Task 4 puts every unpay write in the existing Prisma transaction pattern. |
| Single mutation try/catch (R007) | N/A | The locked row makes P2025 unreachable; no isolated mutation is introduced. |
| ApiResponse not `c.json` (R004) | Yes | Task 5 returns `sendSuccess(c, data, 200)`. |
| Route default export (R006) | Yes | Task 5 modifies the existing default-exported `poRoute`. |
| DB-isolation — only service touches prisma (D1) | Yes | Only Task 4 touches Prisma calls. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | Shared → route → controller → service; no new module edge or lib→module edge. |
| Index design (backend-database) | N/A | Enum addition introduces neither predicate nor ordering path. |
| Raw SQL safety (backend-service §B) | Yes | Reuse typed, parameterized lock helpers; introduce no SQL. |
| HTTP status codes (backend-controller-routes) | Yes | 200/400/403/404/409 plus 422 for the DRAFT domain rule are asserted in Task 5. |
| Type safety — no `any`, `Record<string, any>`, bare `Function` (R001) | Yes | Concrete DTOs and `Prisma.TransactionClient`; no assertion escape hatch. |
| No `z.coerce.*` — strict contract + boundary helpers (R009/F007) | Yes | Task 2 uses strict JSON values and existing `zDate`. |
| Testing — unit + integration (backend-testing) | Yes | Tasks 2–5 require RED/GREEN shared, service, and route evidence. |
| Import pipeline (backend-import-pipeline) | N/A | No worker, queue, or upload. |
| Export CSV (backend-export-csv) | N/A | No export endpoint. |

## SOP Compliance — Frontend

| Rule (ID) | Applies? | Plan enforcement |
|---|---|---|
| Type safety — no `any`, `as any`, `Record<string, any>`, bare `Function` (F001) | Yes | Tasks 6–8 use shared DTOs and concrete mutation variables. |
| Return type `unknown` — use specific DTO (F006) | Yes | Service returns `Promise<ResponsePurchaseOrderDTO>`. |
| Mutation-hook naming (F002) | Yes | Reuse `useActionPurchaseOrderPayTerm`; do not create a bare mutation hook. |
| Component ≤400 lines (F003, advisory) | Yes | Task 8 checks edited components and splits only if needed. |
| `useMutation` explicit generic (F004) | Yes | Task 7 declares response, `ApiClientError`, and variable DTO generics. |
| No schema mirror — import from `@erp/shared` (F005, BLOCKING) | Yes | Dialog imports the committed request schema directly. |
| No `z.coerce.*` (F007, BLOCKING) | Yes | The form emits a string reason and PO supplies numeric version. |
| No cross-feature `.service.ts` import (FS1) | Yes | Only `features/purchase/po/po.service.ts` changes. |
| Layer direction (FL1-FL3) | Yes | shared schema → service → hook → components. |
| Leaf-prefix naming (FN1) | Yes | New `components/actions/unpay-term-dialog.tsx` follows the local convention. |

## File Structure

| File | Change |
|---|---|
| `apps/api/prisma/schema.prisma` + new migration | Add `PAYMENT_TERM_UNPAID` enum value only. |
| `packages/shared/src/enums.ts`, `packages/shared/src/purchase/po/po.schema.ts` | Canonical enum, strict request, timeline arm. |
| `packages/shared/src/purchase/po/po.schema.test.ts` | Contract RED/GREEN cases. |
| `apps/api/src/modules/application/purchase/po/po.service.ts` | Pure recalculation helper, unpay service, timeline mapping. |
| `apps/api/src/modules/application/purchase/po/po.controller.ts`, `po.route.ts` | Thin handler and validated route. |
| `apps/api/src/test/purchase/po/{po.service,po.routes}.test.ts` | Service/race and HTTP/RBAC regressions. |
| `apps/web/src/features/purchase/po/{po.service,use.po}.ts` | Transport and mutation/invalidation. |
| `apps/web/src/features/purchase/po/components/{actions/unpay-term-dialog.tsx,po-payment-terms-card.tsx,po-detail.tsx,po-timeline.tsx}` | Reason dialog, paid-term action, target state, labels. |
| `apps/web/src/test/purchase/po/{po.service,use.po}.test.ts[x]` | Transport and mutation tests. |

## Dependency Order

`Task 1 database` → `Task 2 tested shared contract handoff` → backend Tasks 3–5 and frontend Tasks 6–8 in parallel → security fixed gates → code-review fixed gates → final verification. Record the contract handoff SHA in the plan before starting either consumer track.

### Task 1: Add and verify the database enum prerequisite

**REQUIRED SKILL:** `backend-database`

**Files:** Modify `apps/api/prisma/schema.prisma`; create one additive migration under `apps/api/prisma/migrations/`.

**Verification:** `cd apps/api && bunx prisma validate && bunx prisma generate && bunx prisma migrate diff --from-migrations prisma/migrations --to-schema prisma/schema.prisma` → only the enum addition is reported. Prisma CLI 7 uses `--to-schema`; the diff may require a configured shadow database.

- [x] Add `PAYMENT_TERM_UNPAID` to `PurchaseOrderChangeType` and generate an additive migration containing `ALTER TYPE "PurchaseOrderChangeType" ADD VALUE IF NOT EXISTS 'PAYMENT_TERM_UNPAID';`.
- [x] Review the generated SQL; reject any table rewrite, FK/index change, or unrelated drift.
- [x] Run validate/generate and record evidence. `bunx prisma migrate diff --from-migrations prisma/migrations --to-schema prisma/schema.prisma` is blocked because `datasource.shadowDatabaseUrl` is not configured in `prisma.config.ts`; the single additive migration was manually inspected. No commit per explicit user instruction.

### Task 2: Author and test the shared unpay contract

**REQUIRED SKILL:** `module-documentation`, `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `frontend-type-safety`, `backend-testing`

**Files:** Modify `packages/shared/src/enums.ts`, `packages/shared/src/purchase/po/po.schema.ts`; test `packages/shared/src/purchase/po/po.schema.test.ts`; update `apps/api/docs/application/purchase/po/{README.md,frontend-integration.md}` and `apps/api/docs/postman/erp-flamboyan.postman_collection.json`; add `docs/testing/purchase-po-fe-uit.md` for the user-facing flow.

**Verification:** `bun test packages/shared/src/purchase/po/po.schema.test.ts && bun run typecheck` → green after RED evidence.

- [x] Add failing tests: enum accepts `PAYMENT_TERM_UNPAID`; request rejects blank/whitespace/501-char reason and unknown keys; timeline requires non-null `paid_at`/`paid_by` and nonblank reason.
- [x] Run the focused test and record RED/GREEN evidence: `bun test packages/shared/src/purchase/po/po.schema.test.ts` → 51 pass, 0 fail after implementation.
- [x] Add `RequestPurchaseOrderPaymentTermUnpaySchema` exactly as `{ expected_version: z.number().int().positive(), reason: z.string().trim().min(1).max(500) }.strict()` and its `z.input` DTO; add the enum member and typed timeline variant.
- [x] Update PO endpoint/error contract documentation and Postman entry from the approved spec; add the manual browser UIT checklist for the unpay flow. Registered `purchase_payment_term_slug` after quality review.
- [x] Re-run focused tests, root typecheck, validate Postman JSON, and record this tested working-tree contract handoff as the BE/FE fork point (explicitly no commit): typecheck pass; 51 tests pass; JSON parse + `git diff --check` pass. Spec and quality reviews passed after Postman variable fix.

### Task 3: Add RED service and race coverage

**REQUIRED SKILL:** `backend-testing`, `backend-type-safety`

**Files:** Modify `apps/api/src/test/purchase/po/po.service.test.ts`.

**Verification:** `cd apps/api && bun test src/test/purchase/po/po.service.test.ts` → red before Task 4, green afterwards.

- [x] Add cases for paid→unpaid, all/partial recalculation, immutable-state rejection (`DRAFT`, `PENDING_APPROVAL`, `CANCELLED`), `RECEIVED` success, unpaid-term `PAYMENT_TERM_NOT_PAID`, stale version, category 403, snapshot audit payload, and two concurrent unpays yielding one success/one conflict; immutable-state/stale/403 assert no mutation or audit side effect.
- [x] Add pure helper cases for zero/partial/all paid counts and zero terms.
- [x] Run the focused suite and record RED because the service exports/behavior do not yet exist; `bun test` stopped at the missing `unpayPurchaseOrderPaymentTerm` export before DB access.

### Task 4: Implement transactional unpay and shared recalculation

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Files:** Modify `apps/api/src/modules/application/purchase/po/po.service.ts`.

**Verification:** `cd apps/api && bun test src/test/purchase/po/po.service.test.ts` → all Task 3 cases green.

- [x] Export the pure `recalculatePaymentStatus(paidCount, totalCount)` and replace the duplicated expressions in amend and pay.
- [x] Implement `unpayPurchaseOrderPaymentTerm(slug, termSlug, body, actor, actorEmail)` using PO lock → category permission → DRAFT/version guards → locked term → PAID guard → term clear → paid count → guarded PO version update → `PAYMENT_TERM_UNPAID` change create.
- [x] Preserve the original paid timestamp/email in `before`; parse/map the new timeline arm and reject blank audit reason.
- [x] Run focused service tests and refactor only duplicated calculation logic. `bun test --serial src/test/purchase/po/po.service.test.ts`: 102 pass, 0 fail; `bun run typecheck`: pass. The separate migration suite had 12 pass and 2 environment-guard errors because its tests require a dedicated disposable DB at `127.0.0.1:55439/purchase_hardening_test`.

### Task 5: Add HTTP boundary, RBAC, and activity evidence

**REQUIRED SKILL:** `backend-controller-routes`, `rbac-permissions`, `backend-type-safety`, `backend-testing`

**Files:** Modify `apps/api/src/modules/application/purchase/po/{po.controller,po.route}.ts`; test `apps/api/src/test/purchase/po/po.routes.test.ts`.

**Verification:** `cd apps/api && bun test src/test/purchase/po/po.routes.test.ts` → 200, 400, 403, 404, 409, 422 and activity assertions green.

- [x] Write route tests for success, malformed/strict body (400), DRAFT domain rule (422), non-system 403, missing term (404), stale version (409), and one UPDATE activity row.
- [x] Add `unpayHandler`, reading validated param/body DTOs, calling the service, awaiting one UPDATE `logActivity`, and returning `sendSuccess(..., 200)`.
- [x] Register the PATCH route with both validators and existing `payPermissions`; run route tests. `bun test --serial src/test/purchase/po/po.routes.test.ts`: 55 pass, 0 fail; focused `unpay` integration cases: 2 pass, 0 fail; `bun run typecheck`: pass.

### Task 6: Add RED web transport coverage

**REQUIRED SKILL:** `frontend-service`, `frontend-type-safety`, `frontend-testing`

**Files:** Modify/create the existing PO service test under `apps/web/src/test/purchase/po/`.

**Verification:** `cd apps/web && bun run test -- src/test/purchase/po/po.service.test.ts` → red before Task 7, green after it.

- [x] Assert `PATCH`, encoded PO/term segments, strict request body, parsed `ResponsePurchaseOrderDTO`, and propagated transport error. `bun run test:logic -- src/test/purchase/po/po.service.test.ts`: 19 pass, 0 fail; the API client’s `ApiClientError` behavior remains covered by its existing focused tests.

### Task 7: Implement web service and action mutation

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`

**Files:** Modify `apps/web/src/features/purchase/po/po.service.ts`, `apps/web/src/features/purchase/po/use.po.ts`; test the matching service/hook files.

**Verification:** `cd apps/web && bun run test:logic -- src/test/purchase/po/po.service.test.ts src/test/purchase/po/use.po.test.tsx` → green.

- [x] Implement `unpayPurchaseOrderPaymentTerm(slug, termSlug, body): Promise<ResponsePurchaseOrderDTO>` through `apiFetch`.
- [x] Add `unpayTerm` to `useActionPurchaseOrderPayTerm` with explicit `useMutation<ResponsePurchaseOrderDTO, ApiClientError, { slug: string; termSlug: string; body: RequestPurchaseOrderPaymentTermUnpayDTO }>` and success cache invalidation. Keep 409 refetch dialog-owned so the stale notice persists until explicit user reload.
- [x] Add hook RED/GREEN tests for mutation variables, invalidation, and 409 behavior. Initial 409 review exposed a dialog reset from duplicate hook refresh; regression test failed before fix and passed after. Focused test: 19 pass; `bun run typecheck`: pass.

### Task 8: Render the guarded unpay interaction

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `webapp-testing`

**Files:** Create `apps/web/src/features/purchase/po/components/actions/unpay-term-dialog.tsx`; modify `po-payment-terms-card.tsx`, `po-detail.tsx`, `po-timeline.tsx`.

**Verification:** browser evidence records one authorised `Pay → Unpay → Pay` flow, mandatory-reason rejection, 409 recovery notice, and responsive light-mode rendering. The frontend UI SOP is explicitly light-only; dark-mode rendering is not a supported requirement.

- [x] Build the dialog from the existing correction-dialog pattern: shared Zod resolver, reset on open, target term amount/due date, mandatory textarea, conflict reload, root error, destructive submit.
- [x] Add paid-term `Batalkan Pembayaran` action only when `canPay`; keep the action disabled while unpay is pending. Backend limits the action to mutable ordered states.
- [x] Hold `unpayTarget` in PO detail, mount the dialog only for that target, and add labels for `PAYMENT_TERM_UNPAID`, `AMENDED`, `REMAINDER_CANCELLED`, `PAYMENT_TERMS_AMENDED`, and `PAYMENT_TERM_PAID` while retaining the unknown-type fallback.
- [x] Inspect live browser flow: approved seeded-master-data fixture, separate seeded approver, `Pay → Unpay`, blank-reason rejection, deliberate 409 + explicit reload, successful unpay + timeline reason, re-pay, desktop and 390px mobile. Screenshots saved/inspected under `/tmp/erp-browser-evidence/`, then removed with generated Vite/Python caches per skill cleanup; console showed expected auth-probe 401 and deliberate 409, with no 500 after applying the pending enum migration. Fixture and exact linked records cleaned up.

### Task 9: Security review fixed gates

**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`

**Files:** Review all files above; create required security evidence under the repository convention.

**Verification:** complete the required backend and frontend security evidence reviews. Present findings and pause for explicit user approval before applying findings or entering Task 10.

- [x] Review auth/category narrowing, transaction/TOCTOU handling, untrusted reason rendering, URL encoding, and no client trust boundary expansion; save `docs/superpowers/reviews/2026-09-24-purchase-v15-phase-2a-security-evidence.md` with `Status: PASS`. Repo gate passed; because it diffed `main..HEAD` only (0 source scopes), the automated scanner and evidence validator were also invoked directly on all 9 changed production paths and passed (0 findings, both scopes valid).
- [x] Present security findings and stop at the fixed gate for approval. No unresolved security findings; one 409 recovery UI defect found during QA was fixed with a failing-first regression test and verified in browser. Awaiting explicit approval before Task 10.

### Task 10: Code review fixed gates and final verification

**REQUIRED SKILL:** `backend-code-review`, `frontend-code-review`, `verification-before-completion`

**Files:** Review all implementation files above and apply only approved findings.

**Verification:** focused BE/shared/FE tests, `bun run typecheck`, `bun run check:conventions`, `bun run check:arch`, `bun run check:security`, and `git diff --check` all exit 0; browser evidence from Task 8 is current.

- [x] Run backend and frontend code reviews after the security gate is approved; present findings and pause before applying review fixes. Backend review found no issues. Frontend review found only advisory F003 (`po-detail.tsx` exceeded 400 lines); the user approved extracting receipt history into `po-receipt-history.tsx`.
- [x] After approval/fixes, re-run every focused test and the full relevant quality gates; record commands and results in this plan.
- [ ] Do not push or claim completion until required evidence and fresh verification are present. Commit only after explicit authorization.

**Task 10 verification after F003 refactor (2026-09-24):**

- `apps/web`: `bun run check:conventions` — PASS (0 errors, 0 warnings); `po-detail.tsx` is 377 lines.
- `apps/web`: `bun run check:arch` — PASS (9 tests).
- `apps/web`: `bun run typecheck` — PASS.
- `apps/web`: `bun run test:logic -- src/test/purchase/po/po.service.test.ts src/test/purchase/po/use.po.test.tsx` — PASS (38 tests).
- Root: `bun test packages/shared/src/purchase/po/po.schema.test.ts` — PASS (51 tests).
- `apps/api`: `bun test --serial src/test/purchase/po/po.service.test.ts` — PASS (102 tests); `bun test --serial src/test/purchase/po/po.routes.test.ts` — PASS (55 tests).
- `apps/api`: `bun run check:conventions` — PASS (0 errors, 0 warnings); `bun run check:arch` — PASS (20 tests).
- Root: `bun run check:security` — PASS (37 changed files, 2 security scopes); `git diff --check` — PASS.
- Browser QA: ran headed Playwright Chrome against the seeded Developer account and read-only PO detail `/purchase/po/k6-purchase-v15-idempotency`; asserted `Receipt History` is visible. 0 page errors and 0 non-auth console errors. `networkidle` did not settle, so the script waited on rendered route content and the target section. Screenshot: `/tmp/erp-browser-evidence/po-detail-live-preview.png`. No dev data was created or changed.

## Self-Review

- Spec coverage: Tasks 1–5 cover enum, contract, audit, recalculation, API/RBAC; Tasks 6–8 cover service/hook/UI/timeline; Tasks 9–10 cover fixed review gates and final verification. No Phase 3 stale-recovery/state-machine expansion is included.
- Completeness scan: each task names files, skill, operation, and verification.
- Type consistency: the request DTO is `RequestPurchaseOrderPaymentTermUnpayDTO`; every service/hook task returns `ResponsePurchaseOrderDTO`; the event is consistently `PAYMENT_TERM_UNPAID`.
- Skill audit: every code-writing task declares concrete layer skills; DB and shared contract complete before consumer tasks.

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-09-24-purchase-v15-phase-2a-payment-unpay.md`. Execution mode is `FULL EXECUTION`; executor is `Codex`.
