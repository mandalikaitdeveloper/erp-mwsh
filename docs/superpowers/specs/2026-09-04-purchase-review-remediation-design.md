# Purchase BE & FE Review Remediation Design

## Goal

Resolve approved findings 1–8 from the Purchase deep review without changing
the unrelated frontend hardening findings 9–18. The remediation must preserve
purchase financial data, enforce identical candidate authorization policy,
improve audit/type/error correctness, and leave route-level regression
coverage for the critical workflows.

## Scope

- Backend: `apps/api/src/modules/application/purchase/**`
- Frontend: `apps/web/src/features/purchase/**` and
  `apps/web/src/app/(application)/purchase/**`
- Shared contract: `packages/shared/src/purchase/**`
- Tests: Purchase backend route/service tests and affected frontend tests.

Explicitly out of scope: receipt NaN/negative validation, query permission
gating, print `noopener`/inline script hardening, payment-term active-row UX,
conflict reload messaging, and receipt form state consolidation (findings
9–18).

## Architecture and Data Flow

### Candidate draft preservation

`addCandidateToDraft` will continue to use the existing locked draft flow and
`replaceDraft` boundary. When an existing draft is found, it will map the
current response's `charges` and `payment_terms` into the replacement input.
The existing item merge and optimistic version check remain unchanged. A new
candidate therefore changes only item data; charges, payment terms, and the
resulting financial total are retained and recalculated by the existing
replacement logic.

If the current response shape cannot be passed directly to the request shape,
the conversion will be a small local mapping at the candidate-draft service
boundary. No new abstraction or parallel replacement path is introduced.

### Candidate authorization

Extract the candidate-scope assertion into the existing candidate-draft
service module (or the smallest shared candidate helper permitted by layer
rules). Supplier comparison for Fragrance, Local, and Import will execute the
assertion inside a transaction before reading supplier comparison data. The
scope rules remain:

- Fragrance: exactly one preferred supplier with `is_fragrance = true`.
- Local: exactly one preferred supplier with `is_fragrance = false` and
  `source = LOCAL`.
- Import: exactly one preferred supplier with `is_fragrance = false` and
  `source = IMPORT`.

Invalid or out-of-scope RM access returns the same forbidden behavior as the
existing Fragrance flow. The supplier comparison query itself remains
parameterized and filtered by the same scope.

### Audit and type correctness

Receipt reversal will use the project-supported mutation audit action that
represents an update/correction, while retaining its distinct description and
201 response semantics unless existing project conventions require otherwise.

The purchase timeline payload will use a concrete discriminated union based
on the shared Purchase Order timeline contract. JSON boundary values will be
validated before entering the service domain logic; no lazy `unknown` remains
in exported domain payloads.

### Prisma errors and master prices

Each reviewed single-record mutation will explicitly document whether an
invariant makes Prisma failure impossible. Where a not-found or duplicate
race is possible, the operation will be wrapped with the repository's Prisma
error mapper, preserving project status conventions (duplicate → 400,
not-found → 404). The master-price updates will use the smallest existing
batch/bulk pattern that avoids sequential awaits and raw string concatenation,
while remaining inside the current transaction and preserving update values.

## Frontend Schema Migration

Action dialogs will import the shared Purchase request schema directly and
derive consumer-specific subsets with `.pick()`/`.required()` at the dialog
consumer boundary. Only UI-only fields may remain in a local form schema.
The wire payload passed to services will remain typed from shared DTOs.

Affected consumers:

- cancel dialog: shared cancellation request fields;
- amend dialog: shared header-only amendment fields;
- receipt dialog: shared receipt request fields, with only UI display state
  outside the wire schema.

## Testing Strategy

Tests are written first and must fail against the current behavior.

### Backend service/regression tests

- Add candidate to a draft containing charges and payment terms; assert both
  children and total remain unchanged except for the intended item change.
- Supplier comparisons for Local and Import reject an RM outside their
  candidate scope.
- Receipt reversal records the selected audit action.
- Timeline mapping/response remains valid under the concrete union.
- Reviewed Prisma error paths return the expected application errors.
- Master-price updates preserve all target prices for multi-item drafts.

### Backend route integration tests

Using the real test database/Redis and `app.request()`, cover the critical
Purchase routes with explicit HTTP status assertions:

- 401 and 403 for each candidate category;
- candidate category isolation;
- draft create, replace, delete;
- add candidate while preserving charges/payment terms;
- receipt idempotency and reversal authorization;
- stale-version conflict;
- expected 400/401/403/404/409/201/200 statuses.

Fixtures use the existing test setup identities and unique prefixes; no global
Prisma mocks are introduced.

### Frontend tests

Update/add focused Vitest tests for the migrated schemas and ensure affected
dialogs still submit the same valid wire payload. Existing Purchase frontend
tests remain the primary verification; no broad test-runner redesign is part
of this change.

## Monorepo Development Flow

The shared contract is already present and does not require a contract change.
Backend and frontend work are independent tracks after this design: backend
service/controller/test changes do not block frontend schema consumer changes.
Tests and final gates run after both tracks land.

## SOP Compliance — Backend

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | No new wire schema; affected contracts remain shared. |
| Schema 4-pair + Iron Law (R005) | yes | No derived schema exports; consumer derivation stays inline. |
| Mutation handler logActivity (R002) | yes | Reversal audit action is corrected, and all mutation handlers retain logging. |
| ≥2 mutations → `$transaction` (R003) | yes | Draft replacement and scope reads remain transaction-safe; no cross-table writes are split. |
| Single mutation try/catch (R007) | yes | Reviewed single-record Prisma operations use the existing mapper where failure is possible. |
| ApiResponse not `c.json` (R004) | yes | Existing controllers continue using `sendSuccess`. |
| Route default export (R006) | yes | Existing route exports remain unchanged. |
| DB-isolation — only service touches Prisma (D1) | yes | Authorization and bulk updates stay in services. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | Helper extraction remains within the candidate service boundary and avoids cycles/cross-feature service imports. |
| Index design (backend-database) | N/A | No schema columns or query predicates are added. |
| Raw SQL safety (backend-service §B) | yes | Existing tagged SQL and explicit row types are retained. |
| HTTP status codes (backend-controller-routes) | yes | Existing 201/200 and conflict/error mappings are preserved and tested. |
| Type safety — no any, `Record<string, any>`, bare Function (R001) | yes | Timeline and Prisma rows use concrete types; no escape-hatch types are added. |
| No `z.coerce.*` — strict contract + shared helpers (R009/F007) | yes | No coercion is introduced. |
| Testing — unit + integration (backend-testing) | yes | Regression service tests and `app.request()` route tests are required. |
| Import pipeline (backend-import-pipeline) | N/A | No import worker or endpoint is changed. |
| Export CSV (backend-export-csv) | N/A | No export endpoint is changed. |

## SOP Compliance — Frontend

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Type safety — no any, as any, `Record<string, any>`, bare Function (F001) | yes | Schema migration uses shared DTOs and adds no unsafe casts. |
| Return type `unknown` — use specific DTO (F006) | yes | Existing service return types remain shared DTOs. |
| Mutation-hook naming (F002) | yes | No hook renaming; existing action/form hook conventions remain intact. |
| Component ≤400 lines (F003, advisory) | yes | Dialog changes remain within existing component boundaries. |
| Explicit `useMutation` generic (F004) | yes | No mutation hook changes omit generics. |
| No schema mirror — import from `@erp/shared` (F005, BLOCKING) | yes | Cancel, amend, and receipt wire schemas consume shared schemas directly. |
| No `z.coerce.*` — strict contract (F007, BLOCKING) | yes | No coercion is introduced; request values remain strict. |
| No cross-feature `.service.ts` import (FS1) | yes | Schema-only imports do not cross service boundaries. |
| Layer direction (FL1-FL3) | yes | Dialogs consume shared schema and existing hooks/services without reversing layers. |
| Leaf-prefix naming (FN1) | yes | No new files are needed unless an existing form-only schema requires one. |
