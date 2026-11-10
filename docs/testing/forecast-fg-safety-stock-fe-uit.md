# Forecast FG safety stock FE UIT

Status: 10 Pass, 0 Fail, 13 Not run on 2026-11-10. The 13 Not run cases and UAT are skipped by
user decision (2026-11-10); see Skipped cases.
FE source of the controls in this document: branch `main`, commit `cf838daa`, plus
`bugfix/forecast-fg-safety-review-fixes` (`9ffb7942`) for U-12.
If a control or a message changes after that commit, mark the case
`TBD <!-- verify after FE implementation -->` and check it again.

The Pass results come from two browser runs with a **system** account on a copy of a
development database (U-15: the second run, issue #232). A system account cannot prove a 403 or a disabled control, so every
permission case is Not run.

## Skipped cases

User decision, 2026-11-10: skip UAT and the remaining UIT cases for this scope. The cases keep the
result Not run. They are not open work. Run them only when a change touches their controls.

What still covers the skipped cases:

- Permission cases (U-08, U-11, U-14, and the 403 of the horizon PUT): the API tests check 401 and
  403 of `PUT /api/app/forecast/settings/horizon`, also with `forecast:settings` alone. The backend
  `requirePerm` is the authority. The disabled controls have component tests only; no browser run
  with a non-system account exists.
- Logic cases (sort, display filter, reports, RM and Recipe screens): unit and component tests in
  `apps/api/src/test/forecast/`, `packages/shared/src/forecast/`, and `apps/web/src/test/forecast/`.

Accepted risks, with no test and no browser run:

- The mobile viewport (390 px) of every screen in this document.
- A Safety Stock Toko value above 0 on Forecast Others (U-05, U-15): the checked data had no Outlet
  Sales file. The mapper tests cover the sum.

## Scope and environment

- FE routes: `/forecast`, `/forecast/others`, `/forecast/settings`, `/forecast/rm`,
  `/forecast/recipe`, `/forecast/recipe/materials/$rm_slug`.
- FE: Vite dev server on port 3001 (`bun run dev` in `apps/web`). API: the configured origin.
- Database: a disposable test database with its own test slot. Never use the development or
  production database for write cases.
- Storage, queue, or sheet targets the cases need: the Outlet Sales JSON directory, for a Safety
  Stock Toko above 0 (U-05).
- API contract: [api.md](../modules/forecast/fg-safety-stock/api.md).

## Actors and permissions

Use non-system accounts for every case. A system position passes every permission check, so
it cannot prove a 403, a hidden control, or a maker-checker rule. Give the keys through the
role of each account; do not hard-code a division or position name.

| Actor | Permission keys | Use |
| --- | --- | --- |
| A1 reader | `forecast:read` | screens, display filter, disabled horizon |
| A2 horizon manager | `forecast:read`, `forecast:horizon-settings` | horizon save |
| A3 settings admin | `forecast:read`, `forecast:settings` | Safety Stock Gudang; horizon stays disabled |
| A4 RM planner | `forecast:rm:read`, `forecast:recipe:read` | RM, Recommendation, Recipe BOM, materials |

## Fixtures

| ID | Data | How to create |
| --- | --- | --- |
| F1 | A regular FG with a PERCENTAGE forecast for M1–M4, opening stock, and issuance in M−1 and the 12 months before it | Run Forecast FG for the period; import issuance |
| F2 | Safety Stock Gudang 20% | A3 saves it in Forecast Settings |
| F3 | An Others FG with a forecast and issuance in M−1 | Forecast Others: enter the base forecast |
| F4 | An Outlet Sales file for M−1 that gives a Toko value above 0 for F1 | Outlet upload |
| F5 | A recipe that links F1 to one RM | Resep (BOM) |

## Case matrix

| ID | Actor | Steps | Expected result | Result |
| --- | --- | --- | --- | --- |
| U-01 | A1 | Open `/forecast` with no stored filter | 3 Sales History months; label "Perhitungan memakai rata-rata N bln (Pengaturan Forecast)"; the Sales History column is 3 chips wide | Pass (system account) |
| U-02 | A1 | Pick "6 bln"; reload | 6 months show before and after the reload; no settings request is sent by the filter | Pass (system account) |
| U-03 | A1 | Read the MoM chips of F1 | Rise "▲ +x,x%" green, fall "▼ −x,x%" red, flat "0,0%", no previous sales "—" | Pass (system account) |
| U-04 | A1 | Read M1 of F1 with F2 | "+Toko x" and "+Gudang y" under the M1 cell without a hover; Gudang = ROUND(Sales M−1 × 20%); the tooltip shows the same numbers | Pass (system account) |
| U-05 | A1 | Read M1 of F1 with F4 | "+Toko" shows the Outlet value; Need Produce includes it | Not run |
| U-06 | A1 | Read the Safety Stock FC cell and its "?" | FC Safety only; the text names the method formula; no Toko or Gudang line | Pass (system account) |
| U-07 | A1 | Sort by Need Prod. | The order follows the shown Need Produce | Not run |
| U-08 | A1 | Open `/forecast`; read the Horizon select | Shows the shared value; disabled | Not run |
| U-09 | A2 | Change Horizon to 6 Bulan | Toast "Horizon disimpan: 6 bulan. Berlaku untuk semua user."; 6 months show; a reload keeps 6 | Pass (system account) |
| U-10 | A1 | After U-09, open `/forecast` in another browser | 6 months show at once | Not run |
| U-11 | A3 | Open `/forecast`; read the Horizon select | Disabled: `forecast:settings` alone is not enough; a direct PUT returns 403 | Not run |
| U-12 | A1 | Open `/forecast?horizon=9` | The shared horizon loads, not 9 | Pass (system account, before the fix of the loading fallback) |
| U-13 | A3 | Settings: pick Safety Stock Gudang 30%, save | Saved; the Audit History row shows "Safety Stock Gudang" 20% → 30%; Forecast FG shows the new Gudang at once | Not run |
| U-14 | A1 | Open Forecast Settings | The Safety Stock Gudang field is disabled; no save button action | Not run |
| U-15 | A1 | Open `/forecast/others` with F3 and F2 | The same header, MoM, and "+Toko / +Gudang" note; Safety Stock FC shows FC Safety only | Pass (system account; Gudang 1,511 = 20% × 7,557; Toko 0, no Outlet Sales file; CSV and print checked) |
| U-16 | A4 | Open Recommendation | One "Safety Stock" column; no "SS Outlet", no "Total Safety Stock" | Pass (system account) |
| U-17 | A4 | Open Forecast RM and Recommendation after U-02 | Sales History shows 6 months; the header says the months are set in Forecast FG | Not run |
| U-18 | A4 | Open Resep (BOM) with a period | One Safety Stock column in whole units with "= Safety Stock FC (Forecast FG)" | Pass (system account) |
| U-19 | A4 | Set FG Forecast inactive; open Resep (BOM) | The label reads "= rata-rata Sales N bln × %Safety FG" | Not run |
| U-20 | A4 | Open a material detail | One "Safety Stock × BOM" column; "Total kebutuhan" help names the source | Not run |
| U-21 | A1 | Forecast FG: CSV and Print PDF with filter 6 | 6 ACT columns; SAFETY STOCK FC, SS TOKO (DI M1), SS GUDANG (DI M1) | Not run |
| U-22 | A4 | Recommendation: CSV and Print PDF with filter 6 | 6 Sales History columns; one Safety Stock column | Not run |
| U-23 | A1 | Store `"99"` under `forecast.sales-history.view.v1`; reload | 3 months show | Not run |

## Network proof

| Case | Method and path | Status | Payload |
| --- | --- | --- | --- |
| U-09 | `PUT /api/app/forecast/settings/horizon` | 200 | `{ "fg_horizon_months": 6 }` |
| U-11 | `PUT /api/app/forecast/settings/horizon` | 403 | `{ "fg_horizon_months": 6 }` |
| U-13 | `PUT /api/app/forecast/settings` | 200 | the settings body with `"warehouse_safety_stock_percentage": 30` |
| U-21 | `POST /api/app/forecast/report/print` | 200 | `query.sales_history_view: 6` |

U-09 was seen on 2026-11-10: status 200 and the activity log row "Forecast FG horizon settings: 6 bulan".

## Viewports

Desktop 1440 px and mobile 390 px for each screen. No horizontal page scroll. The run of
2026-11-10 used 1680 × 1000 and 2300 × 900 only; the mobile viewport is Not run (skipped, see
Skipped cases).

## Cleanup

Set the horizon back to its earlier value and Safety Stock Gudang back to Nonaktif. Remove the
stored display filter. Remove F1–F5.

## Sign-off

| Date | Tester | Commit | Result |
| --- | --- | --- | --- |
| 2026-11-10 | Claude Code (system account, copy of a development database) | `cf838daa` | 9 Pass, 14 Not run; permission and mobile cases still open |
| 2026-11-10 | Claude Code (system account, copy of a development database, two FG set to Others) | `c36416ee` | U-15 Pass; evidence in issue #232 |
| 2026-11-10 | User decision | `1fa48df4` | UAT and the 13 Not run cases skipped; risks listed in Skipped cases |
