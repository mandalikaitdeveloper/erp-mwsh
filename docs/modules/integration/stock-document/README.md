# Integration — Stock documents from an external POS

> Item master (2026-11): a stock document posts to `item_stocks` through the ledger under the item lock. The SKU resolves through `item_sku_registry`; the wire shape is unchanged. The quantity bound is `Decimal(18,2)`, no longer a 32-bit integer ([item master](../../inventory/item-master/README.md): IM8, IM23). Text below that names `fg_stocks` describes the state before the release.

Status: plan 1 implemented on branch `feature/pos-stock-documents` (not merged); plan 2 implemented on branch `feature/pos-stock-documents-plan2`, stacked on plan 1 (not merged). Design approved by the user at `28b28970` (2026-10-24). Plan 1 (for the demo on 2026-11-02): [2026-10-24-pos-stock-documents](../../../plans/2026-10-24-pos-stock-documents.md). Plan 2 (outlet scope and guards, after the demo): [2026-10-26-pos-stock-documents-plan2](../../../plans/2026-10-26-pos-stock-documents-plan2.md), approved 2026-10-26.
In every table of this folder, the Plan column names the plan that built the row. Both plans are implemented. A row with `1, 2` was built in plan 1 and extended in plan 2.
Owner modules: integration `apps/api/src/modules/integration/stock-document/` and `.../outlet-stock/`, integration-client `apps/api/src/modules/application/integration-client/`, ledger `apps/api/src/lib/stock-ledger.ts`, inventory `apps/api/src/modules/application/inventory/fg/` (stock list; plan 2: import, adjust, reject, clean), outlet `apps/api/src/modules/application/outlet/` (stock view; plan 2: soft delete, clean); contracts `packages/shared/src/integration/{stock-document,client}/`, `packages/shared/src/integration/scope.ts`; web `apps/web/src/features/integration-client/`
Base paths: `/api/integration/v1/stock-documents` (API key), `/api/app/integration-clients` (user token)
Related: consumer contract [`docs/integration/README.md`](../../../integration/README.md); integration foundation spec `docs/superpowers/specs/2026-10-15-internal-integration-api-design.md`; POS handoff 2026-10-21 and its draft `stock-documents.v1.yaml` (reference only)
Files: [data](data.md) · [flow](flow.md) · [api](api.md) · [ui](ui.md)

## Purpose

An external POS keeps the live stock counter of its outlets and must work offline. ERP must know every FG stock change at those outlets within minutes. The POS backend sends one stock document per event. ERP posts each line to the stock ledger, so `fg_stocks` at those outlets follows the POS. The POS is one more integration client, configured like the Ecommerce client: one API key and scope check boxes that say what the client may do.

## Codebase findings

- Exists: Integration API v1 with API-key auth and a rate limit per client (`apps/api/src/modules/integration/integration.routes.ts:12-30`), built for POS and Ecommerce (`docs/superpowers/specs/2026-10-15-internal-integration-api-design.md:7`). The scope registry holds two read scopes (`packages/shared/src/integration/scope.ts:4`). `requireScope` answers 403 `INTEGRATION_FORBIDDEN_SCOPE` (`apps/api/src/middleware/integration-scope.ts:8-9`).
- Reuse: the client dialog renders one check box per registry scope with its label (`apps/web/src/features/integration-client/components/integration-client-form-dialog.tsx:80-91`, `integration-client.labels.ts:5-8`).
- Affected: the docs panel parses the OpenAPI file when the module loads (`apps/web/src/features/integration-client/integration-docs.openapi.ts:146`). It accepts only `get` paths (`:58`) whose 200 holds `data.items` (`:105-107`), so a `POST` path breaks the client detail page. The panel says that sales do not change ERP stock (`components/integration-docs.tsx:175`).
- Affected (plan 2): `PUT` takes a partial body (`apps/api/src/modules/application/integration-client/integration-client.route.ts:19`); the update is one write without a transaction (`integration-client.service.ts:106-120`); the controller logs after the service (`integration-client.controller.ts:35`). An activity log description holds 255 characters (`apps/api/prisma/schema.prisma:304`, `apps/api/src/lib/activity-logger.ts:6-9`).
- Exists: the ledger `stock_movements` with unique `(idempotency_scope, idempotency_key)` and `posting_group_id` (`schema.prisma:988-1028`).
- Reuse: `postStockEntries` locks the FG rows `FOR UPDATE` in id order (`apps/api/src/lib/stock-ledger.ts:99`), carries a month forward, and moves every later month by the same delta (`:175`, `:218`). Gaps: idempotency only for a single-entry posting (`:181`); an empty list (`:180`) and a zero delta (`:86`) throw; a negative balance throws `STOCK_INSUFFICIENT` (`:209`, `:220`); one `create` per entry in a loop (`:231-255`).
- Exists: CHECK `fg_stocks_qty_nonnegative_check` (`apps/api/prisma/migrations/20261016043000_inventory_stock_condition/migration.sql:186`) and approved rule ST-06 (`docs/superpowers/specs/2026-10-16-inventory-stock-condition-design.md:248`).
- Affected: readers that hide a balance of 0 or less: integration outlet stock (`apps/api/src/modules/integration/outlet-stock/outlet-stock.service.ts:61`), the outlet stock view (`apps/api/src/modules/application/outlet/stock/stock.service.ts:153`), the FG stock list condition filter (`apps/api/src/modules/application/inventory/fg/stock/stock.service.ts:217`).
- Affected (plan 2): FG stock import sets an absolute monthly balance (`.../fg/stock/import/bulk/bulk.upsert.ts:5`, `:108`). FG adjust (`.../fg/stock/stock.service.ts:428`) and FG reject (`.../fg/stock/reject/reject.service.ts:189`) post through the ledger. FG clean trash cascades to `fg_stocks` (`schema.prisma:956`, `apps/api/src/modules/application/inventory/fg/fg.service.ts:488`). Outlet soft delete and clean have no integration guard (`apps/api/src/modules/application/outlet/outlet.service.ts:214`, `:246-249`).
- Affected: the forecast opening stock sums FG GOOD of every location, outlets included (`apps/api/src/modules/application/forecast/internal/forecast.stock.shared.ts:12-34`).
- Exists: the success envelope is `{ status: "success", data }` (`apps/api/src/lib/api.response.ts:3-4`); validation `details[].path` is an array (`apps/api/src/lib/validator.ts:15`).
- Reference (POS `461eeea`): the relay accepts a 2xx only with `success: true` (`backend/internal/integration/erp/classify.go:86-104`) and dead-letters 400, 409, and 422 at once. It holds every document of a location or variant with no ERP mapping (`payload.go` `BuildDocument`); POS warehouses have no mapping today. An `opening` line is `live − sum of every earlier ledger movement` (`backend/internal/ledger/backfill.go:197-203`). A sale takes the tablet clock (`backend/internal/service/ledger_hooks.go:150`).
- Not found: a header for stock documents from outside ERP; an outlet allowlist per integration client; a warehouse catalog in the Integration API; a transfer module.
- Practice: Odoo core allows negative stock; per-location policies come from add-ons ([stock negative control](https://apps.odoo.com/apps/modules/18.0/stock_negative_control)). Business Central has "Prevent Negative Inventory" with an override per item ([Stoneridge](https://stoneridgesoftware.com/how-to-post-negative-inventory-in-d365-business-central/), [Microsoft](https://msdn.microsoft.com/en-us/library/dn414711(v=nav.71))).
- Recommendation: keep ERP changes small. Reuse the client, key, scope, and ledger; add one scope, one endpoint, and one header table. Treat `opening` as a delta and zero the outlet once at cutover, so no special opening logic exists.
- Recommendation: add the outlet allowlist and the guards after the demo, inside the existing client dialog and `PUT`, not as a new screen.

## Actors and permissions

| Actor | Can | Permission key / scope | Scope (S05) | Plan |
|---|---|---|---|---|
| POS backend (integration client) | Post stock documents | scope `integration:stock:write` | plan 1: any outlet; plan 2: the outlets set on the client | 1, 2 |
| Integration admin | Tick the new scope in the client dialog | `system:integration:manage` (existing) | all clients | 1 |
| Integration admin | Choose the outlets of a client in the same dialog; search outlets | `system:integration:manage` (existing) | all clients | 2 |
| Integration admin | Read the outlets of a client | `system:integration:read` (existing) | all clients | 2 |

No new permission key. A tablet or a browser never holds the API key.

## Scope

Plan 1 (demo):
- Scope `integration:stock:write` and `POST /stock-documents` for all ten kinds at outlets, idempotent per client.
- Negative FG GOOD balance from POS postings; `opening` as a delta; cutover by an ERP import of QTY 0 ([flow.md#cutover-runbook](flow.md#cutover-runbook)).
- Docs panel: the parser accepts the new `POST` path, and the stock text follows the new behavior ([ui.md](ui.md)).
- Readers that show a nonzero balance, negative included (BR19; user decision 2026-10-24).

Plan 2 (after the demo):
- Outlet list per client in the client dialog, saved through the existing `PUT`; one client per outlet.
- Guards at an outlet of a client: ERP FG import, adjust, reject; outlet trash and clean; FG clean (K5).
- Sign rules per kind and time rules.

Out of scope (backlog, each needs its own design):
- Read endpoints for documents and movements, and the reconciliation report (handoff §4.5).
- Warehouse documents, a warehouse catalog, and a transfer module (K4).
- Sales history (`fg_issuances`) from POS sales; tenders as money; RM consumption.
- Product grouping (K1): not an ERP responsibility (user decision 2026-10-24). The FG catalog stays flat. The POS groups FG and links each variant to one FG by SKU = FG `code`; ERP checks each line by that code (BR7).
- Non-ml size labels (K2) in the catalog.

## Business rules

| ID | Rule | Enforced in | Plan |
|---|---|---|---|
| BR1 | Only a client with scope `integration:stock:write` can post; others get 403 `INTEGRATION_FORBIDDEN_SCOPE`. | route (`requireScope`) | 1 |
| BR2 | The idempotency key is (client, `document_id`); the header `Idempotency-Key` equals `document_id`. ERP checks the replay after the schema check. In the transaction it then takes an advisory lock on the key and checks the replay again, before every other database check. The same request hash answers 200 `replayed` with the stored ids; another hash answers 409 `IDEMPOTENCY_CONFLICT`. | service + advisory lock + unique `(client_id, document_id)` | 1 |
| BR3 | The request hash is SHA-256 of the body with keys sorted at every depth. | service | 1 |
| BR4 | Only `location.type = outlet` is accepted. `location.code` names the outlet by its ERP code; the outlet must exist and must not be in trash; otherwise 422 and nothing is written. Plan 2 adds: the outlet must be set on the calling client (422; SOP S05 exception). Unknown, trashed, and foreign outlets get one message (S05). | service | 1, 2 |
| BR5 | The admin sets the outlets of a client in the client dialog (`stock_outlet_codes`, at most 500 outlet codes, the full desired set). When the field is absent, the set stays, except that removing the scope ends every outlet. An outlet belongs to at most one client (409). Outlets need the scope (422). An outlet in trash is refused (404), also when it went to trash or changed its code during the save. | integration-client service + partial unique on active rows | 2 |
| BR6 | At an outlet of a client: FG stock import skips the row with a warning; FG adjust and FG reject answer 409 `STOCK_LOCATION_INTEGRATION_MANAGED`; moving the outlet to trash answers 409 `OUTLET_INTEGRATION_ASSIGNED`. On a deployment that runs only plan 1, the same rule is an operating rule ([flow.md#cutover-runbook](flow.md#cutover-runbook)). | inventory and outlet services | 2 |
| BR7 | `fg_code` must be a known FG code. An FG in trash is accepted. An unknown code answers 422. | service | 1 |
| BR8 | `movement_id` of a nonzero line is unique per client across all documents. Reuse answers 422. | unique `stock_movements (idempotency_scope, idempotency_key)` | 1 |
| BR9 | Each line `qty` is a signed delta and is posted as sent. A zero delta writes no movement. A document with only zero lines stores its header and posts nothing. Plan 2 adds a sign check per kind ([flow.md#kinds](flow.md#kinds)); zero stays allowed. | service | 1, 2 |
| BR10 | `opening` is a delta like every other kind. After the cutover import of QTY 0 and the full POS ledger of the outlet (every movement counted in the opening, before and after it), the balance equals the POS live stock, in any arrival order. A partial backlog gives a partial balance. | service + runbook | 1 |
| BR11 | Only a stock-document posting may make an FG GOOD balance negative. Every ERP writer keeps qty ≥ 0. Plan 2 limits it to the outlets set on the client. | ledger option + relaxed CHECK | 1, 2 |
| BR12 | `period_month` is the first day of the month of `occurred_at` in Asia/Jakarta. Plan 2 adds: 6 months back at most; more than 24 hours ahead answers 422; up to 24 hours ahead uses the server time for the period. | service | 1, 2 |
| BR13 | Documents have no order; each one applies on its own. Parts of one `ref.id` are independent documents. | service | 1 |
| BR14 | One transaction per document: header, movements, and balances commit together or not at all. Movements of one document are inserted in one statement. | service + ledger | 1 |
| BR15 | The server sets the actor `integration:<client code>`, the period, and the posting group. Lines, `tenders`, `customer_ref`, and `source` are stored as information; only `fg_code` and `qty` change a balance. Unknown body fields are ignored. | service | 1 |
| BR16 | A document has 1 to 200 lines. The body limit is 512 KB (413). | shared schema + route | 1 |
| BR17 | FG clean trash keeps every FG with an FG stock movement (K5); it locks the FG rows before it reads that history. Outlet clean trash keeps every outlet with an assignment row, active or ended (FK `Restrict`). | inventory and outlet services | 2 |
| BR18 | Each applied document writes one activity log row with the actor `integration:<client code>`; a replay writes none. A client update writes one summary row in the controller (counts and first codes). The assignment rows, with `created_*` and `removed_*`, are the complete record of outlet changes. | controllers + assignment history | 1, 2 |
| BR20 | The outlet code is the integration key of an outlet. While a client holds the outlet, an outlet update that changes the code answers 409 `OUTLET_CODE_LOCKED_BY_INTEGRATION`; other fields still save. After the assignment ends, the code is editable again. | outlet service, outlet row lock | 2 |
| BR19 | Readers show every nonzero balance, negative included: integration outlet stock (without `fg_codes`) lists `qty <> 0`; the outlet stock view hides only `qty = 0`; the FG stock list condition filter keeps `qty <> 0`. | reader services | 1 |

## Acceptance criteria

| ID | Given / when / then | Covered by | Plan |
|---|---|---|---|
| AC1 | Given outlet MKG and FG-001 GOOD 42, when a `sale` of −1 arrives from client `pos_mandalika`, then the balance is 41, one OUT movement has reason `sale`, the POS `movement_id`, and actor `integration:pos_mandalika`, and the answer is 200 `applied`. | route test | 1 |
| AC2 | Given AC1, the same body again answers 200 `replayed` with the same `movement_ids` and no new movement. A changed body with the same `document_id` answers 409. A document of only zero lines applies, replays, and conflicts the same way and writes no movement. | route test | 1 |
| AC3 | Given GOOD 0, a `sale` of −1 makes the balance −1. An FG adjust that would leave −1 still fails with `STOCK_INSUFFICIENT`. | route + service test | 1 |
| AC4 | Given an ERP balance of 42 and a cutover import of 0: a POS ledger movement of −10 before the opening, an `opening` of +60 (live 50), and a `sale` of −1 give 49 in every arrival order, also when the −10 is in an earlier month. Without the −10 the balance is 59 (partial backlog). | service test (orders and months) | 1 |
| AC5 | Given October and November rows, a `sale` with an October `occurred_at` (Jakarta) lowers both months by the same quantity. | service test | 1 |
| AC6 | Given 10 parallel identical requests, then one document and one set of movements exist. Given two different documents with overlapping FG in parallel, then both apply without a deadlock. A 200-line document inserts its movements in one statement. | race tests + statement count | 1 |
| AC7 | A warehouse location, a trashed outlet, an unknown `fg_code`, or a reused `movement_id` answers 422, and nothing is written. A `refund` whose sale has not arrived applies on its own. | route tests | 1 |
| AC8 | Given FG-001 GOOD −1 at MKG, it appears in integration outlet stock, in the outlet stock view, and in the FG stock list filtered by GOOD. | route tests | 1 |
| AC9 | The client dialog shows "Dokumen stok (tulis)". A client without it gets 403 on `POST /stock-documents`. The docs panel parses the new OpenAPI file and the client detail page loads. | web UI and logic tests + route test | 1 |
| AC10 | When the admin ticks the scope, picks MKG and BSD, and saves, then the client holds both outlets. MKG held by another client answers 409. Unticking the scope ends both outlets. A save without the field keeps the set. | route + web UI test | 2 |
| AC11 | Two parallel saves of the same client, one with {MKG} and one with {BSD}, end with exactly one of the sets. A save that adds MKG while MKG goes to trash ends one of two ways: trash first, then the save answers 404; save first, then the delete answers 409. | deterministic race tests | 2 |
| AC12 | A document for an outlet that is not set on the client answers 422. A retry of an applied document still answers `replayed` after the outlet was removed. | route + race test | 2 |
| AC13 | At MKG of a client: FG adjust and reject answer 409; an import row is skipped with a warning; moving MKG to trash answers 409; outlet clean keeps it. | service tests | 2 |
| AC14 | FG clean keeps a trashed FG with an import movement, also when an import holds the FG lock while clean starts. | service + deterministic race test | 2 |
| AC15 | `occurred_at` 7 months ago or 25 hours ahead answers 422; 2 hours ahead posts in the current server month. | service test | 2 |
| AC16 | The plan 2 migration assigns no outlet. The preflight query lists, per outlet, every client with documents there and its latest header `created_at` (ties by `id`), also when the operating client changed and has not posted yet. After the deploy, a document for an outlet without an assignment answers 422. | migration + query test | 2 |
| AC17 | A save that replaces 500 outlets ends 500 rows and inserts 500 rows, each with actor and time. A failure in the save rolls back every row and writes no summary log. A parallel posting at one of those outlets and the save both finish without a deadlock. | service + race test | 2 |
| AC18 | An outlet whose assignment ended and that moved to trash is kept by outlet clean. | service test | 2 |
| AC19 | Changing the code of MKG while a client holds it answers 409, and its name still saves. A save that holds MKG first makes a parallel code change answer 409; a code change that holds MKG first makes a save by the old code answer 404. No client ever holds an outlet under a changed code. | service + deterministic race tests | 2 |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Plan |
|---|---|---|---|---|---|---|
| AB1 | Tampered authority fields | Body sends `created_by`, `period_month`, or a balance | Ignored; the server computes them | S10 | unknown fields have no effect | 1 |
| AB2 | Double submit | The same document twice, or 10 times in parallel | One effect; replays answer `replayed` | S11, T08 | parallel identical documents post once | 1 |
| AB3 | Key reuse with another body | Same `document_id`, other lines | 409; nothing written | S11 | changed body answers 409 | 1 |
| AB4 | Cross-scope write | Plan 1: a client without the scope posts. Plan 2: a client posts for an outlet that is not set on it | 403; 422; nothing written | S05, S09 | scope test; other-outlet test | 1, 2 |
| AB5 | Movement id reuse | A new document reuses an old `movement_id` | 422; nothing written | S11 | reused movement id answers 422 | 1 |
| AB6 | Wrong identity | A user token on the integration route; a revoked key | 401 | S20 | cross-identity test | 1 |
| AB7 | Oversized body | 201 lines or a body over 512 KB | 422; 413 | S06, S22 | limit tests | 1 |
| AB8 | Flood | More than 600 requests per minute | 429 | S15 | existing rate-limit test | 1 |
| AB9 | Admin hides shrink | ERP user adjusts or rejects FG at an outlet of a client | 409 | S14 | adjust at client outlet answers 409 | 2 |
| AB10 | Outlet takeover | Admin sets an outlet that another client holds | 409 | S05 | taken outlet answers 409 | 2 |
| AB11 | Rewrite of old periods | `occurred_at` older than 6 months | 422 | S13 | old period answers 422 | 2 |
| AB12 | Outlet list leak | A user without `system:integration:manage` calls the outlet search | 403 | S01 | option search answers 403 | 2 |
| AB13 | Key swap under a client | An outlet admin changes the code of an outlet that a client writes, so POS documents land on another outlet or fail | 409; the code stays | D14, S14 | code change of a held outlet answers 409 | 2 |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11, S13 | Documents: never deleted. Outlet assignments: status strategy; `removed_at` ends one, rows are never deleted. | Posted records stay; the assignment rows are the audit of outlet changes. |
| S11 | The idempotency scope is the client id, not `source.brand`. | The API key decides the scope. |
| S05 | Plan 1 accepts any outlet from a client with the scope. Plan 2 limits it to the outlets set on the client and answers 422, not 404, for another outlet; unknown, trashed, and foreign outlets share one message (PR #171 review F8). | Plan 1 assumes one POS client per deployment. POS dead-letters 422 at once but retries a 404 until its attempt limit. |
| D13 | Exception: the CHECK on `fg_stocks` allows a negative GOOD balance. "Only a stock-document posting may go negative" lives in the ledger option, with tests (AC3). | A CHECK cannot see the caller; a trigger costs more ERP change. |
| D14 | Stock document: advisory lock per (client, `document_id`), then plan 2 the outlet row `FOR SHARE`, then the FG rows. Client update (plan 2): the client row `FOR NO KEY UPDATE`, then the changed outlet rows `FOR UPDATE` in id order ([flow.md#lock-order](flow.md#lock-order)). | No deadlock: a header foreign key check takes `KEY SHARE`, which `FOR NO KEY UPDATE` does not block. A retry never sees a half state; parallel saves of one client serialize. |
| D09 | `postStockEntries` inserts the movements of a posting in one statement. | A 200-line document must not run 200 inserts. |
| D09 | Exception (user decision 2026-10-26): the FG stock import checks the outlet assignment per changed row, inside its existing row transaction. Each changed row adds one outlet lock and one read. | The import already runs one transaction per changed row, with the warehouse guard. A guard per chunk needs a new import design with a lock order over all FG ([plan 2 N5](../../../plans/2026-10-26-pos-stock-documents-plan2.md)). |
| J02 | Direct call in the request, no queue. | POS retries until a 2xx; a document has at most 200 lines. |
| H05, H06 | Additive contract. The success envelope stays `{ status, data }`; the POS adapts its 2xx check (user decision 2026-10-24). | Fewest ERP changes (user decision 2026-10-24). |
| S02 | One activity log row per applied document, none on replay; one summary row per client update. | The header and the assignment rows are the business records. |
| H01, user policy | Integration contracts name records by business code: the outlet by `code` (`location.code`, `stock_outlet_codes`), the FG by `code` = SKU. No slug is an identifier of this contract (user decision 2026-10-26, PR #171 review). The outlet code is locked while a client holds the outlet (BR20). | A slug is invisible to POS staff; the code is the shared key. The lock keeps the key stable without a separate id. |
| D10, FD04, S22 | Plan 2: the outlet search is paged (`take` ≤ 100); a client holds at most 500 outlets, returned in the client detail. List mode: search with the first 20 results (user decision 2026-10-24). | Bounded lists without a new list screen. |

## Open questions

- Decided (user decision 2026-10-24): the POS adapts its 2xx check to `status: "success"`; ERP adds no `success: true`. BR19 readers are in plan 1. — owner: POS team for the 2xx change, blocks: the joint test.
- POS work: send the full ledger of each outlet, every movement counted in the opening included; check that ledger rows written before the outbox existed (POS migrations 0064 → 0065) also reach ERP. Optional: read `details[].path` as an array. Operations: map outlets before the first catalog pull, import the SKU mapping, leave warehouses unmapped. — owner: POS team, blocks: the joint test.
- Decided (user decision 2026-10-24): the demo server imports the full FG master, not only the seed (24 FG). — owner: user, blocks: the demo.
- Decided (user decision 2026-10-24): unknown request fields are ignored, not rejected.
- Decided (user decision 2026-10-24): the plan 2 time rule allows 24 hours ahead instead of the K5 default of 10 minutes, because a sale takes the tablet clock.
- Closed by plan 2: BR6 is enforced in code. A deployment that runs only plan 1 keeps it as an operating rule. — owner: user.
- Ecommerce plans to write stock documents like the POS (2026-10-24). Plan 2 stops one client from posting at the outlet of another client (BR4). Recommendation: Ecommerce starts writing after the plan 2 deploy, with only its own `ONLINE` outlet set on its client. Its 2026-10-16 read model (ERP as on-hand source, `GET /inventory/stocks` and `GET /inventory/stock-movements`) must not run at the same outlet as its write model. — owner: user and Ecommerce team.
- Accepted risk with K4: goods that arrive at an outlet stay in the source ERP warehouse until its next import, so the forecast counts them twice in that window. — owner: user.
- Closed by issue #140 (PRs #169, #170): stock readers and ERP writers use the Asia/Jakarta business month as "current", the same month as stock documents (BR12).
