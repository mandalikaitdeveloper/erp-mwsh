# Integration — Purchase orders for integration clients

> **Removed** (item slice S4-1, BR19): the endpoints, scopes, contract, and tests are gone; the paths answer 404. See [PO and QC on items](../../purchase/po-qc-items/README.md). This folder stays as history.

Status: implemented on branch `feature/integration-purchase-order` (not merged) · Plan: [2026-11-05-integration-purchase-order](../../../plans/2026-11-05-integration-purchase-order.md)
Owner modules: integration `apps/api/src/modules/integration/purchase-order/`; contract `packages/shared/src/integration/purchase-order/`, `packages/shared/src/integration/scope.ts`; read-only reuse of purchase `apps/api/src/modules/application/purchase/internal/`; web `apps/web/src/features/integration-client/`
Base path: `/api/integration/v1/purchase-orders` (API key)
Related: consumer contract v1 in repo `iqc-mandalika`, `docs/integration/erp-purchase-order-api.md` on branch `feature/erp-po-sync` (locked 2026-11-05; this design changes its scope, see [SOP decisions](#sop-decisions)); ERP consumer guide [`docs/integration/README.md`](../../../integration/README.md)
Files: [flow](flow.md) · [api](api.md) · [ui](ui.md)

## Purpose

The QC app (QC Kedatangan) records each arrival against a PO line from the ERP. It needs the open POs, their RM lines, and the open quantity per line. Integration API v1 has no PO endpoint. This feature adds two read-only endpoints. It also adds one scope per PO category (fragrance, import, local). The client dialog shows them as one "Purchase order (baca)" group, so an admin chooses one or more PO categories for each integration client.

## Codebase findings

- Exists: Integration API v1 with API-key auth, a rate limit per client, and the scope gate (`apps/api/src/modules/integration/integration.routes.ts:12-29`, `apps/api/src/middleware/integration-scope.ts:6-12`). `requireScope` checks one scope only (`integration-scope.ts:6`).
- Exists: the scope registry holds three scopes (`packages/shared/src/integration/scope.ts:4`). `scopes` is a text array on the client (`apps/api/prisma/schema.prisma:1868`), so a new scope needs no migration.
- Affected: the client dialog renders every registry scope as one flat check box (`apps/web/src/features/integration-client/components/integration-client-form-dialog.tsx:91-105`). The PO group needs the dialog to render the three PO scopes apart. Unticking stock write already clears its outlet chips (`:99-100`): the same pattern fits the group. The labels are a `Record` over every scope (`integration-client.labels.ts:5`), so the web typecheck fails until each new scope has a label.
- Exists: the shared client schema needs at least one scope of any kind (`packages/shared/src/integration/client/client.schema.ts:22`). The form schema extends it with form-only fields (`apps/web/src/features/integration-client/integration-client-form.schema.ts:13-17`).
- Exists: the PO category is derived, not stored. `derivePurchaseOrderCategory` gives `FRAGRANCE` for a fragrance supplier, else `IMPORT` or `LOCAL` from the supplier `source` (`apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts:82-85`). `supplierCategoryWhere` filters suppliers by a list of categories (`:112-116`).
- Exists: the user permission keys split PO access by the same three categories (`packages/shared/src/rbac/permissions.ts:123-161`).
- Affected: a supplier update can change `source` between `LOCAL` and `IMPORT` (`apps/api/src/modules/application/suppliers/supplier.service.ts:149`). The category of every PO of that supplier moves with it.
- Reuse: open quantity from `supplierCoverageCtes` (`purchase/internal/purchase.coverage.shared.ts:21`) and `deriveSupplierCoverage` (`purchase.coverage.utils.ts:29`). Do not use `loadSupplierCoverage` (`purchase.coverage.shared.ts:160`): it joins `qc_*` tables. Other modules already import these files: `forecast/rm/internal/rm-open-po.shared.ts:2`, `qc/incoming/incoming.service.ts:14`.
- Reuse: keyset page helper `nextPage` (`apps/api/src/lib/integration-catalog.ts:63`) and the full-mode cursor (`packages/shared/src/integration/catalog/catalog.schema.ts:28`). `catalogListArgs` assumes `deleted_at` (`integration-catalog.ts:14`, `:36`); `purchase_orders` has none.
- Exists: `po_number` is unique (`schema.prisma:1156`). Only the approval writes it (`purchase/po/approval/approval.service.ts:79`), so it never changes after approval. `slug` is unique (`schema.prisma:1155`).
- Exists: the precedent for a per-client limit with one refusal for "unknown" and "not yours" is the outlet set of `integration:stock:write` (`apps/api/src/modules/integration/stock-document/stock-document.service.ts:105-114`).
- Affected: the docs panel parser throws when a `GET` 200 response has no `data.items` (`apps/web/src/features/integration-client/integration-docs.openapi.ts:115-118`). The detail endpoint returns one object, so the client detail page breaks without a parser change. The panel maps one tag to one scope (`components/integration-docs.tsx:22-26`).
- Affected: the OpenAPI document lists every integration route (`apps/api/src/lib/integration-openapi.ts:232-236`, S24, `apps/api/src/test/integration/openapi.test.ts`).
- Reference (QC `iqc-mandalika`, branch `feature/erp-po-sync`): after a complete run, QC asks the detail of every PO that it holds open and did not see, including POs the ERP already closed (`apps/qc-api/src/modules/erp/po/erp-po-sync.service.ts:267`). A detail 404 closes the PO in QC; more than 3 detail 404s fail the run with `SYNC_GUARD` (`:229-231`); any other error fails the run (`docs/modules/erp/README.md` BR4, BR17). QC stores the category of each PO (`apps/qc-api/prisma/schema.prisma:74`) and updates it when the PO appears on a list page or when a detail returns it closed (`erp-po-sync.service.ts:148`, `:251`). A PO that QC holds open and no longer sees keeps its last stored category. QC parses with plain Zod objects, so it drops unknown fields (`packages/shared/src/erp/po/erp-po.contract.ts:49`, `:73`). QC code does not name the scope.
- Not found: a PO endpoint in Integration API v1; a client field that limits PO categories.
- Recommendation: build contract v1 as written, with one change: three scopes, one per PO category, instead of `integration:purchase-order:read`. Filter list and detail by the categories the client holds. Keep them as registry scopes, so no migration exists. Show them as one group in the existing dialog (user decision 2026-11-05).

## Actors and permissions

| Actor | Can | Permission key / scope | Scope (S05) | Status |
|---|---|---|---|---|
| Integration client (QC app) | List open POs; read one PO by number | `integration:purchase-order:fragrance:read`, `integration:purchase-order:import:read`, `integration:purchase-order:local:read` (any one) | POs of the categories it holds | implemented |
| Integration admin | Tick the "Purchase order (baca)" group and one or more PO categories in the client dialog | `system:integration:manage` (existing) | all clients | implemented |
| Integration admin | Read the scopes and the docs panel of a client | `system:integration:read` (existing) | all clients | implemented |

No new user permission key.

## Scope

In scope:
- Three scopes and their labels; one "Purchase order (baca)" group with three sub check boxes in the client dialog.
- `GET /purchase-orders` (open POs, cursor pages) and `GET /purchase-orders/{po_number}`.
- OpenAPI, the docs panel (detail endpoint and the any-of-three scope badge), the consumer guide, the smoke script, and Postman.

Out of scope:
- QC to ERP notifications (`ON_PROGRESS_QC`, `LOLOS`, `HOLD`) that change RM stock. They write stock, so they need their own design.
- An incremental mode, a `category` query filter, and a `categories` field in the list (user decision 2026-11-05: not now; additive later, H06).
- Changes to the QC app and to contract v1 in `iqc-mandalika` (a separate session, user decision 2026-11-05).

## Business rules

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| BR1 | The module reads only Purchase and master tables. It reads no `qc_*` table and imports nothing from `modules/application/qc/`. | service | implemented |
| BR2 | Each PO category has one scope. A client reads the POs of every category it holds. A client with none of the three gets 403 `INTEGRATION_FORBIDDEN_SCOPE` on both routes. | route, service | implemented |
| BR3 | The category of a PO comes from its supplier at read time, by the same rule as the user permission keys (`derivePurchaseOrderCategory`). | service | implemented |
| BR4 | The list holds every PO in status `ORDERED` or `PARTIALLY_RECEIVED` that has a `po_number` and a category the client holds. It pages by `slug` ascending with a full-mode cursor. | service | implemented |
| BR5 | The detail finds one PO by `po_number` in any numbered status. An unknown number and a PO outside the client's categories get the same 404 `NOT_FOUND`. | service | implemented |
| BR6 | The response holds no price, amount, currency, exchange rate, payment, charge, approval, or actor field. The shared response schema is strict. | `@erp/shared` | implemented |
| BR7 | Line quantities follow the coverage rule of the ERP PO detail. One set-based query reads the coverage of every line on a page. | service | implemented |
| BR8 | `rm.code` is the line snapshot, else the current RM barcode, else null. | service | implemented |
| BR9 | `slug` is the stable id. `po_number` is the business code and the detail key; it never changes after approval, and a numbered PO is never deleted (L048). | service (existing purchase rules) | implemented |
| BR10 | Contract changes are additive only. A new response field goes only where every deployed client drops unknown keys (H06, L034). | review | implemented |
| BR11 | The client dialog shows the three PO scopes as one group. Ticking the group ticks all three categories. While the group is ticked, at least one category stays ticked: the dialog refuses to save an empty group. Unticking the group removes the three scopes. | form | implemented |
| BR12 | The API accepts any subset of the three PO scopes. A client with none of them has no PO access (BR2); the group rule is a form rule only. | `@erp/shared` (existing scope schema) | implemented |

## Acceptance criteria

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Given a client with all three PO scopes, when it reads every list page, then it gets exactly the open numbered POs, with no duplicate and no gap. | route test |
| AC2 | Given a client with only the local scope, when it lists, then it gets only `LOCAL` POs; a `FRAGRANCE` or `IMPORT` number on the detail gets 404. | route test |
| AC3 | Given a supplier whose `source` changes from `LOCAL` to `IMPORT`, when a local-only client reads its PO, then the PO is not in the list and the detail gets 404. | service test "moves the POs of a supplier from LOCAL to IMPORT for category-scoped clients" |
| AC4 | Given receipts, reversals, count corrections, amendments, a remainder cancel, and legacy `missing_qty`, when the client reads a PO, then each line's quantities equal the ERP PO detail. | service test |
| AC5 | Given the client dialog, when the admin ticks the group and clicks Simpan, then the client holds all three PO scopes and the docs panel shows no "Client ini belum punya izin" pill on either PO endpoint. | form logic test, visual |
| AC6 | Given the docs panel of any client, when it opens, then it shows both PO endpoints and does not throw. | UI test |
| AC7 | Given the group is ticked, when the admin unticks all three categories and clicks Simpan, then the dialog shows "Pilih minimal 1 jenis PO" and sends nothing. | form logic test |
| AC8 | Given a client with two PO categories and the catalog scope, when the admin opens Ubah, then the group is ticked with those two categories; when the admin unticks the group and clicks Simpan, then the client holds only the catalog scope. | form logic test |
| AC9 | Given a client with only PO scopes, when the admin unticks the group and clicks Simpan, then the dialog shows "Pilih minimal 1 scope", sends nothing, and the client keeps its scopes. | form logic test |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | No PO scope | A client with only catalog scopes calls both routes | 403 `INTEGRATION_FORBIDDEN_SCOPE` | BR2 | route test | implemented |
| AB2 | Cross-scope read | A local-only client asks the detail of a fragrance PO number | 404 `NOT_FOUND`, same body as an unknown number; not in the list | S05, BR5 | route test | implemented |
| AB3 | Number sweep | A client walks `PO-YYYYMM-0001` upward on the detail | Only POs of its categories answer; the per-client rate limit bounds the sweep | S15, BR5 | route test (out-of-scope 404) | implemented |
| AB4 | Money leak | A client reads a PO with prices and charges | No money or actor field; the strict schema parses the real response | BR6, H04 | route test | implemented |
| AB5 | Wrong identity | A PASETO user token on the integration route | 401 `INTEGRATION_UNAUTHORIZED` | S20 | route test | implemented |
| AB6 | Cursor tamper | A garbage cursor, an incremental cursor, or `take=101` | 422 `VALIDATION_ERROR` | D10, H03 | route test | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| S05 | Scope is the PO category per client: three registry scopes, not a category table on the client. The dialog shows them as one group (user decision 2026-11-05). | Three fixed values fit the scope registry. No migration. Same split as the user keys and the Purchase Order menu. |
| FD01 | The group state is a form-only field in `integration-client-form.schema.ts`; the wire keeps only `scopes`. | The group is display state. The API needs no parent scope (BR12). |
| S05 | A PO outside the client's categories gets 404, the same as an unknown number (user decision 2026-11-05). | No existence leak. QC closes a 404 PO, which is right for a PO it may no longer read. A 403 fails every QC run. |
| H06 | Contract v1 changes only its scope: three scopes replace `integration:purchase-order:read`. The response shape is unchanged. No `categories` field now (user decision 2026-11-05). | The ERP has not built v1 yet. QC code does not name the scope. A field can come later, because QC drops unknown keys. |
| A02 | The service imports `purchase/internal` coverage and category helpers, as `forecast` and `qc` already do. No copy. The catalog rule A02 has no exception: the user kept this import on 2026-11-06 (CODE review be r1 F1), and a follow-up refactor moves the helpers to `src/lib/`. | One open-quantity rule across the PO detail, forecast, and integration (BR7). |
| D10 | Cursor pages (`take` 1–100, default 50, keyset on `slug`), not `page` and `take`. | Integration API v1 convention: a change during a run must not shift later pages. |
| D11 | No delete strategy: the module owns no table. | Read-only projection. |

## Open questions

- Q2 of contract v1: lock an RM barcode while an open PO line uses it? Default: no lock. The line keeps its own code snapshot (BR8), and QC also stores `rm.slug`. — owner: ERP, blocks: nothing
- Q4 of contract v1: run the two legacy-data counts on production before go-live (receivable POs without a number; open POs with legacy `missing_qty`). — owner: ERP, blocks: go-live
- ASSUMPTION: the QC client gets all three PO scopes at go-live, so it sees the same POs as contract v1. — owner: user, blocks: go-live
- ASSUMPTION: ERP QC Incoming stays in use until the QC app posts receipts (contract v1 Q3). Until then `open_qty` drops only through ERP QC Incoming. — owner: user + QC, blocks: nothing in this feature
