# One approval at the WO — API

Base path `/api/app/purchase`. Schemas live in `packages/shared/src/purchase/`; this file names them.

| Method | Path | Permission | Success | Errors | Status |
|---|---|---|---|---|---|
| POST | `/po/candidates/fragrance/work-order/approve-bulk` | `purchase:po:fragrance:candidate-approve` | 200 results per row | 400 schema (1–100 rows, duplicate id), 401, 403 without the key; per row: the `code` table below | planned |
| POST | `/po/candidates/general/local/work-order/approve-bulk` | `purchase:po:local:candidate-approve` | same | same | planned |
| POST | `/po/candidates/general/import/work-order/approve-bulk` | `purchase:po:import:candidate-approve` | same | same | planned |
| POST | `/po/:slug/submit` | `purchase:po:<category>:order` | 200 `ResponsePurchaseOrderSchema`; `PENDING_APPROVAL`, or `ORDERED` when the flag is off | see the error table | changed (planned) |
| POST | `/po/:slug/approve` | `purchase:po:<category>:approve` | 200 `ResponsePurchaseOrderSchema`, `ORDERED` | see the error table | changed (planned) |
| PATCH | `/po/:slug/amend` | `purchase:po:<category>:amend` (was `order`) | 200 `ResponsePurchaseOrderSchema` | see the error table | changed (planned) |
| POST | `/po` (draft create) | `purchase:po:<category>:write` | 201 `ResponsePurchaseOrderSchema` | see the error table | changed (planned) |
| PUT | `/po/:slug` (draft replace) | `purchase:po:<category>:write` | 200 `ResponsePurchaseOrderSchema` | see the error table | changed (planned) |
| PATCH | `/po/:slug/financials` (charges and terms of a draft) | `purchase:po:<category>:write` | 200 `ResponsePurchaseOrderSchema` | see the error table | changed (planned) |
| GET | `/po/settings` | any `purchase:po:<category>:read` | 200 `{ po_approval_enabled }` | 401, 403 | planned |

Request and response changes of the changed endpoints. Only new fields are listed; every
other field and every existing error stays as the code has it today.

| Endpoint | Request schema (`@erp/shared`) | New request fields | Response change |
|---|---|---|---|
| submit | `RequestPurchaseOrderSubmitSchema` (`purchase/approval/approval.schema.ts`): `expected_version` | `idempotency_key` (UUID, required) | `ResponsePurchaseOrderSchema` adds `no_additional_charges`, `vat_exempt` |
| approve | `RequestPurchaseOrderApproveSchema` (same file): `expected_version` | `idempotency_key` (UUID, required) | same |
| amend | `RequestPurchaseOrderAmendSchema` (`purchase/po/amend/amend.schema.ts`) | `no_additional_charges`, `vat_exempt` (optional booleans) | same |
| draft create, replace | `RequestPurchaseOrderSchema` picks (`purchase/po/po.schema.ts`, route `po/po.route.ts:44,57`) | `no_additional_charges`, `vat_exempt` (optional, default `false`) | same |
| financials | local `financialsSchema` (`po/po.route.ts:71`), built from shared charge and term schemas | `no_additional_charges`, `vat_exempt` (optional) | same |

New errors of the changed endpoints:

| Endpoint | HTTP | `code` | When |
|---|---|---|---|
| submit, approve | 400 | `VALIDATION_ERROR` | No `idempotency_key` |
| submit, approve | 409 | `IDEMPOTENCY_CONFLICT` | Same key and actor, another payload (BR13) |
| submit, approve | 422 | `PO_INCOMPLETE` | Gate fails; `details.missing[]` holds the field keys of [flow.md](flow.md#completeness-gate) |
| amend | 403 | (permission middleware) | No `purchase:po:<category>:amend` (BR7) |
| amend, draft create, replace, financials | 422 | `PO_CHARGE_CHOICE_CONFLICT` | A flag and a conflicting charge in the result (BR11, BR14) |

Existing errors that stay, from the services today: submit and approve `STALE_PURCHASE_ORDER_VERSION`,
`WORK_ORDER_ALLOCATION_OVERFLOW`, `PURCHASE_EXCHANGE_RATE_UNAVAILABLE`; approve
`PURCHASE_APPROVAL_HIERARCHY` (flag on, and pending POs when off); amend `AMEND_*`,
`PAYMENT_TERM_HAS_DOCUMENTS`, `PURCHASE_EXCHANGE_RATE_CHANGED`. The plan copies the full list from
the code when it writes the route tests.

Bulk contract (`packages/shared/src/purchase/po/candidates/candidates.schema.ts`, planned):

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

Compatibility (H06): the two booleans are optional in the request and always present in the
response. A client that does not send them saves `false`. An old web build can still save a
draft, but it cannot publish: it sends no `idempotency_key`, so submit and approve return 400.
Deploy the API and the web app together (README BR15).

Each POST/PATCH handler writes the activity log. The bulk handler writes one entry with the list of
approved WO ids.

Permission registry: add `fragranceAmend`, `importAmend`, `localAmend` to
`packages/shared/src/rbac/permissions.ts` with Indonesian descriptions ("Ubah PO terbit …"). Change the three `*Order` descriptions from
"Order, amend, dan cancel …" to "Order dan cancel …" (`permissions.ts:125,135,145`).

Postman: add the bulk endpoints and `GET /po/settings` under Purchase → PO.
