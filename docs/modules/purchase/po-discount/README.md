# Purchase — PO discount as a deduction

Status: planned (docs/plans/2026-11-10-po-discount-deduction.md)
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
  `PERIOD_EXPENSE`) and a `billed_by` (`apps/api/prisma/schema.prisma:105-115`). No treatment
  means "deduction". Accounting edits the categories in the master screen.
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
- Not affected: the integration PO contract has no price, amount, or charge field
  (`packages/shared/src/integration/purchase-order/purchase-order.schema.ts:50`).
- Not found: no code allocates a landed cost to an item or to stock value. `LANDED_COST` is
  read only by `charge_breakdown`.
- Deployment fact (user, 2026-11-10): one deployment has a category "Diskon" with treatment
  `LANDED_COST`, billed by `SUPPLIER`, active.
- Practice: a trade discount lowers the tax base of VAT (DPP) on an Indonesian tax invoice
  [Likely; the user confirmed the rule for this product on 2026-11-10].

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
| BR1 | A category with treatment `DISCOUNT` has `billed_by = SUPPLIER`. | shared schema + master service + DB `CHECK` on both tables | planned |
| BR2 | A discount amount is positive on the wire and in the database. `FIXED` is the amount. `PERCENT` is the percent of the subtotal. | shared schema + service | planned |
| BR3 | The sum of the discounts of one PO is not more than its subtotal. If it is more, the write fails with 422 `PO_DISCOUNT_EXCEEDS_SUBTOTAL`. | service + deferred DB trigger ([data.md](data.md)) | planned |
| BR4 | A `PERCENT` charge that is not a discount is computed from net goods. | service | planned |
| BR5 | `total_amount` = net goods + all charges that are not discounts. `supplier_payable_amount` = net goods + supplier charges that are not discounts. | service | planned |
| BR6 | IDR amounts use the same formula on the rounded IDR parts. Each part is rounded half-up to 2 decimals, as today. | service | planned |
| BR7 | `charge_breakdown` gets a `discount` pair. `landed_cost` = net goods + `LANDED_COST` charges. | service + shared schema | planned |
| BR8 | On a charge write (draft save, financials edit, amend with `charges`), a row takes the treatment of the master when the master or the old snapshot is `DISCOUNT`. Any other snapshot stays as it is. | service | planned |
| BR9 | A write that does not send `charges` keeps every stored snapshot and recomputes with it. | service | implemented (kept) |
| BR10 | A discount row is a charge row for the charge-choice rule: it conflicts with `no_additional_charges = true`. | service + existing trigger | implemented (kept) |
| BR11 | The payment terms use the supplier payable of BR5. | service | implemented (kept) |
| BR12 | The browser preview uses the same formula. The saved totals come only from the server (FD09, S10). | web preview | planned |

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
| AC11 | Given the PO of AC10 that is ordered, when an amend changes only a unit price and sends no `charges`, then the snapshot stays `LANDED_COST`. | service test |
| AC12 | Given the PO of AC10 that is ordered, when an amend sends its charges, then the `AMENDED` change row holds the treatment before and after. | service test |
| AC13 | Given a PO with a discount, when the detail is read, then `charge_breakdown.discount` holds the discount sum and `landed_cost` follows BR7. The response passes `ResponsePurchaseOrderSchema`. | route test |
| AC14 | Given a PO without a discount, when it is saved, then every total equals the value before this change. | existing tests stay green |
| AC15 | Given a discount row in the editor or the amend drawer, then the row amount and the summary show it with a minus sign, and the previewed total equals the server total for AC1–AC4. | web logic test |
| AC16 | Given the master form with treatment "Diskon", then "Ditagih oleh" is fixed to Supplier. | web logic test + visual |
| AC17 | Given a PO with a discount, when it is printed, then the discount line shows a minus amount and TOTAL equals the supplier payable. | web logic test (`po-print`) |
| AC18 | Given a database write outside the services that breaks BR1 or BR3, then the database refuses it. | migration test |
| AC19 | Given a deployment that already has a category named "Diskon", when the seed runs, then it adds no row and does not fail. | seed test |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Negative amount | Client sends a negative `fixed_amount` or `percent_value` to add value through a discount | 422 `VALIDATION_ERROR` | S12 | shared schema test | planned |
| AB2 | Tampered totals or treatment | Client sends `total_amount`, `treatment`, or `billed_by` in the body | Field ignored or refused; the server reads the treatment from the master and computes the totals | S10 | route test | planned |
| AB3 | Discount above goods value | Discounts sum to more than the subtotal, to make the payable negative | 422 `PO_DISCOUNT_EXCEEDS_SUBTOTAL`; no payable below 0 | S12, D13 | service test + migration test | planned |
| AB4 | Cross-scope write | An actor without the PO category key adds a discount to that PO | 403 `FORBIDDEN`; PO unchanged | S05 | existing category-key route tests cover the charge writers | implemented |
| AB5 | Reclassify to change posted totals | An actor with only the master key sets a used category to `DISCOUNT` to lower an ordered PO | No PO total changes; a PO changes only through its own charge write with its own key (BR8, BR9) | S13, S14 | service test (AC11) | planned |
| AB6 | Lost update on the subtotal | Parallel replace lowers the subtotal while financials adds a discount | The PO row lock serializes them; BR3 holds on the committed state | D14 | held-lock race test | planned |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| G12 | New enum value `DISCOUNT` in `PurchaseChargeTreatment`; no sign flag, no negative amount | One classification field already drives the breakdown and the snapshot |
| S12 | Discount amounts stay positive; the service subtracts | Every money column and schema stays nonnegative |
| D13 | BR1 is a `CHECK` on `purchase_charge_categories` and `purchase_order_charges`; BR3 extends the deferred trigger | BR3 spans two tables |
| D01 | Two migrations: add the enum value, then the constraints | PostgreSQL cannot use a new enum value in the transaction that adds it |
| H06 | Additive: one new enum value, one new `charge_breakdown` key, one new error code. A web build from before this change does not know the value `DISCOUNT`; deploy the API and the web together | The breakdown schema is strict |
| S13 | No stored PO is recomputed by the migration or by the master edit | Posted totals change only through an audited PO write |
| D11 | No delete strategy change | No new table |

## User decisions (2026-11-10)

- The category treatment ("Perlakuan"), not the label, marks a discount.
- Percent charges and VAT use subtotal minus discount.
- Existing POs are not changed automatically. A draft is corrected by saving its charges
  again; an ordered PO is corrected by an amend.
- A discount lowers the landed cost in the breakdown and has its own line.

## Rollout

1. Deploy the API, the worker, and the web together.
2. Accounting opens "Jenis Biaya", edits "Diskon", sets "Perlakuan" to "Diskon", and saves.
   The request passes BR1 because the row is billed by Supplier.
3. For each PO that already uses "Diskon": open its charges and save them again (draft), or
   amend its charges (ordered). The total then goes down (BR8).

## Open questions

- ASSUMPTION: the deployment row "Diskon" is changed by Accounting in the master screen
  (Rollout step 2), not by a data migration that matches the name. Reason: the product holds no
  deployment data in code (`docs/product-context.md`). — owner: user, blocks: nothing if accepted.
- ASSUMPTION: a discount equal to the subtotal is valid (AC6). — owner: user, blocks: nothing.
- Does the web parse a PO detail response with the strict schema at run time? If yes, an old
  open tab fails on the new `charge_breakdown.discount` key until reload. `TBD <!-- verify -->`
  — owner: agent, blocks: the H06 note in the plan.
