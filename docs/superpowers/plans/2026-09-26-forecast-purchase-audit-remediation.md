# Forecast & Purchase Audit Remediation Plan

> **Execution mode:** FULL EXECUTION — confirmed by the user on 2026-09-26.
>
> **Scope decision:** `manual_reason` remains optional by product decision. No worktree is required; execute in the current `feature/forecast-fg-grouped-lists` checkout.

## Objective

Resolve the actionable gaps found in the Forecast and Purchase audit while preserving the approved Purchase Phase 2a behaviour. The scope is limited to:

1. moving Forecast bootstrap-confirm validation to the canonical shared contract;
2. enforcing PO approval separation of duties for correction requests;
3. making Purchase documentation match the implemented unpay state rule;
4. removing two unsafe frontend search-result casts and one empty backend import.

No Prisma migration or permission-registry change is required: the affected fields,
routes, and permission gates already exist.

## Layer applicability

| Layer | Applicable | Planned action |
| --- | --- | --- |
| Database | No | Existing PO approval and status fields are sufficient. |
| Shared schema / DTO | Yes | Add and export the canonical bootstrap-confirm request schema and DTO. |
| Backend service | Yes | Apply the existing approve-actor SOD predicate to correction requests. |
| Controller / routes | Yes | Consume the shared bootstrap-confirm schema and DTO; remove empty import. |
| Frontend data / UI | Yes | Rely on TanStack Router's inferred search type, without casts. |
| RBAC | Review | Existing category-scoped `purchase:po:<category>:approve` gates remain the authorization boundary; service enforces creator/submitter separation of duties. |
| Documentation | Yes | Correct the unpay status rule in the canonical Purchase PRD and business flow. |

## Task 1 — Canonical Forecast bootstrap-confirm contract

**Files**

- Modify: `packages/shared/src/forecast/settings/bootstrap.schema.ts`
- Modify: `apps/api/src/modules/application/forecast/settings/settings.route.ts`
- Modify: `apps/api/src/modules/application/forecast/settings/settings.controller.ts`
- Test: `packages/shared/src/forecast/settings/settings.schema.test.ts`
- Test: `apps/api/src/test/arch/forecast-settings-contract-boundary.test.ts`

**TDD**

1. Add a shared-index regression test that fails while the canonical confirm schema is not exported.
2. Add a backend architecture regression test that fails while the route creates a local Zod request schema.
3. Run these focused tests and confirm the red state.
4. Add `RequestForecastBootstrapConfirmSchema` and its input DTO in the shared bootstrap schema.
5. Replace the local route schema with the shared one; type the controller from its shared DTO.
6. Extend contract coverage for valid and invalid confirm payloads; rerun focused tests.

## Task 2 — PO correction separation of duties

**Files**

- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts`
- Test: `apps/api/src/test/purchase/po/po.approval.test.ts`
- Test: `apps/api/src/test/purchase/po/po.routes.test.ts` if the existing route fixture can cover the direct endpoint safely

**TDD**

1. Add a service regression test proving that the original PO creator and approval submitter both receive 403 when requesting correction.
2. Run the focused test and confirm the red state.
3. Mirror the existing approve-path identity comparison in `requestPurchaseOrderCorrection`, before any update.
4. Rerun the focused test, then the PO approval and route suites.

## Task 3 — Purchase unpay contract documentation

**Files**

- Modify: `docs/App/purchase/PRD.md`
- Modify: `docs/App/purchase/business-flow.md`

**Verification**

1. Document that unpay permits `ORDERED`, `PARTIALLY_RECEIVED`, and `RECEIVED`.
2. Document that `DRAFT`, `PENDING_APPROVAL`, and `CANCELLED` are rejected.
3. Search the canonical Markdown docs for the superseded statement that status is not a prerequisite.

## Task 4 — Type-safety and hygiene

**Files**

- Modify: `apps/web/src/features/forecast/use.forecast.ts`
- Modify: `apps/web/src/features/forecast/rm/use.rm.ts`
- Modify: `apps/api/src/modules/application/forecast/run/run.route.ts`

**Verification**

1. Remove only the two unnecessary `as z.infer<...>` casts.
2. Remove the empty route import.
3. Run frontend type checking and the focused Forecast frontend tests; run backend type checking.

## Verification and gates

1. Run focused shared, backend PO, backend route/architecture, and frontend Forecast tests.
2. Run relevant backend/frontend type checks and workspace lint checks allowed by the repository scripts.
3. Run the backend and frontend security reviews and stop for the mandatory FULL EXECUTION security-gate approval before any post-review change.
4. After approval and any remediation, run backend and frontend code reviews; stop for the mandatory code-review approval before post-review changes.
5. Run the final verification matrix and report only evidenced results.

## Execution results

All four remediation tasks are implemented. `manual_reason` remains optional.
The security reviews found no new security issues in the remediation diff.
The code-review suggestion to distinguish correction from approval in the SOD
error message was approved, applied, and verified by a service assertion.

| Verification | Observed result |
| --- | --- |
| Shared Forecast settings contracts | 38 passed |
| Forecast shared-contract architecture regression | 1 passed |
| PO approval service suite | 16 passed |
| PO route suite, including correction HTTP 403 | 58 passed |
| Forecast FG/RM hooks | 33 passed |
| Forecast settings routes and bootstrap | 56 passed |
| API and Web typecheck | Passed |
| API, Web, and shared convention checks | Each: 0 errors, 0 warnings |
| Diff whitespace check | Passed |

Database-backed tests ran outside the sandbox against the configured test
PostgreSQL and Redis. Earlier sandbox connection refusals were an execution
environment limitation, not evidence that the local services were down.

Evidence limitation: the initial shared-contract test was observed failing
before implementation. The initial PO and architecture runs were blocked by
sandbox connectivity, so a pre-fix assertion failure was not observed for those
tests; their post-fix assertions passed. Do not claim a complete RED/GREEN cycle
for those cases.

This verification covers the remediation scope, not a full monorepo test run or
browser E2E certification. No migration was needed. K6 and TestSprite were
skipped because they were not requested. No commit or push was performed.
