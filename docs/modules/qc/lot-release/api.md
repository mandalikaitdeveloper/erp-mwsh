# Gudang QC, Penyerahan, and QC documents (S3) — API

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/qc/penyerahan/`) and the route files.
Error envelope and codes: `apps/api/docs/ERROR_HANDLING.md`. The HOLD, the BA files, and the samples are in
[lot-inspection](../lot-inspection/api.md).

Status of every item in this file: implemented ([plan](../../../plans/2026-12-16-qc-lot-quality-release.md)).

## Permission keys

| Key | Needs | Level | Use |
|---|---|---|---|
| `qc:penyerahan:read` | – | view | Both lists, the detail, and the print |
| `qc:penyerahan:submit` | `qc:penyerahan:read` | manage | Hand over |
| `qc:penyerahan:receive` | `qc:penyerahan:read` | manage | Receive at the destination warehouse (final-decision BR39) |
| `qc:penyerahan:reverse` | `qc:penyerahan:read` | full | Reverse |

Each request also needs the PO category `read` key of each lot. A list leaves out the lots and documents of other categories. A detail or a write answers 403.

## Endpoints

| Method | Path | Purpose | Permission | Success | Errors |
|---|---|---|---|---|---|
| GET | `/api/app/qc/penyerahan/lots` | Lots that wait for the release decision (a HOLD of either check, or both checks released) and RELEASE lots with Dapat diserahkan above 0 (BR13) | `qc:penyerahan:read` | 200 | 401, 403, 422 |
| GET | `/api/app/qc/penyerahan` | Documents (BR18) | `qc:penyerahan:read` | 200 | 401, 403, 422 |
| GET | `/api/app/qc/penyerahan/:slug` | Detail and print data | `qc:penyerahan:read` + PO category `read` keys | 200 | 401, 403, 404 |
| POST | `/api/app/qc/penyerahan` | Hands over one or more lots to their warehouse (BR12, BR14–BR17) | `qc:penyerahan:submit` + PO category `read` keys | 201, 200 on a replay | 400, 401, 403, 404, 409, 422 |
| POST | `/api/app/qc/penyerahan/:slug/receive` | Receives a sent document once ([final-decision](../final-decision/api.md)) | `qc:penyerahan:receive` + access to the destination warehouse | 200 | 400, 401, 403, 404, 409, 422 |
| POST | `/api/app/qc/penyerahan/:slug/reverse` | Reverses a document once (BR19) | `qc:penyerahan:reverse` + PO category `read` keys | 200 | 400, 401, 403, 404, 409, 422 |

Changed behavior without a new shape:

| Endpoint | Change |
|---|---|
| `POST /api/app/qc/incoming/:slug/receive` | Posts HOLD in Gudang QC (BR1) |
| `POST /api/app/qc/incoming/:slug/counts`, `/corrections`, `/decisions` | Post in Gudang QC for a lot of the new flow (BR2, BR3). A correction is refused while the lot has a `Penyerahan` (BR20) |
| `/api/app/qc/issue` and its return, settlement, and reversal | Post in Gudang QC for a lot of the new flow (BR12) |
| The forecast reads with "Di QC" | BR4, BR21 |

`GET /api/app/qc/incoming/:slug` gets three values per lot: Dapat diserahkan, Sudah diserahkan, and where its stock is. It also gets the total
of the physical boxes of the last count (BR11). The Laporan Kualitas and the Label QC read it. They need no endpoint of their own.

## Requests

- The lot list takes `search`, `status` (`WAITING` or `RELEASE`), `lots`, `page`, and `take`. `lots` holds 1–40 lot slugs with commas, for
  one fresh read of the lots of a hand over. The document list takes `search`, `status`
  (`SENT`, `RECEIVED`, `REJECTED`, `CANCELLED`, or `REVERSED`), `page`, and `take`. The order is fixed: newest first.
- A hand over has 1–50 lines. Each line holds the lot, its version, and the quantity. A lot is in one line only.
- The body is strict. A warehouse, a date, or a net quantity in it answers 422 (AB1, AB5). The date is the server date in Jakarta.
- A reversal holds the version of the document and a reason of 1–500 characters.
- Both writes need an `idempotency_key`. A replay returns the first result.

## Error cases

New or changed cases only.

| Status | `code` | When |
|---|---|---|
| 422 | `VALIDATION_ERROR` | A quantity of 0 or above Dapat diserahkan. `details` names the line and the limit (AC14) |
| 422 | `QC_FG_QTY_NOT_WHOLE` | A fraction for an FG warehouse (AC17) |
| 400 | `QC_STATE_INVALID` | A lot on HOLD, without a decision, or of the direct flow (AB7). A second reversal (AC19) |
| 400 | `QC_DESTINATION_MISMATCH` | Lots of two warehouses, or a lot without a destination (AC15) |
| 400 | `STOCK_INSUFFICIENT` | The warehouse no longer holds the quantity of a reversal (AC20) |
| 400 | `QC_DOWNSTREAM_EXISTS` | A correction of a lot with a `Penyerahan`. The message names the document (AC21) |
| 409 | `FG_PAIR_INVALID` | The Kertas Tester has no active paired FG. For a lot in the direct flow: the FG of its receipt or of its source posting is deleted or not clear ([flow.md](flow.md#paired-fg-of-a-lot-in-the-direct-flow)) |
| 409 | `STALE_VERSION`, `IDEMPOTENCY_CONFLICT`, `STOCK_POSTING_CONFLICT` | As for the other QC writes |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-16 | New module `qc/penyerahan`, three permission keys, the enum `QCHandoverStatus` in `@erp/shared` | no: additive | [plan](../../../plans/2026-12-16-qc-lot-quality-release.md) |
| 2026-12-16 | New values per lot in the Incoming detail | no: additive | [plan](../../../plans/2026-12-16-qc-lot-quality-release.md) |

The Postman collection gets a folder "Penyerahan" with the six requests.
