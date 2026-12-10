# Purchase — PO discount as a deduction

Status: implemented (docs/plans/2026-11-10-po-discount-deduction.md)
Owner modules: backend `apps/api/src/modules/application/purchase/` and `apps/api/src/modules/application/master/charge-category/`, contract `packages/shared/src/purchase/po/` and `packages/shared/src/master/charge-category/`, frontend `apps/web/src/features/purchase/po/` and `apps/web/src/features/master/charge-category/`
Base path: `/api/app/purchase/po`, `/api/app/master/charge-categories`
Plans: [2026-11-10-po-discount-deduction](../../../plans/2026-11-10-po-discount-deduction.md)

Other files: [data.md](data.md), [api.md](api.md), [ui.md](ui.md).

## Purpose

A Purchase Order has charge rows ("Biaya Tambahan"). Every charge row adds to the PO total.
Purchasing uses a charge category named "Diskon" for a supplier discount. The PO total then
goes up by the discount, and a negative amount is refused. A discount must lower the goods
value, the supplier payable, and the base of the percent charges.

## Codebase findings

- Exists: every charge adds. `calculatePurchaseOrderTotals` returns `subtotal + chargeTotal`
  (`apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts:217`).
  `calculatePurchaseOrderCharges` computes a percent charge from the full subtotal (`:389-391`).
- Exists: a charge amount cannot be negative. `fixed_amount` uses
  `PurchaseNonnegativeDecimalSchema` (`packages/shared/src/purchase/po/po.schema.ts:39`, `:75`).
- Exists: a charge category has a `treatment` (`LANDED_COST`, `INPUT_VAT`, `PREPAID_TAX`,
  `PERIOD_EXPENSE`) and a `billed_by` (`apps/api/prisma/schema.prisma:105-115`). Every treatment
  adds to the total; the enum has no `DISCOUNT` value. Accounting edits the categories in the
  master screen.
- Exists: each charge row stores a snapshot of `treatment` and `billed_by`
  (`schema.prisma:1496-1516`). A PO that already uses a category keeps its old snapshot on the
  next charge write (`purchase-order.shared.ts:311-323`).
- Exists: the supplier payable is the payment-term basis:
  `subtotal + supplier charges` (`purchase-order.shared.ts:219`).
- Exists: the detail response has `charge_breakdown`, where `landed_cost` is
  `subtotal + LANDED_COST charges` (`purchase-order.shared.ts:246-252`). Its schema is strict
  and nonnegative (`po.schema.ts:360-367`).
- Exists: a deferred constraint trigger `purchase_order_charge_choice_check` holds the
  charge-choice rule in the database
  (`apps/api/prisma/migrations/20261028125042_wo_single_approval/migration.sql:30`).
- Affected: the browser previews mirror the server formula:
  `apps/web/src/features/purchase/po/po-charge-scope.ts:12`, `po-amend-calc.ts:16`,
  `components/form/po-charges-editor.tsx:58`. The print output lists supplier charges
  (`components/po-print.ts:83-90`). The treatment labels live in
  `apps/web/src/features/master/charge-category/charge-category.labels.ts`.
- Affected: the detail readers. `PoChargeBreakdownCard` reads `charge_breakdown`
  (`components/po-charge-breakdown-card.tsx:9-26`). `po-lines-table.tsx:42` shows each charge
  amount.
- Affected: remainder cancel recomputes the subtotal, keeps each `FIXED` amount, and writes the
  charge rows again (`apps/api/src/modules/application/purchase/po/po.service.ts:1772-1803`).
- Exists: the web parses the PO list and detail responses with the strict shared schema at run
  time (`apps/web/src/features/purchase/po/po.service.ts:126-135`). A browser tab with an old
  bundle refuses an unknown key or enum value.
- Affected: submit recomputes the totals from the stored charge rows and writes the PO totals
  (`apps/api/src/modules/application/purchase/po/approval/approval.service.ts:160-183`). Approve
  (publish) recomputes with the locked rate, writes the charge rows again, and writes the PO
  totals (`approval.service.ts:61-84`). The approval preview returns the same computed totals
  (`approval.service.ts:230-255`). All three use `calculatePurchaseOrderTotals`.
- Exists: an amend keeps every `PAID` term and refuses a supplier payable below the paid sum
  with 400 `AMEND_TOTAL_BELOW_PAID`
  (`apps/api/src/modules/application/purchase/po/amend/amend.utils.ts:45-60`; legacy rule BR-15,
  `docs/App/purchase/PRD.md:174`).
- Exists: the trigger fires on `purchase_orders` only for an update of the two flags
  (`migration.sql:73-76`), not for a subtotal update.
- Not affected: the integration PO contract has no price, amount, or charge field
  (`packages/shared/src/integration/purchase-order/purchase-order.schema.ts:50`).
- Not found: no code allocates a landed cost to an item or to stock value. `LANDED_COST` is
  read only by `charge_breakdown`.
- Deployment fact (user, 2026-11-10): one deployment has a category "Diskon" with treatment
  `LANDED_COST`, billed by `SUPPLIER`, active.
- Product decision (user, 2026-11-10): VAT and the other percent charges use subtotal minus
  discount. No external source is cited; the rule holds because the user set it.

Recommendation: add the treatment `DISCOUNT`. The sign belongs to the category, not to the
label or the amount. The amount stays positive on the wire and in the database. The server
subtracts it. Reason: the label is free text, and a negative amount breaks every nonnegative
money rule (S12).

## Actors and permissions

No new permission key.

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Accounting | Set a charge category to treatment `DISCOUNT` | `master:charge_category:create`, `master:charge_category:update` | all | implemented |
| Purchasing | Add a discount row to a draft PO | `purchase:po:<category>:write` | PO category | implemented |
| Purchasing | Add or change a discount row on an ordered PO | `purchase:po:<category>:amend` | PO category | implemented |

## Scope

In scope:
- Treatment `DISCOUNT` on the charge category and on the charge row snapshot.
- PO totals, supplier payable, payment-term basis, percent-charge base, and `charge_breakdown`.
- Editor, amend drawer, detail, and print show a discount as a deduction.
- A seed row "Diskon" for a new deployment.

All in-scope items are implemented.

Out of scope:
- Automatic repair of a PO saved before this change. Its totals stay as stored (user decision).
- A discount per item line. Lower the unit price instead.
- A discount billed by a third party.
- Stock valuation. No code reads the landed cost today.

## Business rules

`discount` means a charge row whose snapshot treatment is `DISCOUNT`. `net goods` means
subtotal minus the sum of the discount amounts.

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| BR1 | A category with treatment `DISCOUNT` has `billed_by = SUPPLIER`. | shared schema + master service + DB `CHECK` on both tables | implemented |
| BR2 | A discount value is positive on the wire, as for every charge: a `FIXED` amount is more than 0 and a `PERCENT` value is 0.01 to 100 (`po.schema.ts:26`, `:85`). `FIXED` is the amount. `PERCENT` is the percent of the subtotal. The stored `amount` and `amount_idr` of a discount row are never negative; a small percent can round to 0.00, and BR6 can cap an IDR amount to 0. | shared schema + service + DB `CHECK` ([data.md](data.md)) | implemented |
| BR3 | The sum of the discounts of one PO is not more than its subtotal, in the PO currency and in IDR. If it is more, the write fails with 422 `PO_DISCOUNT_EXCEEDS_SUBTOTAL`. This covers every writer of the subtotal, the charges, or the rate: draft create and replace, financials edit, submit, approve (publish), amend, and remainder cancel. | service + deferred DB trigger ([data.md](data.md)) | implemented |
| BR3a | Remainder cancel never changes a `FIXED` discount amount. A `PERCENT` discount keeps its percent, so its amount follows the new subtotal, as every `PERCENT` charge does today. When the lower subtotal breaks BR3, the cancel fails with 422 `PO_DISCOUNT_EXCEEDS_SUBTOTAL` and nothing is written. The actor first lowers or removes the discount with an amend. | service | implemented |
| BR4 | A `PERCENT` charge that is not a discount is computed from net goods. | service | implemented |
| BR5 | `total_amount` = net goods + all charges that are not discounts. `supplier_payable_amount` = net goods + supplier charges that are not discounts. | service | implemented |
| BR6 | IDR amounts use the same formula on the rounded IDR parts. Each part is rounded half-up to 2 decimals, as today. Exception for discounts: in `sort_order`, the IDR amount of a discount row is the smaller of its rounded IDR amount and the subtotal IDR that the earlier discount rows left. So the IDR discount sum is never more than the subtotal IDR. | service | implemented |
| BR7 | The PO detail gets a new PO-level field `charge_discount` (amount pair) when the PO has a discount row; the field is absent otherwise. `charge_breakdown` keeps its five keys; its `landed_cost` = net goods + `LANDED_COST` charges. | service + shared schema | implemented |
| BR8 | On a charge write (draft save, financials edit, amend with `charges`), a row takes the pair `treatment` and `billed_by` of the master when the master treatment or the old snapshot treatment is `DISCOUNT`. The two values always move together. Any other snapshot pair stays as it is. The supplier payable and the payment terms of that write use the new pair. | service | implemented |
| BR9 | A write that does not send `charges` keeps every stored snapshot and recomputes with it. This covers submit, approve (publish), remainder cancel, and an amend without `charges`. The approval preview shows the same totals as the approve that follows. | service | implemented (kept) |
| BR10 | A discount row is a charge row for the charge-choice rule: it conflicts with `no_additional_charges = true`. | service + existing trigger | implemented (kept) |
| BR11 | The payment terms use the supplier payable of BR5. | service | implemented (kept) |
| BR11a | An amend that lowers the supplier payable keeps every `PAID` term as it is. The unpaid terms take the new amounts. An amend that lowers the supplier payable below the paid sum is refused with 400 `AMEND_TOTAL_BELOW_PAID`, as today. Such a PO is not corrected by this change; Accounting settles the overpayment outside ERP. | service | implemented (kept) |
| BR12 | The browser preview uses the same formula. The saved totals come only from the server (FD09, S10). | web preview | implemented |

## Acceptance criteria

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Given goods 1,000,000 and a `FIXED` discount 100,000, when the draft is saved, then total and supplier payable are 900,000. | service test |
| AC2 | Given goods 1,000,000, a discount 100,000, and a supplier `INPUT_VAT` charge 11%, when saved, then the VAT amount is 99,000 and the total is 999,000. | service test |
| AC3 | Given goods 1,000,000 and a `PERCENT` discount 10%, when saved, then the discount amount is stored as 100,000 (positive) and the total is 900,000. | service test |
| AC4 | Given goods 1,000,000, a discount 100,000, and a third-party freight 50,000, when saved, then total is 950,000, supplier payable is 900,000, and third party is 50,000. | service test |
| AC5 | Given a discount more than the subtotal, when the draft is created, replaced, edited by financials, or amended, then 422 `PO_DISCOUNT_EXCEEDS_SUBTOTAL` and nothing is written. | service test + route test |
| AC6 | Given a discount equal to the subtotal, when saved, then net goods is 0 and the save succeeds. | service test |
| AC7 | Given a non-IDR PO with a discount, when saved, then each IDR total equals the BR6 formula. | service test |
| AC8 | Given a PO with a discount and two payment terms, when saved, then the term amounts sum to the supplier payable of BR5. | service test |
| AC9 | Given a category create or update with `DISCOUNT` and `THIRD_PARTY`, then 422 `VALIDATION_ERROR`. A partial update that sets only one of the two fields is checked on the merged row. | shared schema test + master route test |
| AC10 | Given a PO whose "Diskon" row has a `LANDED_COST` snapshot, and the master is now `DISCOUNT`, when its charges are written again, then the row snapshot is `DISCOUNT` and the total goes down. | service test |
| AC11 | Given an ordered PO whose "Diskon" row has a `LANDED_COST` snapshot, and the master is now `DISCOUNT`, when an amend changes only a unit price and sends no `charges`, then the snapshot stays `LANDED_COST` and the row still adds. | service test |
| AC12 | Given a second ordered PO in the start state of AC11, when an amend sends its charges, then the snapshot is `DISCOUNT`, the total goes down, and the `AMENDED` change row holds the treatment before and after. | service test |
| AC13 | Given a PO with a discount, when the detail is read, then `charge_discount` holds the discount sum and `charge_breakdown.landed_cost` follows BR7. The response passes `ResponsePurchaseOrderSchema`. | route test |
| AC14 | Given a PO without a discount, when it is saved, then every total equals the value before this change. | existing tests stay green |
| AC15 | Given a discount row in the editor or the amend drawer, then the row amount and the summary show it with a minus sign, and the previewed totals equal the server totals for AC1–AC4 and for the non-IDR case of AC22 (PO currency and IDR). | web logic test |
| AC16 | Given the master form with treatment "Diskon", then "Ditagih oleh" is fixed to Supplier. | web logic test + visual |
| AC17 | Given a PO with a discount, when it is printed, then the discount line shows a minus amount and TOTAL equals the supplier payable. | web logic test (`po-print`) |
| AC18 | Given a database write outside the services that breaks BR1 or BR3, or that stores a negative `amount` or `amount_idr` on a discount row (BR2), then the database refuses it. | migration test |
| AC19 | Given a deployment that already has a category named "Diskon", when the seed runs, then it adds no row and does not fail. | seed test |
| AC20 | Given an ordered PO with goods 1,000,000 and a `FIXED` discount 800,000, when remainder cancel lowers the subtotal to 500,000, then 422 `PO_DISCOUNT_EXCEEDS_SUBTOTAL` and no row changes. After an amend lowers the discount to 500,000 or less, the same cancel succeeds. | service test |
| AC21 | Given a `PERCENT` discount, when remainder cancel lowers the subtotal, then the discount amount follows the new subtotal and the cancel succeeds. | service test |
| AC22 | Given subtotal 0.03, three `FIXED` discounts of 0.01, and rate 2.5, when saved, then the IDR discount amounts are 0.03, 0.03, 0.02, and every IDR total is 0 or more. | service test |
| AC23 | Given a PO row with the snapshot `LANDED_COST` and `THIRD_PARTY`, and the master is now `DISCOUNT` and `SUPPLIER`, when its charges are written again, then the snapshot pair is `DISCOUNT` and `SUPPLIER`, and the supplier payable goes down. | service test |
| AC24 | Given a PO row with the snapshot `DISCOUNT`, and the master is now `LANDED_COST`, when its charges are written again, then the row takes the master pair and adds to the total. | service test |
| AC25 | Given a PO without a discount row, when the list or the detail is read, then the response has no `charge_discount` field and no `DISCOUNT` value, and it passes a frozen copy of the response schema from before this change. | shared compat test + route test |
| AC27 | Given a draft PO with a discount, when it is submitted and then approved, then the stored totals and the charge rows follow BR4–BR6 with the locked rate, and the approval preview returned the same totals before the approve. | service test |
| AC28 | Given a pending PO whose stored discount rows are more than its subtotal (written outside the services), when approve runs, then 422 `PO_DISCOUNT_EXCEEDS_SUBTOTAL` and the PO stays pending. | service test |
| AC29 | Given an ordered PO with payable 1,100,000 in two terms, the first `PAID` at 550,000, when an amend turns its "Diskon" row into a discount and the new payable is 900,000, then the paid term stays 550,000 and the unpaid term is 350,000. | service test |
| AC30 | Given the PO of AC29 with the first term `PAID` at 950,000, when the same amend runs, then 400 `AMEND_TOTAL_BELOW_PAID` and nothing is written. | service test |
| AC31 | Given a PO with a discount row, when the detail is parsed with the frozen copy of the response schema with only the `DISCOUNT` enum value added, then it passes: no key was added to a strict schema. | shared compat test |
| AC26 | Given a direct database update that lowers `purchase_orders.subtotal_amount` below the discount sum, then the commit fails. | migration test |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Negative amount | Client sends a negative `fixed_amount` or `percent_value` to add value through a discount | 422 `VALIDATION_ERROR` | S12 | shared schema test | implemented |
| AB2 | Tampered totals or treatment | Client sends `treatment`, `billed_by`, or `amount` inside a charge, or `total_amount` in the body | Every writer drops an unknown key inside a charge (the charge input object is not strict). Financials and amend refuse an unknown top-level key such as `total_amount` with 400 `VALIDATION_ERROR`: their request schemas are strict (`po.schema.ts:230-237`, `amend/amend.schema.ts:60`) and their routes validate with status 400. Draft create and replace drop it. In every accepted case the stored snapshot equals the master and the stored totals equal the server formula | S10 | route test per writer | implemented |
| AB3 | Discount above goods value | Discounts sum to more than the subtotal, to make the payable negative | 422 `PO_DISCOUNT_EXCEEDS_SUBTOTAL`; no payable below 0 | S12, D13 | service test + migration test | implemented |
| AB4 | Cross-scope write | An actor without the PO category key adds a discount to that PO | 403 `FORBIDDEN`; PO unchanged | S05 | existing category-key route tests cover the charge writers | implemented |
| AB5 | Reclassify to change posted totals | An actor with only the master key sets a used category to `DISCOUNT` to lower an ordered PO | No PO total changes; a PO changes only through its own charge write with its own key (BR8, BR9) | S13, S14 | service test (AC11) | implemented |
| AB6 | Lost update on the subtotal | Parallel replace lowers the subtotal while financials adds a discount | The PO row lock serializes them; BR3 holds on the committed state | D14 | held-lock race test | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| G12 | New enum value `DISCOUNT` in `PurchaseChargeTreatment`; no sign flag, no negative amount | One classification field already drives the breakdown and the snapshot |
| S12 | Discount amounts stay positive; the service subtracts | Every money column and schema stays nonnegative |
| D13 | BR1 is a `CHECK` on `purchase_charge_categories` and `purchase_order_charges`; BR3 extends the deferred trigger | BR3 spans two tables |
| D01 | Two migrations: add the enum value, then the constraints | PostgreSQL cannot use a new enum value in the transaction that adds it |
| H06 | No key is added to a strict response schema (L034). The discount sum is a new PO-level optional field, `charge_discount`; the PO response object is not strict (`po.schema.ts:506`, pattern of `item_extras`). One break remains and the user is told: the new enum value `DISCOUNT`. After a category has the treatment `DISCOUNT`, a browser tab with an old bundle fails in three places until the page is reloaded: the master "Jenis Biaya" list, the charge category picker of the PO editor and the amend drawer (`use.charge-category-picker.ts:29-32` reads a label that the old bundle does not have), and a PO that has a discount row. Before a category has that treatment, an old tab works as before (AC25). The Rollout puts the reload before the category change. The web is updated in the same change | A discount row cannot be shown to an old client as another treatment without a wrong total on its screen |
| S13 | No stored PO is recomputed by the migration or by the master edit | Posted totals change only through an audited PO write |
| D11 | No delete strategy change | No new table |

## User decisions (2026-11-10)

- The category treatment ("Perlakuan"), not the label, marks a discount.
- Percent charges and VAT use subtotal minus discount.
- Existing POs are not changed automatically. A draft is corrected by saving its charges
  again; an ordered PO is corrected by an amend.
- A discount lowers the landed cost in the breakdown and has its own line.
- 2026-11-11: the user was told about the H06 break (old browser tab after a category has the
  treatment `DISCOUNT`).
- 2026-11-11: Accounting changes the deployment category "Diskon" in the master screen
  (Rollout step 3). No data migration matches a category name.
- 2026-11-11: a discount equal to the subtotal is valid; net goods is then 0 (AC6).
- 2026-11-11 (PLAN review r4): BR2 was made exact. A stored discount amount is never negative;
  it can be 0.00 after rounding. The wire rule did not change.
- 2026-11-11: remainder cancel is refused when a `FIXED` discount is more than the new
  subtotal (BR3a). The system never lowers a discount by itself.

## Rollout

1. Deploy the API, the worker, and the web together. Nothing changes for the users yet: no
   category has the treatment `DISCOUNT`.
2. Every user of the master "Jenis Biaya" screen and of the PO screens reloads the page. The
   deployer confirms this before step 3. A tab that is not reloaded fails in the three places
   of SOP decisions, H06, after step 3; a reload fixes it.
3. Accounting opens "Jenis Biaya", edits "Diskon", sets "Perlakuan" to "Diskon", and saves.
   The request passes BR1 because the row is billed by Supplier.
4. For each PO that already uses "Diskon": open its charges and save them again (draft), or
   amend its charges (ordered). The total then goes down (BR8). A PO whose paid terms are more
   than the corrected payable cannot be amended (BR11a); Accounting handles it outside ERP.
   - The amend drawer sends `charges` only when the charge rows change
     (`po-amend-payload.ts:73`). An amend of a date, a price, or a term keeps the old
     snapshot, and the "Diskon" row still adds (BR9, AC11).
   - To correct an ordered PO: open "Amend", change the label of the "Diskon" row (for
     example "DISKON" to "Diskon"), give the reason, and save. Then check that the detail
     shows the row as "− Rp…" and that the total went down.
   - Find the POs to correct with this read-only query:
     `select po.po_number, po.status, c.label, c.treatment from purchase_order_charges c join purchase_charge_categories cc on cc.id = c.category_id join purchase_orders po on po.id = c.po_id where cc.treatment = 'DISCOUNT' and c.treatment <> 'DISCOUNT';`
   - Do this step again each time a category that POs already use gets a new "Perlakuan".
   - 2026-12-10, Mandalika: PO-202611-0007 (now POI20261104002) was ordered on 2026-11-10,
     before step 3. Its "Diskon" row added 40,630,032 to the total until an amend changed its
     label on 2026-12-10. No other row was left.

## Open questions

None.
