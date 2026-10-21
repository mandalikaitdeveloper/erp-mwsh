# Forecast — Anchor groups — API

After the contract lock, the source of truth is `@erp/shared`
(`packages/shared/src/forecast/rm/anchor-group.schema.ts`) and
`apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.route.ts`. Error
envelope: `apps/api/docs/ERROR_HANDLING.md`.

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/app/forecast/rm/anchor-groups` | List groups with members, paged (D10) | `forecast:rm:read` or `forecast:read` | 200 | 401, 403 | planned |
| GET | `/api/app/forecast/rm/anchor-groups/:id` | One group | `forecast:rm:read` or `forecast:read` | 200 | 401, 403, 404 | planned |
| POST | `/api/app/forecast/rm/anchor-groups` | Create a group with members | `forecast:rm:anchor-groups` | 201 | 401, 403, 404, 409, 422 | planned |
| PUT | `/api/app/forecast/rm/anchor-groups/:id` | Replace the group and its members | `forecast:rm:anchor-groups` | 200 | 401, 403, 404, 409, 422 | planned |
| DELETE | `/api/app/forecast/rm/anchor-groups/:id` | Delete the group | `forecast:rm:anchor-groups` | 200 | 401, 403, 404 | planned |
| GET | `/api/app/forecast/rm/anchor-groups/preview` | Demand preview for one month: per member pcs, sheets, anchor stock unit | `forecast:rm:read` | 200 | 401, 403, 404 | planned |

Changed endpoints (additive, H06):

| Method | Path | Change | Status |
|---|---|---|---|
| GET | `/api/app/forecast/rm` | `group=TESTER` accepted. Planning rows get optional `anchor` info: role (`ANCHOR`/`MEMBER`), group id, sheets, packs, paired FG stock, coverage months | planned |
| GET | `/api/app/forecast/rm/settings` | Returns the `TESTER` row | planned |
| PUT | `/api/app/forecast/rm/planning/override` | Anchor and member RM follow BR9–BR11; a zero anchor demand returns 409 | planned |
| DELETE | `/api/app/forecast/rm/planning/override/:rm_slug` | Anchor reset also clears member overrides (BR11) | planned |
| PUT | `/api/app/forecast/recipe/:fg_slug` | 409 when the FG is an anchor member and the items hold the anchor RM (BR6) | planned |

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 404 | `NOT_FOUND` | Group id, anchor RM, or member FG does not exist or is deleted | planned |
| 409 | `CONFLICT` | Anchor RM already in a group; FG already a member; member recipe holds the anchor RM; member FG has no paired RM; anchor override on a month with zero demand; FINALIZED period | planned |
| 422 | `VALIDATION_ERROR` | Yield or conversion ≤ 0; usage fields missing for `OUTLET_USAGE` or present for `ISSUANCE`; unknown fields; duplicate FG in the body | planned |

## Permission

New key `forecast:rm:anchor-groups` in `packages/shared/src/rbac/permissions.ts`
("Kelola grup anchor RM: kertas tester, konversi, yield"). The RBAC seed grants it with the other
`forecast:rm:*` keys.

## Contract changes

- `RmPlanningGroupSchema` gains `TESTER` (additive).
- New schemas: request, response, query, and param for anchor groups; the preview response.
- Planning row response: new optional `anchor` object.
