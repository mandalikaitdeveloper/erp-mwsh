# Forecast — Discontinue FG in Recipes — API

Base path: `/api/app/forecast/recipe`. Contract: `packages/shared/src/forecast/recipe/recipe.schema.ts`.
Full tier (L143); this folder covers only this change: no new endpoint, no new permission key. Every change is additive (H06). Status: implemented.

## Changed endpoints

| Method | Path | Change | Permission | Rule |
|---|---|---|---|---|
| GET | `/` | Rows include live FG of every status except `NEW_LAUNCHING`. New optional query `fg_status`. Each row has `fg_status` | `forecast:recipe:read` | BR1, BR5, BR6 |
| GET | `/:fg_slug` | 200 for a live `DISCONTINUE` FG; 404 stays for `NEW_LAUNCHING` and deleted FG. The row has `fg_status` | `forecast:recipe:read` | BR2, BR5 |
| GET | `/export/csv`, `/export/print` | Same row rule; optional query `fg_status` (shared filter fields). No screen consumer (ui.md note); the change reaches them through `recipeWhereSql` | `forecast:recipe:read` | BR1, BR6 |
| POST | `/report/csv`, `/report/print` | Same row rule; optional `query.fg_status` | `forecast:recipe:read` | BR1, BR6 |
| PUT, DELETE | `/:fg_slug` | No change (already no status filter) | `forecast:recipe:write` | BR3 |

## Contract delta

- `fg_status`: one value of `FG_STATUS` except `NEW_LAUNCHING`, so `PENDING`, `ACTIVE`, `FAVOURITE`, or
  `DISCONTINUE`. Optional. Another value is 422 `VALIDATION_ERROR` (AB1). One shared field joins the recipe
  product filter fields, so the list query, the export query, and the report query take the same values.
- `ResponseFGRecipeSchema` gets `fg_status` (the `FGStatusEnumSchema` value of the FG), optional in the
  schema so the contract lock stays additive (L212). The server always sends it on list rows and the detail
  (BR5). Existing clients ignore the new field.
- `GET /lookup/materials` validates with `QueryFGRecipeSchema`, so it accepts `fg_status` and ignores it (no
  effect, no SQL use; accepted low risk, be security F2).
- No change to the CSV columns, the import format, or the BOM calculation shape.

## Not changed

- `BOM_ELIGIBLE_FG_STATUSES` (`ACTIVE`, `FAVOURITE`): the BOM projection, RM planning, and Materials (BR4).
- Forecast Discontinue endpoints (`/api/app/forecast/discontinue`): they list the new rows through their
  own BR1 (BR7).
