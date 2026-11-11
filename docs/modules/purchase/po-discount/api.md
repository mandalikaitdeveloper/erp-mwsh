# PO discount as a deduction — API

No new endpoint and no new permission key. The wire contract is `@erp/shared`
(`packages/shared/src/purchase/po/po.schema.ts`,
`packages/shared/src/master/charge-category/charge-category.schema.ts`, `packages/shared/src/enums.ts`).

## Contract changes

| Item | Change | Status |
|---|---|---|
| `PurchaseChargeTreatmentEnumSchema` | New value `DISCOUNT` | implemented |
| `RequestChargeCategorySchema` | Refuses `DISCOUNT` with `THIRD_PARTY` (README BR1) | implemented |
| `ResponsePurchaseOrderSchema` | New optional PO-level field `charge_discount` (amount pair). Present only when the PO has a discount row (README H06, AC25, AC31) | implemented |
| `PurchaseOrderChargeBreakdownSchema` | No new key. `landed_cost` follows README BR7 | implemented |
| `PurchaseOrderChargeInputSchema` | No change. A discount is sent as a normal charge with a positive value | implemented |
| PO error codes | New `PO_DISCOUNT_EXCEEDS_SUBTOTAL` | implemented |

## Endpoints with changed behavior

Every endpoint keeps its path, permission key, and success code.

| Endpoint group | Changed behavior | New error |
|---|---|---|
| Charge category create and update (`master:charge_category:create`, `:update`) | Accepts treatment `DISCOUNT`; refuses it with `THIRD_PARTY`. A partial update is checked on the merged row | 422 `VALIDATION_ERROR` |
| PO draft create and replace (`purchase:po:<category>:write`) | Totals follow README BR4–BR6; BR3 and BR8 apply | 422 `PO_DISCOUNT_EXCEEDS_SUBTOTAL` |
| PO financials edit (`purchase:po:<category>:write`) | The same | 422 `PO_DISCOUNT_EXCEEDS_SUBTOTAL` |
| PO amend (`purchase:po:<category>:amend`) | The same; the `AMENDED` change row holds the treatment before and after. The paid-term rules stay (README BR11a) | 422 `PO_DISCOUNT_EXCEEDS_SUBTOTAL`; existing 400 `AMEND_TOTAL_BELOW_PAID` |
| PO submit (`purchase:po:<category>:order`; with the approval flag off also `:publish`) and PO approve (`purchase:po:<category>:approve`) | Totals follow README BR4–BR6 from the stored snapshots (BR9); BR3 is checked | 422 `PO_DISCOUNT_EXCEEDS_SUBTOTAL` |
| PO approval preview (`purchase:po:<category>:approve`) | Returns the totals of README BR4–BR6 | – |
| PO remainder cancel (`purchase:po:<category>:order`) | Refused when the lower subtotal breaks README BR3 (BR3a) | 422 `PO_DISCOUNT_EXCEEDS_SUBTOTAL` |
| PO detail (`purchase:po:<category>:read`) | `charge_discount` is present when the PO has a discount row; `charge_breakdown.landed_cost` follows README BR7. A discount charge row has a positive `amount` and `treatment = DISCOUNT` | – |

The route files are the source of the exact paths. The Postman collection gets one example
request with a discount charge per changed PO writer.
