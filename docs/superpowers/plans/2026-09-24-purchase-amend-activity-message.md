# Purchase Amend Activity Message Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the one activity-log row written for a payment-term amendment distinguishable from a header-only PO amendment, without creating a duplicate audit row.

**Architecture:** The controller branches only its existing `logActivity` description on `body.payment_terms !== undefined`, precisely matching the service condition that writes `PAYMENT_TERMS_AMENDED`. It does not change the service return type, transaction, activity timing, DTO, or UI.

**Tech Stack:** Bun, Hono, Prisma-backed route integration tests.

**Spec:** `docs/superpowers/specs/2026-09-24-purchase-amend-activity-message-design.md`

## Execution Context
- Execution mode: `FULL EXECUTION`
- Executor: `Codex`
- Branch/base: `feature/purchase-v15-phase2` ← `main`

## Global Constraints
- Exactly one `logging_activity` row per amend request; never add another log call for `PAYMENT_TERMS_AMENDED`.
- The branch predicate is `body.payment_terms !== undefined`, not truthiness/length; an explicit empty array is still the terms-amend path.
- Do not move activity writing into a transaction (A3-4 is deferred), modify timeline/change payloads, service return type, schema, route, status codes, or frontend.

## SOP Compliance — Backend

| Rule (ID) | Applies? | Plan enforcement |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | N/A | No schema change. |
| Schema 4-pair + Iron Law (R005) | N/A | Existing request/response unchanged. |
| Mutation handler logActivity (R002) | Yes | Existing single log call remains, with a precise description. |
| ≥2 mutations → `$transaction` (R003) | N/A | Existing service transaction untouched. |
| Single mutation try/catch (R007) | N/A | No Prisma operation. |
| ApiResponse not `c.json` (R004) | Yes | Existing `sendSuccess` remains. |
| Route default export (R006) | N/A | No route edit. |
| DB-isolation — only service touches prisma (D1) | Yes | Controller imports no Prisma. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | No import/module edge changes. |
| Index design (backend-database) | N/A | No data path change. |
| Raw SQL safety (backend-service §B) | N/A | No SQL. |
| HTTP status codes (backend-controller-routes) | Yes | Existing 200/400/409 behavior retained. |
| Type safety — no `any`, `Record<string, any>`, bare `Function` (R001) | Yes | Existing validated DTO provides the optional property. |
| No `z.coerce.*` (R009/F007) | N/A | No schema change. |
| Testing — unit + integration (backend-testing) | Yes | Two route tests are RED before controller edit. |
| Import pipeline (backend-import-pipeline) | N/A | No import. |
| Export CSV (backend-export-csv) | N/A | No export. |

## Frontend SOP Compliance

N/A — this is a backend-controller message-only change; no frontend file changes.

### Task 1: Add route regressions for the two amend forms

**REQUIRED SKILL:** `backend-testing`, `backend-type-safety`

**Files:** Modify `apps/api/src/test/purchase/po/po.routes.test.ts`.

**Verification:** `cd apps/api && bun test src/test/purchase/po/po.routes.test.ts` → T1/T2 red before Task 2 and green after.

- [ ] Add payment-terms amend test asserting activity count increases by exactly one and newest UPDATE description includes `termin pembayaran`.
- [ ] Add header-only amend test asserting count increases by exactly one and description does not include that phrase.
- [ ] Use real PO/activity fixtures and capture baseline count before each request.

### Task 2: Select the accurate existing activity description

**REQUIRED SKILL:** `backend-controller-routes`, `backend-type-safety`, `backend-testing`

**Files:** Modify `apps/api/src/modules/application/purchase/po/po.controller.ts`.

**Verification:** `cd apps/api && bun test src/test/purchase/po/po.routes.test.ts && bun run typecheck` → green.

- [ ] Compute the description from `body.payment_terms !== undefined`: terms path says `Purchase Order di-amend (termin pembayaran)`; otherwise retain `Purchase Order di-amend`.
- [ ] Pass that single description to the existing awaited `logActivity`; retain the same service call and `sendSuccess` response.
- [ ] Run focused regression tests and typecheck.

### Task 3: Review the one-row invariant

**REQUIRED SKILL:** `backend-code-review`, `backend-security-review`, `verification-before-completion`

**Files:** Review controller/test diff.

**Verification:** `cd apps/api && bun test src/test/purchase/po/po.routes.test.ts`; root `bun run check:security && git diff --check` → exit 0.

- [ ] Verify there is one and only one activity call, no service/result wrapper change, and no activity reason is rendered from untrusted text.
- [ ] Record review and fresh test evidence.

## Self-Review

Tasks directly implement T1/T2, exact service-aligned predicate, one-row invariant, and all scope fences from the spec.

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-09-24-purchase-amend-activity-message.md`. Execution mode is `FULL EXECUTION`; executor is `Codex`.
