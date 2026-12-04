# Forecast — RM forecast buffer

Status: implemented ([plan](../../../plans/2026-11-03-forecast-buffer.md))
Owner modules: backend `apps/api/src/modules/application/forecast/rm/buffer/` (new), contract `packages/shared/src/forecast/rm/buffer.schema.ts` (new), frontend `apps/web/src/features/forecast/settings/` (settings section) and `apps/web/src/features/forecast/rm/` (quick access on the Forecast RM page)
Base path: `/api/app/forecast/rm/buffers`
Files: [data](data.md) · [flow](flow.md) · [api](api.md) · [ui](ui.md) · [apply to the RM forecast](apply.md)

## Purpose

A planner keeps a list of named **forecast buffers** for raw materials (RM), for example
"Normal 10%", "Lebaran 25%", "Low season 5%". Exactly one buffer, or none, is active at a time.
This file covers the CRUD and the active switch (implemented). [apply.md](apply.md) covers the
second step: the active buffer raises the monthly RM forecast while FG Forecast is inactive.

## Codebase findings

- Not found: any buffer concept for the forecast in `apps/api/src`, `apps/web/src`, or `packages/shared/src`. The only `buffer_*` fields belong to Outlet safety stock (`buffer_weeks`, `buffer_percentage`), a different module.
- Exists: the RM final forecast formula `base × (1 + (safety + add_safety + manual) ÷ 100)` (`apps/api/src/modules/application/forecast/internal/forecast.formula.utils.ts:57-79`) and the two RM read modes `RM_ENGINE` and `FG_BOM` (`forecast/rm/internal/rm-forecast.read.shared.ts:536-546`). These are the integration points of the later change. This change does not touch them.
- Exists: a global RM setting with its own permission key, `RmRecommendationSetting` + `forecast:rm:horizon-settings` (`apps/api/prisma/schema.prisma:518`, `packages/shared/src/rbac/permissions.ts:95`), and the anchor group CRUD in Forecast Settings with `forecast:rm:anchor-groups` (`permissions.ts:96`, module `forecast/rm/anchor-group/`, docs `docs/modules/forecast/anchor-group/`). The anchor group is the closest neighbor to copy: same parent route, same settings page, a migration that grants the new key.
- Exists: a normalized unique name, `ForecastGroup.name` + `name_key` unique (`schema.prisma:528-541`, `forecast/settings/settings.service.ts:562`).
- Exists: the Forecast Settings sections `global | groups | growth | history | anchor` (`apps/web/src/features/forecast/settings/use.settings.ts:60`, sidebar `components/settings-sidebar.tsx`). The Forecast RM page header holds the page-level controls (`apps/web/src/features/forecast/rm/components/index.tsx:214-312`).
- Recommendation: one table `rm_forecast_buffers` with a unique name and a partial unique index on `is_active` that allows at most one active row. Activation switches the old active row off in the same transaction. Copy the anchor group module for the route, permission, and settings section. Reason: the database holds the "one active" rule even under parallel requests, and the later forecast change reads one row.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Planning admin | Create, edit, activate, deactivate, delete a buffer | `forecast:rm:buffer` (new) | all | implemented |
| Forecast user | Read the buffer list and the active buffer | `forecast:read` or `forecast:rm:read` | all | implemented |

A system position passes every permission check. A migration grants `forecast:rm:buffer` to
every role that holds `forecast:rm:adjust` (same pattern as `forecast:rm:anchor-groups`).

## Scope

In scope:
- Buffer CRUD in a new Forecast Settings section "Buffer RM": create, edit name and percentage, activate, deactivate, delete.
- Quick access on the Forecast RM page: a chip with the active buffer ("Buffer aktif: Normal 10%" or "Tanpa buffer") that opens a dialog to pick the active buffer or choose "Tanpa buffer". Create, edit, and delete stay in Forecast Settings.

Out of scope of this file:
- The effect on forecast numbers and the finalize snapshot: see [apply.md](apply.md).
- A buffer per RM, per planning group, or per period. A buffer in quantity units. A buffer for FG.
- A buffer entry in the Forecast Settings Audit History. The activity log records each change.

## Business rules

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| BR1 | `name` is 1–100 characters, trimmed. Names are unique, case-insensitive and with spaces collapsed (`name_key`). | shared schema + DB unique `name_key` | implemented |
| BR2 | `percentage` is 0.01–999.99 with 2 decimals. | shared schema + DB CHECK | implemented |
| BR3 | At most one buffer is active. Activating a buffer deactivates the other active buffer in the same transaction. Zero active buffers is valid. | DB partial unique index; service transaction | implemented |
| BR4 | Create with `is_active = true` follows BR3. | service | implemented |
| BR5 | Delete is allowed for an active buffer. After the delete, no buffer is active. | service | implemented |
| BR6 | At most 100 buffers exist. | service | implemented |
| BR7 | The CRUD itself does not alter any forecast value; the forecast effect is [apply.md](apply.md) BA1–BA9. | scope | implemented |

The forecast effect of the active buffer is designed in [apply.md](apply.md): only while FG
Forecast is inactive, only for RM in `RM_ENGINE` mode, live at read time, with a snapshot for
finalized months. Anchor group RM ignore it; safety stock does not grow with it.

## Acceptance criteria

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Given no buffer. When "Normal" 10% is created active. Then the list shows it active and `GET /active` returns it. | route test |
| AC2 | Given "Normal" active. When "Lebaran" is activated. Then "Lebaran" is active, "Normal" is inactive, and both changes are in one transaction. | service test |
| AC3 | Given "Normal" active. When it is deactivated. Then no buffer is active and `GET /active` returns `null`. | route test |
| AC4 | Given "Normal" exists. When " normal " is created. Then 409. Given percentage 0, 1,000, or 10.123. Then 422. | route test |
| AC5 | Given two parallel activations of two different buffers. Then exactly one buffer is active afterwards. | parallel service test |
| AC6 | Given only `forecast:read` or only `forecast:rm:read`. Then the list and `GET /active` return 200 and POST, PATCH, DELETE return 403. Given `forecast:rm:buffer`. Then they succeed and write the activity log. | route test |
| AC7 | Given the active buffer "Normal" 10%. Then the Forecast RM page chip shows "Buffer aktif: Normal 10%". After activation of "Lebaran" from the chip dialog, the chip and the settings list show "Lebaran" after the query refresh. | UI test |
| AC8 | Given any buffer change. Then the Forecast RM list returns the same numbers as before. | route test |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Client-set fields | Body carries `id`, `name_key`, `created_by`, or unknown fields | 422 (strict schema) | S10 | route test | implemented |
| AB2 | Double create | Same create sent twice in parallel | One 201; the other 409 (P2002 on `name_key`) | D13 | parallel service test | implemented |
| AB3 | Two active | Parallel activation of two buffers | One active row; the loser always gets 409 (P2002 on the partial index), with no retry | BR3, D13 | parallel service test | implemented |
| AB4 | Cross-scope read | Not applicable: buffers belong to no warehouse, outlet, or client scope | — | S09 | N/A | implemented |
| AB5 | Mass rows | Create past the cap | 409 at 100 buffers | BR6 | service test | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | Hard delete | Configuration only; no record refers to a buffer yet. The activity log keeps the trace |
| D10, FD04 | List paged, take 1–500, default 25 (user 2026-12-04, ADR 0026, planned), sort by active first, then name. Mode: paged | Same as the anchor group list |
| H06 | Additive only: new endpoints, no change to existing responses (the read changes are in [apply.md](apply.md) → SOP decisions) | BR7 |
| S05 | No row scope; permission only | Planning configuration is global |
| J02 | n/a: no job | Single-row writes |
| D13 | Unique `name_key`; partial unique index `WHERE is_active`; CHECK on percentage | The database holds BR1–BR3 under parallel requests |

## Decisions and open questions

- Decided 2026-11-03 (user): the buffer belongs to the RM forecast; percentage, not quantity; many named buffers, one active, applied to all RM later ("1 Buffer RM untuk semua nantinya").
- Decided 2026-11-03 (user): build the CRUD first; do not touch the forecast calculation ("Intinya kita buat CRUD dulu jangan masuk ke FORECAST implementation dulu").
- Decided 2026-11-03 (user): the setting lives in Forecast Settings and also on the Forecast RM page for a faster edit.
- Decided 2026-11-03 (user), for the forecast effect: anchor group RM ignore the buffer; safety stock does not grow with it. The user later limited the effect to FG Forecast inactive ([apply.md](apply.md) BA1), which replaces the earlier "both modes" note.
- ASSUMPTION: the Forecast RM chip shows on Master RM and on every group tab. — owner: user
