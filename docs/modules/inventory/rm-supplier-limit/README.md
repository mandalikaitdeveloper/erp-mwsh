# Inventory RM — Supplier limit per request

Status: implemented (plan [2026-11-13-rm-supplier-array-limit](../../../plans/2026-11-13-rm-supplier-array-limit.md))
Owner modules: backend `apps/api/src/modules/application/inventory/rm/`, `inventory/shared/`, and `inventory/fg/builder/`; contract `packages/shared/src/inventory/rm/` and `packages/shared/src/inventory/fg/builder/`; frontend `apps/web/src/features/inventory/rm/` and `apps/web/src/features/inventory/fg/builder/`
Base path: `/api/app/inventory/rm`, `/api/app/inventory/fg/builder`
Source: issue #263 (security review be F2 of [rm-supplier-currency](../rm-supplier-currency/README.md), rule S22)

Other files: [api.md](api.md), [ui.md](ui.md). No `data.md`: no model changes. No `flow.md`: no new flow.

## Purpose

The supplier arrays of the RM request and of the FG builder request have no maximum length.
One request can carry any number of supplier rows into one transaction. This change limits the
number of supplier rows per Raw Material and per FG builder request.

`link` means one `SupplierMaterial` row, as in [rm-supplier-currency](../rm-supplier-currency/README.md).

## Codebase findings

- Exists: three arrays have no `.max()`: `RequestRMSchema.suppliers`
  (`packages/shared/src/inventory/rm/rm.schema.ts:39-50`), `paired_rm_suppliers`
  (`packages/shared/src/inventory/fg/builder/builder.schema.ts:46`), and the suppliers of a NEW
  recipe item, which reuses `RequestRMSchema` (`builder.schema.ts:23`).
- Exists: the recipe has a maximum of 50 items (`builder.schema.ts:38`). The builder has no
  limit on the supplier rows of all items together. It runs in one transaction with a 15 s
  timeout (`inventory/fg/builder/builder.service.ts:43-46`).
- Exists: `resolveSuppliers` resolves the rows with a `supplier_slug` in one query. An inline
  row calls `getOrCreateSupplier` once per row (`inventory/shared/rm-write.shared.ts:57-84`).
- Exists: `syncSuppliers` locks the RM row and its links, upserts the request rows in one
  statement, and deletes every link that the request does not contain
  (`rm-write.shared.ts:105-159`). The request replaces the link list.
- Exists: `POST /inventory/rm` validates `RequestRMSchema`; `PUT /inventory/rm/:slug` validates
  `RequestRMSchema.partial()` (`inventory/rm/rm.route.ts:85-95`). Both use the same array schema.
- Exists: three writers change the number of links of an RM: the RM form and the FG builder
  through `syncSuppliers` (insert and delete), and the RM import (insert,
  `inventory/rm/import/bulk/bulk.upsert.ts:334`). Each locks the RM row before it writes a link
  (`rm-write.shared.ts:110-112`, `bulk.upsert.ts:20-29`). The import does not use these request
  schemas, so the number of links of an RM can grow outside the form.
- Exists: the PO draft sync and the PO amend sync only update an existing link; they never
  insert or delete one ([rm-supplier-currency flow](../rm-supplier-currency/flow.md#lock-order)).
  The RM sheet sync only reads links (`inventory/rm/sheet/sheet.utils.ts:22`).
- Exists: the add-row buttons have no limit: `rm-supplier-table.tsx:56` (RM form) and
  `supplier-form-section.tsx:46`, `:51` (FG builder). The RM form has its own row array schema
  (`apps/web/src/features/inventory/rm/rm.schema.ts:54`).
- Measured (local development database, 2026-11-13): 538 links, at most 2 links per RM.
- Not found: a body limit specific to these routes; a permission, model, or endpoint that this
  change needs.

Recommendation: a schema limit on every create array, a total limit for the FG builder, and a
service rule for the RM update that never refuses the links an RM already has. Reason: the
schema bounds the request cost (S22), and an RM with more links than the limit stays editable.

## Actors and permissions

No new permission key. The limits apply to every actor.

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Inventory staff | Save an RM with supplier rows inside the limit | `inventory:rm:write` | all | implemented |
| Inventory staff | Save an FG builder request with supplier rows inside the limits | `inventory:fg:write` | all | implemented |

## Scope

In scope:
- The limit per RM on RM create, RM update, and the FG builder (paired RM and NEW recipe items).
- The total limit of supplier rows in one FG builder request.
- A body size limit on the three write routes.
- The add-row buttons and the limit text in the RM form and the FG builder.

Out of scope:
- A limit on the links that the RM import adds.
- A database constraint on the number of links per RM.
- A change to the link list semantics of `syncSuppliers`.

## Business rules

`limit` is 5. `request cap` is 50. `builder total` is 100. The three values are constants in
`@erp/shared`; both apps import them.

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| BR1 | An RM create request has at most 5 supplier rows. | shared schema | implemented |
| BR2 | In an FG builder request, `paired_rm_suppliers` has at most 5 rows, and each NEW recipe item has at most 5 supplier rows. | shared schema | implemented |
| BR3 | An FG builder request has at most 100 supplier rows in total: `paired_rm_suppliers` plus the supplier rows of all NEW recipe items. | shared schema | implemented |
| BR4 | An RM update request has at most 50 supplier rows (request cap). | shared schema (update) | implemented |
| BR5 | After an RM update, the RM has at most `max(5, links before the update)` links. The service counts the stored links under the RM row lock and refuses a larger request. An RM that already has more than 5 links can keep, replace, or remove them, and cannot add one. | service | implemented |
| BR6 | The RM form and the FG builder disable the add-row buttons at the limit and show the limit text ([ui.md](ui.md)). The server rules BR1–BR5 are the authority. | RM form + FG builder | implemented |
| BR7 | The request body of RM create, RM update, and the FG builder is at most 512 KB. A larger body gets 413 `PAYLOAD_TOO_LARGE` before the JSON is parsed. | route (`bodyLimit`) | implemented |

## Acceptance criteria

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Given an RM create request with 6 supplier rows, then 422 `VALIDATION_ERROR` and nothing is written. With 5 rows, the RM is created. | shared schema test + route test |
| AC2 | Given an FG builder request with 6 `paired_rm_suppliers`, or with a NEW recipe item with 6 supplier rows, then 422 `VALIDATION_ERROR` and nothing is written. | shared schema test + route test |
| AC3 | Given an FG builder request with 101 supplier rows in total and no array over 5, then 422 `VALIDATION_ERROR`. With 100 rows in total, the schema accepts it. | shared schema test |
| AC4 | Given an RM update request with 51 supplier rows, then 422 `VALIDATION_ERROR`. | shared schema test + route test |
| AC5 | Given an RM with 3 links, when an update sends 6 rows of 6 suppliers, then 422 `VALIDATION_ERROR` and the 3 links are unchanged. With 5 rows, the RM has 5 links. | service test + route test |
| AC6 | Given an RM with 7 links, when an update sends the same 7 suppliers, or 7 rows with one supplier replaced, then the save succeeds. When it sends 8 suppliers, then 422 and the 7 links are unchanged. | service test |
| AC7 | Given an RM with 7 links, when an update sends 4 rows, then the RM has 4 links. A later update with 6 rows gets 422. | service test |
| AC8 | Given the RM form or an FG builder supplier section with 5 rows, then the add-row buttons are disabled and the limit text shows. | web UI test + visual |
| AC9 | Given the RM edit form of an RM with 7 links, then the 7 rows load, the add-row button is disabled, and the save of the unchanged rows succeeds. | web logic test + visual |
| AC10 | Given an RM create, an RM update, or an FG builder request with a body above 512 KB, then 413 `PAYLOAD_TOO_LARGE` and nothing is written. Given a body below 512 KB with an array above its limit, then 422 as in AC1–AC4. | route test |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Oversized create | A client sends thousands of inline supplier rows in an RM create | 422 before the service runs; nothing written (BR1) | S22 | shared schema test + route test (AC1) | implemented |
| AB2 | Oversized update | A client sends more than 50 supplier rows in an RM update | 422 before the service runs (BR4) | S22 | route test (AC4) | implemented |
| AB3 | Spread across recipe items | A client keeps each array at 5 and fills 50 NEW recipe items | 422 by the builder total (BR3) | S22 | shared schema test (AC3) | implemented |
| AB4 | Grow an RM over the limit | A client updates an RM with more rows than `max(5, stored links)` | 422; the links are unchanged (BR5) | S22, S10 | service test (AC5, AC6) | implemented |
| AB5 | Race on the count | Two updates of one RM, or an update and an RM import of that RM, run at the same time | Each update counts the links under the RM row lock, which the import also takes, so the count cannot change before the write (BR5) | D14 | held-lock race test | implemented |
| AB6 | Oversized body | A client sends a body of many megabytes so that the server parses it before the array limit refuses it | 413 before the JSON is parsed; nothing written (BR7) | S06, S22 | route test (AC10) | implemented |

No scoped model: an AB cross-scope row does not apply.

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| S22 | Every supplier array of an RM or FG builder request has a `.max()` in the shared schema: 5 on create, 50 on update, and 100 in total for the builder | The cost of one request is bounded before the service runs |
| S06 | `bodyLimit` of 512 KB on the three write routes, with the pattern and the value of `apps/api/src/modules/integration/stock-document/stock-document.route.ts:11-19` | A `.max()` runs after the JSON parse; the body limit bounds the parse (PLAN review r1 F1) |
| H06, H01 | The supplier rows of the RM update have their own base schema in `@erp/shared` with the request cap 50; the update route derives its body inline from the create schema (H01, no `RequestUpdate*` export); the create schema keeps the limit 5. A request above a limit gets 422. This is a new request limit; no response changes | The update must accept an RM that already has more than 5 links (user decision) |
| S10 | The service takes the stored link count from the database, never from the client | The client cannot raise its own limit |
| D14 | The count runs under the RM row lock. Every writer that inserts or deletes a link takes that lock first: the RM form, the FG builder, and the RM import (Codebase findings). The PO syncs lock link rows only, and they never change the number of links. No new lock | The count cannot change between the read and the write; the existing lock order stays |
| D01, D11 | No migration and no delete strategy change | No model changes |

## User decisions (2026-11-13)

- The limit per RM is 5.
- The FG builder has a total of 100 supplier rows per request.
- The add-row buttons are disabled at the limit, with a limit text.
- An RM that already has more links than the limit stays editable. The update refuses only a
  larger number of links: `max(5, stored links)`. The request cap of the update is 50.
- The three write routes get a body limit of 512 KB (PLAN review r1 F1).

## Rollout

1. Before the deploy, count the RMs above the limit in production:
   `SELECT count(*) AS rm_over_5, max(c) AS max_links FROM (SELECT count(*) AS c FROM supplier_materials GROUP BY raw_material_id) t WHERE c > 5;`
2. If `max_links` is above 50, stop: such an RM cannot be saved from the form. Raise the request
   cap in a new change first.
3. No migration. Deploy the API and the web together. An old browser tab gets 422 only when it
   sends more rows than a limit.

## Open questions

- ASSUMPTION: no production RM has more than 50 links. The production count was not available
  at design time (local development data: at most 2). Rollout step 1 checks it.
- The RM import can still give an RM more than 5 links (Scope). A limit on that writer is a
  separate decision for the user.
