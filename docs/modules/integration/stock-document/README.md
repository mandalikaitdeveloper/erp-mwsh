# Integration — Stock documents from an external POS

Status: planned ([2026-10-23-pos-stock-documents](../../../plans/2026-10-23-pos-stock-documents.md))
Owner modules: integration `apps/api/src/modules/integration/stock-document/` and `.../outlet-stock/`, integration-client `apps/api/src/modules/application/integration-client/`, inventory `apps/api/src/modules/application/inventory/fg/` (stock list, import, adjust, reject, clean), outlet `apps/api/src/modules/application/outlet/` (stock view, soft delete, clean), ledger `apps/api/src/lib/stock-ledger.ts`; contracts `packages/shared/src/integration/{stock-document,client}/`; web `apps/web/src/features/integration-client/`
Base paths: `/api/integration/v1/stock-documents` (API key), `/api/app/integration-clients/...` (user token)
Related: consumer contract [`docs/integration/README.md`](../../../integration/README.md); POS handoff 2026-10-21 and its draft `stock-documents.v1.yaml` (reference only)
Files: [data](data.md) · [flow](flow.md) · [api](api.md) · [ui](ui.md)

## Purpose

An external POS keeps the live stock counter of its outlets and must work offline. ERP must know every FG stock change at those outlets within minutes. The POS backend sends one stock document per event: sale, refund, transfer, goods receipt, adjustment, count, opening, or write-off. ERP posts each line to the stock ledger, so `fg_stocks` at those outlets follows the POS documents. ERP stays the owner of the FG and outlet catalog.

## Codebase findings

- Exists: Integration API v1 with API-key auth and a rate limit per client (`apps/api/src/modules/integration/integration.routes.ts:12-30`). The scope registry holds two read scopes (`packages/shared/src/integration/scope.ts:4`). `requireScope` answers 403 `INTEGRATION_FORBIDDEN_SCOPE` (`apps/api/src/middleware/integration-scope.ts:8-9`). The client context carries `id`, `code`, `scopes` (`apps/api/src/middleware/integration-auth.ts:54`).
- Exists: the ledger `stock_movements` with unique `(idempotency_scope, idempotency_key)` and `posting_group_id` (`apps/api/prisma/schema.prisma:988-1028`).
- Reuse: `postStockEntries` locks the FG rows (`FOR UPDATE`, `apps/api/src/lib/stock-ledger.ts:99`) and balances, carries a month without a row forward, and moves every later month by the same delta (`:175`, `:218`). Gaps: idempotency only for a single-entry posting (`:181`); a zero delta throws (`:86`); a negative balance throws `STOCK_INSUFFICIENT` (`:209`, `:220`); one `create` per entry in a loop (`:234`).
- Exists: CHECK `fg_stocks_qty_nonnegative_check` (`apps/api/prisma/migrations/20261016043000_inventory_stock_condition/migration.sql:186`) and approved rule ST-06 (`docs/superpowers/specs/2026-10-16-inventory-stock-condition-design.md:248`).
- Affected: ERP FG writers at an outlet. FG stock import sets an absolute monthly balance (`apps/api/src/modules/application/inventory/fg/stock/import/bulk/bulk.upsert.ts:5`, `:74`). FG adjust finds the outlet by `code` (`.../fg/stock/stock.service.ts:460`). FG reject finds it by `slug` (`.../fg/stock/reject/reject.service.ts:95`). None knows an external writer.
- Reuse: FG adjust checks the replay before every other check (`stock.service.ts:435-441`).
- Affected: readers that hide a balance of 0 or less. Integration outlet stock lists `qty > 0` only (`apps/api/src/modules/integration/outlet-stock/outlet-stock.service.ts:61`). The outlet stock view hides `qty <= 0` by default (`apps/api/src/modules/application/outlet/stock/stock.service.ts:153`). The FG stock list condition filter keeps `qty > 0` only (`apps/api/src/modules/application/inventory/fg/stock/stock.service.ts:217`). A balance of −1 disappears from all three.
- Affected: the forecast opening stock sums FG GOOD of every location, outlets included (`apps/api/src/modules/application/forecast/internal/forecast.stock.shared.ts:12-34`).
- Affected: FG clean trash deletes FG rows (cascade to `fg_stocks`, `schema.prisma:956`) and keeps only FG with a FINALIZED forecast (`apps/api/src/modules/application/inventory/fg/fg.service.ts:488`). Outlet soft delete has no integration guard (`apps/api/src/modules/application/outlet/outlet.service.ts:214`). Outlet clean hard-deletes every trashed outlet in one `deleteMany` (`:246-249`).
- Reuse: integration-client admin routes with `system:integration:read|manage` (`apps/api/src/modules/application/integration-client/integration-client.route.ts:16-23`, `packages/shared/src/rbac/permissions.ts:7-8`). Web scope labels (`apps/web/src/features/integration-client/integration-client.labels.ts:5-8`). `logActivityFor` writes a log row for a non-user actor (`apps/api/src/lib/activity-logger.ts:30`). `GetPagination` for paged lists (`docs/conventions/discovery.md` §1).
- Exists: an Asia/Jakarta date helper (`apps/api/src/lib/outlet-safety-stock.ts:77`). The stock readers use the UTC month as "current" (`outlet-stock.service.ts:17`, `stock.service.ts:61`).
- Exists: the success envelope is `{ status: "success", data }` (`apps/api/src/lib/api.response.ts:3-4`). The error envelope is `{ success: false, … }` with `details[].path` as an array.
- Reference: the POS relay at `dff9810` accepts a 2xx only when the body has `success: true` (`mandalika-pos backend/internal/integration/erp/classify.go:86-104`). ERP never sends that field. POS must read `status: "success"` (see Open questions).
- Not found: a header for stock documents from outside ERP; an allowlist of locations per integration client; an outlet list for users without `outlet:read`; a warehouse catalog in the Integration API; a transfer module between warehouse and outlet.
- Practice: Odoo core allows negative stock by design; per-location policies come from add-ons ([stock negative control](https://apps.odoo.com/apps/modules/18.0/stock_negative_control), [restrict negative stock](https://ecosire.com/apps/odoo/restrict-negative-stock)). Business Central has "Prevent Negative Inventory" with an override per item ([Stoneridge](https://stoneridgesoftware.com/how-to-post-negative-inventory-in-d365-business-central/), [Microsoft](https://msdn.microsoft.com/en-us/library/dn414711(v=nav.71))).
- Recommendation: post every line through `postStockEntries` into `stock_movements` and `fg_stocks` (no second balance table). The readers then need only a filter change to show the POS stock.
- Recommendation: give each integration client an explicit list of outlets it writes. That list is the scope (S05), the single-writer guard, and the only place where a negative balance is allowed.

## Actors and permissions

| Actor | Can | Permission key / scope | Scope (S05) | Status |
|---|---|---|---|---|
| POS backend (integration client) | Post stock documents | scope `integration:stock:write` | outlets with an active assignment to that client | planned |
| Integration admin | Read the assignments of a client | `system:integration:read` | all clients | planned |
| Integration admin | Search outlets to assign, assign, and remove | `system:integration:manage` | all clients | planned |
| Inventory and outlet users | FG import, adjust, reject; outlet delete | existing keys | blocked at assigned outlets (BR5, BR17) | planned |

No new permission key. A tablet or a browser never holds the API key (`docs/integration/README.md`).

## Scope

In scope:
- `POST /stock-documents` for all ten kinds at assigned outlets, idempotent per client.
- Outlet assignment per client: paged list, outlet search, add, remove, on the client detail page.
- Negative FG GOOD balance at assigned outlets; single writer at those outlets.
- Opening balance as an absolute set, once per outlet and FG, independent of arrival order.
- Readers that show a nonzero balance, negative included (BR19).

Out of scope:
- Warehouse documents and a transfer module (K4, phase 2). A warehouse location answers 422.
- Read endpoints for documents and movements (handoff §4.5), the reconciliation report, and corrections from ERP to POS.
- Product grouping (K1): not an ERP responsibility (user decision 2026-10-24). The FG catalog stays flat, one record per FG. The POS groups FG into its own products and links each variant to one FG by SKU, which equals the FG `code`. ERP checks every document line by that code (BR7).
- Non-ml size labels (K2) in the catalog.
- Sales history (`fg_issuances`) from POS sales, tenders as money, and RM consumption.

## Business rules

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| BR1 | Only a client with scope `integration:stock:write` can post. Other clients get 403 `INTEGRATION_FORBIDDEN_SCOPE`. | route (`requireScope`) | planned |
| BR2 | The idempotency key is the pair (client, `document_id`). The header `Idempotency-Key` equals `document_id`. ERP checks the replay after the schema check and before every database check. The same request hash answers 200 `replayed` with the stored ids. Another hash answers 409 `IDEMPOTENCY_CONFLICT`. | service + unique `(client_id, document_id)` | planned |
| BR3 | The request hash is SHA-256 of the body with keys sorted at every depth. Key order and white space do not change it. | service | planned |
| BR4 | Phase 1 accepts only `location.type = outlet`. The outlet slug must exist, must not be in trash, and must have an active assignment to the calling client. Otherwise 422; nothing is written. | service | planned |
| BR5 | An outlet has at most one active assignment. At an outlet with an active assignment, FG stock import skips the row with a warning; FG adjust and FG reject answer 409 `STOCK_LOCATION_INTEGRATION_MANAGED`. Corrections come from the client as `adjust` or `count`. | partial unique + inventory services | planned |
| BR6 | Removing an assignment sets `removed_at`; the row stays as history. Removal answers 409 `STOCK_LOCATION_NEGATIVE_BALANCE` while a current FG GOOD balance at the outlet is negative. "Current" is the latest row at or before the current month. A negative row of an earlier month stays legitimate (BR11). | integration-client service | planned |
| BR7 | `fg_code` must be a known FG code. An FG in trash is accepted. An unknown code answers 422. | service | planned |
| BR8 | `movement_id` is unique per client across all documents and within one document. Reuse answers 422. | DB unique `(client_id, movement_id)` | planned |
| BR9 | The quantity sign must match the kind ([flow.md#kinds](flow.md#kinds)). A wrong sign answers 422. A zero delta writes no movement; the line is still stored. | service | planned |
| BR10 | `opening` uses `qty_after` as the target GOOD balance before every other client document of that outlet and FG. ERP posts `target − (balance at the opening period − applied deltas of non-opening lines of that outlet and FG up to that period)`. The result does not depend on arrival order ([flow.md#opening-cutover](flow.md#opening-cutover)). One opening per outlet and FG; a second one answers 422. | service under the FG lock + partial unique index | planned |
| BR11 | A posting can make the FG GOOD balance negative only at an outlet that has an assignment row, active or removed. Every other location keeps qty ≥ 0 (ST-06). | ledger option + DB trigger | planned |
| BR12 | `period_month` is the first day of the month of `occurred_at` in Asia/Jakarta. ERP accepts the current month and the 6 months before it. `occurred_at` more than 10 minutes in the future answers 422. | service | planned |
| BR13 | Documents have no order. Each one applies on its own: a refund before its sale, or a `transfer_in` before its `transfer_out`, is accepted. Parts of one `ref.id` are independent documents. | service | planned |
| BR14 | One transaction per document: header, lines, movements, and balances commit together or not at all. | service | planned |
| BR15 | The server sets the actor `integration:<client code>`, the period, the posting group, and the applied delta. `qty_before`, `qty_after` (except for opening), prices, `tenders`, `customer_ref`, `flags`, `refund_of_movement_id`, `expected_qty`, and `source` are stored as information. They never change a balance. Unknown body fields are ignored. | service | planned |
| BR16 | `tenders` is allowed only on `sale` and `refund`; otherwise 422. A document has 1 to 200 lines. The body limit is 512 KB (413). | shared schema + route | planned |
| BR17 | FG clean trash keeps every FG that has an FG stock movement from any source, or a document line (K5). It locks the FG rows before it reads that history ([flow.md#lock-order](flow.md#lock-order)). Outlet clean trash keeps every outlet that has an assignment row or a document. Moving an outlet with an active assignment to trash answers 409 `OUTLET_INTEGRATION_ASSIGNED`. | inventory and outlet services + FG lock + FK Restrict | planned |
| BR18 | Each applied document writes one activity log row with the actor `integration:<client code>`. A replay writes none. Assignment add and remove write a row with the admin email. | controllers | planned |
| BR19 | Readers show every nonzero balance, negative included: the integration outlet stock list (without `fg_codes`) returns `qty <> 0`; the outlet stock view hides only `qty = 0` by default; the FG stock list condition filter keeps `qty <> 0`. | outlet-stock, outlet stock, FG stock services | planned |

## Acceptance criteria

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Given outlet MKG assigned to client `pos_mandalika` and FG-001 GOOD 42, when a `sale` of −1 arrives, then the balance is 41, one OUT movement has reason `sale`, the POS `movement_id`, and actor `integration:pos_mandalika`, and the answer is 200 `applied`. | route test |
| AC2 | Given AC1, when the same body is sent again, then 200 `replayed` with the same `movement_ids` and no new movement. A changed body with the same `document_id` answers 409. | route test |
| AC3 | Given FG-001 GOOD 0 at MKG, when a `sale` of −1 arrives, then the balance is −1. The same document for an outlet without an assignment answers 422, and nothing is written. | route + DB test |
| AC4 | Given an ERP balance of 42, an `opening` with `qty_after` 50, and a `sale` of −1 after the baseline, then the final balance is 49 in both arrival orders. A second opening for the same outlet and FG answers 422. | service test (both orders) |
| AC5 | Given October and November rows, when a `sale` with an October `occurred_at` (Jakarta) arrives, then October and November both fall by the same quantity. | service test |
| AC6 | Given today, when `occurred_at` is 7 months ago or 1 hour ahead, then 422. | service test |
| AC7 | Given MKG assigned, when an admin runs FG adjust or FG reject at MKG, then 409 `STOCK_LOCATION_INTEGRATION_MANAGED`. An FG stock import row for MKG is skipped with a warning. | service tests |
| AC8 | Given October −1 and a November `count` that brings the current balance to 0, when the admin removes the assignment, then 200 and the October row stays −1. With a current balance of −1, removal answers 409. | route test |
| AC9 | Given 10 parallel identical requests, then one document and one set of movements exist; every answer is 200. Given two different documents with overlapping FG sent in parallel, then both apply and no deadlock occurs. | race tests |
| AC10 | Given a `refund` whose sale has not arrived, then it applies on its own. | service test |
| AC11 | Given the client detail page, when the admin searches an outlet, adds it, and removes it, then the paged list updates. A user with only read permission sees no buttons. The scope label shows "Dokumen stok (tulis)". | web UI test + visual |
| AC12 | Given FG-001 GOOD −1 at MKG, then it appears in the integration outlet stock list, in the outlet stock view by default, and in the FG stock list filtered by GOOD. | route tests |
| AC13 | Given a trashed FG with an import movement, then FG clean keeps it. Given an import that holds the FG lock while clean starts, then clean waits, sees the new movement after the commit, and keeps the FG. The existing guard stays: a forecast finalized during clean still keeps its FG. Given a trashed outlet with an assignment row, then outlet clean keeps it and deletes the others. Moving MKG to trash while assigned answers 409. | service tests + deterministic race test |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Tampered authority fields | Body sends `created_by`, `period_month`, or a balance | Ignored; the server computes them | S10 | unknown fields have no effect | planned |
| AB2 | Double submit | The same document twice, or 10 times in parallel | One effect; replays answer `replayed` | S11, T08 | parallel identical documents post once | planned |
| AB3 | Key reuse with another body | Same `document_id`, other lines | 409 `IDEMPOTENCY_CONFLICT`; nothing written | S11 | changed body answers 409 | planned |
| AB4 | Cross-scope write | Client A posts for an outlet assigned to client B, or not assigned | 422; nothing written | S05, S09 | other client outlet answers 422 | planned |
| AB5 | Movement id reuse | A new document reuses an old `movement_id` | 422; nothing written | S11 | reused movement id answers 422 | planned |
| AB6 | Stock reset | A second `opening` to overwrite a balance | 422 | S13 | second opening answers 422 | planned |
| AB7 | Rewrite of old periods | `occurred_at` older than 6 months | 422 | S13 | old period answers 422 | planned |
| AB8 | Admin hides shrink | ERP user adjusts or rejects FG at an assigned outlet | 409 | S14 | adjust at assigned outlet answers 409 | planned |
| AB9 | Escape the negative guard | Admin removes the assignment while a current balance is negative | 409 | D13 | remove with negative balance answers 409 | planned |
| AB10 | Wrong identity | A user PASETO token on the integration route; a revoked key; no scope | 401; 401; 403 | S20, S01 | cross-identity and scope tests | planned |
| AB11 | Oversized body | 201 lines or a body over 512 KB | 422; 413 | S06, S22 | limit tests | planned |
| AB12 | Flood | More than 600 requests per minute | 429 `RATE_LIMIT_EXCEEDED` | S15 | existing integration rate-limit test | planned |
| AB13 | Outlet list leak | A user without `system:integration:manage` calls the outlet search for assignment | 403 | S01 | option search answers 403 | planned |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11, S13 | Documents and lines: never deleted. Assignments: status strategy (`removed_at`), never deleted. FG and outlets with stock history or assignments: kept by clean trash (BR17). | Posted stock records stay; the assignment history makes old negative rows legitimate. |
| S11 | Idempotency scope is the client id, not `source.brand` from the body. | The API key decides the scope; a body field never does. |
| S05 | The scope is the active outlet list of the client. The outlet search for assignment needs `system:integration:manage`. | One writer per outlet; no outlet data without the integration permission. |
| D13 | A trigger on `fg_stocks` allows a negative GOOD balance only at an outlet with an assignment row. | A CHECK cannot read another table; the invariant still lives in the database. |
| D14 | Writers take the outlet row `FOR SHARE`, then every FG row of the document `FOR UPDATE` in id order before any insert ([flow.md#lock-order](flow.md#lock-order)). | No FK `KEY SHARE` lock comes before the FG lock, so documents cannot deadlock. |
| J02 | Direct call in the request, no queue. | POS retries until a 2xx; a document is small (≤ 200 lines). |
| H05, H06 | Additive contract: new scope, new endpoint, new admin routes. The integration outlet stock list now includes negative rows. The success envelope stays `{ status, data }`. | No field changes shape; POS adapts its 2xx check (Open questions). |
| S02 | One activity log row per applied document, none on replay. | The document header is the business record; the log is operational. |
| D10, FD04 | Assignment list and outlet search are paged (`page`, `take` ≤ 100, order by outlet code then id). List mode "paged" waits for the user's confirmation with the approval. | D10; the outlet count has no fixed limit. |

## Open questions

- FD04: list mode of the "Lokasi stok" card. Proposal: paged, page size 20. — owner: user, blocks: ui.md.
- ASSUMPTION: unknown request fields are ignored, not rejected, so a newer POS can add fields. — owner: user, blocks: BR15.
- Known limit: one opening per outlet and FG for the life of the database. A second cutover after a removal uses `adjust` or `count`. — owner: user.
- Known limit: stock readers use the UTC month as "current". From 00:00 to 07:00 Jakarta on the first day, they still read the previous month row, so new-month documents show up to 7 hours late. — owner: agent, blocks: nothing for the demo.
- POS changes needed: read `status: "success"` instead of `success: true` in a 2xx; read `details[].path` as an array; treat 413 like 400; send only outlet documents in phase 1; send every `opening` with the baseline balance before any other document. The POS owns product grouping (K1); its current rule `pos:<category>|<name>` splits one aroma into one product per category (local catalog pull, 2026-10-23). — owner: POS team, blocks: the joint test.
- Risk accepted with K4: between a `transfer_in` at an outlet and the next ERP import of the source warehouse, the forecast counts the goods twice. — owner: user.
