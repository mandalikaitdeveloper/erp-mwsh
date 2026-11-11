# Forecast Discontinue FE UIT

Browser status: not run yet. A browser run needs the user's approval (FQ06).
FE source is branch `feature/forecast-discontinue` after the O7 merge `679100b6`.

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
| U-01 | PIC Discontinue | Open the sidebar PPIC group. | "Discontinue" shows beside "Forecast RM" and opens `/forecast/discontinue`. | Not run |
| U-02 | PIC Discontinue | On the FG tab, pick a month. Set an anchor RM and a quantity of 125,5. Save. | The row shows the anchor, the equivalent FG, and "Valid". The period in the dialog header is the clicked month. | Not run |
| U-03 | PIC Discontinue | Type a quantity with 7 decimals, then 1.000.000.000. | The form shows the shared message for each case. Nothing is sent. | Not run |
| U-04 | PIC Discontinue | Open the loss check of the FG. | Each recipe RM shows stock, Open PO, need, need to buy, remaining, and the two values. Totals show; a missing price shows the warning. | Not run |
| U-05 | PIC Discontinue | Reset the anchor. | The confirm text names the FG and the month. After confirm, the row shows "Belum ada anchor". | Not run |
| U-06 | PIC Discontinue | Open the Material tab. Expand the shared RM. | The total need sums both FG. The breakdown lists both FG. The recommendation is max(0, need − stock − Open PO). | Not run |
| U-07 | PIC Discontinue | Save the Work Orders. Retry the same dialog after a network error. | The result lists created, updated, deleted, and skipped rows. The retry reports "replayed" and creates nothing twice. | Not run |
| U-08 | PIC Discontinue | Export the CSV with ALL, then with two selected rows. | The file holds the chosen columns. The selected export holds the two RM only. | Not run |
| U-09 | PIC read only | Open both tabs. | The lists and the loss check show. The anchor, reset, and Work Order save controls are hidden. | Not run |
| U-10 | Purchasing approver | Open the PO Candidate list of the month. | The Discontinue Work Order shows with the label "Discontinue" and no correction action. It can be approved. | Not run |
| U-11 | PIC Discontinue | Open the page at 1440 px and at 390 px. | The tables scroll inside their frame. The dialogs keep their controls reachable. | Not run |

## Automated evidence

- Web: `test:logic` and `test:ui` suites of `src/test/forecast/discontinue`, `src/test/purchase/po/candidates`, and
  `src/test/layout` passed on the fe track (CODE review fe r2 APPROVED at `7f440265`). The O7 frontend-verify run records
  the final counts in the plan ledger.
- API: the discontinue suites cover BR1–BR12, 401 and 403 per route, idempotency, the held-lock races, and the CSV cap
  on 50,001 real rows (CODE review be r3 APPROVED at `b4414561`). The O7 backend-verify run passed 5083 tests.
