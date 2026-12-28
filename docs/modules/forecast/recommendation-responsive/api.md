# Existing sources for responsive RM Recommendation

Frontend presentation only. Keep all DTOs, guards, routes and server calculations. No migration, endpoint, new grant or deletion policy.
Paths in [UI](ui.md#elements) use `/api/app`. Source paths below start at `apps/web/src/features/forecast`.

| UI | Source and command | Boundary |
|---|---|---|
| E1–E5, E8–E13 | `rm/rm.service.ts` list and `rm/rm.queries.ts` return `ResponseForecastRmDTO` and pagination metadata. | Use `item_id`, SKU, name, unit, quantity, status, planning, stock, periods, supplier checks, notes, corrections and WO fields from the row. |
| E2–E3 | `rm/use.rm.ts`, `rm/recommendation-settings.service.ts`, `rm/planning.service.ts` | Keep GET /forecast/rm/planning/report for the independent material picker. Its explicit targets differ from the main selection. |
| E3 | `rm/rm.service.ts` POST /forecast/rm/run and PATCH /forecast/rm/finalize or /unfinalize | Gate run by `forecast:rm:run` and the existing engine mode. Require `forecast:rm:finalize` or `forecast:rm:unfinalize` respectively. |
| E6, E13 | `recommendation/recommendation.service.ts`, `rm/components/priority-controls.tsx` | Read `work_order_id` and `work_order_version` from current results. Use `expected_version` and `RECOMMENDATION_MAX_PRIORITY_ROWS` from the shared contract. |
| E7 | `rm/use.planning-report.ts`, `rm/planning-report.ts` and `rm/rm.service.ts` | Keep `scope`, `selected_ids`, filters, allowed columns, `sales_history_view`, print columns, partial marker, fresh sign-off and prepared-by identity. |
| E8–E10, E13 | `rm/planning.service.ts`, `rm/note/rm-note.service.ts` and `rm/rm.service.ts` | Retain override month, effective horizon, monthly source, lock state, `planning.total_need_two_months`, quantity, allocation lock, note version and WO history. Use PATCH /forecast/rm/bulk-reset only in the existing mode. |
| E10, E13 | `rm/components/recommendation-columns.tsx` and `rm/components/index.tsx` | Keep existing legacy candidate approval and correction components. Preserve category permissions and separate legacy bulk eligibility. |
| E11–E12 | `useTableReportSelection` and `reportSelectionFingerprint` outside the feature | Derive selected count from IDs and current count from the page intersection. Keep presentation metadata in memory only. |
| E14–E16 | `recommendation/recommendation.service.ts`, `recommendation/recommendation.queries.ts` and [approval API](../recommendation-approval/api.md) | Use unit identity, flow, stage, totals, signers, blockers, history and allocation rows. Read WO, SKU, name, status, quantity, allocated, remaining and unit for purchase totals. |
| E16 | `recommendation/recommendation.service.ts` and existing purchase approval dialogs | Preserve POST /forecast/recommendation/reject and /confirm-empty under that base. Keep POST /purchase/po/recommendation-approval/preview and /approve under the purchase base. |

Do not add a service import across features. Keep existing consumers, validation, invalidation, error mapping and lost-response handling.
Use server data only through existing queries. Never persist row DTOs, WO versions or signing data in browser preferences.
