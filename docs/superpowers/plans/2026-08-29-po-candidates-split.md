# Split PO RM Candidates — Execution Record

> **Status:** implementation complete on `feature/po-fragrance-split`. This file
> is historical evidence, not an executable implementation plan. It intentionally
> contains no production-code snippets or expected-failure instructions; current
> code and the linked contract docs are authoritative.

## Delivered scope

The completed feature partitions PO RM candidates by active preferred supplier:

- fragrance (LOCAL or IMPORT fragrance supplier);
- general local (non-fragrance LOCAL supplier);
- general import (non-fragrance IMPORT supplier).

The legacy combined candidate list and generic supplier comparison remain. The
fragrance flow uses scoped compare/add endpoints and does not require
`purchase:po:read` or `purchase:po:create`. Generic PO create/replace derives
`GENERAL_ONLY`, `FRAGRANCE_ONLY`, or `BOTH` capability and enforces the data scope
server-side.

## Authoritative references

- Design: [`../specs/2026-08-29-po-candidates-split-design.md`](../specs/2026-08-29-po-candidates-split-design.md)
- Backend scope and exact endpoints: [`../../../apps/api/docs/application/purchase/po/README.md`](../../../apps/api/docs/application/purchase/po/README.md)
- Shared contract plus complete current FE data-layer code: [`../../../apps/api/docs/application/purchase/po/frontend-integration.md`](../../../apps/api/docs/application/purchase/po/frontend-integration.md)
- Current backend implementation: `apps/api/src/modules/application/purchase/po/candidates/`
- Current frontend implementation: `apps/web/src/features/purchase/po/candidates/`

## Staged contract gate

The candidate fork did not use the earlier broad PO contract commit. It opened
in three exact shared commits:

| Gate | Commit | Effect |
|---|---|---|
| Permission registry | `2332724` — `feat(shared): add PO candidate permissions` | Established the three RBAC keys. |
| Bucket contract | `60d9412` — `feat(shared): add PO candidate bucket schema` | Opened parallel BE/FE bucket-list work. |
| Scoped action contract | `3b6a46a` — `feat(shared): add fragrance draft action contract` | Opened parallel BE/FE scoped fragrance add work. |

The staged gate is intentional: list work depended on the bucket contract;
scoped mutation work depended on the later action contract.

## Current implementation map

### Shared contracts and permissions

- `packages/shared/src/rbac/permissions.ts`
- `packages/shared/src/purchase/po/candidates.schema.ts`
- `packages/shared/src/purchase/po/candidates/bucket.schema.ts`
- `packages/shared/src/purchase/po/candidates/action.schema.ts`

The backend bucket query is currently
`apps/api/src/modules/application/purchase/po/candidates/candidates.bucket.service.ts`.
It was initially committed under `candidates.shared.ts` in `bb7df34` and renamed
to the architecture-compliant service filename in `a66cdbc`; architecture
verification therefore applies to the current `.service.ts` file, not the
superseded filename.

### Current endpoints

| Method | Endpoint | Permission | Success |
|---|---|---|---|
| GET | `/purchase/po/candidates` | `purchase:po:read` | 200 |
| GET | `/purchase/po/candidates/:rm_slug/suppliers` | `purchase:po:read` | 200 |
| GET | `/purchase/po/candidates/fragrance` | `purchase:candidates:fragrance:read` | 200 |
| GET | `/purchase/po/candidates/fragrance/:rm_slug/suppliers` | `purchase:candidates:fragrance:read` | 200 |
| POST | `/purchase/po/candidates/fragrance/:rm_slug/add-to-draft` | fragrance read + fragrance create | 201 |
| GET | `/purchase/po/candidates/general/local` | `purchase:candidates:general:read` | 200 |
| GET | `/purchase/po/candidates/general/import` | `purchase:candidates:general:read` | 200 |

General/legacy add continues through the generic PO create/replace flow;
fragrance compare/add uses only the scoped fragrance paths listed above.

### Current symbols

| Layer | Current symbols |
|---|---|
| BE bucket query | `listCandidatesForSupplierWhere` |
| BE bucket services | `listFragranceCandidates`, `listGeneralLocalCandidates`, `listGeneralImportCandidates` |
| BE fragrance workflow | `listFragranceSuppliers`, `addFragranceCandidateToDraft` |
| FE services | `listCandidates`, `listFragranceCandidates`, `listGeneralLocalCandidates`, `listGeneralImportCandidates`, `listSuppliers`, `listFragranceSuppliers`, `addFragranceCandidateToDraft` |
| FE queries | `candidatesQueries.list`, `.fragrance`, `.generalLocal`, `.generalImport`, `.suppliers`, `.fragranceSuppliers` |
| FE read hooks | `useRmCandidates`, `useFragranceRmCandidates`, `useGeneralLocalRmCandidates`, `useGeneralImportRmCandidates`, `useRmCandidateSuppliers`, `useFragranceRmCandidateSuppliers` |
| FE actions | `useActionAddRmCandidateToPo` (general/legacy generic PO flow), `useActionAddFragranceRmCandidateToPo` (scoped flow) |
| Cache roots | `candidatesKeys.all`, `purchasePoKeys.all` |

Scoped fragrance success invalidates all candidate and PO keys. General/legacy
success invalidates all candidate keys; its composed generic PO mutations own
PO-key invalidation.

## Concurrency and scope enforcement

- Bucket rows are classified from the active preferred supplier, not from a
  client-provided bucket.
- Generic draft authorization locks sorted RM, SupplierMaterial, and Supplier
  rows transactionally before deriving capability.
- Scoped fragrance classification uses row-level `FOR SHARE` checks and returns
  only the generic 403 message `Fragrance candidate access is not permitted`.
- Since `d940cd3`, `addFragranceCandidateToDraft` serializes per
  `supplier_slug` with
  `pg_advisory_xact_lock(hashtext(namespace), hashtext(supplier_slug))`.
  `advisoryLockPrisma` owns the lock on a dedicated pool capped at five
  connections per API process, with a 30-second outer transaction timeout;
  delegated PO writes use the main pool. Same-supplier additions serialize,
  while different suppliers can proceed in parallel subject to that cap. This
  is PostgreSQL transaction advisory serialization.

See the current detail in
[`../../../apps/api/docs/application/purchase/po/README.md#transactions--concurrency`](../../../apps/api/docs/application/purchase/po/README.md#transactions--concurrency).

## Completed implementation and evidence

- [x] Permission keys and registry tests — `2332724`.
- [x] Shared bucket schema and contract tests — `60d9412`.
- [x] Backend bucket query service — `bb7df34`, finalized filename in `a66cdbc`.
- [x] Three backend bucket services/routes plus invariant and route coverage — `93023dc`, `ac51c34`, `1c26d91`, `8180ecb`.
- [x] Data-scoped generic draft authorization/capabilities — `6d8de5e`, `2859302`, `b53ac46`, `94b305b`, `c55be63`.
- [x] Scoped fragrance action contract — `3b6a46a`.
- [x] Scoped fragrance compare/add backend workflow — `48c90c2`.
- [x] Scoped per-supplier advisory serialization and race coverage — `d940cd3`.
- [x] Frontend services, query keys/options, read hooks, scoped action, and invalidation — `bd203ad`, `159de33`.
- [x] Shared candidate list, three pages, route guards/sidebar, generated route tree, and parity allowlist — `c89c11b`, `f2bfd09`, `5212a4f`, `0ba50ed`.
- [x] Candidate contract documentation reconciliation — `e299306`, `60ea640` plus this final record.

## Task 13 — Final verification record

Automatic checks below may be marked complete only from fresh output in the
final documentation reconciliation session. Production/test files are not
changed by this task.

- [x] Postman collection JSON parses successfully — fresh final-session evidence.
- [x] Strict BE/FE parity reports zero errors — fresh final-session evidence.
- [x] Documentation contradiction, placeholder, and stale-symbol scan is clean — fresh final-session evidence.
- [x] Documentation-only diff check is clean — fresh final-session evidence.
- [ ] Position assignment: manually assign and record deployment evidence:
  - Buyer fragrance: fragrance read + fragrance create.
  - Buyer general: general read + `purchase:po:read` + `purchase:po:create`.
  - Buyer combined: both bundles.
- [ ] Manual smoke: verify sidebar/routes, all three list calls, scoped fragrance
  compare/add without `purchase:po:read`, 201 add response, and unchanged legacy
  `/purchase/draft` combined card.

No production or test execution is required for this documentation-only final
reconciliation; implementation test evidence remains attached to the commits
listed above.
