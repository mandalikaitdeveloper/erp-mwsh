# Warehouse access scope

Status: implemented, revision 2026-11-21 included (Cakupan + Level editor, master actions for all-Warehouse Roles only; QA finding Q4). BR1–BR18 implemented.
Owner modules: backend `apps/api/src/modules/application/warehouse/`, contract `packages/shared/src/warehouse/` and `packages/shared/src/rbac/`, frontend `apps/web/src/features/warehouse/`
Base path: `/api/app/warehouse`
Plans: [2026-11-20-warehouse-access-scope](../../../plans/2026-11-20-warehouse-access-scope.md)
Docs: [ui.md](ui.md), [api.md](api.md), [flow.md](flow.md), [ADR 0008](../../../architecture/0008-scoped-permission-keys.md)

Revision 2026-11-28 (implemented 2026-11-29, [ux-flow](../ux-flow/README.md) slice 2): the panel "Gudang" of the Role editor gets "Peran Gudang" (Lihat saja, Staf Gudang, Kepala Gudang, Kustom) for the transfer and opname keys; the step "Aksi transfer" goes away (ux-flow BR13–BR15).

## Purpose

A Role (Jabatan) can read every Warehouse, or only the Warehouses named in its permissions.
The Warehouse detail shows the stock of that Warehouse to a Role with the stock permission.
Later sessions add transactions between Warehouses and their approval on top of this scope.

## Problem and impact

- Problem: `warehouse:read` shows every Warehouse to its holder. No rule limits a user to one
  Warehouse. No screen shows the stock of one Warehouse.
- Who has it: the head and the staff of one Warehouse (for example "Kepala Gudang Pusat"), and
  the administrator who sets the permissions of each Role.
- Outcome: a Role reads all Warehouses, or only its own. The Warehouse detail shows stock to a
  Role with the stock permission.
- Success signal: a Role with only the key of `gfg-sby` gets `gfg-sby` alone in the list, and
  404 for every other Warehouse. A Role with `warehouse:read` sees no change.
- Non-goals: see Scope → Out of scope.
- Affected modules and data: `warehouse` (list, detail, update, delete, restore), `rbac` (Role
  permission editor and key validation), `fg_stocks` and `rm_stocks` (read only).

Revision 2026-11-21 (live QA of PR #391 and the user's review):

- Problem: the editor spreads Warehouse access over two panels and dependency dialogs, so an
  administrator must know the key logic. A Role limited to one Warehouse can hold write keys that
  do nothing (delete, restore) or that act outside its scope (clean, QA finding Q4).
- Who has it: the RBAC administrator, before stock goes live.
- Outcome: each Role gets two Warehouse choices, a scope (all or named Warehouses) and a level
  (view data, view data and stock, manage master). Master actions need the all-Warehouse scope.
- Success signal: the administrator sets a Warehouse head Role with one scope choice and one
  level choice; a limited Role can never change or remove a Warehouse.
- Non-goals: stock transactions, stock adjustment, adjustment approval, and the levels
  "Operator" and "Admin stok" (user, Q21, Q23). FG and RM stock monitoring keep the Inventory
  Control scope (user, Q25).

## Codebase findings

- Exists: keys `warehouse:read|create|update|delete|restore` (`packages/shared/src/rbac/permissions.ts:110-116`).
- Exists: every warehouse route checks one static key (`apps/api/src/modules/application/warehouse/warehouse.route.ts:14-56`).
- Exists: `requirePerm` checks `user.perms.includes(key)` and lets `is_system` pass; it has no
  row scope (`apps/api/src/middleware/permission.ts:7-20`).
- Exists: `requireAnyPerm` accepts one of several static keys (`apps/api/src/middleware/permission.ts:22-30`).
- Exists: the registry is a static typed catalog; `PermissionKey` and `isValidPermissionKey`
  derive from it (`packages/shared/src/rbac/permissions.ts:232-263`).
- Exists: the warehouse `slug` is set at create and `update` never changes it
  (`apps/api/src/modules/application/warehouse/warehouse.service.ts:166`, `:186-229`). The
  `Warehouse` model has no `code` column (`apps/api/prisma/schema.prisma:760-794`).
- Exists: `Role.permissions` is a string array; an Account has one Role; a Role is one Division
  and one Position (`apps/api/prisma/schema.prisma:184-216`).
- Exists: stock per location in `fg_stocks` and `rm_stocks`, keyed by `location_id`,
  `stock_condition`, and `period_month` (`apps/api/prisma/schema.prisma:1249-1291`).
- Exists: the outlet stock view, read only, paged, key `outlet:stock:read`, with a rate limit
  (`apps/api/src/modules/application/outlet/stock/stock.route.ts:9-27`,
  `apps/api/src/modules/application/outlet/stock/stock.service.ts:124-206`,
  `packages/shared/src/outlet/stock/stock.schema.ts:7-8`).
- Exists: warehouse screens: list and detail, gated by `warehouse:read`
  (`apps/web/src/app/(application)/warehouse/index.tsx`, `apps/web/src/features/warehouse/components/detail.tsx`),
  and the sidebar entry (`apps/web/src/components/layout/sidebar.config.ts:112-114`).
- Exists: the Role permission editor with levels, dependencies, and delegation
  (`docs/modules/rbac/README.md` BR1–BR6).
- Reuse: the outlet stock query shape for the stock section of one Warehouse.
- Reuse: `NotFoundError` for a Warehouse outside the actor's scope (`apps/api/src/lib/errors.ts`).
- Affected: `isValidPermissionKey` and `getAllPermissions` callers: `rbac/role/role.service.ts`,
  `rbac/permission/permission.controller.ts`, `apps/web/src/features/rbac/role/components/permissions-dialog.tsx`,
  `apps/web/src/shared/permissions.ts`, `packages/shared/src/rbac/satellite.ts`,
  `packages/shared/src/integration/client/client.schema.ts`.
- Affected: the dependency map and its resolver in the editor: `warehouse:create|update|delete|restore`
  and the three PO write keys need `warehouse:read` (`packages/shared/src/rbac/permission-dependencies.ts:89-92`, `:104`, `:116`, `:128`;
  `apps/web/src/features/rbac/role/permission-selection.ts`, `use.permission-editor.ts`).
- Affected: the delegation helper accepts only a key the actor holds exactly
  (`apps/api/src/lib/rbac/role-assignment.ts:110-125`).
- Affected: 18 other services read `warehouses` (PO, receipt, QC, outlet, stock import, stock
  condition, integration API). They are out of scope (user, Q4).
- Not found: a per-warehouse permission, a table that links a Warehouse to a Division, a Role,
  or an Account, and a stock screen per Warehouse.
- Not found: a Division for a Warehouse in the development data. It has 6 Warehouses and the
  Divisions `purchasing` and `system`; only `staff-purchasing` holds `warehouse:read` (2026-11-20).
- Practice: SAP limits goods movements per plant and storage location with an authorization
  object apart from the transaction permission; reports need their own check (SAP KBA 1668678,
  <https://userapps.support.sap.com/sap/support/knowledge/en/1668678>).
- Practice: check object-level authorization in every function that reads a record by a
  user-supplied id (OWASP API Security Top 10 2023, API1,
  <https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authori%7Aation/>).
- Practice: Odoo gives every warehouse by default; a limit needs an allowed-warehouse list and
  record rules. The source is a forum thread, so it is an idea only
  (<https://www.odoo.com/forum/help-1/how-to-restrict-warehouse-access-to-certain-users-185689>).
- Exists (2026-11-21): `DELETE /api/app/warehouse/clean` hard-deletes every trashed Warehouse
  with no scope check (`apps/api/src/modules/application/warehouse/warehouse.service.ts:305`,
  `warehouse.route.ts:15-18`). Live QA: a Role with only `warehouse:read:gfg-sby` and
  `warehouse:delete` hard-deleted the trashed `manukan` (QA finding Q4).
- Exists (2026-11-21): a limited Role cannot use delete or restore. Its own Role holds the key
  of its Warehouse, so the soft delete answers 409 (BR11); a trashed Warehouse has no key in use,
  so the Role cannot see it to restore it.
- Exists (2026-11-21): stock adjustment `POST /api/app/inventory/fg/stock/adjust` and
  `/inventory/rm/stock/adjust` with `inventory:fg-stock:write` / `inventory:rm-stock:write`, one
  step, no Warehouse scope, no approval; it posts to `stock_movements` with a reason and an
  idempotency key (`apps/api/src/modules/application/inventory/fg/stock/stock.route.ts`,
  `packages/shared/src/inventory/fg/stock/stock.schema.ts:22-30`). Out of scope (Q23).
- Exists (2026-11-21, development data): `purchase-ffo` and `staff-purchase` hold only
  `warehouse:read`; `dev`, `ppic`, and `staff-ic` hold `warehouse:read` with create, update,
  delete, and restore, and no `warehouse:stock:read`.
- Practice: SAP checks the storage location and the movement type in one authorization object
  (`M_MSEG_LGO`: plant, storage location, movement type, activity), so "where" and "what" are two
  axes of one grant (<https://help.sap.com/saphelp_46C/helpdata/EN/6e/6dec6eb435d1118b3f0060b03ca329/content.htm>).
- Practice: NetSuite sets location restrictions on the role, and they apply to every user of that
  role (<https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_N265799.html>).
- Practice: Odoo Inventory has two built-in levels, User and Administrator; warehouse
  configuration belongs to the Administrator, and both see every warehouse without an add-on
  (secondary sources: <https://www.cybrosys.com/blog/how-to-manage-user-rights-in-odoo-18-inventory>,
  <https://apps.odoo.com/apps/modules/18.0/to_multi_warehouse_access_control>).
- Practice: inventory record adjustments are explained and approved by designated managers, and
  staff with stock access do not amend stock records (<https://psic.icac.org.hk/functional-safeguards-inventory-management>,
  <https://www.sikich.com/insight/why-segregation-of-duties-is-a-key-internal-control-and-how-to-implement-it/>).
  Input for the later adjustment change (Q23).
- Recommendation (2026-11-21): a scope choice and a cumulative level per Role, built on the
  existing keys, so no Role data needs a migration; master actions only with the all scope.
- Recommendation: keep `warehouse:read` as "all Warehouses", so no existing Role changes.
- Recommendation: enforce the scope in the warehouse service, not only in the route, so a slug
  from the client never reads a Warehouse outside the scope.
- Recommendation: the agent proposed a Division-to-Warehouse assignment with one static key.
  The user chose a key per Warehouse (Q15). Design must solve the static `PermissionKey` type.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Role with all-warehouse access | List and open every Warehouse | `warehouse:read` | all | implemented |
| Role of one Warehouse | List and open only the named Warehouses | `warehouse:read:<slug>` per Warehouse | the named Warehouses | implemented |
| Role with stock access | See the stock section of a Warehouse it can read | `warehouse:stock:read` | the Warehouses it can read | implemented |
| Role with level "Kelola master" | Add, update, delete, restore a Warehouse; clean the trash | `warehouse:create`, `warehouse:update`, `warehouse:delete`, `warehouse:restore`, with `warehouse:read` | all only (BR6, BR7, BR17) | implemented (revision 2026-11-21) |
| RBAC administrator | Give a Warehouse key to a Role | `system:role:manage` | Roles it may edit | implemented (new keys) |

A system position passes every permission check. Do not use it to show a 403 or a hidden
control.

## Scope

In scope:
- A read key per Warehouse, given to a Role in the Role permission editor.
- The scope on the Warehouse list, detail, update, soft delete, and restore.
- The stock section in the Warehouse detail, read only, with `warehouse:stock:read`.
- The rule that refuses the delete of a Warehouse whose key a Role still holds.
- The sidebar and route gates for a Role that holds only per-warehouse keys.

Out of scope:
- FG and RM stock monitoring screens: they stay unscoped; Inventory Control works across
  Divisions (user, Q9).
- PO, receipt, QC, outlet, stock import, and stock condition: they still read every Warehouse
  (user, Q4). This is a known gap until a later change.
- Transactions between Warehouses and their approval: later sessions (user request). See
  [warehouse/transfer](../transfer/README.md) BR28–BR33 (the Warehouse scope per side of a transfer,
  implemented) and [warehouse/supply](../supply/README.md) (the relation "Dipasok dari", implemented).
- Stock writes from the Warehouse detail, and stock movement history.
- A Division-to-Warehouse assignment: replaced by the key per Warehouse (user, Q15).
- The integration API and the DRP key `drp:warehouse:read`.
- Organization or tenant isolation (S09): this scope is a row scope inside one deployment.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | `warehouse:read` lets the actor list and open every Warehouse. | User Q7 | route + service | implemented |
| BR2 | Each Warehouse has one read key, `warehouse:read:<slug>`, built from the Warehouse slug. | User Q10, Q15 | registry + service | implemented |
| BR3 | An actor with per-warehouse keys and without `warehouse:read` lists only the Warehouses of its keys. | User Q1, Q10 | service | implemented |
| BR4 | A request for a Warehouse outside the actor's scope answers 404, as for a missing Warehouse. | OWASP API1:2023; template AB4 | service | implemented |
| BR5 | An actor with neither `warehouse:read` nor a per-warehouse key gets 403 on the Warehouse list and detail. | `permission.ts:7-20`; user Q7 | route | implemented |
| BR6 | Update, soft delete, and restore need their own key and `warehouse:read` (all Warehouses). A per-warehouse key does not open them. | User Q14; revised by Q20 | route + service | implemented (revision 2026-11-21) |
| BR7 | Create and clean need their own key and `warehouse:read` (all Warehouses). | User Q14; revised by Q20 (QA finding Q4) | route + service | implemented (revision 2026-11-21) |
| BR8 | The stock section of a Warehouse needs `warehouse:stock:read` and read access to that Warehouse. | User Q8, Q11 | route + service | implemented |
| BR9 | The stock section lists the balance per item and condition for one period month: FG for a `FINISH_GOODS` Warehouse, RM for a `RAW_MATERIAL` Warehouse. It is read only. | ASSUMPTION (Q17 skipped) | service | implemented |
| BR10 | A Role save accepts a per-warehouse key only when its slug is an existing Warehouse that is not in the trash. | User Q10 | service | implemented |
| BR11 | The soft delete of a Warehouse is refused while a Role holds its per-warehouse key. The message names the Roles. | User Q15 | service | implemented |
| BR12 | The Gudang menu and the Warehouse routes open for an actor with `warehouse:read` or one per-warehouse key. | User Q10; `sidebar.config.ts:112-114` | frontend (UX) | implemented |
| BR13 | A system position reads every Warehouse and its stock. | `permission.ts:11-14` | middleware | implemented |
| BR14 | In the Role permission editor, a selected Warehouse key meets the `warehouse:read` prerequisite of `warehouse:stock:read` and of the non-warehouse keys that need it. It does not meet it for the master keys (BR17). | Design session (ASSUMPTION); revised by Q20 | shared dependency resolver + FE (UX) | implemented (revision 2026-11-21) |
| BR15 | An actor may add `warehouse:read:<slug>` to a Role only when the actor is a system position, holds that key, or holds `warehouse:read`. | Design session (ASSUMPTION); extends `docs/modules/rbac/README.md` BR5; BR1 | service (delegation helper) | implemented |
| BR16 | A Role sets its Warehouse access with two choices. Scope: "Semua gudang" (`warehouse:read`) or "Gudang tertentu" (one `warehouse:read:<slug>` per named Warehouse). Level, cumulative: "Lihat data" (the scope keys), "Lihat data + stok" (adds `warehouse:stock:read`), "Kelola master" (adds `warehouse:create`, `warehouse:update`, `warehouse:delete`, `warehouse:restore`). | User Q19, Q21, Q22; SAP `M_MSEG_LGO`; Odoo User/Administrator | FE editor (keys built from the choices) | implemented (revision 2026-11-21) |
| BR17 | The level "Kelola master" needs the scope "Semua gudang". A Role save that holds a master key without `warehouse:read` is refused with a validation error. | User Q20 | service (Role save) + FE (UX) | implemented (revision 2026-11-21) |
| BR18 | When the Warehouse keys of a saved Role match no level, the editor shows the highest level whose keys the Role holds, marks it "Disesuaikan saat disimpan", and lists the keys that the next save removes. The keys stay unchanged until an administrator saves. | User Q24 | FE editor | implemented (revision 2026-11-21) |

## Acceptance criteria

Example data: Warehouses `gfg-sby` (Pusat SBY, FG) and `grm-prd` (Produksi, RM).

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given a Role with `warehouse:read`, when it lists Warehouses, then it gets every Warehouse, also the ones no scoped key names (6 in the example data). | `/warehouse` | route test |
| AC2 | BR2, BR3 | Given a Role with only `warehouse:read:gfg-sby`, when it lists Warehouses, then it gets `gfg-sby` alone and the total is 1. | `/warehouse` | route test |
| AC3 | BR3 | Given a Role with `warehouse:read:gfg-sby` and `warehouse:read:grm-prd`, when it lists Warehouses, then it gets those 2. | `/warehouse` | route test |
| AC4 | BR4 | Given a Role with only `warehouse:read:gfg-sby`, when it opens `grm-prd`, then it gets 404 `NOT_FOUND`. | `/warehouse/grm-prd` | route test |
| AC5 | BR5 | Given a Role with no warehouse read key, when it lists Warehouses or opens `gfg-sby`, then it gets 403. | `/warehouse` | route test |
| AC6 | BR6 | Given a Role with `warehouse:read` and `warehouse:update`, when it updates `gfg-sby`, then it gets 200. | `/warehouse/gfg-sby` | route test |
| AC7 | BR6 | Given a token with `warehouse:read:gfg-sby`, `warehouse:update`, `warehouse:delete`, and `warehouse:restore` (a Role saved before BR17), when it updates, deletes, or restores `gfg-sby` or `grm-prd`, then it gets 403 and no Warehouse changes. | `-` | route test |
| AC8 | BR6 | Given a Role with only `warehouse:read`, when it updates `gfg-sby`, then it gets 403. | `-` | route test |
| AC9 | BR7 | Given a token with `warehouse:create` and only `warehouse:read:gfg-sby`, when it creates a Warehouse, then it gets 403 and no Warehouse is added. | `/warehouse` | route test |
| AC29 | BR7 | Given `manukan` is in the trash and a token with `warehouse:delete` and only `warehouse:read:gfg-sby`, when it cleans the trash, then it gets 403 and `manukan` stays in the trash. | `/warehouse?trash=true` | route test + QA black box |
| AC30 | BR7 | Given `manukan` is in the trash and a Role with `warehouse:read` and `warehouse:delete`, when it cleans the trash, then `manukan` is removed (existing behavior). | `/warehouse?trash=true` | route test |
| AC31 | BR17 | Given `gfg-sby` exists, when a Role is saved with `warehouse:read:gfg-sby` and `warehouse:update`, then the save is refused with a validation error and the Role is unchanged. | Role editor | route test |
| AC32 | BR16 | Given the scope "Gudang tertentu" with Pusat SBY and the level "Lihat data + stok", when the administrator saves, then the Role holds exactly `warehouse:read:gfg-sby` and `warehouse:stock:read` of the `warehouse:*` keys. | Role editor | logic test + QA black box |
| AC33 | BR16 | Given the scope "Semua gudang" and the level "Kelola master", when the administrator saves, then the Role holds exactly `warehouse:read`, `warehouse:stock:read`, `warehouse:create`, `warehouse:update`, `warehouse:delete`, and `warehouse:restore` of the `warehouse:*` keys. | Role editor | logic test |
| AC34 | BR17 | Given the scope "Gudang tertentu", when the administrator opens the level choice, then "Kelola master" cannot be selected and the editor says why. | Role editor | UI test + QA black box |
| AC35 | BR18 | Given the Role `staff-ic` holds `warehouse:read`, `warehouse:create`, `warehouse:update`, `warehouse:delete`, `warehouse:restore`, and no `warehouse:stock:read`, when the editor opens, then it shows "Semua gudang", the level "Lihat data", the mark "Disesuaikan saat disimpan", and the four master keys as keys the save removes; the Role keys are unchanged. | Role editor | logic test + QA black box |
| AC36 | BR18 | Given the Role `purchase-ffo` holds only `warehouse:read` of the `warehouse:*` keys, when the editor opens, then it shows "Semua gudang" and "Lihat data" with no mark. | Role editor | logic test |
| AC10 | BR8 | Given a Role with `warehouse:read:gfg-sby` and `warehouse:stock:read`, when it opens the stock of `gfg-sby`, then it gets the stock rows. | `/warehouse/gfg-sby` | route test |
| AC11 | BR8 | Given a Role with `warehouse:read` and without `warehouse:stock:read`, when it requests the stock of `gfg-sby`, then it gets 403 and the detail shows no stock section. | `/warehouse/gfg-sby` | route test + QA black box |
| AC12 | BR8, BR4 | Given the Role of AC10, when it requests the stock of `grm-prd`, then it gets 404. | `-` | route test |
| AC13 | BR9 | Given `gfg-sby` holds FG A with GOOD 10 and REJECT 2 in 2026-11, when the stock is read for 2026-11, then the row of FG A shows GOOD 10 and REJECT 2. | `/warehouse/gfg-sby` | service test |
| AC14 | BR9 | Given `grm-prd` is a `RAW_MATERIAL` Warehouse, when its stock is read, then the rows are RM and none is FG. | `/warehouse/grm-prd` | service test |
| AC15 | BR10 | Given no Warehouse has the slug `gfg-xyz`, when a Role is saved with `warehouse:read:gfg-xyz`, then the save is refused with a validation error. | Role editor | route test |
| AC16 | BR10 | Given `gfg-sby` exists, when a Role is saved with `warehouse:read:gfg-sby`, then the save succeeds and the Role holds the key. | Role editor | route test |
| AC17 | BR11 | Given the Role `kepala-gudang-pusat` holds `warehouse:read:gfg-sby`, when an actor soft-deletes `gfg-sby`, then it is refused and the message names the Role. | `/warehouse/gfg-sby` | route test |
| AC18 | BR11 | Given no Role holds `warehouse:read:gfg-bali`, when an actor with the delete key soft-deletes `gfg-bali`, then it moves to the trash. | `/warehouse/gfg-bali` | route test |
| AC19 | BR12 | Given a Role with only `warehouse:read:gfg-sby`, when the user opens the app, then the Gudang menu shows and `/warehouse` lists `gfg-sby`. | `/warehouse` | QA black box |
| AC20 | BR13 | Given a system position with no keys, when it lists Warehouses and reads the stock of `gfg-sby`, then both succeed. | `/warehouse` | route test |

| AC21 | BR10 | Given any Warehouses, when a Role is saved with `warehouse:read:*` or `warehouse:read:`, then the save is refused with a validation error. | Role editor | route test |
| AC22 | BR3, BR10 | Given a token whose keys hold only the literal `warehouse:read:*`, when it lists Warehouses, then it gets an empty list, and every detail answers 404. | `-` | route test |
| AC23 | BR14 | Given a Role with only `warehouse:read:gfg-sby` selected, when the admin selects `warehouse:stock:read`, then the editor adds no `warehouse:read` and lists no added key. | Role editor | logic test |
| AC24 | BR14 | Given a Role with the Cakupan "Tidak ada akses", when the admin selects `purchase:po:local:write`, then the editor adds no Warehouse key and the Cakupan stays "Tidak ada akses". (Revised 2026-11-22: the PO write keys no longer need `warehouse:read`, because a PO has no destination warehouse, `docs/modules/purchase/receipt-flow/README.md` BR7, BR17. Revised 2026-11-21: the panel "Gudang" no longer offers `warehouse:update` as a single key.) | Role editor | logic test |
| AC25 | BR15 | Given an actor with `system:role:manage` and `warehouse:read`, when it adds `warehouse:read:grm-prd` to a Role, then the save succeeds. | Role editor | route test |
| AC26 | BR15 | Given an actor with `system:role:manage` and only `warehouse:read:gfg-sby`, when it adds `warehouse:read:grm-prd` to a Role, then the save is refused with 403 and the Role is unchanged. | Role editor | route test |
| AC27 | BR15 | Given the actor of AC26, when it adds `warehouse:read:gfg-sby` to a Role, then the save succeeds. | Role editor | route test |
| AC28 | BR15 | Given a system position with no keys, when it adds `warehouse:read:grm-prd` to a Role, then the save succeeds. | Role editor | route test |

QA scope: report needed: black box AC1–AC36, white box BR1–BR18.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Cross-scope read | An actor with only `warehouse:read:gfg-sby` requests the detail or the stock of `grm-prd` by slug | 404 `NOT_FOUND`; `grm-prd` is not in the list | BR4, S05 | AC4, AC12 | implemented |
| AB2 | Scoped write | The same actor, with `warehouse:update` or `warehouse:delete`, sends the slug `gfg-sby` or `grm-prd` | 403; no row changes | BR6 | AC7 | implemented (revision 2026-11-21) |
| AB8 | Hard delete outside the scope | An actor with only `warehouse:read:gfg-sby` and `warehouse:delete` cleans the trash, which holds Warehouses it cannot see | 403; the trash is unchanged (QA finding Q4) | BR7 | AC29 | implemented (revision 2026-11-21) |
| AB3 | Scope by filter | The same actor sends a list search, sort, or trash filter that matches other Warehouses | Only Warehouses in its scope come back; the total counts only those | BR3 | list test | implemented |
| AB4 | Forged key | An administrator saves a Role with a key for a slug that does not exist, or a wildcard such as `warehouse:read:*` | Save refused; no pattern match grants access | BR10 | AC15, AC21, AC22 | implemented |
| AB5 | Privilege by delegation | An actor without `warehouse:read` and without the key of `grm-prd` gives `warehouse:read:grm-prd` to a Role | Save refused with 403 by the delegation rule | BR15 | AC26 | implemented |
| AB6 | Delete and re-create | An actor deletes `gfg-sby`, then creates a new Warehouse with the same name to inherit old keys | The delete is refused while a Role holds the key | BR11 | AC17 | implemented |
| AB7 | Stale token | A Role loses `warehouse:read:gfg-sby`; its account keeps using an old access token | The old token works until it expires, at most 900 s (`apps/api/src/config/env.ts:35`); the refreshed token has no key and gets 403. An act-as session is refused on the next request (`apps/api/src/middleware/auth.ts:36-52`) | S05 | auth test (refresh) | implemented |

## Release notes

- Before the release, list the Roles that hold a master key (`warehouse:create`,
  `warehouse:update`, `warehouse:delete`, `warehouse:restore`) without `warehouse:read`. Those
  Roles get 403 on that action now (BR6, BR7). Read-only query per deployment database:
  `SELECT slug FROM roles WHERE permissions && ARRAY['warehouse:create','warehouse:update','warehouse:delete','warehouse:restore'] AND NOT ('warehouse:read' = ANY(permissions));`
  Give each listed Role the scope "Semua gudang" with the level "Kelola master", or remove the keys.
- After the release, open each Role that holds a master key and no `warehouse:stock:read`
  (development data: `dev`, `ppic`, `staff-ic`). The editor shows "Lihat data" with the mark
  "Disesuaikan saat disimpan" (BR18). Select "Kelola master" before the next save, or the save
  removes the master keys. Query:
  `SELECT slug FROM roles WHERE permissions && ARRAY['warehouse:create','warehouse:update','warehouse:delete','warehouse:restore'] AND NOT ('warehouse:stock:read' = ANY(permissions));`
- A change of a Role's keys reaches a signed-in account at its next token refresh, at most
  900 s later (AB7).
- No migration. No environment variable.

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | No change: Warehouse keeps soft delete with `deleted_at` | The feature adds a guard (BR11), not a delete strategy |
| S01 | The warehouse read routes keep `requirePerm("warehouse:read", ...)` with a new option that also accepts one scoped key of that prefix | `requireAnyPerm` accepts only static keys; the name `requirePerm` keeps BSEC001 unchanged (`scripts/check-security-quality.ts:83`) |
| S05 | The row scope is applied in the service; out of scope answers 404 | A slug from the client must never read another Warehouse (BR4) |
| D10 | The stock table is paged: 25 per page, at most 500 (user 2026-12-04, ADR 0026, planned), with the item id as the last sort key | ASSUMPTION (Q18); same as the outlet stock view |
| S22 | The stock read has a rate limit, as the outlet stock view | It is an aggregate read per request |
| H06 | Additive contract only: new key, new schemas, longer key limit | No deployed client breaks ([api.md](api.md) → Contract changes) |
| – | No Prisma model and no migration | Keys live in `Role.permissions`; the roles table is small, so the BR11 lookup needs no index |
| – | A scoped key string, not a join table | User decision Q15; trade-off in [ADR 0008](../../../architecture/0008-scoped-permission-keys.md) |
| S01, S05 | Revision 2026-11-21: each master route stacks `requirePerm("warehouse:read")` and `requirePerm(<action key>)`. A scoped write gets 403 at the route | Reuses the existing guard; no new middleware. The service scope filter stays as defense in depth |
| A02 | Revision 2026-11-21: the Cakupan and Level presets, the nearest-level match (BR18), and the BR17 check live in `packages/shared/src/rbac/warehouse-access.ts` | The editor and the Role save use the same rule; same pattern as `purchase-capabilities.ts` |
| H06 | Revision 2026-11-21: no key, schema, or response shape changes; only access gets stricter | Keys stay as they are (BR16), so no Role migrates |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | User request; Q1 |
| C2 | Actors, permissions, scope | Clear | User Q7, Q8, Q10, Q11, Q14, Q15, Q19–Q22; `permission.ts:7-30` |
| C3 | Scope and non-goals | Clear | User Q4, Q9, Q23, Q25 |
| C4 | Rules and examples | Clear | BR1–BR18, AC1–AC36 |
| C5 | Data, lifecycle, delete strategy | Clear | BR11; `warehouse.service.ts:230`; stock is read only |
| C6 | States and transitions | N/A | The feature adds no status |
| C7 | UX flow and list mode | Clear by ASSUMPTION | Q17, Q18 skipped; defaults below |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB8; legacy key sets (BR18) |
| C9 | Integrations and background work | N/A | No job, sheet, storage, or integration API change |
| C10 | Non-functional, privacy, compliance | Clear | Read only; no personal data; Role saves already write the activity log |
| C11 | Impact on modules and the contract | Clear | Codebase findings → Affected |
| C12 | Terminology | Clear | Warehouse, RBAC, Role (Jabatan), Division: `docs/product-context.md` |
| C13 | Completion signal | Clear | AC1–AC36 |

## Clarifications

### Session 2026-11-20

- Q1: What does "not every user may access Warehouse" mean? → A: a scope per Warehouse. (user)
- Q2: Where does the assignment attach? → A: some users read all Warehouses; a Division such
  as "Gudang Pusat" reads one. (user; refined by Q6, Q10, Q15)
- Q3: Which screen is the Warehouse stock view? → A: the Warehouse detail. (user)
- Q4: Which modules get the scope now? → A: the Warehouse master and its stock. (user)
- Q5: What does a user without an assignment see? → A: "it is a different permission". (user; see Q7)
- Q6: Is the assignment per Role, Division, or Account? → A: per Division. (user; superseded by Q15)
- Q7: Is "all Warehouses" its own key? → A: `warehouse:read` means all Warehouses. (user)
- Q8: Which key shows the stock section? → A: a new key `warehouse:stock:read`; `warehouse:read`
  opens the detail. (user)
- Q9: Do the FG and RM stock monitoring screens get the scope? → A: no; Inventory Control
  works across Divisions. (user)
- Q10: Which key does a limited user hold? → A: a key per Warehouse, such as
  `warehouse:read:pusat`, built from the Warehouse data. (user)
- Q11: Does `warehouse:read` include the stock? → A: as in Q8: the stock needs
  `warehouse:stock:read`. (user)
- Q12: Do sub-Divisions inherit? → A: the user plans a sub-Division per Warehouse. (user; no
  rule follows after Q15)
- Q13: Where is the assignment managed? → A: the Division screen. (user; superseded by Q15)
- Q14: Does the scope limit update, delete, and restore? → A: yes. Create and clean need only
  their key. (user)
- Q15: Division assignment or a key per Warehouse? → A: a key per Warehouse. A Warehouse whose
  key is in use cannot be deleted; move the permission first. (user) The agent disagreed
  because the registry is a static typed catalog; the delete rule answers the orphan-key risk.
- Q16: Does a parent Division see the Warehouses of its children? → A: skipped. N/A after Q15:
  the keys sit on the Role, so no Division inheritance exists.
- ASSUMPTION: Q17 stock content (skipped) → the balance per item and condition for one period
  month, by Warehouse type, read only (BR9), as the outlet stock view; the start bundle shows it.
- ASSUMPTION: Q18 list mode of the stock table (not answered) → paged, 25 per page, at most
  100, as the outlet stock view (`packages/shared/src/outlet/stock/stock.schema.ts:7-8`); the
  start bundle shows it.
- ASSUMPTION: the key uses the Warehouse `slug` (for example `warehouse:read:gfg-sby`). The user
  said "SKU or code"; `Warehouse` has no `code` column, and the slug never changes.
- ASSUMPTION: BR11 guards the soft delete. A Warehouse in the trash then has no key in use, so
  clean and restore need no extra rule. (Superseded 2026-11-21 by Q20: live QA showed that clean
  hard-deletes trashed Warehouses outside the scope.)
- ASSUMPTION: Q6 and Q13 no longer apply. Divisions stay organizational; the user gives the
  keys to each Role of a Warehouse Division.

### Design session 2026-11-20

- No design question was open after Ready. The agent chose the design below and the start
  bundle shows it.
- Correction by the agent: AB7 first said that permissions come from the database on every
  request. They come from the access token (`apps/api/src/middleware/auth.ts:105`). The expected
  result now names the token lifetime.
- ASSUMPTION: a Warehouse with two types shows one stock tab per type (FG, RM); the stock
  request names the type in `item_type`.
- ASSUMPTION: the editor shows Warehouse keys in their own panel, "Warehouse — Akses per
  Gudang", and a Warehouse key counts as the read prerequisite of the other `warehouse:*` keys.
- ASSUMPTION: an actor with `warehouse:read` may give any Warehouse key to a Role
  ([flow.md](flow.md) → Delegation of Warehouse keys).
- ASSUMPTION: a refused delete answers 409 with the Role names in the message.
- DESIGN review r1 (2026-11-20): the two editor and delegation assumptions above became BR14 and
  BR15 with AC23–AC28, and the wildcard case got AC21 and AC22. No Ready rule changed.

### Session 2026-11-21 (revision after live QA)

- Q19: Which access model for live stock? → A: a scope (all or named Warehouses) and a level
  per Role; the per-warehouse keys stay underneath. (user)
- Q20: Who manages the Warehouse master (create, update, delete, restore, clean)? → A: only a
  Role with the scope "Semua gudang", or a system position. This closes QA finding Q4. (user)
- Q21: Which levels does this change ship? → A: only levels with abilities that exist now:
  "Lihat data", "Lihat data + stok", "Kelola master". Follow the business standard. "Operator"
  and "Admin stok" come with stock transactions and adjustment. (user)
- Q22: Does "Kelola master" include the stock? → A: yes; each level holds the rights of the
  levels below it. (user)
- Q23: Stock adjustment rule? → A: out of scope for now. (user) The research for the later change
  is in Codebase findings (approval by a designated manager, ICAC; separation of duties, Sikich).
- Q24: How does the editor show a Role whose keys match no level? → A: the nearest level with a
  mark; the keys change only when an administrator saves. (user) BR18 fixes "nearest" as the
  highest level whose keys the Role holds, as the question example showed.
- Q25: Do the FG and RM stock monitoring screens get the scope now? → A: no; they keep the
  Inventory Control scope, as Q9. (user)
- Q26: One PR or two? → A: everything in PR #391; the PR stays a draft until this revision
  passes its reviews and QA. (user)
- ASSUMPTION: a write by a scoped Role answers 403, not 404: the refusal is about the level, so
  it does not hide the Warehouse. A scoped read outside the scope still answers 404 (BR4).
- ASSUMPTION: level names follow the SAP activities "Display" and "Change" and the Odoo split of
  User and Administrator, in Indonesian UI words.

## Ready

Ready: 2026-11-20, user — the Definition of Ready holds (`feature-discovery` step 7).
Revision 2026-11-21: Ready: 2026-11-21, user — the Definition of Ready holds for BR16–BR18 and AC29–AC36. Next: SA (`ui.md` delta for the level editor).

## Open questions

- None open. The key design is in [ADR 0008](../../../architecture/0008-scoped-permission-keys.md).
