# One approval at the WO — API

Base path `/api/app/purchase`. Schemas live in `packages/shared/src/purchase/`; this file names them.

| Method | Path | Permission | Success | Errors | Status |
|---|---|---|---|---|---|
| POST | `/po/candidates/fragrance/work-order/approve-bulk` | `purchase:po:fragrance:candidate-approve` | 200 results per row | 400 schema (1–100 rows), 401, 403; per row: `STALE_RM_WORK_ORDER`, `RM_PERIOD_FINALIZED`, 403 scope, 404 | planned |
| POST | `/po/candidates/general/local/work-order/approve-bulk` | `purchase:po:local:candidate-approve` | same | same | planned |
| POST | `/po/candidates/general/import/work-order/approve-bulk` | `purchase:po:import:candidate-approve` | same | same | planned |
| POST | `/po/:slug/submit` | `purchase:po:<category>:order` | 200; `ORDERED` when the flag is off | + 422 `PO_INCOMPLETE` with `details.missing[]` | changed (planned) |
| POST | `/po/:slug/approve` | `purchase:po:<category>:approve` | 200 | + 422 `PO_INCOMPLETE` | changed (planned) |
| PATCH | `/po/:slug/amend` | `purchase:po:<category>:amend` (was `order`) | 200 | 403 without the amend key | changed (planned) |
| PUT/POST | draft create and replace, charges-terms edit | unchanged | response adds `no_additional_charges`, `vat_exempt` | request adds the same two optional booleans (default `false`) | changed (planned) |
| GET | `/po/settings` | any `purchase:po:<category>:read` | 200 `{ po_approval_enabled }` | 401, 403 | planned |

Bulk contract (`packages/shared/src/purchase/po/candidates/candidates.schema.ts`, planned):

- `RequestPurchaseRmCandidateBulkApproveSchema`: `rows`, 1–100 items of `work_order_id` and
  `expected_version`; a duplicate `work_order_id` is a 400. Month and year come from the WO row.
- `ResponsePurchaseRmCandidateBulkApproveSchema`: `approved_count`, `failed_count`, and `results`
  in the order of the request. Each result has `work_order_id`, `status` (`APPROVED` | `FAILED`),
  `code` and `message` (null when approved), and `work_order` (the single-row
  `ResponsePurchaseRmCandidateWorkOrderSchema`, null when failed).
- The call returns 200 when at least the schema passed, also when every row failed.

Compatibility (H06): the two booleans are optional in the request and always present in the
response. A client that does not send them saves `false`; the gate then asks for the choice at
submit. Deploy the API and the web app together; an old web build can still submit a PO that has
charges and an `INPUT_VAT` charge.

Each POST/PATCH handler writes the activity log. The bulk handler writes one entry with the list of
approved WO ids.

Permission registry: add `fragranceAmend`, `importAmend`, `localAmend` to
`packages/shared/src/rbac/permissions.ts` with Indonesian descriptions ("Ubah PO terbit …").

Postman: add the bulk endpoints and `GET /po/settings` under Purchase → PO.
