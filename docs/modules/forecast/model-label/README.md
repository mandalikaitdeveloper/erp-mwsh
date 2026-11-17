# Forecast Model Label

Status: implemented on the feature branch ([plan](../../../plans/2026-11-16-forecast-model-label.md)).

## Problem and impact

Forecast readers need to see which model produced each row while they compare results on screen or in a PDF.
The FG list currently shows the model in the monthly details. The current print projections omit the model.
This change covers Forecast FG and Forecast RM. It excludes calculation changes, Forecast Others, and CSV.

## Codebase findings

- Exists. FG and RM runs save `modelActuallyUsed` for every month of one item in the run.
  See `forecast.run.shared.ts:212` and `rm-forecast.run.shared.ts:184`.
- Reuse. The list responses already return `monthly_data.model_used` and the settings endpoint returns both mode fields.
- Affected. The FG and RM report services build server-side rows from a read snapshot.
  The renderer uses the same report row order for all and selected items.
  The legacy FG print helper also includes model text. It has no production caller and stays out of this change.
- Not found. The existing print projections have no model field. The stored forecasts do not have a shared run ID.
- Practice. Minimize new table columns and use a subordinate line to keep wide tables readable.
  [SAP Fiori Grid Table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/usage)
- Recommendation. Resolve one actual model from the displayed horizon and use existing name cells in PDF.

## Business rules

| Rule | Requirement | Source |
| --- | --- | --- |
| BR1 | Replaced by [method-scope](../method-scope/README.md) BR1: show the model in Forecast FG when the configured method is Model. Was: only when Forecast FG is active. | User, 2026-11-17 (implemented) |
| BR2 | Replaced by [method-scope](../method-scope/README.md) BR2: hide the model label when the configured method is Percentage, FG Forecast active or inactive. Was: Hide the model label when Forecast FG is active and the configured method is Percentage. | User, 2026-11-17 (implemented) |
| BR3 | Replaced by [method-scope](../method-scope/README.md) BR1: show the model for RM engine results when the method is Model. Was: only when Forecast FG is inactive. | User, 2026-11-17 (implemented) |
| BR4 | Show one actual model per row for the full displayed horizon. Use the word Model and omit month ranges. | User |
| BR5 | Print the same model under Nama FG or Nama RM in the existing name cell. | User |
| BR6 | Omit the label when the horizon has no confirmed single statistical model. | User, A1 |
| BR7 | Keep the current CSV projection and report access rules. | Scope and existing report contracts |

## Acceptance criteria

| ID | Rules | Given | When | Then | Screen |
| --- | --- | --- | --- | --- | --- |
| AC1 | BR1, BR4, BR5 | FG is active in Model and an AUTO run saved LINEAR_REGRESSION for four months | View the FG row or print it | One `Model · Regresi linear` appears above the months or below Nama FG | Forecast FG and PDF |
| AC2 | BR2 | FG is active in Percentage and stored data includes an older statistical model | View Forecast FG or print it | No Model label appears | Forecast FG and PDF |
| AC3 | BR3, BR4, BR5 | FG is inactive in Model and RM engine results use HOLT_WINTERS | View or print an RM engine row | One `Model · Holt-Winters` appears in the agreed place. An anchor group BOM row with stale RM results and a row without planning data have no label. | Forecast RM and PDF |
| AC4 | BR4, BR6 | A horizon has missing results, historical mixed models, or 12 months of one model | View or print the item | Missing months have no model. If all saved months share one model, show it once. Mixed saved models have no label. | Forecast FG and RM, both PDFs |
| AC5 | BR5, BR7 | Two rows use different models and the report prints all or a selected subset | Print, export CSV, or print with the name column hidden | Each printed label stays with its item. No label appears when the name column is absent. CSV carries the current columns. | Both PDFs and CSV |
| AC6 | BR7 | A user lacks the corresponding read permission, or an old client sends the existing request | Request the protected report | The permission guard refuses unauthorized access. An old authorized request keeps its existing response. | Both report endpoints |

## Abuse cases

| ID | Case | Expected result | Rule | Test |
| --- | --- | --- | --- | --- |
| AB1 | Request another report with only the other Forecast read key. | Return 403. | S01 | Print route tests |
| AB2 | Request a selected ID outside the report query results. | Return the current selection conflict (409). | S18 | Report service and route tests |
| AB3 | Send HTML in a product name used by the print renderer. | Display the name as text. | FS03 | Print renderer tests |

## Coverage

| Categories | Status | Evidence |
| --- | --- | --- |
| C1, C3, C4, C7, C12, C13 | Clear | User decisions, BR1–BR5, AC1–AC5, and [UI](ui.md) |
| C2, C8, C10, C11 | Clear | [API](api.md), AB1–AB3, and AC6 |
| C5, C6, C9 | N/A | Read-only display uses existing result rows, settings, and reports |

## Clarifications

- User confirmed Model once per row, the three visibility conditions, and the label position in both PDFs.
- A1 (user confirmation). Omit the summary if stored months have different models.
  A later run can retain finalized months from an earlier run. Keep the current monthly details.
- A2 (user-approved plan scope). A Recommendation row uses the label when its displayed result comes from the RM engine.
  The RM engine label refers to the forecast source when a planner adjusts a need value.

## Ready

2026-11-16. The user confirmed the three conditions and asked this session to write the plan.
