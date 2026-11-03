# Forecast — RM forecast buffer

Status: planned (plan path TBD by `feature-plan`)
Owner modules: backend `apps/api/src/modules/application/forecast/rm/buffer/` (new), contract `packages/shared/src/forecast/rm/buffer.schema.ts` (new), frontend `apps/web/src/features/forecast/settings/` (settings section) and `apps/web/src/features/forecast/rm/` (quick edit and detail on the Forecast RM page)
Base path: `/api/app/forecast/rm/buffers`
Files: [data](data.md) · [flow](flow.md) · [api](api.md) · [ui](ui.md)

## Purpose

A planner adds a safety margin to the forecast of one raw material (RM) without a new engine
run. The **forecast buffer** is a percentage per RM. While it is active, every forecast read of
that RM adds the buffer to the monthly forecast. Total Need and the Recommendation follow.
The planner can switch a buffer off and on, change its percentage, or delete it.

## Codebase findings

- Not found: any buffer concept for the forecast in `apps/api/src`, `apps/web/src`, or `packages/shared/src`. The only `buffer_*` fields belong to Outlet safety stock (`buffer_weeks`, `buffer_percentage`), a different module.
- Exists: the RM final forecast formula `base × (1 + (safety + add_safety + manual) ÷ 100)`, never below 0 (`apps/api/src/modules/application/forecast/internal/forecast.formula.utils.ts:57-79`). The RM run stores the result in `rm_forecasts.final_forecast`, rounded to whole units (`forecast/rm/internal/rm-forecast.run.shared.ts:429-430`).
- Exists: two read modes per RM (`forecast/rm/internal/rm-forecast.read.shared.ts:536-546`). `RM_ENGINE` reads the stored `final_forecast`. `FG_BOM` (FG Forecast active, or a valid anchor group) reads the monthly BOM need from `loadRmPlanningSource` (`forecast/rm/internal/rm-planning.source.shared.ts`). Both feed `sourceMonthly` into `applyRmPlanning` (`forecast/rm/internal/rm-planning.read.shared.ts:136`). Overrides (`RMNeedOverride`, `schema.prisma:1698`) replace the source need per month.
- Exists: finalize and unfinalize of an RM period lock `rm_forecasts` rows by status (`forecast/rm/internal/rm-forecast.mutation.shared.ts:416,442`). Planning reads finalized keys with `fetchPlanningFinalizedKeys` (`rm-planning.read.shared.ts:43`).
- Exists: a per-group RM setting with its own permission key, `RmRecommendationSetting` + `forecast:rm:horizon-settings` (`schema.prisma:518`, `packages/shared/src/rbac/permissions.ts:95`), and the anchor group CRUD in Forecast Settings with `forecast:rm:anchor-groups` (`permissions.ts:96`, `docs/modules/forecast/anchor-group/`). These are the closest neighbors to copy.
- Exists: the Forecast Settings sections `global | groups | growth | history | anchor` (`apps/web/src/features/forecast/settings/use.settings.ts:60`, sidebar `components/settings-sidebar.tsx`).
- Recommendation: one buffer row per RM, applied live at read time in both modes, added as one more ratio term in `RM_ENGINE` and as a factor on the BOM need in `FG_BOM`. A finalized period keeps the buffer it had at finalize through a snapshot column. Copy the anchor group module for the CRUD and permission shape. Reason: the user wants a change to show at once (no rerun) and wants finalized periods stable.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Planning admin | Create, edit, switch on/off, delete a buffer | `forecast:rm:buffer` (new) | all | planned |
| Forecast user | Read the buffer list in Forecast Settings | `forecast:read` or `forecast:rm:read` | all | planned |
| PIC Forecast RM | See the buffer on each RM row and in the month detail | `forecast:rm:read` | all | planned |

A system position passes every permission check. A migration grants `forecast:rm:buffer` to
every position that holds `forecast:rm:adjust` (same pattern as `forecast:rm:anchor-groups`).

## Scope

In scope:
- Buffer CRUD in a new Forecast Settings section "Buffer RM": create, edit percentage, switch active, delete.
- Quick edit from the Forecast RM page: add, edit, switch, or delete the buffer of one RM row.
- Live application to the RM forecast in both modes, on the list, the detail, Total Need, the Recommendation, the planning report, and the CSV/PDF exports.
- Detail info: each RM row and each month cell shows the buffer percentage and quantity when a buffer is active.
- A snapshot of the active buffer on finalize.

Out of scope:
- A change to the RM engine run. The stored `base_forecast` and `final_forecast` do not include the buffer. MAPE and MAE do not change.
- A buffer per planning group, per period, or in quantity units. A buffer for FG forecasts.
- A new CSV column for the buffer. Exports show the buffered numbers only.
- A buffer entry in the Forecast Settings Audit History. The activity log records each change.
- Bulk create or import.

## Business rules

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| BR1 | One buffer per RM. The RM is regular (`is_others = false`) or Others, and not deleted. | DB unique `rm_id`; service | planned |
| BR2 | `percentage` is 0.01–999.99 with 2 decimals. | shared schema + DB CHECK | planned |
| BR3 | An inactive buffer is stored but has no effect on any read. | service | planned |
| BR4 | `RM_ENGINE`: the buffer is one more ratio term. Effective forecast = `max(0, round(final_forecast + base_forecast × percentage ÷ 100))`. This equals the existing formula with the buffer added to the ratio sum. | read service | planned |
| BR5 | `FG_BOM`: effective monthly need = `round(source need × (1 + percentage ÷ 100))`, before a planning override. An override replaces the buffered need, as it replaces the source need today. | read service | planned |
| BR6 | The buffer changes the monthly forecast and need only. Safety stock, outlet safety, stock, and open PO do not change. | read service | planned |
| BR7 | A change applies to the next read. No rerun is needed. Saved overrides and Work Orders keep their values. | service | planned |
| BR8 | Finalize copies the active buffer percentage of each RM into `rm_forecasts.buffer_percentage_snapshot` (null when none). A finalized period reads the snapshot, not the live buffer. Unfinalize clears the snapshot. | finalize/unfinalize mutation; read | planned |
| BR9 | The RM of a valid anchor group (planning group `TESTER`) ignore the buffer. Their need comes from the member cascade (anchor group BR7–BR9); a buffer there would count twice. The UI shows "Tidak berlaku (grup anchor)". | read service; UI | planned |
| BR10 | The response shows the applied buffer: per RM row the buffer state, per month the buffer quantity. `final_forecast` in the read response is the effective (buffered) value. | shared response schema | planned |

## Acceptance criteria

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Given `RM_ENGINE`, base 1,000, stored final 1,200, an active buffer 10%. Then the month shows final 1,300, buffer quantity 100, and Total Need uses 1,300. | service test |
| AC2 | Given `FG_BOM`, BOM need 500, an active buffer 10%. Then the effective need is 550. Given an override of 400. Then the effective need is 400 and the buffer quantity is 0. | service test |
| AC3 | Given the buffer is switched inactive. Then the next read equals the read without a buffer, and the row shows the buffer as inactive. | route test |
| AC4 | Given a finalized period with snapshot 10% and a live buffer changed to 20%. Then the finalized months use 10% and the open months use 20%. After unfinalize, all months use 20%. | service test |
| AC5 | Given an RM in a valid anchor group with an active buffer. Then its need equals the need without a buffer. | service test |
| AC6 | Given a second create for the same RM. Then 409. Given percentage 0 or 1,000. Then 422. Given an unknown RM. Then 404. | route test |
| AC7 | Given only `forecast:read`, then the list returns 200 and POST, PUT, DELETE return 403. Given `forecast:rm:buffer`, then they succeed and write the activity log. | route test |
| AC8 | Given an active buffer, the Forecast RM row shows "Buffer +10%" and the month detail shows "Forecast 1.200 + Buffer 10% (100) = 1.300". | UI test |
| AC9 | Given the quick edit on a Forecast RM row. When the user saves 15%. Then the list and the settings section show 15% after the query refresh. | UI test |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Client-computed values | Body carries `buffer_quantity`, `final_forecast`, or `rm_id` on update | 422 (strict schema); the server computes quantities | S10 | route test | planned |
| AB2 | Double create | Same create sent twice in parallel | One 201; the other 409 (P2002) | D13 | parallel service test | planned |
| AB3 | Rewrite a finalized period | Change the buffer to raise a finalized month | Finalized months keep the snapshot | BR8 | service test | planned |
| AB4 | Cross-scope read | Not applicable: buffers belong to no warehouse, outlet, or client scope | — | S09 | N/A | planned |
| AB5 | Extreme numbers | 999.99% on a very large BOM need | Result stays inside the BOM magnitude guard; overflow returns 400 | BR2 | service test | planned |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | Hard delete of a buffer | Configuration only; no posted record refers to it. Finalized periods keep their snapshot. The activity log keeps the trace |
| D10, FD04 | Buffer list paged, take ≤ 100, sort by RM name then id. Mode: paged (ASSUMPTION, user confirms at design approval) | Same as the anchor group list |
| H06 | Additive fields on the RM read responses. `final_forecast` in the read response becomes the buffered value for an RM with an active buffer; without a buffer nothing changes | User answer: the buffer adds to Final Forecast (2026-11-03) |
| S05 | No row scope; permission only | Planning configuration is global |
| J02 | n/a: no job. Reads run in the request | One extra batched query per read (no N+1) |
| D13 | Unique `rm_id`; CHECK on percentage bounds | The database holds the row-level invariants |

## Decisions and open questions

- Decided 2026-11-03 (user): the buffer belongs to the RM forecast, per RM; percentage, not quantity; adds to Final Forecast; permanent until switched off; both modes; applied live at read; summed into the ratio.
- Decided 2026-11-03 (user): the setting lives in Forecast Settings and also on the Forecast RM page for a fast, flexible edit; each RM shows the buffer detail when it is active.
- OPEN: the user's answer to the effect question ends with "lalu user …" and is cut off. — owner: user
- ASSUMPTION: an inactive buffer and a non-actionable RM month: the buffer still applies to a non-actionable month in `RM_ENGINE`, as the manual ratio does today. — owner: user
- ASSUMPTION: BR9, an anchor group RM ignores the buffer. — owner: user
- ASSUMPTION: BR6, safety stock does not grow with the buffer. — owner: user
