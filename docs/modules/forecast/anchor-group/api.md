# Forecast — Anchor groups — API

After the contract lock, the source of truth is `@erp/shared`
(`packages/shared/src/forecast/rm/anchor-group.schema.ts`) and
`apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.route.ts`. Error
envelope: `apps/api/docs/ERROR_HANDLING.md`.

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/app/forecast/rm/anchor-groups` | List groups with members; `page`, `take` ≤ 100, `search` (D10) | `forecast:read` or `forecast:rm:read` | 200 | 401, 403 | planned |
| GET | `/api/app/forecast/rm/anchor-groups/:id` | One group | `forecast:read` or `forecast:rm:read` | 200 | 401, 403, 404 | planned |
| GET | `/api/app/forecast/rm/anchor-groups/:id/preview` | Saved-group demand for `month`, `year` ([flow](flow.md#preview)) | `forecast:read` or `forecast:rm:read` | 200 | 400, 401, 403, 404 | planned |
| POST | `/api/app/forecast/rm/anchor-groups` | Create a group with members | `forecast:rm:anchor-groups` | 201 | 401, 403, 404, 409, 422 | planned |
| PUT | `/api/app/forecast/rm/anchor-groups/:id` | Replace the group and its members | `forecast:rm:anchor-groups` | 200 | 401, 403, 404, 409, 422 | planned |
| DELETE | `/api/app/forecast/rm/anchor-groups/:id` | Delete the group | `forecast:rm:anchor-groups` | 200 | 401, 403, 404 | planned |

Changed endpoints (additive, H06):

| Method | Path | Change | Status |
|---|---|---|---|
| GET | `/api/app/forecast/rm`, `/planning/report`, `/report/*`, `/export` | `group=TESTER` accepted in `FG_BOM` mode. Planning rows get an optional `anchor` object: role (`ANCHOR`/`MEMBER`), group id and name, sheets, packs, paired FG stock, coverage months, `anchor_overridden` | planned |
| GET | `/api/app/forecast/rm/settings` | Returns the `TESTER` row | planned |
| PUT | `/api/app/forecast/recipe/:fg_slug` | 409 on a BR6 violation | planned |
| DELETE | `/api/app/forecast/recipe/:fg_slug` | 409 when the FG is an anchor member | planned |
| POST | recipe import execute (`forecast/recipe/import`) | The apply step reports a BR6 violation per FG group as a failed group | planned |
| PUT | RM update (`inventory/rm`) | 409 when `paired_fg_id` changes for a member FG (BR14) | planned |

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 400 | `BAD_REQUEST` | Preview without a valid `month` and `year` | planned |
| 404 | `NOT_FOUND` | Group id, anchor RM, or member FG does not exist or is deleted | planned |
| 409 | `CONFLICT` | Anchor RM already in a group; FG already a member; group name taken; member FG without a paired RM; BR6, BR7, or BR14 violation | planned |
| 422 | `VALIDATION_ERROR` | A bound in data.md broken; usage fields missing for `OUTLET_USAGE` or present for `ISSUANCE`; unknown fields; duplicate FG; 0 or more than 200 members | planned |

## Permission

New key `forecast:rm:anchor-groups` in `packages/shared/src/rbac/permissions.ts`
("Kelola grup anchor RM: kertas tester, konversi, yield"). The RBAC seed grants it with the other
`forecast:rm:*` keys. Read endpoints use `requireAnyPerm("forecast:read", "forecast:rm:read")`.

## Contract changes

- `RmPlanningGroupSchema` gains `TESTER` (additive).
- New schemas: request, response, query, and param for anchor groups; the preview response.
- Planning row response: new optional `anchor` object.
