# Purchase Review Remediation Design

**Goal:** Resolve every actionable Purchase review finding while preserving the
strict shared contract, inventory audit trail, and existing permission model.

## Scope

This remediation covers the Purchase Order, receipt, candidate, supplier, and
Purchase frontend feature code. It includes the critical, suggestion, and
actionable hygiene findings from the 2026-08-25 full review. It excludes new
business modules, new dependencies, and unrelated refactors.

## Decisions

### Server invariants

- Amend is a full-document operation: its item list must contain every existing
  PO item exactly once. This prevents totals and status being derived from a
  partial subset.
- Cancellation rejects duplicate PO-item and duplicate work-order allocation
  targets before any write. Service-level accumulation remains the authority
  for HTTP callers and direct service callers.
- Only open commitments (`DRAFT`, `ORDERED`, `PARTIALLY_RECEIVED`) block a raw
  material from a new PO. Candidate selection is additionally limited to the
  requested planning period.
- Ordering re-locks and verifies the supplier and all raw materials are active.
- A receipt can record `qty = 0` only when a positive `missing_qty` is present.
  Missing quantity stays historical/audit data and does not make stock
  movements. Over-receipt remains permitted for a documented supplier delivery
  exception, but is capped by an explicit business tolerance.
- Reversal policy is explicit: only stock-bearing receipt lines are reversible;
  reversals post in the current period and are documented as a current-period
  correction rather than a historical-period mutation.

### Contract and database

- All request/response rules remain in `packages/shared`; backend continues to
  re-export them and frontend consumes them directly.
- Detail timelines are assembled before `ResponsePurchaseOrderSchema.parse`, so
  the complete response is runtime validated.
- Quantity, manual quantity, and unit price each use a schema expressing their
  own rule: two-decimal nonnegative quantities; a nonnegative price, including
  zero-price samples.
- Receipt stock-row creation uses an atomic upsert/`ON CONFLICT` path so a
  concurrent inventory writer cannot turn a valid receipt into an unhandled
  unique violation.
- Add only indexes required by confirmed PO search and sort predicates: trigram
  indexes for PO item code/name search and deterministic b-tree indexes for PO
  `total_amount` and `(created_at, id)` sort paths. The migration records them.

### Frontend behavior

- The cancel dialog submits only selected positive cancellations and surfaces
  validation errors; zero-value rows remain visual defaults only.
- Receipt dates use Asia/Jakarta calendar date, not UTC ISO slicing.
- Draft deletion requires confirmation and renders mutation failures.
- PO search debounces URL updates, resets page on committed search, and retains
  prior list data while the next result loads.
- Supplier data loads only while its filter dialog is open. Form source changes
  clear incompatible work-order selections. PO line rendering uses stable
  `useFieldArray` keys.
- Existing `-lazy` modules become genuine dynamic boundaries or are renamed;
  dead production-only code is deleted rather than retained.

## Data and control flow

1. Frontend converts input strings to strict numbers at the component boundary
   and submits shared DTO-shaped JSON.
2. Route validation applies shared request schemas. Controllers remain thin and
   derive the actor from the authenticated request.
3. Services lock the PO and related rows, validate lifecycle invariants, then
   make all cross-table changes inside one transaction.
4. Receipt posting stores receipt history for every selected line. It creates
   stock movements and stock balance changes only for lines with `qty > 0`.
5. Service mappers create complete DTO-shaped payloads and validate them with
   their shared response schema before returning.
6. TanStack Query mutation hooks invalidate affected list/detail/candidate and
   forecast keys. List queries retain the prior page during a key transition.

## Error behavior

- Invalid document shape, duplicate cancellation targets, inactive supplier/RM,
  out-of-range quantities, contradictory list flags, and incomplete amend
  payloads return validation errors before mutation.
- Optimistic version conflicts remain 409 with refresh UX.
- Stock-row uniqueness races are resolved atomically, not exposed as 500.
- Confirmation cancellation leaves a draft untouched. Failed deletion surfaces
  the backend message to the user.

## Testing

- Backend service tests cover partial-amend rejection, duplicate cancellations,
  reordering an RM after receipt, inactive order dependencies, receipt stock
  upsert race, over-receipt tolerance, reversal-period policy, response timeline
  validation, list/filter edge cases, and pagination boundaries.
- Shared tests cover zero-price samples, two-decimal manual quantities, and
  response nullability/strictness.
- Frontend tests cover partial cancellation submission, WIB default date,
  delete confirmation/error, debounce/retained list behavior, source switching,
  lazy boundary behavior, and filter fetch gating where practical.
- Finish with Purchase-focused suites plus API/web/shared gates from
  `docs/conventions/`, `bunx turbo run gate`, and `bun run check:parity --strict`.

## SOP Compliance — Backend

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | Yes | Quantity, receipt, and PO response corrections are made only in `packages/shared`; API schema files remain re-exports. |
| Schema 4-pair + Iron Law (R005) | Yes | Existing base-pair exports remain; action shapes are derived locally with `.pick()` and no `RequestCreate*`/`RequestUpdate*` exports are added. |
| Mutation handler logActivity (R002) | Yes | No new mutation route is added; existing audited handlers remain unchanged except behavior covered by service tests. |
| ≥2 mutations → $transaction (R003) | Yes | Amend, order, cancel, receipt, and reversal cross-table writes remain in their existing transactions. |
| Single mutation try/catch (R007) | Yes | New conflict-sensitive stock-row write is atomic within the receipt transaction rather than a standalone unguarded mutation. |
| ApiResponse not c.json (R004) | Yes | Controllers are not expanded; existing `ApiResponse.sendSuccess` remains. |
| Route default export (R006) | Yes | No route structure change. |
| DB-isolation — only service touches prisma (D1) | Yes | Prisma and raw SQL changes stay in Purchase services. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | No new layer, repository, upward import, or cross-feature service import; shared status types replace the one service-to-service type edge if changed. |
| Index design (backend-database) | Yes | Migration adds indexes only for PO `where`/`orderBy`: item code/name search, `total_amount`, and `(created_at,id)`. |
| Raw SQL safety (backend-service §B) | Yes | SQL stays tagged/parameterized; dynamic identifiers remain module constants; raw query rows stay explicitly typed. |
| HTTP status codes (backend-controller-routes) | Yes | Existing validation/conflict/not-found mappings are retained and route tests assert them. |
| Type safety — no any, Record<string, any>, bare Function (R001) | Yes | Concrete DTOs, Prisma row types, and Zod parsing are used; no unsafe casts added. |
| No z.coerce.* — strict contract + shared validated boundary helpers (R009/F007) | Yes | JSON schemas use strict numbers; forms explicitly use `Number()` and URL values keep boundary helpers. |
| Testing — unit + integration (backend-testing) | Yes | New service regression tests and route-level behavior tests use the real test DB/Redis conventions. |
| Import pipeline (backend-import-pipeline) | N/A | No import endpoint or worker changes. |
| Export CSV (backend-export-csv) | N/A | No export endpoint changes. |

## SOP Compliance — Frontend

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | Yes | Existing concrete DTO/form types are retained; no unsafe escape hatch is introduced. |
| Return type `unknown` — use specific DTO (F006) | Yes | New helpers infer or declare concrete values, not exported `unknown`. |
| Mutation-hook naming (F002) | Yes | Existing `useAction*` mutations remain; no new mutation hook is needed. |
| Component ≤400 lines (F003, advisory) | Yes | The editor uses existing primitives and targeted extraction only if required to keep modifications readable. |
| useMutation explicit generic (F004) | Yes | Existing mutation calls retain their explicit DTO/error/request generics. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | Yes | Receipt dialog derives from the shared receipt schema; no local wire-contract `z.object` remains. |
| No z.coerce.* — strict contract, FE converts at form boundary (F007, BLOCKING) | Yes | Form controls convert values via `Number()` before request submission. |
| No cross-feature .service.ts import (FS1) | Yes | Query/hook reuse stays within allowed `.queries.ts` or DTO imports. |
| Layer direction (FL1-FL3) | Yes | UI-only changes do not invert schema/service/query/hook imports. |
| Leaf-prefix naming (FN1) | Yes | Existing file names are retained or misleading `-lazy` names are removed without new dotted-compound modules. |
