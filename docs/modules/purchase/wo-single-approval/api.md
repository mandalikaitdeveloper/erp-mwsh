# One approval at the WO — API

Base path `/api/app/purchase`. Schemas live in `packages/shared/src/purchase/`; this file names them.

| Method | Path | Permission | Success | Errors | Status |
|---|---|---|---|---|---|
| POST | `/po/candidates/fragrance/work-order/approve-bulk` | `purchase:po:fragrance:candidate-approve` | 200 results per row | 400 schema (1–100 rows, duplicate id), 401, 403 without the key; per row: the `code` table below | implemented |
| POST | `/po/candidates/general/local/work-order/approve-bulk` | `purchase:po:local:candidate-approve` | same | same | implemented |
| POST | `/po/candidates/general/import/work-order/approve-bulk` | `purchase:po:import:candidate-approve` | same | same | implemented |
| POST | `/po/:slug/submit` | `purchase:po:<category>:order`; with the flag off also `purchase:po:<category>:publish` (service, BR16) | 200 `ResponsePurchaseOrderSchema`; `PENDING_APPROVAL`, or `ORDERED` when the flag is off | see the error table | changed (implemented) |
| POST | `/po/:slug/approve` | `purchase:po:<category>:approve` | 200 `ResponsePurchaseOrderSchema`, `ORDERED` | see the error table | changed (implemented) |
| PATCH | `/po/:slug/amend` | `purchase:po:<category>:amend` (was `order`) | 200 `ResponsePurchaseOrderSchema` | see the error table | changed (implemented) |
| POST | `/po` (draft create) | `purchase:po:<category>:write` | 201 `ResponsePurchaseOrderSchema` | see the error table | changed (implemented) |
| PUT | `/po/:slug` (draft replace) | `purchase:po:<category>:write` | 200 `ResponsePurchaseOrderSchema` | see the error table | changed (implemented) |
| PATCH | `/po/:slug/financials` (charges and terms of a draft) | `purchase:po:<category>:write` | 200 `ResponsePurchaseOrderSchema` | see the error table | changed (implemented) |
| GET | `/po` (list) | any `purchase:po:<category>:read` | 200; each item of `ResponsePurchaseOrderSchema` adds the PO-level fields of the table below; detail-only fields are `null` (one schema for list and detail, `packages/shared/src/purchase/po/po.schema.ts:512-514`) | unchanged | changed (implemented) |
| GET | `/po/:slug` (detail) | any `purchase:po:<category>:read` | 200 `ResponsePurchaseOrderSchema` with every new field of the table below | unchanged | changed (implemented) |
| GET | `/po/approvals` (inbox) | any `purchase:po:<category>:approve` | 200; each item of `ResponsePurchaseOrderSchema` (own mapping, `po/po.service.ts:672-675,774-820`) adds the PO-level fields; detail-only fields `null` | unchanged | changed (implemented) |
| GET | `/po/settings` | any `purchase:po:<category>:read` | 200 `ResponsePurchaseSettingsSchema` (`purchase/po/settings.schema.ts`): `po_approval_enabled` | 401 `UNAUTHORIZED`, 403 `FORBIDDEN` | implemented |

Request and response changes of the changed endpoints. Only new fields are listed; every
other field stays as the code has it today. Every existing error stays too, with these exceptions on submit and approve: a wrong status
changes from 422 to 409 `PURCHASE_ORDER_INVALID_STATUS` (D12); an inactive supplier, an inactive
RM, a missing warehouse, and a rate outside the bounds change from 422 `VALIDATION_ERROR` to 422
`PO_INCOMPLETE`. Approve also gains the FG destination check (below).

| Endpoint | Request schema (`@erp/shared`) | New request fields | Response change |
|---|---|---|---|
| submit | `RequestPurchaseOrderSubmitSchema` (`purchase/approval/approval.schema.ts`): `expected_version` | `idempotency_key` (UUID, required) | `ResponsePurchaseOrderSchema` adds `no_additional_charges`, `vat_exempt`, `published_without_approval`, `completeness_missing`, `item_extras`, `amend_choice_changes` (see below) |
| approve | `RequestPurchaseOrderApproveSchema` (same file): `expected_version` | `idempotency_key` (UUID, required) | same |
| amend | `RequestPurchaseOrderAmendSchema` (`purchase/po/amend/amend.schema.ts`). Its `touched` predicate (`:48-50`) and the service no-change guard (`po/amend/amend.service.ts:178-179`) count a flag change as a change | `no_additional_charges`, `vat_exempt` (optional booleans) | same |
| draft create, replace | `RequestPurchaseOrderSchema` picks (`purchase/po/po.schema.ts`, route `po/po.route.ts:44,57`) | `no_additional_charges`, `vat_exempt` (optional, no schema default) | same |
| financials | `RequestPurchaseOrderFinancialsSchema` (`purchase/po/po.schema.ts`). It moves the local `financialsSchema` (`po/po.route.ts:71-75`) into `@erp/shared`. Its refine accepts a request with charges, terms, or a flag; a flag alone is a valid change | `no_additional_charges`, `vat_exempt` (optional) | same |

Errors per changed endpoint. Codes come from `apps/api/src/lib/errors.ts` (class default) or the
named code. Every endpoint also returns 401 `UNAUTHORIZED` without a token, 403 `FORBIDDEN`
without the route permission, and 400 `VALIDATION_ERROR` on a schema error.

| Endpoint | HTTP | `code` | When | Status |
|---|---|---|---|---|
| submit, approve | 400 | `VALIDATION_ERROR` | No `idempotency_key` | implemented |
| submit, approve | 409 | `IDEMPOTENCY_CONFLICT` | Same key and actor, another payload (BR13) | implemented |
| submit, approve | 422 | `PO_INCOMPLETE` | Gate fails; `details.missing[]` holds the field keys of [flow.md](flow.md#completeness-gate) | implemented |
| submit, approve | 404 | `NOT_FOUND` | PO slug does not exist | existing |
| submit, approve | 403 | `FORBIDDEN` | No key of the PO category | existing |
| submit, approve | 409 | `STALE_PURCHASE_ORDER_VERSION` | `expected_version` differs | existing |
| submit, approve | 409 | `PURCHASE_ORDER_INVALID_STATUS` | Wrong status for the action (D12). Today 422 `VALIDATION_ERROR` (`po/approval/approval.service.ts:27,180`); the route tests that pin 422 change with it. Preview and correction keep 422: they are outside this change | implemented |
| submit, approve | 409 | `WORK_ORDER_ALLOCATION_OVERFLOW` | Allocation passes the WO quantity | existing |
| submit, approve | 422 | `PO_INCOMPLETE` (`exchange_rate`) | Rate outside the valid bounds; today 422 `VALIDATION_ERROR` "Kurs tidak valid" (`internal/purchase-order.shared.ts:431-435`). No master snapshot is not an error | implemented |
| submit | 422 | `PO_FG_DESTINATION_ITEM` | FG destination item rule (`approval.service.ts:40`) | existing |
| approve | 422 | `PO_FG_DESTINATION_ITEM` | FG destination item rule; today approve does not run it (`approval.service.ts:192-199`); flow.md error order | implemented |
| submit, approve | 422 | `VALIDATION_ERROR` | A WO of the PO is not APPROVED (`po/po.service.ts:1155`) | existing |
| submit (flag off), approve | 409 | `CONFLICT` | Monthly document number passes 9999 (`internal/purchase-order.shared.ts:596-599`) | existing |
| approve | 403 | `PURCHASE_APPROVAL_HIERARCHY` | Hierarchy BR1 refuses | existing |
| approve | 403 | `FORBIDDEN` | Approver created or submitted the PO (SoD) | existing |
| submit | 403 | `FORBIDDEN` | Flag off and no `purchase:po:<category>:publish` (BR16) | implemented |
| amend | 403 | `FORBIDDEN` | No `purchase:po:<category>:amend` (BR7) | implemented |
| amend | 422 | `PO_CHARGE_CHOICE_CONFLICT` | Flag and conflicting charge in the result (BR14) | implemented |
| amend | 409 | `STALE_PURCHASE_ORDER_VERSION` | Version differs | existing |
| amend | 404 | `NOT_FOUND` | PO slug does not exist (`lockPurchaseOrder`, `internal/purchase-order.shared.ts:533`) | existing |
| amend | 400 | `AMEND_CURRENCY_PAID_TERM_EXISTS`, `AMEND_CURRENCY_REQUIRES_ALL_PRICES`, `AMEND_CURRENCY_REQUIRES_CHARGES`, `AMEND_RATE_PAID_TERM_EXISTS`, `AMEND_PAYMENT_TERMS_REQUIRED`, `PAYMENT_TERM_HAS_DOCUMENTS` | Legacy amend rules (`docs/App/purchase/business-flow.md` §6, `po/amend/amend.service.ts`) | existing |
| amend | 400 | `PAID_PAYMENT_TERM_LOCKED`, `PAID_PAYMENT_TERM_AMOUNT_LOCKED`, `AMEND_TOTAL_BELOW_PAID`, `PAYMENT_TERMS_TOTAL_MISMATCH`, `PAYMENT_TERMS_EXCEED_TOTAL` | Paid-term and term-total rules (`po/amend/amend.utils.ts:49-82`) | existing |
| amend | 400 | `PURCHASE_EXCHANGE_RATE_UNAVAILABLE` | Currency change without a negotiated rate and no valid master snapshot (`po/amend/amend.service.ts:63-69`). A rate-only change does not read a snapshot (`:75-80`) | existing |
| amend | 409 | `PURCHASE_EXCHANGE_RATE_CHANGED` | Previewed rate snapshot changed | existing |
| amend | 422 | `VALIDATION_ERROR` | Wrong status, price rules, or no change ("Tidak ada perubahan pada PO", `po/amend/amend.service.ts:178-179`; also a flag sent with its stored value). Term totals are the 400 codes above | existing |
| draft create, replace, financials | 422 | `PO_CHARGE_CHOICE_CONFLICT` | Flag and conflicting charge (BR11) | implemented |
| draft create, replace, financials | 422 | `VALIDATION_ERROR` | Draft rules today (price reason, quantity sum, terms) | existing |
| draft create, replace | 409 | `WORK_ORDER_ALLOCATION_OVERFLOW` | Allocation passes the WO quantity | existing |
| draft create, replace | 404 | `NOT_FOUND` | Supplier deleted (`po/po.service.ts:1395-1396`, `:1742-1743`) | existing |
| draft create, replace | 404 | `NOT_FOUND` | A WO id of an allocation does not exist (`internal/purchase-order.shared.ts:551-552`) | existing |
| submit | 422 | `VALIDATION_ERROR` | PO date is in a closed month (`assertPoDateIsNotInClosedMonth`, `approval.service.ts:34`), flag on and off. Approve does not check it (legacy `docs/App/purchase/business-flow.md:254`) | existing |
| draft create, replace | 422 | `PO_FG_DESTINATION_ITEM` | FG destination item rule | existing |
| replace, financials | 409 | `STALE_PURCHASE_ORDER_VERSION` | Version differs | existing |
| replace, financials | 404 | `NOT_FOUND` | PO slug does not exist | existing |

The HTTP status of an existing code is the one its error class sets today; the route tests of the plan assert each row.

Bulk contract (`packages/shared/src/purchase/po/candidates/candidates.schema.ts`):

- `RequestPurchaseRmCandidateBulkApproveSchema`: `rows`, 1–100 items of `work_order_id` and
  `expected_version`; a duplicate `work_order_id` is a 400. Month and year come from the WO row.
- `ResponsePurchaseRmCandidateBulkApproveSchema`: `approved_count`, `failed_count`, and `results`
  in the order of the request. Each result has `work_order_id`, `status` (`APPROVED` | `FAILED`),
  `code` and `message` (null when approved), and `work_order` (the single-row
  `ResponsePurchaseRmCandidateWorkOrderSchema`, null when failed).
- The call returns 200 when the schema passed, also when every row failed.
- `code` is an enum in `@erp/shared` (`PurchaseRmCandidateBulkApproveCode`):

| Condition (order of checks, flow.md) | `code` | `message` (UI text) |
|---|---|---|
| WO id does not exist, its RM is deleted, or it is not in the route category (S05) | `NOT_FOUND` | "Work Order tidak ditemukan" |
| Period finalized | `RM_PERIOD_FINALIZED` | "Periode sudah di-finalize, reopen dulu" |
| Version differs, or changed by a concurrent call | `STALE_RM_WORK_ORDER` | "Work Order berubah. Muat ulang sebelum approve" |
| Status is not DRAFT | `NOT_DRAFT` | "Work Order harus DRAFT untuk di-approve" |

`idempotency_key` on submit and approve is required (S11). An old web build that does not send it
gets 400; deploy the API and the web app together. The web app follows FS10: one key per dialog open, a new key when the payload changes, a reset after
success, and the same key on a retry after a network error (README AC18).

New response fields of `ResponsePurchaseOrderSchema` (not `.strict()`, so they are additive):

| Field | Level | Source | When null or empty |
|---|---|---|---|
| `no_additional_charges`, `vat_exempt` | PO | columns | never null |
| `published_without_approval` | PO | `auto_published` of the approval row that ordered the PO | `false` when not ordered or ordered by an approver |
| `completeness_missing` | PO, detail only | the gate function, read-only | `null` on list and on a PO past `PENDING_APPROVAL` |
| `item_extras` | PO, detail only | Map from item slug to `{ manual_reason, wo_open_qty }`. `manual_reason` is the column (H04: today not mapped). `wo_open_qty` is Σ over the line's WOs of (WO quantity − reserved by other active POs), from one batched `fetchReservedByWorkOrder` call per detail (D09) | `null` on list; `wo_open_qty` is `null` for a line with no allocation |
| `amend_choice_changes` | PO, detail only | `PurchaseOrderChange` rows of type `AMENDED` whose `after` holds a flag change: `{ change_created_at, field, before, after }` (BR17) | `[]` when none; `null` on list |

The item schema (`PurchaseOrderItemResponseSchema`, `packages/shared/src/purchase/po/po.schema.ts:285-322`)
is `.strict()`, and a deployed web build parses detail and save responses with it
(`apps/web/src/features/purchase/po/po.service.ts:117-127`). So no field is added to an item, to
the strict approval schema, or to the strict amend audit schema; every new field sits on the
non-strict PO level. A test parses a new response with the schema of `main` before this change.


The nested `ResponsePurchaseApprovalSchema` is `.strict()`; it does not change. The timeline keeps
its union; the UI reads `published_without_approval` to label the `APPROVED` entry.

Error paths for items: the gate and the commitment check report an item error as
`items[<item slug>].<field>`, not by index. The detail, the gate, and the form can order items
differently (`po/po.service.ts:107-130` has no `orderBy`; the lock reads `ORDER BY id`,
`internal/purchase-order.shared.ts:560-569`), so an index could mark the wrong row.

Omitted flags: the shared schema declares both flags optional with no Zod default, so the service
can tell an omitted flag from an explicit one. On draft create, the service writes `false` for an
omitted flag (the column default). On draft replace, financials, and
amend, an omitted flag keeps its stored value. BR11 is then checked on the result, so an edit
that adds a charge without sending `no_additional_charges = false` is refused with 422
`PO_CHARGE_CHOICE_CONFLICT` when the stored flag is `true`.

Compatibility (H06): the two booleans are optional in the request and always present in the
response. A client that does not send them gets `false` on draft create and keeps the stored
value on replace, financials, and amend (see "Omitted flags" above). An old web build can still save a
draft, but it cannot publish: it sends no `idempotency_key`, so submit and approve return 400.
Deploy the API and the web app together (README BR15).

Each POST/PATCH handler writes the activity log for a new effect. A replay of submit or approve
writes no activity log, no change row, and no decision request row; it returns the stored response.
The service returns `{ data, replayed }`; the controller writes the activity log only when
`replayed` is `false` (pattern: `candidates.service.ts:86-104`, `candidates.controller.ts:42-45`). The bulk handler writes one entry with the list of
approved WO ids.

Permission registry: add `fragrancePublish`, `importPublish`, `localPublish` ("Terbitkan PO tanpa approval …") and `fragranceAmend`, `importAmend`, `localAmend` to
`packages/shared/src/rbac/permissions.ts` with Indonesian descriptions ("Ubah PO terbit …"). Change the three `*Order` descriptions from
"Order, amend, dan cancel …" to "Order dan cancel …" (`permissions.ts:125,135,145`).

Postman (`apps/api/docs/postman/erp-flamboyan.postman_collection.json`): add the three bulk endpoints
and `GET /po/settings`; add `idempotency_key` to the existing "Submit PO" and "Approve PO" requests
(today "Approve PO" has none, `:11703`); add the two flags to the create, replace, financials, and
amend examples; add example responses for `PO_INCOMPLETE`, `PO_CHARGE_CHOICE_CONFLICT`,
`IDEMPOTENCY_CONFLICT`, and `PURCHASE_ORDER_INVALID_STATUS`; note the `amend` and `publish` keys.
