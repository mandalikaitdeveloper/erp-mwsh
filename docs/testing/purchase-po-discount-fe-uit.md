# Purchase PO discount FE UIT

Status: not run.
FE source of the controls in this document: branch `bugfix/po-discount-deduction`, commit `405dffc9`.
If a control or a message changes after that commit, mark the case
`TBD <!-- verify after FE implementation -->` and check it again.

## Scope and environment

- FE routes: the master "Jenis Biaya" list, the PO draft editor, the PO detail, the amend
  drawer, and the PO print. No new route.
- FE: Vite dev server on port 3001 (`bun run dev` in `apps/web`). API: the configured origin.
- Database: a disposable test database with its own test slot. Never use the development or
  production database for write cases.
- Storage, queue, or sheet targets the cases need: none.
- API contract: [api.md](../modules/purchase/po-discount/api.md).
- Rules: [README.md](../modules/purchase/po-discount/README.md) BR1–BR12.

## Actors and permissions

Use non-system accounts for every case. A system position passes every permission check, so
it cannot prove a 403 or a hidden control.

| Actor | Permission keys | Use |
| --- | --- | --- |
| A1 Accounting | `master:charge_category:read`, `master:charge_category:create`, `master:charge_category:update` | U-01 to U-03 |
| A2 Purchasing | `purchase:po:local:read`, `purchase:po:local:write`, `purchase:po:local:order`, `purchase:po:local:amend`, `master:charge_category:read` | U-04 to U-13 |
| A3 read-only | `purchase:po:local:read` | U-14 |

## Fixtures

| ID | Data | How to create |
| --- | --- | --- |
| F1 | Charge category "Diskon", treatment `LANDED_COST`, billed by Supplier, active | Master screen, or an existing row |
| F2 | Charge category "PPN Lokal 11%", treatment `INPUT_VAT`, billed by Supplier, 11 % | Seed |
| F3 | LOCAL supplier in IDR with one RM | Seed or master screens |
| F4 | DRAFT PO of F3: goods 1.000.000, one charge of F1 with amount 100.000, saved while F1 was `LANDED_COST` | PO editor, before U-02 |
| F5 | ORDERED PO in the state of F4, with two terms, both UNPAID | PO editor, submit, approve; before U-02 |

## Case matrix

| ID | Actor | Steps | Expected result | Result |
| --- | --- | --- | --- | --- |
| U-01 | A1 | Open "Jenis Biaya". Create a category with "Perlakuan" = "Diskon" | The help text is "Mengurangi nilai barang dan tagihan supplier". "Ditagih oleh" shows "Supplier" and is disabled. Save succeeds | Not run |
| U-02 | A1 | Edit F1. Set "Perlakuan" to "Diskon". Save | The list shows "Diskon" in the "Perlakuan" column. "Ditagih oleh" stays "Supplier" | Not run |
| U-03 | A1 | Send `PUT` for a category with `treatment: DISCOUNT` and `billed_by: THIRD_PARTY` through the API | 422 `VALIDATION_ERROR`; the row is unchanged | Not run |
| U-04 | A2 | New PO draft of F3: goods 1.000.000. Add a charge, pick "Diskon", type "Nominal", value 100000 | The row amount shows "− Rp100.000". The summary shows the line "Diskon" and the total 900.000 | Not run |
| U-05 | A2 | In U-04, add a charge of F2 (11 %) | The VAT row shows Rp99.000. The total shows 999.000 | Not run |
| U-06 | A2 | Save the draft of U-05. Open the detail | Total and "Tagihan supplier" are 999.000. The charge row of "Diskon" shows a minus amount. The breakdown card shows the line "Diskon" | Not run |
| U-07 | A2 | In the editor, set the discount value to 1100000 (above the goods value) | The section shows "Diskon melebihi nilai barang". Save returns 422 `PO_DISCOUNT_EXCEEDS_SUBTOTAL`; the PO is unchanged | Not run |
| U-08 | A2 | In the editor, type a negative discount value | The existing field error shows; no request is sent | Not run |
| U-09 | A2 | In the editor, change the discount to "Persentase" 10 | The row shows "− Rp100.000" for goods 1.000.000 | Not run |
| U-10 | A2 | Open F4 after U-02. Save its charges again without a change of value | The total goes from 1.100.000 to 900.000 | Not run |
| U-11 | A2 | Open F5 after U-02. Open the amend drawer. Change only a unit price; do not touch the charges | The summary shows no "Diskon" line; the "Diskon" row still adds | Not run |
| U-12 | A2 | Open F5. In the amend drawer, send the charges with the "Diskon" row, and set the unpaid terms to the new payable. Give a reason. Save | The summary shows the "Diskon" line before and after. The payable goes down. The timeline row "AMENDED" shows the change | Not run |
| U-13 | A2 | Print the PO of U-06 | "Biaya Tambahan" lists "Diskon" with a minus amount. The line "DISKON" shows "− Rp100.000". TOTAL equals the supplier payable | Not run |
| U-14 | A3 | Open the detail of U-06 | The edit and amend actions are hidden. A direct `PATCH …/financials` returns 403 | Not run |
| U-15 | A2 | Keep one browser tab open from before the deploy. After U-02, open the PO editor in that tab | The charge category picker fails until the page is reloaded (README SOP decisions, H06). After a reload it works | Not run |

## Network proof

Record the method, path, status code, and request payload for U-03, U-06, U-07, U-10, and
U-12. In every PO payload, a charge holds only `label`, `charge_type`, `percent_value` or
`fixed_amount`, and `category_slug`: no `treatment`, no `billed_by`, no total.

## Viewports

Desktop 1440 px and mobile 390 px for the master dialog, the PO editor, the amend drawer, and
the PO detail. No horizontal page scroll.

## Cleanup

Delete the draft POs of this run. Set F1 back to its first treatment only on a disposable
database.

## Sign-off

| Date | Tester | Commit | Result |
| --- | --- | --- | --- |
