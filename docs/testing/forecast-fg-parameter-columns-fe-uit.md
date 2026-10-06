# Forecast FG parameters and compact rows — manual UI verification

## Scope and environment

Local frontend :3001 and API :3000. Use an existing account with forecast read
permission. Do not create accounts, edit settings or run forecasts for these
read-only checks. Current settings must already activate Forecast FG Percentages.

## Cases

| Case | Action | Expected | Execution status |
| --- | --- | --- | --- |
| Active Percentages | Open Forecast FG | %EDAR, %ACUAN, %SAFETY follow Nama FG; no System/Manual ratio column | Render tests pass; browser skipped |
| Values | Compare FG parameters with table | Compact warning badges with header help; stored points, Indonesian decimals, zero 0%, null Acuan —; Acuan lock indicates read-only display | Contract/mapper/service/render tests pass |
| Growth and density | Inspect Forecast header and cells | In Percentages, month/Growth appear once in aligned header boxes; rows contain 28px values/trends only; MODEL retains month labels in cells | Render tests pass; browser skipped |
| Grouping | Inspect names and rows | No repeated group badge in Forecast FG; same group shares subtle cell background, ungrouped neutral; hover FG name reveals group | Render tests pass; browser skipped |
| Safety window | Inspect active Percentages with settings | Safety Stock text green; first safety_window_months visible Forecast periods green; header/formula shows configured horizon; MODEL not highlighted | Render tests pass; browser skipped |
| Sales History | Inspect actual sales | Months once in header before forecast anchor, values aligned below | Render tests pass; browser skipped |
| MODEL | Open with existing MODEL settings | Previous ratio column and edit permissions remain | Render tests pass; browser skipped |
| Inactive | Open with existing inactive settings | No percentage parameters or active forecast controls | Render tests pass; browser skipped |
| Loading/error/empty | Observe available states without forcing production writes | Existing list fallbacks; Growth error does not hide table | Existing render tests pass |
| Print summary removal | Open Forecast FG print/PDF | No FG count or Total Selisih M1 cards; table follows report header without an empty KPI row | Print HTML tests pass; browser skipped |
| Print preparer | Print Forecast FG with default or selected columns | Dibuat Oleh shows current user's full name, position (role fallback), and division; special characters remain text | Regression tests added; browser skipped |
| Keyboard/mobile | Tab through values and inspect narrow viewport | Focus/tooltip behavior retained; horizontal table scroll | Browser skipped |

## Network and RBAC

Existing GET list/detail and forecast read permissions remain. No additional
per-FG request or editing action is added. Actual local service responses passed
the shared schema and their percentages matched persisted parameters for 24 FG.
Browser network/auth verification was not run; auth infrastructure is unchanged.

## Sign-off

| Evidence | Status |
| --- | --- |
| Shared/mapper/service contracts | Pass |
| Frontend logic/UI/architecture/typecheck/build | Pass |
| Independent code/security review | Pass |
| Browser, responsive, keyboard visual sign-off | Skipped per user preference; user can verify after refresh |
