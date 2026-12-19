# Item S12c-1 — release gate GAP analysis

Status: implemented ([plan](../../../plans/2026-12-18-item-s12c1-gap-analysis.md), branch `feature/item-s12c-gap`). Rules: [README](README.md) BR20, BR21. Gate flow: [flow.md §4](flow.md#4-release-gate-s12c-br20-br21). Intended differences: [data.md §8](data.md#8-intended-differences-of-s12) and the slice docs of the plan (note N4). Runbook: [runbook.md](runbook.md).

This file records the S12c-1 run on development clones. It is not the production result. The production clone run is S12c-2: [rehearsal.md](rehearsal.md).

## 1. Result

| Item | Value |
|---|---|
| Clones | Two copies of the `main`-schema development database. Clone B gets every `staging` migration and then `item:migrate --apply` with the rehearsal mapping file |
| Side A build | `origin/main` at `3a20e5205` |
| Side B build | `feature/item-s12c-gap` |
| Data GAP, both modes | 0. Master, stock, issuance, recipe lines, suppliers, open PO lines, and Work Orders match |
| Result GAP, production mode (`fg_forecast_active` true), rerun 9 | **0** |
| Result GAP, RM Issuance mode (`fg_forecast_active` false), rerun 9 | **0** |
| Script control totals | Equal on source and target in every run |

The first run found 171 GAP in production mode and 199 in RM Issuance mode (370 rows, 8 classes). Each class was labeled in T6, then decided by the user in T7 (Q26–Q32) or mapped to an existing intended difference. T8–T8h built the fixes and the gate rules. T9 reran the gate nine times.

Run history (GAP in production mode / RM Issuance mode):

| Run | Production | RM Issuance | What changed before the run |
|---|---|---|---|
| T6 | 171 | 199 | Gate with the S12 list only |
| 1 | 11 | 140 | Slice rules (T8), KA unit conversion in the script (T8b), RM run plans Others FG items with plan purchase (T8c) |
| 2 | 71 | 63 | KT line unit (T8d), BOM need nets the KT open PO (T8e), gate KT rule (T8f). The rebuilt clone left only decided classes without a rule (KT line unit, KA need) |
| 3 | 7 | 1 | Gate rules Z1 and KA need (T8g) |
| 4 | 0 | 0 | Open PO of each anchor member and corrected lines (T8h) |
| 5 | 107 | 0 | After CODE review r1 the X1 relation became exact [Likely]; the X1 rows showed again |
| 6 | 4 | 0 | X1 relation with the FG size and the real month count |
| 7 | 0 | 0 | Open PO exported for every SKU, used in the X1 recommendation relation |
| 8 | 0 | 0 | Recipe line unit ratio in the X1 relation |
| 9 | 0 | 0 | Ratios matched by recipe line id (CODE review r3) |

Rerun 9 is the last run. It ran on the code head that CODE review r4 approved. Settings of both builds are restored.

## 2. Classes

Every GAP row of the T6 run was in exactly one class. The class counts add up to 171 (production mode) and 199 (RM Issuance mode). The counts below are rows of the T6 run.

| Class | Rows | What | Decision | Rule in the gate tool |
|---|---|---|---|---|
| X1 | 107 (production) | Side A floors each recipe line to whole units. Side B keeps the exact product | Intended (Q29): [rm-items ID6](../../forecast/rm-items/README.md) | `ID6-X1`, `ID6-X1-RECOMMENDATION`: `A` is whole, and `0 <= B − A` below the bound of the lines, with the FG size, the unit ratio, the month count, and the open PO |
| X2 | 15 (production), 16 (RM Issuance) | The stock of a paired RM counts in its FG item stock, so the FG Forecast of a paired FG drops (for example 156 to 0 with 3,320 in stock) | Accepted (Q26): [data.md §8 ID7](data.md#8-intended-differences-of-s12) | `ID7-X2`: `B` = the allocation of the gross forecast over the stock that holds the paired RM stock |
| X3 | 10 (production) | A paired FG item is planned on its own gross forecast. Side A used the allocated forecast with the self line | Intended: rm-items ID5 | `ID5-X3`: `B = max(0, round(gross A))` and `A = round(final A)` |
| X4 | 5 (production) | A component of paired FGs (the gift set component) follows X2 | Follows X2 | `ID7-X4` |
| X5 | 12 (production) | Side B read the KA recipe line as KG. The anchor conversion was not migrated (4.09 times too high) | Defect, fixed (Q27): the script creates the KA unit conversion (T8b) | none; the rows disappeared after T8b and T8d |
| X6 | 22 (production) | Member recommendation of Kertas Tester: whole-sheet rounding, group safety, stock basis | Intended: rm-items ID1, ID3, ID4 | `ID1-X6`, `ID3-X6`, `ID4-X6` |
| Y2 | 172 (RM Issuance) | 72 of 77 paired items are Others on the FG master, so the RM run skipped them | Defect, fixed (Q28): the RM run plans an FG item with plan purchase even when Others (T8c; rm-items BR26) | none |
| Y3 | 11 (RM Issuance) | KA need is 0 on side B: KT items have no issuance and the anchor no longer forces the FG BOM path | Intended (Q29): rm-items ID1, ID2 | `ID1-Y3`, `ID2-Y3`, `ID1-Q32` |

Later classes, found after the fixes:

| Class | Mode | What | Decision | Rule |
|---|---|---|---|---|
| Q30 line | both | The legacy KT recipe line of an anchor member holds a rounded KG quantity (KTP-PEL 0.001724 where 1/240 = 0.004167) | Q30: the script sets the line to the piece unit of the KA conversion, quantity 1 (T8d) | `ID6-Z1`: quantity × yield = 1 and side B quantity 1 piece; the line is listed in "Corrected lines (Q30)" |
| KA need | production | KA need netted the open PO of its KT members on side A, not on side B (KA-0.6MM +1,382) | Q31: defect, fixed (T8e) | none |
| KA need, stock | production | KA need and recommendation from the stock and open PO of the members (stock under X2, safety under X6, rounding under ID6, recommendation safety under ID3) | Accepted under Q26 and X6 | `ID7-X2-ANCHOR-NEED`, `ID7-X2-ANCHOR-RECOMMENDATION` (T8g, T8h) |
| KT need in RM Issuance mode | RM Issuance | A KT anchor member has need 0 on items (its own issuance is 0) while `main` forced the BOM path | Q32: intended | `ID1-Q32`, `ID1-Q32-RECOMMENDATION` (T8f) |

Rules in `apps/api/scripts/item-gate/intended-slices.json` are exact value relations (plan note N2). A rule names a field and a relation between the values of side A and side B. A rule never names only a SKU. Each rule has a removed case and a kept case in `apps/api/src/test/scripts/item-gate/intended-slices.test.ts`. A difference on the same SKU that no relation covers stays a GAP.

## 3. Corrected lines (Q30)

The gate removes a corrected KT line as intended and still lists it. A reviewer sees the old and the new value, so a wrong legacy value stays visible.

| Item | Value |
|---|---|
| Lines listed in rerun 9 | 63 (both modes) |
| Shape | `component_sku` KA-0.4MM or KA-0.6MM, field `quantity`, side A a rounded KG value (for example 0.006944 or 0.00391), side B 1 piece |
| Example | KTP-PEL: 0.001724 on side A, 1 piece (= 1/240 sheet) on side B |
| Report | `Corrected lines (Q30)` table of the GAP report |

Rollout note: the S12c-2 reviewer reads this table on the production clone. A line whose side A value differs much from 1 / yield shows a legacy data error. The user decides whether to fix it in the old system before the cutover.

## 4. Migration compatibility (T6b)

The `main` build was started on clone B after `migrate deploy` and before the script. Seventeen of 18 GET endpoints answered 200. One answered 422 because the probe lacked a required query parameter. Write paths were not run; their label comes from the SQL.

Result: 35 migrations of `staging` are new (three more that `main` already applied differ in comments only). Every schema change is `main-compatible` (additive, loosening, or item-world only). Three groups of data changes are `main-incompatible`. They change rows, not schema objects:

| Group | Object changed | Effect on the `main` build |
|---|---|---|
| `20261216180000_remove_outlet_stock_role_permission` | Removes `outlet:stock:read` from `roles.permissions` | A role that held it gets 403 on the `main` outlet stock route |
| `20261214140000_po_qc_item_key` (last statement) | Removes three `integration:purchase-order:*:read` scopes from `integration_clients.scopes` | A client that held a scope gets 403 on `main` |
| Key-copy `UPDATE` statements of five migrations (item, item issuance, production recipe, item stock, outlet item stock) | Appends keys that the `main` registry lacks | `main` refuses to save a role that holds an unknown key ("Permission key tidak valid"). Reads work |

Three migrations that `main` already applied differ on `staging` in SQL comments only (the statements are equal). Prisma does not refuse them on the clone. Never run `migrate dev` against a production copy.

Verdict: release 1 is forward-fix only. The runbook offers no return to the `main` build after `migrate deploy` ([runbook.md §8](runbook.md#8-rollback)).

## 5. Findings for S12c-2

1. The CLI allow list names only `flamboyan_s12_gate_a` and `flamboyan_s12_gate_b`. The S12c-2 clones use those names, or the list changes in its own task.
2. The gate needs the same API token practice as in S12a: a system account token on the clone only, never stored in a report.
3. A new production difference that no rule covers is a GAP (BR21). The user then fixes it or adds an intended difference row to its slice doc first, then a rule.
4. This run used development data. Production has other SKUs, so classes X1–X6 can appear with other counts. The production run decides.
