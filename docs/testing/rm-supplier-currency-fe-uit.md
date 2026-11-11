# RM Supplier Currency FE UIT

Status: not run (0 Pass, 0 Fail, 14 Not run on 2026-11-11).
FE source of the controls in this document: branch `feature/supplier-material-currency`, commit `ec5309af`.
If a control or a message changes after that commit, mark the case
`TBD <!-- verify after FE implementation -->` and check it again.

## Scope and environment

- FE routes: `/inventory/rm` (RM form dialog, list), `/inventory/fg/builder`, the PO editor and the
  amend drawer under `/purchase/po`, the PO candidate lists and the supplier compare dialog.
- FE: Vite dev server on port 3001 (`bun run dev` in `apps/web`). API: the configured origin.
- Database: a disposable test database with its own test slot. Never use the development or
  production database for write cases.
- Storage, queue, or sheet targets the cases need: none.
- API contract: [api.md](../modules/inventory/rm-supplier-currency/api.md).

## Actors and permissions

Use non-system accounts for every case. A system position passes every permission check.

| Actor | Permission keys | Use |
| --- | --- | --- |
| A1 inventory staff | `inventory:rm:read`, `inventory:rm:write`, `inventory:fg:write` | RM form, FG builder |
| A2 purchasing | `purchase:po:local:write`, `purchase:po:local:amend`, the local candidate keys | PO editor, amend, Add To PO |
| A3 read-only | `inventory:rm:read` | hidden save, 403 |

## Fixtures

| ID | Data | How to create |
| --- | --- | --- |
| F1 | Supplier "PT Aroma" with default USD, and supplier "CV Wangi" with default IDR | Supplier screen |
| F2 | RM-1 with a USD link to PT Aroma (12.5, preferred); RM-2 with an IDR link to PT Aroma (38,500, preferred) | RM form as A1 |
| F3 | An ordered local PO in USD for PT Aroma with RM-2 at 2.40 | PO editor, submit, approve |

## Case matrix

| ID | Actor | Steps | Expected result | Result |
| --- | --- | --- | --- | --- |
| U-01 | A1 | Open RM-1 in the RM form | The PT Aroma row shows "Mata Uang" USD and the "$" prefix | Not run |
| U-02 | A1 | Add a supplier row, pick CV Wangi | The row currency becomes IDR and the prefix "Rp" | Not run |
| U-03 | A1 | On RM-1, pick PT Aroma again in its row | The row currency stays USD (security fe F1) | Not run |
| U-04 | A1 | Add a supplier row and save without picking a supplier | The row shows the supplier error and "Mata uang wajib diisi"; no request is sent | Not run |
| U-05 | A1 | Change RM-2 row currency to USD, price 2.4, save | The list popover shows RM-2 PT Aroma "2,4 USD" | Not run |
| U-06 | A1 | In the FG builder materials step, add a supplier row | "MATA UANG HARGA" select shows; it follows the picked supplier | Not run |
| U-07 | A2 | New PO for PT Aroma | PO currency defaults to USD (BR9) | Not run |
| U-08 | A2 | Add RM-1 and RM-2 to the USD PO | RM-1 gets 12.5; RM-2 has no default and shows "Harga master memakai IDR, berbeda dari PO…" | Not run |
| U-09 | A2 | On RM-2 tick the sync checkbox, price 2.40, save draft | Save succeeds; RM-2 link becomes USD 2.40 in the RM list | Not run |
| U-10 | A2 | Change the PO currency to EUR | The select shows "Berbeda dari mata uang supplier (USD)…" | Not run |
| U-11 | A2 | Amend F3: change RM-2 price, tick sync | The drawer shows "Mata uang harga master menjadi USD"; the link becomes USD with the new price | Not run |
| U-12 | A2 | From the candidates, Add To PO RM-1 (USD) and RM-2 (IDR) of PT Aroma | Two drafts, one per currency (BR8) | Not run |
| U-13 | A2 | Open the supplier compare of RM-1 | The PT Aroma row shows USD and the USD draft as merge target | Not run |
| U-14 | A3 | Open the RM form | Save is hidden; a direct API call returns 403 | Not run |
