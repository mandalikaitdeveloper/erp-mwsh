# Master unit

Status: implemented
Owner modules: backend `apps/api/src/modules/application/master/unit/`, contract `packages/shared/src/master/unit/`, frontend `apps/web/src/features/master/unit/`
Base path: `/api/app/master/unit`
Plans: [2026-11-13-master-unit-global-read](../../../plans/2026-11-13-master-unit-global-read.md)
Legacy docs: `apps/api/docs/application/master/unit/` (model and first CRUD)

## Purpose

A unit is the unit of measure of an FG or an RM, for example `PCS`. The unit list is reference
data: the FG forms, the FG builder, the RM form, and the RM list filter read it. This folder
records the access decision for that list (issue #256).

## Codebase findings

- `apps/api/src/modules/application/app.routes.ts:19` applies `authenticate` and `requireActive`
  to every application route.
- `apps/web/src/features/master/unit/use.unit-picker.ts` (`useUnitSelector`) calls the list.
  Callers: `inventory/rm/components/rm-filters.tsx`, `inventory/rm/components/form/rm-form-fields.tsx`,
  `inventory/fg/components/form/fg-form-fields.tsx`, `inventory/fg/builder/components/step-product.tsx`,
  `inventory/fg/builder/components/recipe-item-row.tsx`. None of them checks `master:unit:read`.
- Before this change, an account without `master:unit:read` got 403 on the list. The RM list
  filter and the FG forms then showed no unit choices (browser run 2026-11-13, issue #256).

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Any active account | Read the unit list | none (S01 global lookup read) | all units | implemented |
| Unit reader | Open the unit screen and read one unit | `master:unit:read` | all units | implemented |
| Unit editor | Create, update, delete units | `master:unit:create`, `master:unit:update`, `master:unit:delete` | all units | implemented |

A system position passes every permission check. Do not use it to show a 403 or a hidden
control.

## Scope

In scope:
- Access to `GET /api/app/master/unit` (the list).

Out of scope:
- The unit model and the CRUD rules (legacy docs).
- The size and category lists. They have the same exception in `BSEC001`, but this folder
  does not document them.

## Business rules

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| BR1 | Any active account reads the unit list. The list returns `id`, `slug`, and `name` only. | route (no `requirePerm`), `ResponseUnitSchema` | implemented |
| BR2 | Reading one unit and every write keep their permission key. | route `requirePerm` | implemented |
| BR3 | The list search text has at most 100 characters. | `QueryUnitSchema` | implemented |
| BR4 | A unit that an item, a finish good, a raw material, or a unit conversion (base or level) uses cannot be deleted: 409 `UNIT_IN_USE`, also when a parallel write wins (FK error P2003 or P2039). | `unit.service.ts` (`remove`, `bulkRemove`) | implemented ([unit conversion BR13](../unit-conversion/README.md)) |

## Acceptance criteria

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Given an active account without `master:unit:read`, when it opens the RM list or the FG form, then the unit choices load. | `lets an active account without a permission read the unit list (S01 global lookup read)`; UIT U-01, U-02 |
| AC2 | Given no token, when a client calls any unit endpoint, then the API answers 401. | `requires a token on every unit endpoint` |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | No token | Call any of the six unit endpoints without a token | 401; no unit changes | S01, S20 | `requires a token on every unit endpoint` | implemented |
| AB2 | Read without a permission | An active account without a unit key reads the list | 200 by decision; reference names only | S01 (global lookup read) | `lets an active account without a permission read the unit list (S01 global lookup read)` | implemented |
| AB3 | Detail or write without a permission | An active account without a unit key reads one unit, or creates, updates, or deletes one | 403; no unit changes | S01 | `keeps the unit permissions on detail, create, update, and delete`; `supports authorized bulk delete and rejects it without delete permission` | implemented |
| AB4 | Long search text | Send a `search` of more than 100 characters | 422 `VALIDATION_ERROR` | H03, S22 | `QueryUnitSchema bounds the search text at 100 characters` | implemented |

The model has no scope (warehouse, outlet, client), so no cross-scope row applies (S09).

## SOP decisions

| Rule | Decision |
|---|---|
| S01 | The list is a global lookup read: no `requirePerm`, listed in `GLOBAL_LOOKUP_READ_ROUTES` (`scripts/check-security-quality.ts`). Owner decision 2026-11-13. |
| T02 | The list tests 401 and 200 for a token without a permission; it has no 403 test. |

See [api.md](api.md) and [ui.md](ui.md).
