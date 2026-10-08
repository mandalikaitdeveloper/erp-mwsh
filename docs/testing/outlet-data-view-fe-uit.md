# Outlet Data View UIT

Status: browser verification skipped — user answered `no` on 2026-10-08.
No browser/server started for this task. Automated logic/API evidence is separate.

## Scope/environment

Routes `/outlet/sales`, `/outlet/bardat`; FE :3001, API configured origin.
Use authorized read-only account for each kind, upload-only account for gate checks,
and existing agreed monthly JSON fixture. Do not create/edit development fixtures,
positions or JSON merely to discover selectors. Required fixture absent → blocked.

## Case matrix for later authorized verification

| ID | Actor/precondition | Action and expected proof | State |
| --- | --- | --- | --- |
| V01 | Sales reader, existing file | Open Sales; URL month/year → GET query → shared payload → FG grid | Skipped |
| V02 | BARDAT reader, existing file | Open BARDAT; correct kind, outlet/date columns, code order | Skipped |
| V03 | Reader, rows with 0/missing/fraction | 0 visible, missing blank, fractional value retained; no edit controls | Skipped |
| V04 | Reader, >25 FG | Page 2; stable headers, footer current page, filtered total unchanged | Skipped |
| V05 | Reader, existing period | Combine search/outlet/FG/date; URL/request/render agree | Skipped |
| V06 | Reader | Reload/back/forward preserve filters; reset current Jakarta period | Skipped |
| V07 | Reader, no file/no matches | Distinct absent-upload and empty-filter messages | Skipped |
| V08 | Reader, isolated corrupt fixture | Sanitized read error; Retry/Reset available; no filesystem path | Skipped |
| V09 | Sales-only / BARDAT-only reader | Wrong-kind navigation denied; own view visible; no Upload button | Skipped |
| V10 | Upload-only account | Upload accessible; view absent/denied; no automatic grid request | Skipped |
| V11 | Authorized isolated upload fixture | Save replacement then return/focus/Refresh → new revision and quantity; preview/error do not invalidate | Skipped |
| V12 | Reader | 375px/mobile + desktop: horizontal scroll, sticky FG, readable footer/filter labels | Skipped |
| V13 | Reader | Keyboard filters/pagination/refresh, focus, loading/refreshing/error contrast | Skipped |
| V14 | Reader | Console/page errors absent; no raw token or row storage | Skipped |
| V15 | Reader, isolated IP budget | Exhaust 30/minute window; next request 429, error UI shown, no retry loop; recover after window | Skipped |

## Network, capture and cleanup

For each authorized case record URL, request path/query/status, response revision,
rendered quantities, viewport, screenshot and console/page errors. Do not capture
Authorization/cookies/credentials. Use one server/browser lifecycle and bounded
readiness. V11 is a separate write case and needs authorized isolated fixtures.
Restore fixtures after mutation; close owned sessions only.

## Sign-off

| Area | Result |
| --- | --- |
| Automated API/logic | See implementation verification report |
| Browser/visual | Skipped by user; unverified |
| Business acceptance | Pending user assessment |
