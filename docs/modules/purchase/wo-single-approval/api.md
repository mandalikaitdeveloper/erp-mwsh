# One approval at the WO — API

Base path `/api/app/purchase`. Schemas live in `packages/shared/src/purchase/`; this file names them.

| Method | Path | Permission | Success | Errors | Status |
|---|---|---|---|---|---|
| POST | `/po/candidates/fragrance/work-order/approve-bulk` | `purchase:po:fragrance:candidate-approve` | 200 results per row | 400 schema (1–100 rows, duplicate id), 401, 403 without the key; per row: the `code` table below | planned |
| POST | `/po/candidates/general/local/work-order/approve-bulk` | `purchase:po:local:candidate-approve` | same | same | planned |
| POST | `/po/candidates/general/import/work-order/approve-bulk` | `purchase:po:import:candidate-approve` | same | same | planned |
| POST | `/po/:slug/submit` | `purchase:po:<category>:order` | 200; `ORDERED` when the flag is off | + 422 `PO_INCOMPLETE` with `details.missing[]`; request adds `idempotency_key` (BR13); 409 `IDEMPOTENCY_CONFLICT` | changed (planned) |
| POST | `/po/:slug/approve` | `purchase:po:<category>:approve` | 200 | + 422 `PO_INCOMPLETE`; request adds `idempotency_key` (BR13); 409 `IDEMPOTENCY_CONFLICT` | changed (planned) |
| PATCH | `/po/:slug/amend` | `purchase:po:<category>:amend` (was `order`) | 200 | 403 without the amend key; request adds optional `no_additional_charges`, `vat_exempt` (BR14); 422 on a flag-charge conflict | changed (planned) |
| POST | `/po` (draft create) | `purchase:po:<category>:write` | 201; response adds `no_additional_charges`, `vat_exempt` | request adds the two optional booleans (default `false`); 422 on a flag-charge conflict (BR11) | changed (planned) |
| PUT | `/po/:slug` (draft replace) | `purchase:po:<category>:write` | 200; same response fields | same request fields and 422 | changed (planned) |
| PATCH | `/po/:slug/financials` (charges and terms of a draft) | `purchase:po:<category>:write` | 200; same response fields | same request fields and 422 | changed (planned) |
| GET | `/po/settings` | any `purchase:po:<category>:read` | 200 `{ po_approval_enabled }` | 401, 403 | planned |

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
