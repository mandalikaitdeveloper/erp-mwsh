# Forecast — Anchor groups — API

After the contract lock, the source of truth is `@erp/shared`
(`packages/shared/src/forecast/rm/anchor-group.schema.ts`) and
`apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.route.ts`. Error
envelope: `apps/api/docs/ERROR_HANDLING.md`.

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/app/forecast/rm/anchor-groups` | List groups with items and validity (`is_valid`, reasons); `page`, `take` 1–500 default 25 (ADR 0026, planned), `search` (D10) | `forecast:read` or `forecast:rm:read` | 200 | 400, 401, 403 | implemented |
| GET | `/api/app/forecast/rm/anchor-groups/:id` | One group | `forecast:read` or `forecast:rm:read` | 200 | 400, 401, 403, 404 | implemented |
| GET | `/api/app/forecast/rm/anchor-groups/:id/preview` | Saved-group demand for `month`, `year` ([flow](flow.md#preview)) | `forecast:read` or `forecast:rm:read` | 200 | 400, 401, 403, 404, 409 | implemented |
| POST | `/api/app/forecast/rm/anchor-groups` | Create a group with its anchor and members | `forecast:rm:anchor-groups` | 201 | 401, 403, 404, 409, 422 | implemented |
| PUT | `/api/app/forecast/rm/anchor-groups/:id` | Replace the group and its items | `forecast:rm:anchor-groups` | 200 | 400, 401, 403, 404, 409, 422 | implemented |
| DELETE | `/api/app/forecast/rm/anchor-groups/:id` | Delete the group | `forecast:rm:anchor-groups` | 200 | 400, 401, 403, 404 | implemented |
| GET | `/api/app/forecast/rm/anchor-groups/lookup/materials` | RM options for the group form: regular, not deleted; `page`, `take`, `search` (query and response shapes of the recipe material lookup) | `forecast:rm:anchor-groups` | 200 | 400, 401, 403 | implemented |

Changed endpoints (additive, H06):

| Method | Path | Change | Status |
|---|---|---|---|
| GET | `/api/app/forecast/rm`, `/planning/report`, `/export`; POST `/report/print`, `/report/csv` | `group=TESTER` accepted in both modes. Group RM use the FG forecast path (README BR7). Planning rows get an optional `anchor` object: role, group id and name, sheets, packs, paired FG stock, coverage months, `anchor_overridden` | implemented |
| GET | `/api/app/forecast/rm/:rm_slug` | A group RM uses the group projection in both modes and needs no RM run (flow → Detail read) | implemented |
| GET | `/api/app/forecast/rm/settings` | Returns the `TESTER` row | implemented |

No change to the override routes, the recipe routes, the RM routes, or the RM engine run.

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 400 | `VALIDATION_ERROR` | Invalid query or param on any route (`validate(..., 400)`), for example a preview without a valid `month` and `year`, or a non-numeric `id` | implemented |
| 400 | `BAD_REQUEST` | A computed value above the BOM magnitude guard (BR12); the message names the group | implemented |
| 404 | `NOT_FOUND` | Group id, or an item RM or member FG that does not exist or is deleted (checked first) | implemented |
| 409 | `CONFLICT` | RM already in a group (`details[].path` names the anchor field or the member row); group name taken; 200 groups exist; an existing RM that breaks BR5 or BR5b or is Others; preview on an invalid group | implemented |
| 422 | `VALIDATION_ERROR` | A bound in data.md broken; yield missing on a member or set on the anchor; unknown fields; duplicate RM; not one anchor; 0 or more than 200 members | implemented |

## Permission

New key `forecast:rm:anchor-groups` in `packages/shared/src/rbac/permissions.ts`
("Kelola grup anchor RM: kertas tester, konversi, yield"). Migration
`20261021090000_rm_anchor_group_permission` grants it to every role that already holds
`forecast:rm:horizon-settings`. System roles pass every check through the `is_system` bypass;
the RBAC seed adds no per-key grant. Other roles get the key in the RBAC screens. Read endpoints
use `requireAnyPerm("forecast:read", "forecast:rm:read")`.

## Contract changes

- `RmPlanningGroupSchema` gains `TESTER` (additive).
- New schemas: request, response, query, and param for anchor groups; the preview response.
- Addendum A1 (additive): group request and response gain `safety_percentage` (0–200, default 25).
- Addendum A2: the group request replaces `stock_per_anchor_unit` with `reference_packs` and `reference_stock_quantity`, and adds optional `minimum_order_packs`. The response keeps `stock_per_anchor_unit` (derived) and adds the three fields. The planning row `anchor` object adds `minimum_order_packs` and `minimum_order_stock_quantity` for anchor rows. The web app is updated in the same change (H06).
- Addendum A3 (additive, PR #299): the planning row `anchor` object adds optional `yield_per_anchor_unit`. A member row carries the member yield of the group (`rm_anchor_group_items.yield_per_anchor_unit`); an anchor row carries null.
- Planning row response: new optional `anchor` object.
- Addendum A4 (README BR19): the planning row `anchor` object adds optional `base_recommendation_quantity` (member rows; null on the anchor row) and optional `recommendation_sheets` (member rows: whole anchor units of Final; null on the anchor row). The member `recommendation_quantity` carries Final. `RmPlanningColumnSchema` adds `recommendation_base` for `/planning/report`, `/export`, `/report/print`, and `/report/csv`; its value is empty on a row without a Base. With `group=TESTER`, the report labels `recommendation` "Final Rekomendasi" and `recommendation_base` "Rekomendasi Base". implemented ([plan](../../../plans/2026-11-13-tester-recommendation-rounding.md))
