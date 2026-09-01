# Category-Scoped Purchase Order RBAC

**Date:** 2026-08-31  
**Branch:** `feature/po-fragrance-split`  
**Status:** Approved design  
**Scope:** Enforce independent Purchase Order access for Fragrance, Import, and Local. Supplier RBAC remains unchanged.

## 1. Decision Summary

Purchase Orders have three mutually-exclusive access categories:

| PO category | Supplier predicate at draft creation |
|---|---|
| `FRAGRANCE` | `supplier.is_fragrance = true` |
| `IMPORT` | `supplier.is_fragrance = false AND supplier.source = IMPORT` |
| `LOCAL` | `supplier.is_fragrance = false AND supplier.source = LOCAL` |

`is_fragrance` has precedence: a fragrance supplier belongs to `FRAGRANCE` regardless of its `source` value.

The category is derived dynamically from the PO's current Supplier. It is not stored on `PurchaseOrder`: `is_fragrance` takes precedence, then `source` distinguishes Import from Local. Supplier classification changes intentionally change access to every related PO, including historical POs.

No new permission is automatically assigned to non-system positions. Positions with `is_system: true` retain universal access through the existing authorization bypass. Supplier pages and Supplier permission keys remain General/Fragrance and are explicitly out of scope.

## 2. Permission Contract

Replace the existing PO lifecycle and candidate permissions with the following flat registry keys in `packages/shared/src/rbac/permissions.ts`:

| Category | Read | Draft write | Delete draft | Order lifecycle | Receipt | Reverse receipt |
|---|---|---|---|---|---|---|
| Fragrance | `purchase:po:fragrance:read` | `purchase:po:fragrance:write` | `purchase:po:fragrance:delete` | `purchase:po:fragrance:order` | `purchase:po:fragrance:receive` | `purchase:po:fragrance:reverse` |
| Import | `purchase:po:import:read` | `purchase:po:import:write` | `purchase:po:import:delete` | `purchase:po:import:order` | `purchase:po:import:receive` | `purchase:po:import:reverse` |
| Local | `purchase:po:local:read` | `purchase:po:local:write` | `purchase:po:local:delete` | `purchase:po:local:order` | `purchase:po:local:receive` | `purchase:po:local:reverse` |

Remove after all call sites are migrated:

- `purchase:po:read`, `purchase:po:create`, `purchase:po:delete`, `purchase:po:order`
- `purchase:receipt:create`, `purchase:receipt:reverse`
- `purchase:candidates:general:read`, `purchase:candidates:fragrance:read`, and `purchase:candidates:fragrance:create`

The permission catalog response must carry enough presentation metadata to group purchase keys as **Fragrance**, **Import**, and **Local** in the existing Position Permissions dialog. Other modules retain their current grouping.

## 3. Database and Shared Contract

1. Do not add a Prisma enum, `PurchaseOrder.category` column, index, or migration.
2. Expose `category: "FRAGRANCE" | "IMPORT" | "LOCAL"` in shared PO response DTOs. It is server-derived and never accepted from a PO request body.
3. Every PO query that returns or authorizes a PO must select its Supplier's `is_fragrance` and `source`, derive the response category, and use the same result for authorization.
4. Draft create/replace resolves and locks the selected Supplier inside the existing transaction. Replace authorizes the existing PO through its current Supplier and the requested replacement through the newly selected Supplier.

## 4. Backend Enforcement

BE remains the security boundary. `is_system` bypass behavior remains unchanged.

| Operation | Authorization rule |
|---|---|
| PO list | Translate readable categories into Supplier relation predicates and query only matching rows; an actor with no category read permission receives an empty list without querying PO rows. |
| PO detail, Open-by-RM, candidate supplier comparison | Load the current Supplier classification, derive the category, then require the corresponding `read`. |
| Draft create | Resolve Supplier category inside the draft transaction, then require that category's `write`. |
| Draft replace | Authorize `write` for the existing PO's current Supplier category and the newly selected Supplier category. |
| Delete | Resolve the PO's current Supplier category and require `delete`. |
| Order, amend, cancel | Resolve the PO's current Supplier category and require `order`. |
| Create receipt | Resolve the PO's current Supplier category and require `receive`. |
| Reverse receipt | Resolve the receipt's PO and current Supplier category, then require `reverse`. |
| Candidates | Fragrance, Import, and Local endpoints each require their own category `read`; creation from a candidate uses that category's `write`. |

Route middleware must still gate every endpoint explicitly. Where the target category is data-dependent, route middleware provides authenticated entry and a service/controller-level helper performs the category permission check only after the resource is resolved. Generic 403 responses must not reveal another category's data or classification.

The old combined candidate endpoint and any UI that depended on removed general PO permissions must be migrated or removed; no legacy endpoint may remain protected by deleted keys.

## 5. Frontend UX

- The Purchase sidebar branch is visible if the actor holds at least one category `read` key.
- PO list and detail routes accept any category `read` key; the API is responsible for row filtering and detail denial.
- Candidate navigation has three siblings: **Fragrance**, **Import**, and **Local**, each guarded and sidebar-gated by its category `read` key.
- The single `/purchase/draft` page is replaced by three draft pages: `/purchase/draft/fragrance`, `/purchase/draft/import`, and `/purchase/draft/local`. Each route forces `status=DRAFT`, sends its category as a list filter, and requires the exact category `read` permission.
- The Purchase Draft sidebar entry is a parent with Fragrance, Import, and Local children. Each child is visible only with its exact category `read` permission.
- Each category draft page has a **Buat Draft** action requiring that category's exact `write` permission. Its Supplier selector shows only Suppliers currently classified into the route category; the backend still derives and authorizes the locked selected Supplier, so a stale/reclassified Supplier receives 403.
- The standalone **RM Perlu Diorder** sidebar group and pages are removed. Each category Draft page embeds its matching RM Work Order candidate card above the Draft document list, reusing the existing category candidate query, comparison dialog, and add-to-draft mutation. Legacy candidate URLs redirect to the matching Draft page; backend candidate endpoints remain internal data sources.
- `/purchase/draft` redirects to `/purchase/po` rather than guessing a category the user may not hold. Create success and draft detail back-navigation target the matching category page from the server-derived PO category.
- Create/edit, delete, order/amend/cancel, receipt, and reverse controls use the derived category on the returned PO row/detail and the matching action key. The API remains authoritative if Supplier classification changes while a page is open.
- Permission selection keeps its existing module dialog but renders Purchase Order as three distinct groups: **Fragrance**, **Import**, and **Local**, each with the six lifecycle permissions. This is presentation metadata only; all stored permission keys remain flat.
- All bypass behavior continues through `isSuperAdminAtom`; no inline wildcard or role checks are introduced.

## 6. Tests and Rollout

### Backend

- Pure classification coverage for all three Supplier predicates, including fragrance precedence over Import.
- A regression test changes a Supplier's `is_fragrance`/`source` after PO creation and verifies that list/detail/action authorization follows the new classification without mutating the PO.
- 401 without token, 403 with `is_system: false` and missing category key, and system bypass happy path.
- List filter, detail isolation, create, category-changing replace, delete, order/amend/cancel, receipt, and reverse matrices across all categories.
- Candidate endpoints and candidate-to-draft flows: correct category succeeds; every cross-category request is denied.

### Frontend

- Sidebar and route guard coverage for users holding one versus multiple category reads.
- Candidate section visibility and endpoint selection for each category.
- Three draft-route tests prove forced DRAFT+category filters, exact read guards, exact write create controls, and category-restricted Supplier options.
- Redirect/back-link tests prove `/purchase/draft` is no longer a combined list and draft create/detail navigation lands on the matching category route.
- Category-specific lifecycle control visibility on PO list/detail/receipt surfaces.
- Permission-dialog grouping regression test.

### Rollout

1. Deploy shared contract and application code together; there is no database migration.
2. System positions remain usable through `is_system`.
3. Administrators explicitly assign category permissions to every non-system buyer position after deployment; no compatibility grant is applied.

## 7. Non-goals

- Splitting Supplier RBAC/pages into Local, Import, and Fragrance.
- Wildcards, permission hierarchy, or inheritance.
- Persisting or backfilling a PO category snapshot.
- Realtime permission revocation or caching `requireActive`.

## 8. Monorepo Development Flow

The shared category response type, response schema, and permission registry in `@erp/shared` are the contract gate. Once committed, backend service/routes and frontend service/query/UI can proceed in parallel; no database task or migration gate exists.

## 9. Backend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | PO category enum and response DTO changes live in shared; API re-exports wire schemas. |
| Schema 4-pair + Iron Law (R005) | yes | Existing base PO pairs are extended; route bodies use `.pick()` and do not introduce derived exports. |
| Mutation handler logActivity (R002) | yes | Existing PO and receipt lifecycle mutations retain activity logging; no mutation bypass is introduced. |
| ≥2 mutations → $transaction (R003) | yes | Supplier classification resolution and create/replace PO mutations execute in the existing transaction. |
| Single mutation try/catch (R007) | yes | Existing single-mutation error mapping remains applied where relevant. |
| ApiResponse not c.json (R004) | yes | Controllers retain `sendSuccess`. |
| Route default export (R006) | yes | Existing Hono route modules remain default exports. |
| DB-isolation — only service touches prisma (D1) | yes | Category derivation, list filtering, and resource authorization queries stay in services. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | Extends the established shared schema → service → controller → route structure without new cross-feature service imports. |
| Index design (backend-database) | N/A | No PO category column is added. Existing Supplier indexes on `is_fragrance` and `source` support dynamic classification; query-plan verification is required before adding any further index. |
| Raw SQL safety (backend-service §B) | yes | Existing PO and Supplier lock queries stay parameterized and typed; no migration SQL is introduced. |
| HTTP status codes (backend-controller-routes) | yes | Reads use 200; create uses 201; validation is 400; absent category permission is 403. |
| Type safety — no any, Record<string, any>, bare Function (R001) | yes | Uses concrete category/permission DTOs and typed Prisma rows. |
| No z.coerce.* — strict contract + shared validated boundary helpers (R009/F007) | yes | Category is response-only; no coercion is introduced. |
| Testing — unit + integration (backend-testing) | yes | Auth matrix, dynamic Supplier reclassification, filtering, and lifecycle coverage are specified above. |
| Import pipeline (backend-import-pipeline) | N/A | No import pipeline changes. |
| Export CSV (backend-export-csv) | N/A | No export changes. |

## 10. Frontend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | yes | Shared category and permission types are used throughout. |
| Return type `unknown` — use specific DTO (F006) | yes | Services/hooks retain concrete shared PO DTO returns. |
| Mutation-hook naming (F002) | yes | Existing lifecycle mutations remain in `useActionPurchaseOrder`/receipt action hooks. |
| Component ≤400 lines (F003, advisory) | yes | Permission grouping is a focused dialog transformation; PO controls remain in existing focused components. |
| useMutation explicit generic (F004) | yes | Category-aware lifecycle mutations keep explicit response/error/request generics. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | yes | UI imports shared PO category/DTOs directly. |
| No z.coerce.* — strict contract, FE converts at form boundary (F007, BLOCKING) | yes | No new request field or coercion is introduced. |
| No cross-feature .service.ts import (FS1) | yes | PO feature owns PO transport; only query/hooks/types are shared where already permitted. |
| Layer direction (FL1-FL3) | yes | Shared contract → service → queries → hooks → UI/route guards. |
| Leaf-prefix naming (FN1) | yes | Existing PO/candidates file naming is retained. |
