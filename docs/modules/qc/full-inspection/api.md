# QC full inspection — API

After the contract lock, the source of truth is `packages/shared/src/qc/incoming/` and the route files in
`apps/api/src/modules/application/qc/incoming/`.

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| POST | `/api/app/qc/incoming/:slug/decisions` | adds the choice, the sort result, and the reason of a new check | `qc:incoming:decide` | as today | below | planned |
| POST | `/api/app/qc/incoming/:slug/counts` | adds the choice and the full count | `qc:incoming:count` | as today | below | planned |
| POST | `/api/app/qc/incoming/:slug/corrections` | a replacement of a full count is a full count | as today; a held count whose full count waits also needs `qc:incoming:release` (BR18) | as today | below | planned |
| POST | `/api/app/qc/incoming/:slug/full-inspections` | moves an open HOLD to a sort or a full count | `qc:incoming:release` + PO category `read` | 201, the Incoming detail | 400, 401, 403, 404, 409, 422 | planned |
| GET | `/api/app/qc/incoming/:slug` | shows the new fields | `qc:incoming:read` | 200 | as today | planned |

## Request fields

| Request | Field | Meaning |
|---|---|---|
| Decision item | `full_inspection` | `true` only with `result: HOLD`: "Sortir 100%" |
| Decision item | `checked_qty` | only with `result: RELEASED`: this item is a sort result |
| Decision item | `recheck_reason` | why a new sample replaces an open HOLD. The server knows when it is required |
| Count item | `full_inspection` | `true` only with `outcome: HOLD`: "Hitung 100%" |
| Count item | `full_count` | `true` only with `outcome: RELEASED` or without an outcome: this item is the full count |
| Move | `check` | `COUNT` or `QUALITY` |
| Move | `reason` | required when a destructive test of the HOLD is at its Re. The order stores every reason that the request has |

Each reason is trimmed, not blank, at most 500 characters, and has no NUL. `recheck_reason` and `deviation_reason` are separate: a new check of
a held lot that ends in "Cek ulang" needs both.

### Cases while a HOLD is open

The server reads the newest check that is not corrected, under the lot lock. Each request fits exactly one row. The first match wins.

| Request | Open HOLD with an order | Open HOLD without an order | No open HOLD |
|---|---|---|---|
| `checked_qty` with `sampling_plan_key`, or `full_count` with `HOLD` or `RECHECK` | 422 | 422 | 422 |
| Sort result (`checked_qty`) | saved with the keys of the check, no reason | 403 without the release key, else 400 | 400 |
| Full count (`full_count`) | saved with the keys of the check, no release reason | 403 without the release key, else 400 | 400; a finished count gives 409 `QC_LOT_ALREADY_COUNTED`, as today |
| Quality check with a new sample | 400 | as today, plus `recheck_reason` | as today |
| Quality Release without a sample | release key and a reason, as today | as today | as today |
| "Tolak seluruh lot" | release key; a reason only when the plan recommends "Terima", as today | as today | as today |
| Count Release of the held quantity without `full_count` | release key and a reason; staff get 403 | as today | as today |
| Any other count without `full_count` | 400 | as today | as today |

A sort result and a full count skip only the release key and the release reason. Every other rule stays, for example the reason of a surplus.
A correction with a replacement checks one rule before this table: the replacement of a full count has `full_count: true` and all boxes, for
every role. Otherwise it is refused with 422, and the reversal rolls back. To decide without a result, reverse the full count alone first.
Every count of 0 is refused with 400 while a quality HOLD is open (A6), before any posting.

The move also has `lot_slug`, `expected_version`, `expected_lot_version`, and `idempotency_key` (S11). Every object is strict. The server
computes the rest to sort, the opened boxes, the BA number, and the account (S10).

Request hash: a new field joins the hash only when the request has it. No schema gives it a default. `full_inspection` and `full_count` join the
count hash, also in a correction. The hash of a move holds the Incoming, lot, both versions, `check`, and `reason`, in the scope of its account.

## Changed readers of other modules

| Method | Path | Change | Permission |
|---|---|---|---|
| GET | the PO detail | the reject follow-up also lists the issues of a "Cek ulang" (BR19) | as today |
| GET | the follow-up photo link | opens a photo of those lines | as today |

## Response fields

All are optional, so a stored first result from before this change still parses (H06).

| Object | Field | Meaning |
|---|---|---|
| Count, decision | `full_inspection` | `at_check`, `reason`, `created_by`, `created_at`; null without an order |
| Decision | `checked_qty`, `recheck_reason` | null when they do not apply |
| Count | `full_count` | true for a full count |
| Goods Issue detail | `reversal_blocked` | the new value `LOT_SORTED` |

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 403 | `FORBIDDEN` as today | a missing key; staff move a HOLD, send a result for a HOLD that has no order, or correct a held count whose full count waits (BR18) | planned |
| 400 | `QC_STATE_INVALID` (its status today) | a new check while a result waits; a sort result before the count is finished; a second order; a result without an order; any count of 0 while a quality HOLD is open; a correction that would open a quality HOLD again on a lot with nothing undecided; nothing left to sort | planned |
| 400 | `QC_DOWNSTREAM_EXISTS` (its status today) | a count correction while a sort result is active | planned |
| 409 | `QC_LOT_SORTED` | a Goods Issue reversal, or a loan return with the present lot version, that puts units back into the undecided quantity while a sort result is active. `QC_SPECIAL_SAMPLE_LOT_DECIDED` goes first | planned |
| 409 | `STALE_VERSION`, `IDEMPOTENCY_CONFLICT` | as today | planned |
| 422 | `QC_FULL_INSPECTION_NOT_OFFERED` | BR4 or A3 refuses the choice or the move | planned |
| 400 | `QC_STATE_INVALID` | a write that leaves no more undecided units than the issues of an earlier "Cek ulang": a count, a correction, a Goods Issue from HOLD, or the reversal of a loan return ([data.md](data.md#units-that-stay-in-the-lot-a10)). The message names the recovery. A count, a Goods Issue, or a return reversal: "Koreksi Cek ulang dulu". A quality correction: "Sisa lot harus lebih dari <n> untuk issue Cek ulang. Periksa Goods Issue dan Cek Kuantitas lot ini" | planned |
| 422 | validation details | a "Cek ulang" whose issues take the whole rest (BR19); `checked_qty` is not the rest; opened boxes are not all boxes; a missing reason; "Cek ulang" at or above Re; the replacement of a full count is not a full count | planned |

Order: keys, first replay lookup, locks, category, second replay lookup, versions, then the rules above on the locked rows. A resend of a request
saved before this change returns its first result.

Lost answers (FS12): these codes come only after the second replay lookup, so a resend that gets one proves that nothing was saved. Each
command lists them as post-replay codes, beside its codes of today.

| Command | Added codes |
|---|---|
| Quality check, count, count correction | `QC_FULL_INSPECTION_NOT_OFFERED`, `QC_STATE_INVALID`, `QC_DOWNSTREAM_EXISTS`, where not listed yet |
| Move | `STALE_VERSION`, `QC_STATE_INVALID`, `QC_FULL_INSPECTION_NOT_OFFERED` |
| Goods Issue reversal, loan return | `QC_LOT_SORTED` |

A 422 without one of these codes stays uncertain, as today.

The correction of a decision and the reversal of a loan return keep the outcome handling of today. Their new refusal is a 400 before any write, as
their present refusals are. The move to the outcome layer (FS12) is a follow-up of its own.

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-22 | the fields and the endpoint above | no | [plan](../../../plans/2026-12-22-qc-full-inspection.md) |
| 2026-12-22 | a new enum value on an existing response field: `LOT_SORTED` (`reversal_blocked` of a Goods Issue) | yes, for a tab opened before the release: such a detail fails with "Coba lagi", and only a full page reload helps. API and web ship together, and the release notice tells users to reload | same |
| 2026-12-22 | BR19: the REJECT proposal, the live plan, and the Purchasing lines read the issues of a "Cek ulang". No field changes | no field; a tab opened before the release copies the issues into Cek 2 and counts them twice, so it needs the reload of the release notice | [main](../../../plans/2026-12-22-qc-full-inspection-main.md) |
| 2026-12-22 | "Cek ulang" of Cek Kualitas and "Cek lagi" of a quality HOLD need a reason | yes, for a tab opened before the release: 422; the old tab has no "Alasan cek lagi" field, so it needs a reload | same |
