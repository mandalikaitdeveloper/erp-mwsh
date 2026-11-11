# Forecast Discontinue FE UIT

Browser status: 8 of 11 cases run and pass; U-04, U-09, and U-10 not run (user decision, 2026-11-11: the automated suites cover them).
The user approved the browser run on 2026-11-11. FE source is branch `feature/forecast-discontinue` at `6063920c`.
API on `:3000` and Vite on `:3001` from the feature worktree, on the pipeline database `flamboyan_fdisc_be` (seeded, plus a `UIT-` fixture), not the shared development database.

## Scope

Open PPIC → Discontinue at `/forecast/discontinue`. See the [plan](../plans/2026-11-11-forecast-discontinue.md)
(API contract, BR1–BR12) and the [forecast README](../modules/forecast/README.md) → Decisions.

Use a disposable database for write cases. It needs at least two `DISCONTINUE` FG with recipes that share one RM,
one RM with an active preferred supplier, and one anchor-group anchor RM in a recipe.
Use a non-system account for each permission case.

| Actor | Permission keys |
|---|---|
| PIC Discontinue | `forecast:rm:read`, `forecast:rm:adjust`, `forecast:rm:workorder-write` |
| PIC read only | `forecast:rm:read` |
| Purchasing approver | the PO Candidate read and approve keys of the RM category |

## Browser cases

| Case | Actor | Steps | Expected result | Result |
|---|---|---|---|---|
| U-01 | PIC Discontinue | Open the sidebar PPIC group. | "Discontinue" shows beside "Forecast RM" and opens `/forecast/discontinue`. | Pass. One sidebar link "Discontinue" to `/forecast/discontinue`. |
| U-02 | PIC Discontinue | On the FG tab, pick a month. Set an anchor RM and a quantity of 125,5. Save. | The row shows the anchor, the equivalent FG, and "Valid". The period in the dialog header is the clicked month. | Pass. Header "UIT-A · UIT Produk A — Nov 2026"; row: UIT Bahan X, 125,5, equivalent 62,75, VALID. |
| U-03 | PIC Discontinue | Type a quantity with 7 decimals, then 1.000.000.000. | The form shows the shared message for each case. Nothing is sent. | Pass. Both shared messages shown (6 decimals; 999.999.999); no `PUT` sent. |
| U-04 | PIC Discontinue | Open the loss check of the FG. | Each recipe RM shows stock, Open PO, need, need to buy, remaining, and the two values. Totals show; a missing price shows the warning. | Not run (covered by `loss-dialog` and service tests). |
| U-05 | PIC Discontinue | Reset the anchor. | The confirm text names the FG and the month. After confirm, the row shows "Belum ada anchor". | Pass. Confirm text "Anchor UIT-A bulan Nov 2026 dihapus."; row then shows BELUM ADA ANCHOR. |
| U-06 | PIC Discontinue | Open the Material tab. Expand the shared RM. | The total need sums both FG. The breakdown lists both FG. The recommendation is max(0, need − stock − Open PO). | Pass. UIT Bahan X total 155,5 (125,5 + 30), stock 100, recommendation 55,5, breakdown lists both FG. KA need 60 = 4 × 0,5 × 30 (BR2). |
| U-07 | PIC Discontinue | Save the Work Orders. Retry the same dialog after a network error. | The result lists created, updated, deleted, and skipped rows. The retry reports "replayed" and creates nothing twice. | Pass. The first response was replaced by 503 after the server committed; the retry sent the same key and showed "sudah tersimpan sebelumnya" (3 created). Row X then shows DRAFT 55,5. |
| U-08 | PIC Discontinue | Export the CSV with ALL, then with two selected rows. | The file holds the chosen columns. The selected export holds the two RM only. | Pass. ALL CSV holds every row; SELECTED with two rows holds the header and 2 rows. |
| U-09 | PIC read only | Open both tabs. | The lists and the loss check show. The anchor, reset, and Work Order save controls are hidden. | Not run (covered by the `material-tab`, `fg-tab` permission tests). |
| U-10 | Purchasing approver | Open the PO Candidate list of the month. | The Discontinue Work Order shows with the label "Discontinue" and no correction action. It can be approved. | Not run (covered by `candidates-list.prodev` and `candidates.source` tests). |
| U-11 | PIC Discontinue | Open the page at 1440 px and at 390 px. | The tables scroll inside their frame. The dialogs keep their controls reachable. | Pass at 390 px: no page horizontal overflow on both tabs (1440 px used for the other cases). |

## Browser observations

- Screenshots: `/tmp/forecast-discontinue/uit/shots/` (local, not committed).
- The UI renders pill and header texts in upper case through CSS; the case checks of the run script compare case-insensitively.
- The scratch login helper waits for React hydration before the submit; without it a run timed out with no login request.

## Automated evidence

- Web: `test:logic` and `test:ui` suites of `src/test/forecast/discontinue`, `src/test/purchase/po/candidates`, and
  `src/test/layout` passed on the fe track (CODE review fe r2 APPROVED at `7f440265`). The O7 frontend-verify run records
  the final counts in the plan ledger.
- API: the discontinue suites cover BR1–BR12, 401 and 403 per route, idempotency, the held-lock races, and the CSV cap
  on 50,001 real rows (CODE review be r3 APPROVED at `b4414561`). The O7 backend-verify run passed 5083 tests.
