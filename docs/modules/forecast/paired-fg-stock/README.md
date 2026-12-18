> History: the pair (FG with a paired RM) is removed in S12. This folder describes the old behavior (status `removed`). Items replace it: [`docs/modules/item/release/`](../../item/release/README.md).

# Forecast — Paired FG stock in RM planning

> 2026-12-14: the QC handover (Penyerahan RM) was removed from the code ([plan](../../../../docs/plans/2026-12-14-remove-qc-handover.md)). Text below about the handover is history.

Status: implemented ([plan](../../../plans/2026-11-12-rm-paired-fg-stock.md))
Owner modules: backend `apps/api/src/modules/application/forecast/rm/internal/` (planning source and read), `apps/api/src/modules/application/inventory/fg/` (the setting); contract `packages/shared/src/forecast/rm/`, `packages/shared/src/inventory/fg/fg.schema.ts`; frontend `apps/web/src/features/forecast/rm/`, `apps/web/src/features/inventory/fg/components/form/`
Files: [flow](flow.md) · [api](api.md) · [ui](ui.md) · the setting: [FG README](../../inventory/fg/README.md#business-rules) (F1–F3)

## Purpose

A paired RM that is bought arrives as FG stock: the QC handover posts RM −qty and FG +qty of the paired FG. So the RM stock stays 0, and the RM Recommendation asks to buy what is already in FG stock.
Example: RM `KEM-GIF` (Gift Card) has RM stock 0 and FG stock 890 (database restore of 2026-11-12). The five gift set FG `GS15-*` use it in their recipes.

An FG editor turns on one setting on the FG, in Create FG, FG Builder, or Edit FG. Then the RM Recommendation counts the paired FG stock as stock of that RM, one time, and shows it.

## Codebase findings

- Exists: the QC handover of a paired RM posts RM −qty and FG +qty one to one ([FG README](../../inventory/fg/README.md#codebase-findings), `docs/modules/qc/handover-to-fg/`). A PO of paired RM may go to an FG warehouse.
- Exists: anchor group members already count the paired FG stock. Member stock = opening FG stock × recipe line multiplier ([anchor group BR8](../anchor-group/README.md)), in `applyAnchorGroups` (`apps/api/src/modules/application/forecast/rm/internal/rm-planning.source.shared.ts:200-300`). The member FG uses the gross forecast, so the FG stock counts once (BR7, `rm-planning.source.shared.ts:107-112`).
- Exists: `loadBomProjection` takes a `grossFgIds` set; a gross FG gets the gross forecast for every recipe line of that FG (`apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts:56-63`). It has no per-line choice.
- Exists: a regular RM row uses `current_stock` = operational RM stock (`loadOperationalRmStock`, `forecast/internal/forecast.stock.shared.ts:42`) in `applyRmPlanning` (`rm-planning.read.shared.ts:148`). "Di QC" comes from `loadQcRmStock` (`forecast.stock.shared.ts:68`).
- Exists: the opening FG stock reader `loadOpeningFgStock` sums the latest GOOD snapshot per location, warehouses and outlets (`forecast.stock.shared.ts:12`).
- Exists: no screen shows a "Stok FG pasangan" column; the Kertas Tester tab dropped it on 2026-11-12 (user decision). The Net Stock cell has a stock sub-line (`recommendation-columns.tsx:176`). The Work Order dialog shows the stock (`work-order-dialog.tsx:118`).
- Exists: the Recommendation list order reads `loadRmPlanningSource` month 1 need (`rm-planning.scope.shared.ts:300`).
- Exists: `RequestFGSchema` and `ResponseFGSchema` (`packages/shared/src/inventory/fg/fg.schema.ts:17,45`); `PATCH /api/app/inventory/fg/:slug` with `inventory:fg:write` (`apps/api/src/modules/application/inventory/fg/fg.route.ts:141`).
- Data (development database `flamboyan`, restored from the dump of 2026-11-12, read-only queries by the author): 77 live paired RM (`SELECT count(*) FROM raw_materials WHERE paired_fg_id IS NOT NULL AND deleted_at IS NULL`). 77 recipe items join a paired RM to its own FG (`... fg_recipe_items i JOIN raw_materials r ON r.id = i.rm_id WHERE r.paired_fg_id = i.fg_id`), each with quantity 1. 5 items use a paired RM in another FG (`... WHERE r.paired_fg_id <> i.fg_id`), all `KEM-GIF` in `GS15-B`, `GS15-B5`, `GS15-P`, `GS15-W`, `GS15-W5`. Context, not evidence: the dump is not committed.
- Not affected: the Master RM engine adjust (`rm-forecast.mutation.shared.ts:208,348`), the Prodev Recommendation (`prodev/recommendation/`), and the PO candidates.
- Recommendation: a boolean setting on `finish_goods`, set in Create FG, FG Builder, and Edit FG through `RequestFGSchema`. When it is on, the planning source treats the paired line like an anchor member line (gross forecast, FG stock added to the RM stock), and every other line of that FG stays net. Reason: it reuses the BR7/BR8 rule that already counts FG stock once, and the per-line split keeps the other RM of that FG (for example `KEM-GIF` in `GS15-B`) unchanged.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| FG editor | Set the setting in Create FG, FG Builder, or Edit FG | `inventory:fg:write` (exists) | FG master data | implemented |
| Forecast user | See the counted stock in the RM Recommendation, Planning, and Work Order dialog | `forecast:rm:read` (exists) | all | implemented |

No new permission key.

## Scope

In scope:
- The setting on the FG, in Create FG, FG Builder, and Edit FG. It can be on before the FG has a paired RM; it takes effect under PS1 only.
- The RM Recommendation of the four groups, the RM detail, and the Work Order dialog: stock, Net Stock, Stok + Open PO, total need, and recommendation quantity.
- Master RM (`GET /forecast/rm` without `group`, not Others): it reads the same row. It has no stock column; its "Need Purchase" cell ("Final Forecast Bulan 1 − Stok Saat Ini", `apps/web/src/features/forecast/rm/components/columns.tsx:283-290`) uses the sum. Anchor member rows already behave this way today.
- The CSV and print of the Recommendation and of Planning (`planning/report`): the stock column is the sum.

Out of scope:
- FG import, FG export, and the FG list column. FG import does not change the setting.
- The Master RM engine adjust (`manual-update`): the stored `need_produce` stays on the RM stock only (`rm-forecast.mutation.shared.ts:208,348`), the same as for anchor members. The Prodev Recommendation, the PO candidates.
- An automatic setting for every pair.

## Business rules

| ID | Rule | Status |
|---|---|---|
| PS1 | The setting applies to a paired RM when its paired FG is live, has the setting on, and is `ACTIVE` or `FAVOURITE`. The RM is not an anchor group item. | implemented |
| PS2 | An anchor group item ignores the setting. BR7 and BR8 already count the member FG stock; an anchor RM keeps its RM stock (BR9). | implemented |
| PS3 | Planning stock = operational RM stock + opening FG stock of the paired FG × the paired line multiplier. The multiplier is the sum of the paired FG recipe lines for that RM (quantity, times the size when `use_size_calc`). No line gives 0. | implemented |
| PS4 | In `FG_BOM` mode, the paired line uses the gross forecast of the paired FG (no FG stock allocation). Every other recipe line of that FG keeps the net forecast. So each FG stock unit counts once. | implemented |
| PS4a | PS4 does not reuse `grossFgIds`: that set makes every line of the FG gross and drops Safety Stock Toko and Gudang (`recipe-bom.shared.ts:127-141`). The projection of a PS1 FG carries a second forecast: the clamped gross forecast, built with the same safety addition as the net forecast. Both forecasts share the one safety line. Only the paired line reads the gross forecast. | implemented |
| PS5 | In `RM_ENGINE` mode, PS3 applies to the stock. The RM need stays the stored RM forecast. | implemented |
| PS6 | "Di QC" stays `loadQcRmStock`. A lot counts in QC before the handover and in FG stock after it, never both. | implemented |
| PS7 | Net Stock, Stok + Open PO, total need, and the recommendation quantity use the PS3 stock. The response keeps the RM part and the FG part apart for display (api.md). | implemented |
| PS8 | The setting changes reads only. It writes no forecast, override, Work Order, or PO. A finalized period shows the new stock on its next read, the same as a stock change. | implemented |

## Acceptance criteria

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Given `KEM-GIF` with RM stock 0, FG stock 890, and the setting off. Then its Recommendation stock is 0. When the setting is on. Then the stock shows 890 with "RM 0 + FG 890", and the recommendation quantity falls by up to 890. | service test + UI test |
| AC2 | Given the setting on for `KEM-GIF`. Then the `KEM-GIF` need from `GS15-B` still uses the net `GS15-B` forecast (its FG stock lowers it). | service test |
| AC3 | Given a paired FG with its own forecast 100, FG stock 30, RM stock 10, and the setting on. Then the paired line need is 100 (gross) and the stock is 40, not need 70 with stock 40. | service test |
| AC3a | Given a PS1 FG whose recipe holds its paired RM and another RM X, Safety Stock Toko and Gudang above 0, and a safety line above 0. Then the paired line need uses the gross forecast, the RM X need uses the net forecast, and both RM get the same safety line and Safety Stock Toko and Gudang as with the setting off. | service test |
| AC4 | Given a KT member RM with its FG setting on. Then its row is the same as with the setting off. | service test |
| AC5 | Given `fg_forecast_active = false` and the setting on. Then the need is the stored RM forecast and the stock is RM + FG. | service test |
| AC6 | Given the setting on and the paired FG `DISCONTINUE`, `NEW_LAUNCHING`, or in Trash. Then the RM row uses the RM stock only. | service test |
| AC6b | Given an FG with the setting on and no paired RM. Then no RM row changes. When the FG is paired in Edit FG. Then the paired RM row counts the FG stock. | service test |
| AC7 | Given a row with the setting on. Then the Recommendation Net Stock sub-line, the Planning "Stok" column, and the Work Order dialog show the sum with "(RM x + FG y)"; the CSV and print show the sum only. | service test + UI test |
| AC7a | Given the setting on for `KEM-GIF`. When Master RM opens. Then its "Need Purchase" cell uses the sum (890 lower than with the setting off) while the period is not read only; a read-only period shows the stored `need_produce`, as today. The stored `need_produce` after a Master RM adjust stays on the RM stock only. | service test + UI test |
| AC8 | Given a page of 100 RM rows. Then the paired FG stock is read in one batch query for the page, not per row. | service test (query count) |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test |
|---|---|---|---|---|---|
| AB1 | Lower a purchase on purpose | Turn the setting on for a pair where the FG is not the same physical item (for example a gift set box), so the recommendation falls | Accepted risk: the editor needs `inventory:fg:write`; the activity log names the FG, the old and the new value | S02 | route test (log) |
| AB2 | Count the stock twice | The paired FG stock reduces the FG net forecast and is also added to the RM stock | Not possible: PS4 makes the paired line gross | PS4 | service test (AC3) |
| AB3 | Turn the setting on for an FG without a paired RM, then expect a lower recommendation | — | No effect until the FG has a live paired RM (PS1) | PS1, F2 | service test (AC6b) |
| AB4 | Cross-scope read | Not applicable: FG master data and RM planning have no row scope | — | S09 | N/A |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| H06 | Additive only: an optional field on the FG request and response, an optional object on the RM row response | Existing clients keep working |
| S01, S05 | Reuse `inventory:fg:write`; no row scope | User answer 2026-11-12; FG master data is global |
| D11 | No delete: a boolean column with default false | The FG keeps its delete strategy |
| J02 | No queue; the reads stay in the request | One more batch read per page |

## Decisions and open questions

- Decided 2026-11-12 (user): count the stock, not display only.
- Decided 2026-11-12 (user): default off for every FG; the user turns on `KEM-GIF` by hand.
- Decided 2026-11-12 (user): `inventory:fg:write` edits the setting.
- Decided 2026-11-12 (user): the setting is in Create FG, FG Builder, and Edit FG; it can be stored before a pair exists and takes effect once the FG has a live paired RM.
- Decided 2026-11-12 (user): one stock number with the sub-text "RM x + FG y", not two columns.
- ASSUMPTION A1: the FG stock is the opening FG stock of every location, warehouses and outlets, the same reader as BR8. — owner: user
- ASSUMPTION A2: anchor group items ignore the setting (PS2), and the setting applies in both modes (PS5). — owner: user
- Approved 2026-11-12 (user): the whole design, with A1 and A2, after DESIGN review r1–r6 (`docs/reviews/2026-11-12-rm-paired-fg-stock-design-r*.md`) and the mockup.
