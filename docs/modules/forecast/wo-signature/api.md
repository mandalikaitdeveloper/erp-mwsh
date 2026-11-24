# Forecast — Signatures — API

After the contract lock, the source of truth is `@erp/shared` and the route files. This file
lists endpoints, permissions, and error cases. It does not copy Zod fields. Error envelope and
codes: `apps/api/docs/ERROR_HANDLING.md`. Every endpoint is new and additive (H06); no existing
response schema changes.

## Endpoints

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/app/forecast/rm/sign-off?group&month&year` | Sign-off view of one RM unit: status, signer, image URL, time, fingerprint, approvers (BR9, BR10) | `forecast:rm:read` | 200 | 401, 403, 422 | implemented |
| POST | `/api/app/forecast/rm/sign-off` | Sign one RM unit; body: `group`, `month`, `year`, `fingerprint` | `forecast:rm:finalize` + `forbidActAs` | 201 | 401, 403, 409, 422 | implemented |
| POST | `/api/app/forecast/rm/sign-off/revoke` | Revoke the active sign-off of one RM unit; body: `group`, `month`, `year` | `forecast:rm:finalize` + `forbidActAs` | 200 | 401, 403, 422, 404 | implemented |
| GET | `/api/app/forecast/discontinue/sign-off?month&year` | Sign-off view of one Discontinue unit | `forecast:rm:read` | 200 | 401, 403, 422 | implemented |
| POST | `/api/app/forecast/discontinue/sign-off` | Sign one Discontinue unit; body: `month`, `year`, `fingerprint` | `forecast:rm:finalize` + `forbidActAs` | 201 | 401, 403, 409, 422 | implemented |
| POST | `/api/app/forecast/discontinue/sign-off/revoke` | Revoke; body: `month`, `year` | `forecast:rm:finalize` + `forbidActAs` | 200 | 401, 403, 422, 404 | implemented |
| GET | `/api/app/prodev/projections/:id/sign-off?month&year` | Sign-off view of one Prodev unit | `prodev:read` | 200 | 401, 403, 422, 404 | implemented |
| POST | `/api/app/prodev/projections/:id/sign-off` | Sign one Prodev unit; body: `month`, `year`, `fingerprint` | `prodev:manage` + `forbidActAs` | 201 | 401, 403, 404, 409, 422 | implemented |
| POST | `/api/app/prodev/projections/:id/sign-off/revoke` | Revoke; body: `month`, `year` | `prodev:manage` + `forbidActAs` | 200 | 401, 403, 422, 404 | implemented |
| GET | `/api/app/purchase/po/candidates/fragrance/approvers?month&year` | Signature boxes of the fragrance candidates list: approvers (BR15) and the FFO sign-off of the month (BR20) | `purchase:po:fragrance:read` | 200 | 400, 401, 403 | implemented |
| GET | `/api/app/purchase/po/candidates/general/local/approvers?month&year` | Same, local; sign-off of FP_LOCAL | `purchase:po:local:read` | 200 | 400, 401, 403 | implemented |
| GET | `/api/app/purchase/po/candidates/general/import/approvers?month&year` | Same, import; sign-off of FP_IMPORT | `purchase:po:import:read` | 200 | 400, 401, 403 | implemented |

The three sign-off resources share one contract in `@erp/shared` (one response schema for the
view, one request schema per unit kind). The approver item has the same shape in the sign-off
view and in the candidates approvers response. The candidates approvers response also carries
`sign_off`: the sign-off view fields of the main RM group unit (BR20), without its approvers.

The view always carries the current `fingerprint`, also when the status is `UNSIGNED`, so the
client can send it with the sign request (BR19). The view never carries the signer or the
fingerprint of a stale row. Signature images are presigned GET URLs with
`S3_PRESIGNED_TTL_SEC` (`apps/api/src/lib/s3.ts:34-39`); the client fetches the view again
before a print.

Changed behavior of existing endpoints (no contract change): the single and bulk WO approve
endpoints of `purchase/po/candidates` also store the approver's signature snapshot (BR11). The
WO save endpoint of `forecast/rm` clears it when it moves a WO back to DRAFT (BR13).

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 422 | `VALIDATION_ERROR` | Forecast and Prodev routes (validator default, `apps/api/src/lib/validator.ts:10`): unknown body field (strict schema), month outside 1–12, year outside the planning range, `fingerprint` not 64 hex chars (AB1) | implemented |
| 400 | `VALIDATION_ERROR` | Candidates approvers route: bad query, as its neighbors (`candidates.route.ts:47`) | implemented |
| 403 | `FORBIDDEN` | Missing permission key | implemented |
| 403 | `ACT_AS_BLOCKED` | Sign or revoke under act-as (`forbidActAs`, `apps/api/src/middleware/act-as.ts:11-12`, BR16) | implemented |
| 404 | `NOT_FOUND` | Projection not found; revoke without an active sign-off (BR7) | implemented |
| 409 | `SIGN_OFF_EXISTS` | The unit has a valid sign-off (BR6), also when a parallel sign won (AC10) | implemented |
| 409 | `SIGN_OFF_STALE` | The body fingerprint differs from the server fingerprint (BR19) | implemented |
| 422 | `SIGN_OFF_NO_WORK_ORDER` | The unit has no Work Order (BR8) | implemented |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-23 | New sign-off and approvers endpoints and schemas; new enums for the sign-off scope and end reason | no | [plan](../../../plans/2026-11-23-wo-recommendation-signature.md) |

## Workflow change (2026-11-24, BR21–BR30)

New endpoints (approver sign-off "Diketahui"):

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| POST | `/api/app/forecast/rm/sign-off/approver` | Approver signs one RM unit; body: `group`, `month`, `year`, `fingerprint` (the maker fingerprint the approver saw) | `requireAnyPerm` of the three `purchase:po:<category>:candidate-approve` keys + `forbidActAs`; the service checks the key mapped to the group (BR26) | 201 | 401, 403, 409, 422 | implemented |
| POST | `/api/app/forecast/rm/sign-off/approver/revoke` | Approver revokes; body: `group`, `month`, `year` | same | 200 | 401, 403, 404, 409, 422 | implemented |
| POST | `/api/app/forecast/discontinue/sign-off/approver` | Same for the Discontinue unit; body: `month`, `year`, `fingerprint` | any of the three keys (A6) + `forbidActAs` | 201 | 401, 403, 409, 422 | implemented |
| POST | `/api/app/forecast/discontinue/sign-off/approver/revoke` | Revoke | same | 200 | 401, 403, 404, 409, 422 | implemented |
| POST | `/api/app/prodev/projections/:id/sign-off/approver` | Same for a Prodev unit; body: `month`, `year`, `fingerprint` | any of the three keys (A6) + `forbidActAs` | 201 | 401, 403, 404, 409, 422 | implemented |
| POST | `/api/app/prodev/projections/:id/sign-off/approver/revoke` | Revoke | same | 200 | 401, 403, 404, 409, 422 | implemented |
Changed responses (all on schemas new in this branch, not deployed, so not breaking, H06):
- The sign-off view (RM, Discontinue, Prodev) adds `stage` (`DRAFT` | `DIAJUKAN` | `DIRILIS`), `approver_sign_off` (`signer_name`, `signature_url`, `signed_at`, or null), and `all_approved` (boolean). `approvers[]` stays for audit.
- The candidates approvers response adds `approver_sign_off` of the main RM group and `units[]`: one item per unit that has Work Orders in the shown category and month (main group, Kertas Tester, Prodev Projections, Discontinue): unit `kind`, `key`, `label`, `stage`, and `wo_count` for every unit; `approved_count`, `all_approved`, and the `can_sign` / `can_revoke` hints only for a DIAJUKAN or DIRILIS unit (a DRAFT unit carries label, stage, and `wo_count` only, BR24; the server stays the authority). `approvers[]` holds only approvals of DIAJUKAN or DIRILIS units and of legacy WOs (BR24, BR30). `sign_off` stays the maker sign-off of the main group. The `key` is the natural key per kind, not an internal id: for `RM_GROUP` the group code (`FFO`, `FP_LOCAL`, `FP_IMPORT`, `TESTER`), for `PRODEV` the Projection id, for `DISCONTINUE` the literal `DISCONTINUE`. The `@erp/shared` schema checks the shape of `key` per `kind`.
- The candidates list (`GET .../candidates/<category>`) drops the Work Orders of DRAFT units (BR24); legacy Work Orders stay (BR30). Each bucket adds `work_order_released` (boolean, additive, H06): true when the unit of the Work Order is DIRILIS or the Work Order is legacy (BR28, BR30). The web gates "Tambah ke PO" per Work Order with it; the server 422 stays the authority. Added 2026-11-24 after the fe audit: a gate per category cannot meet AC48 or a mixed list.

Changed behavior of existing endpoints:
- WO save, reset, Prodev upsert, discard, corrections, Discontinue save: 409 `RECOMMENDATION_LOCKED` when the unit is DIAJUKAN or DIRILIS (BR22).
- Maker revoke: 409 `RECOMMENDATION_RELEASED` when the unit has an approver sign-off (BR23).
- WO approve single: 422 `RECOMMENDATION_NOT_SUBMITTED` (BR25). Bulk approve: a new row code `RECOMMENDATION_NOT_SUBMITTED` in `PurchaseRmCandidateBulkApproveCode` (enum change: the web narrowings of that enum are listed in the plan, L115).
- Recommendation correction save and delete: 422 `RECOMMENDATION_NOT_SUBMITTED` in DRAFT, 409 `RECOMMENDATION_RELEASED` in DIRILIS (BR29, A7).
- Every PO writer that creates a Work Order allocation: 422 `RECOMMENDATION_NOT_RELEASED` for a Work Order of a unit that is not DIRILIS and not legacy (BR28, BR30).

New error codes:

| Status | `code` | When | Status |
|---|---|---|---|
| 409 | `RECOMMENDATION_LOCKED` | A WO writer on a DIAJUKAN or DIRILIS unit | implemented |
| 409 | `RECOMMENDATION_RELEASED` | Maker revoke or a correction on a DIRILIS unit | implemented |
| 409 | `APPROVER_SIGN_OFF_EXISTS` | Approver signs a unit that already has an active approver sign-off | implemented |
| 409 | `RECOMMENDATION_HAS_PO` | Approver revoke while a WO of the unit has a PO allocation | implemented |
| 422 | `RECOMMENDATION_NOT_SUBMITTED` | Approve, correction, or approver sign on a DRAFT unit | implemented |
| 422 | `RECOMMENDATION_NOT_ALL_APPROVED` | Approver sign while a WO of the unit is not APPROVED | implemented |
| 422 | `RECOMMENDATION_NOT_RELEASED` | A PO allocation for a WO of a unit that is not DIRILIS | implemented |