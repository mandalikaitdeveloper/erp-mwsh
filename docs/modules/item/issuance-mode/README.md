# Item issuance mode: RM item issuance follows FG Forecast

Status: implemented (branch `feature/item-issuance-mode`, from `origin/staging` eda7ae8f0)
Owner modules: backend `apps/api/src/modules/application/item/issuance/`; frontend `apps/web/src/features/item/issuance/`, `apps/web/src/features/item/` (RM list and form), `apps/web/src/components/layout/`, `apps/web/src/features/rbac/role/`; backend `apps/api/src/modules/application/rbac/role/` (key prefix)
Base path: `/api/app/item/issuance/rm`
Parent: [item issuance README](../issuance/README.md) (BR3 changes). Pattern: [forecast/issuance-mode](../../forecast/issuance-mode/README.md) (#609, BR1–BR5, BR14)
Design: [ui.md](ui.md), [api.md](api.md), [flow.md](flow.md) (2026-11-30). Plans: [2026-11-30-item-issuance-mode](../../../plans/2026-11-30-item-issuance-mode.md)

## Purpose

#609 made RM Issuance follow the Forecast setting `fg_forecast_active` instead of `is_others`.
This change applies the same rules to RM item issuance in the `item` module (user, 2026-11-30:
"samakan penuh dengan #609").

## Problem and impact

- **Problem.** RM item issuance accepts only RM items with Others on (item issuance BR3). #609
  replaced that rule for RM Issuance (Inventory). RM item issuance still applies the old gate, so
  the two RM issuance screens follow different rules. RM item issuance also stays open while FG
  Forecast is active, when RM Issuance is off.
- **Who has it.** Warehouse staff and PPIC who record or import RM item issuance; admins who
  change the Others flag of an RM item.
- **Outcome.** With FG Forecast inactive, every live RM item accepts RM item issuance. With FG
  Forecast active, RM item issuance writes are off, the menu is hidden, and the RM item form
  hides Others.
- **Success signal.** With FG Forecast inactive, an RM item with Others off shows in the picker
  and accepts a save. With FG Forecast active, every RM item issuance write answers 409
  `RM_ISSUANCE_DISABLED`.
- **Non-goals.** No change to `is_others` values. No forecast reads item issuance (item issuance
  BR18; no reader slice yet). No change to FG item issuance. No change to item stock. No change
  to RM Issuance (Inventory) or its "(Lama)" menu. No organization boundary (S09).
- **Affected data.** `forecast_settings.fg_forecast_active` (read only); `item_issuances` with
  `item_type = 'RM'`; `items.is_others` (form and bulk action only).

## Codebase findings

- Affected (gate): `eligibleClause` adds `it.is_others = TRUE` for RM
  (`apps/api/src/modules/application/item/issuance/issuance.service.ts:49-50`). Users: the period
  list `:145`, the rekap `:224`, the report and CSV export (`issuance-report.shared.ts:203`, `:289`).
- Affected (gate): the entry read and the save reject an RM item with Others off
  (`issuance.service.ts:281-283`, `:327`, `:368`); the picker lists only Others RM items (`:331`).
- Affected (gate): import preview (`import/import.service.ts:173-176`, error text `:192`), the
  import template (`:312`), and the worker (`import/bulk/bulk.upsert.ts:53`, `:74`).
- Exists: lock and unlock accept every live item of the type, without an Others check
  (`issuance.service.ts:421`, `readLiveItem` `:272-279`).
- Exists: the list and the rekap show only items that have issuance rows (`INNER JOIN item_issuances`,
  `issuance.service.ts:137-145`). RM item rows of an item with Others off exist only when Others
  turned off after the save (item issuance ASSUMPTION A3); those rows show again in both modes.
- Exists: the item issuance import queue retries 3 times (`import/queue/issuance-import.queue.ts:13`);
  one queue carries FG and RM jobs. The worker has no `UnrecoverableError` path.
- Not found: a reader of `item_issuances` outside the `item` module and its tests. No forecast,
  stock, or report reads RM item issuance today (BRIEF open question answered).
- Reuse (#609 on `staging`): `GET /api/auth/me` → `account.features.rm_issuance_enabled`; web
  `useRmIssuanceEnabled()`, `disableRmIssuance`, `refreshMeFeatures` (`apps/web/src/features/auth/`);
  the sidebar flag `requiresRmIssuance` (`apps/web/src/components/layout/sidebar.config.ts:89`, `:743`).
- Reuse with a copy: `assertRmIssuanceEnabled(tx)` with `FOR SHARE` and the plain pre-check live
  in `inventory/issuance/internal/rm-issuance-mode.shared.ts`. A02 forbids a service import across
  features; A08 keeps `src/lib/` business-agnostic. The design picks the place (copy in `item`, or
  a business-agnostic part in `src/lib/`).
- Reuse with a copy: the web info page `rm-issuance-disabled.tsx`, the toast text and
  `isRmIssuanceDisabledError` (`apps/web/src/features/inventory/issuance/rm/issuance-mode.ts`).
  F-rules forbid a cross-feature `.service.ts` import only; the design picks the place.
- Affected (BR14 web): the Others checkbox of the RM item form
  (`apps/web/src/features/item/rm/components/rm-item-form-sheet.tsx:223`); the shared selection
  menu item "Ubah Others" for FG and RM lists (`apps/web/src/features/item/components/item-list-screen.tsx:232`).
- Exists (BR14 gaps, as in #609): the bulk Others API `PATCH /item/rm/others`
  (`apps/api/src/modules/application/item/rm/rm.route.ts:39-46`) and the item import column `OTHERS`
  (`item/import/import.service.ts:76-77`, `:120`) can still change `is_others`. #609 BR14 is web only;
  the legacy RM import also keeps its `OTHERS` column.
- Exists (role editor): the editor hides only keys with prefix `inventory:rm-issuance:`
  (`apps/web/src/features/rbac/role/permission-selection.ts:25`); the server keeps the stored keys of
  that prefix (`apps/api/src/modules/application/rbac/role/role.service.ts:188-192`, L357). The
  `item:rm-issuance:*` keys stay visible today.
- Lessons: L356 (gate under `FOR SHARE` in the write transaction; all-or-nothing import), L357
  (hidden keys kept on the server), L358 (queued route answers 202), L361 (restore the settings
  singleton per test file), L362 (no `mock.module`).
- Practice: a planning mode switch changes which records drive demand; records saved under the
  other mode stay stored and auditable (S02; forecast/issuance-mode README → Codebase findings).
- Recommendation: one eligibility clause without `is_others` for RM, one mode gate under
  `FOR SHARE` in each write transaction, and the web reuses the #609 flag and sidebar flag.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Warehouse staff, PPIC | Read RM item issuance (both modes, API) | `item:rm-issuance:read`, `:export` | all | implemented (S1b) |
| Warehouse staff, PPIC | Save, lock, import RM item issuance (inactive mode only) | `item:rm-issuance:write`, `:lock`, `:import` | all | implemented |
| Item admin | Change Others of an RM item | `item:rm:write` (form, bulk, import) | all | implemented (slice 1) |
| Forecast admin | Change FG Forecast active | `forecast:settings` | all | implemented |

## Scope

In scope:
- RM item issuance eligibility without `is_others` (lists, rekap, report, export, picker, entry, save, import, template, worker).
- RM item issuance writes off while FG Forecast is active (save, lock, unlock, import preview, import execute, worker).
- Web: hidden menu "Raw Material" (`/item/issuance/rm`) and an info page on its URLs while FG Forecast is active.
- Web: the RM item form hides Others; the RM list hides "Ubah Others" while FG Forecast is active.
- Role editor: the `item:rm-issuance:*` keys hide while FG Forecast is active; the server keeps the stored keys.

Out of scope:
- FG item issuance; RM Issuance (Inventory); forecasts; item stock; `is_others` data.
- API enforcement of BR5: `PATCH /item/rm/others` and the item import column `OTHERS` keep working in both modes (user, 2026-11-30, same as #609 BR14).

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | With FG Forecast inactive, RM item issuance lists, rekap, report, CSV export, picker, entry, and import template include every live RM item; `is_others` has no effect. | User, 2026-11-30 (BRIEF goal 1); forecast/issuance-mode BR1 | service | implemented |
| BR2 | With FG Forecast inactive, RM item issuance save, lock, unlock, and import accept every live RM item. Permissions, the closed-period rule, locks, and active channels still apply. | User, 2026-11-30; forecast/issuance-mode BR2; item issuance BR4, BR6, BR7 | service, worker | implemented |
| BR3 | With FG Forecast active, RM item issuance save, lock, unlock, import preview, and import execute answer 409 `RM_ISSUANCE_DISABLED`, and the import worker fails an RM job without retry; none writes a row. Each write decides on the mode under a shared lock on the settings row. An RM import job writes all its entries or none. Reads stay allowed. FG item issuance is not affected. | User, 2026-11-30 (design D1); forecast/issuance-mode BR3; L356 | service, worker | implemented |
| BR4 | With FG Forecast active, the web hides the sidebar menu "Raw Material" (`/item/issuance/rm`) and shows "RM Issuance nonaktif karena FG Forecast aktif." without actions on its URLs. | User, 2026-11-30; forecast/issuance-mode BR4 | web | implemented |
| BR5 | With FG Forecast active, the RM item form hides the Others checkbox and the RM item list hides the selection action "Ubah Others". A save keeps the stored `is_others`. The Others column and filter stay. The FG item list and form do not change. The API (bulk Others, item import `OTHERS`) is not gated. | User, 2026-11-30 (BRIEF goal 2; Q2); forecast/issuance-mode BR14 | web | implemented |
| BR6 | With FG Forecast active, the role editor hides the `item:rm-issuance:*` keys, as it hides the `inventory:rm-issuance:*` keys. A role update keeps the stored `item:rm-issuance:*` keys of the role and drops the submitted ones; the grants stay. | User, 2026-11-30 (Q1); forecast/issuance-mode BR4; L357 | web, service | implemented |

## Acceptance criteria

Common data: today 2026-11-30 (latest closed period 2026-10); FG Forecast inactive unless
stated; RM item `PKG-BOX-50` with Others off; RM item `OTH-TAPE` with Others on; channels `ALL`
and `OFFLINE` active.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given `PKG-BOX-50`, when the user searches the RM item picker for `PKG`, then `PKG-BOX-50` shows | `/item/issuance/rm` (Catat) | service test |
| AC2 | BR1 | Given `PKG-BOX-50` with 120 on `ALL` in 2026-10, when the user opens the RM list for 2026-04 to 2026-10, then `PKG-BOX-50` shows with total 120 | `/item/issuance/rm` | service test |
| AC3 | BR1 | Given `PKG-BOX-50` in Trash with issuance rows, when the user opens the RM list, then it is not listed | `/item/issuance/rm` | service test |
| AC4 | BR2 | Given `PKG-BOX-50`, when the user saves 300 on `OFFLINE` for 2026-10, then the save succeeds and the rekap of 2026-10 shows 300 | `/item/issuance/rm` | route test |
| AC5 | BR2 | Given a CSV `SKU,QTY` with row `PKG-BOX-50,50`, when the user imports it for 2026-09 on `ALL`, then the preview marks the row valid and the worker writes 50 | `/item/issuance/rm/import` | import + worker test |
| AC6 | BR2 | Given `PKG-BOX-50`, when the user saves for 2026-11, then the API answers 400 `PERIOD_NOT_CLOSED` | - | route test |
| AC7 | BR3 | Given FG Forecast active, when a client saves, locks, unlocks, previews an import, or executes an import of RM item issuance, then each answers 409 `RM_ISSUANCE_DISABLED` and no row changes | - | route test |
| AC8 | BR3 | Given FG Forecast active, when a client reads the RM list, rekap, and CSV export, then each answers 200 | - | route test |
| AC9 | BR3 | Given an RM import job queued while inactive, when FG Forecast turns active before the worker runs, then the job fails once with `RM_ISSUANCE_DISABLED`, is not retried, and writes no row | - | worker test |
| AC10 | BR3 | Given FG Forecast active, when the user saves FG item issuance for an FG item in 2026-10, then the save succeeds | `/item/issuance/fg` | route test |
| AC11 | BR4 | Given FG Forecast active and a user with `item:rm-issuance:read`, when the sidebar renders, then the group "Issuance" has no "Raw Material" item and still has "Finish Goods" | sidebar | logic test |
| AC12 | BR4 | Given FG Forecast active, when the user opens `/item/issuance/rm`, `/item/issuance/rm/rekap`, or `/item/issuance/rm/import`, then each shows "RM Issuance nonaktif karena FG Forecast aktif." with no table and no button | `/item/issuance/rm*` | UI test |
| AC13 | BR5 | Given FG Forecast active and `OTH-TAPE`, when the admin opens its edit form and saves a new name, then the form has no Others checkbox and `OTH-TAPE` keeps Others on | `/item/rm` | UI test |
| AC14 | BR5 | Given FG Forecast active, when the admin selects rows in the RM item list, then the selection menu has no "Ubah Others"; the FG item list still has it | `/item/rm`, `/item/fg` | UI test |
| AC15 | BR5 | Given FG Forecast inactive, when the admin opens the RM item form, then the Others checkbox shows | `/item/rm` | UI test |
| AC16 | BR6 | Given FG Forecast active and role "Staff Gudang" with `item:rm-issuance:write`, when the admin opens the role editor, then no `item:rm-issuance:*` key shows; after FG Forecast turns inactive, `item:rm-issuance:write` shows as granted | role editor | UI test |
| AC17 | BR6 | Given FG Forecast active and role "Staff Gudang" with `item:rm-issuance:write`, when a client updates the role with keys that omit `item:rm-issuance:write` and add `item:rm-issuance:lock`, then the role keeps `item:rm-issuance:write` and has no `item:rm-issuance:lock` | - | service test |

QA scope: report needed: black box AC1–AC17, white box BR1–BR6.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Direct API write in active mode | A client calls save, lock, or import with a valid token while the menu is hidden | 409 `RM_ISSUANCE_DISABLED`; no row | BR3, S01 | route test | implemented |
| AB2 | Mode switch during a write | An admin saves FG Forecast active while an RM item save or import chunk runs | The settings save waits for the write, or the write sees active and answers 409; never a write after the switch | BR3, D12 (L356) | service test | implemented |
| AB3 | Hidden key grant | An admin sends `item:rm-issuance:*` keys in a role update while FG Forecast is active | The stored keys stay; the submitted ones are dropped | BR6, L357 | service test | implemented |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user, 2026-11-30 (BRIEF) |
| C2 | Actors, permissions, scope | Clear | user Q1 → BR6 |
| C3 | Scope and non-goals | Clear | BRIEF; item issuance BR18 |
| C4 | Rules and examples | Clear | BR1–BR6, AC1–AC17; user Q2 |
| C5 | Data, lifecycle, delete strategy | N/A | no schema or delete change |
| C6 | States and transitions | Clear | mode table (inactive, active) as forecast/issuance-mode flow.md |
| C7 | UX flow and list mode | Clear | menu hidden, info page (BR4); list mode unchanged (item issuance BR20) |
| C8 | Edge, failure, and abuse cases | Clear | AB1, AB2; AC9 |
| C9 | Integrations and background work | Clear | item issuance import worker (AC9) |
| C10 | Non-functional, privacy, compliance | Clear | no new data; audit unchanged (item issuance BR17) |
| C11 | Impact on modules and the contract | Clear | `item` and `rbac/role` (BR6); no `@erp/shared` change expected; no reader of `item_issuances` outside `item` |
| C12 | Terminology | Clear | RM Issuance, FG Forecast, Others (`docs/product-context.md`, #609) |
| C13 | Completion signal | Clear | AC1–AC17 |

## Clarifications

### Session 2026-11-30

- Q: Which rules apply to the Item module? → A: The #609 rules in full (user, BRIEF goal 1–3).
- Q: Does item issuance feed a forecast today? → A: No (codebase: no reader outside `item`; item issuance BR18).
- Q1: Hide the `item:rm-issuance:*` keys in the role editor while FG Forecast is active? → A: Yes, as #609; the server keeps the stored keys (user). Applied: BR6, AC16, AC17, AB3.
- Q2: BR5 enforcement depth? → A: Web only, as #609 BR14 (user). Applied: BR5, Scope → Out of scope.

### Design session 2026-11-30

- D1: Gate of the RM import worker? → A: One transaction for every batch of an RM job, gate first; all or nothing (user; L356). FG jobs keep one transaction per batch. Applied: BR3, flow.md → RM import worker.
- D2: Place of the backend mode gate? → A: The `item` module's own copy (user; A02, A08). Applied: flow.md → RM item issuance write gate.
- D3: Place of the shared web pieces of #609? → A: Move them to `features/auth/`; both features import them (user; DRY). Applied: flow.md → Web flag handling.
- D4: How does the web see a mode rejection of a job? → A: New optional nullable `failed_code` in the import status (user). Applied: api.md → Import status.

## Ready

Ready: 2026-11-30, user (Mikael Aditya N). Next: SA (`ui.md` requirements), then ARC.
