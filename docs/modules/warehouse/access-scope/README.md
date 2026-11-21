# Warehouse access scope

Status: implemented (docs/plans/2026-11-20-warehouse-access-scope.md)
Owner modules: backend `apps/api/src/modules/application/warehouse/`, contract `packages/shared/src/warehouse/` and `packages/shared/src/rbac/`, frontend `apps/web/src/features/warehouse/`
Base path: `/api/app/warehouse`
Plans: [2026-11-20-warehouse-access-scope](../../../plans/2026-11-20-warehouse-access-scope.md)
Docs: [ui.md](ui.md), [api.md](api.md), [flow.md](flow.md), [ADR 0008](../../../architecture/0008-scoped-permission-keys.md)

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
| Role with a write key | Update, delete, or restore a Warehouse it can read | `warehouse:update`, `warehouse:delete`, `warehouse:restore` | the Warehouses it can read | implemented (scope) |
| Role with create or clean | Add a Warehouse; clean the trash | `warehouse:create`, `warehouse:delete` | all | implemented |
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
- Transactions between Warehouses and their approval: later sessions (user request).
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
| BR6 | Update, soft delete, and restore work only on a Warehouse the actor can read, and still need their own key. | User Q14 | service | implemented |
| BR7 | Create and clean need only their key; they have no Warehouse scope. | User Q14 | route | implemented |
| BR8 | The stock section of a Warehouse needs `warehouse:stock:read` and read access to that Warehouse. | User Q8, Q11 | route + service | implemented |
| BR9 | The stock section lists the balance per item and condition for one period month: FG for a `FINISH_GOODS` Warehouse, RM for a `RAW_MATERIAL` Warehouse. It is read only. | ASSUMPTION (Q17 skipped) | service | implemented |
| BR10 | A Role save accepts a per-warehouse key only when its slug is an existing Warehouse that is not in the trash. | User Q10 | service | implemented |
| BR11 | The soft delete of a Warehouse is refused while a Role holds its per-warehouse key. The message names the Roles. | User Q15 | service | implemented |
| BR12 | The Gudang menu and the Warehouse routes open for an actor with `warehouse:read` or one per-warehouse key. | User Q10; `sidebar.config.ts:112-114` | frontend (UX) | implemented |
| BR13 | A system position reads every Warehouse and its stock. | `permission.ts:11-14` | middleware | implemented |
| BR14 | In the Role permission editor, a selected Warehouse key meets the `warehouse:read` prerequisite of another key. The editor then does not add `warehouse:read`. | Design session (ASSUMPTION); extends `docs/modules/rbac/README.md` BR3 | shared dependency resolver + FE (UX) | implemented |
| BR15 | An actor may add `warehouse:read:<slug>` to a Role only when the actor is a system position, holds that key, or holds `warehouse:read`. | Design session (ASSUMPTION); extends `docs/modules/rbac/README.md` BR5; BR1 | service (delegation helper) | implemented |

## Acceptance criteria

Example data: Warehouses `gfg-sby` (Pusat SBY, FG) and `grm-prd` (Produksi, RM).

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given a Role with `warehouse:read`, when it lists Warehouses, then it gets every Warehouse, also the ones no scoped key names (6 in the example data). | `/warehouse` | route test |
| AC2 | BR2, BR3 | Given a Role with only `warehouse:read:gfg-sby`, when it lists Warehouses, then it gets `gfg-sby` alone and the total is 1. | `/warehouse` | route test |
| AC3 | BR3 | Given a Role with `warehouse:read:gfg-sby` and `warehouse:read:grm-prd`, when it lists Warehouses, then it gets those 2. | `/warehouse` | route test |
| AC4 | BR4 | Given a Role with only `warehouse:read:gfg-sby`, when it opens `grm-prd`, then it gets 404 `NOT_FOUND`. | `/warehouse/grm-prd` | route test |
| AC5 | BR5 | Given a Role with no warehouse read key, when it lists Warehouses or opens `gfg-sby`, then it gets 403. | `/warehouse` | route test |
| AC6 | BR6 | Given a Role with `warehouse:read:gfg-sby` and `warehouse:update`, when it updates `gfg-sby`, then it gets 200. | `/warehouse/gfg-sby` | route test |
| AC7 | BR6 | Given the Role of AC6, when it updates, deletes, or restores `grm-prd`, then it gets 404 and `grm-prd` is unchanged. | `-` | route test |
| AC8 | BR6 | Given a Role with only `warehouse:read:gfg-sby`, when it updates `gfg-sby`, then it gets 403. | `-` | route test |
| AC9 | BR7 | Given a Role with `warehouse:create` and only `warehouse:read:gfg-sby`, when it creates a Warehouse, then it gets 201. | `/warehouse` | route test |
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
| AC23 | BR14 | Given a Role with only `warehouse:read:gfg-sby` selected, when the admin selects `warehouse:update` or `warehouse:stock:read`, then the editor adds no `warehouse:read` and lists no added key. | Role editor | logic test |
| AC24 | BR14 | Given a Role with no warehouse read key selected, when the admin selects `warehouse:update`, then the editor adds `warehouse:read` and lists it. | Role editor | logic test |
| AC25 | BR15 | Given an actor with `system:role:manage` and `warehouse:read`, when it adds `warehouse:read:grm-prd` to a Role, then the save succeeds. | Role editor | route test |
| AC26 | BR15 | Given an actor with `system:role:manage` and only `warehouse:read:gfg-sby`, when it adds `warehouse:read:grm-prd` to a Role, then the save is refused with 403 and the Role is unchanged. | Role editor | route test |
| AC27 | BR15 | Given the actor of AC26, when it adds `warehouse:read:gfg-sby` to a Role, then the save succeeds. | Role editor | route test |
| AC28 | BR15 | Given a system position with no keys, when it adds `warehouse:read:grm-prd` to a Role, then the save succeeds. | Role editor | route test |

QA scope: report needed: black box AC1–AC28, white box BR1–BR15.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Cross-scope read | An actor with only `warehouse:read:gfg-sby` requests the detail or the stock of `grm-prd` by slug | 404 `NOT_FOUND`; `grm-prd` is not in the list | BR4, S05 | AC4, AC12 | implemented |
| AB2 | Cross-scope write | The same actor, with `warehouse:update` or `warehouse:delete`, sends the slug `grm-prd` | 404; no row changes | BR6 | AC7 | implemented |
| AB3 | Scope by filter | The same actor sends a list search, sort, or trash filter that matches other Warehouses | Only Warehouses in its scope come back; the total counts only those | BR3 | list test | implemented |
| AB4 | Forged key | An administrator saves a Role with a key for a slug that does not exist, or a wildcard such as `warehouse:read:*` | Save refused; no pattern match grants access | BR10 | AC15, AC21, AC22 | implemented |
| AB5 | Privilege by delegation | An actor without `warehouse:read` and without the key of `grm-prd` gives `warehouse:read:grm-prd` to a Role | Save refused with 403 by the delegation rule | BR15 | AC26 | implemented |
| AB6 | Delete and re-create | An actor deletes `gfg-sby`, then creates a new Warehouse with the same name to inherit old keys | The delete is refused while a Role holds the key | BR11 | AC17 | implemented |
| AB7 | Stale token | A Role loses `warehouse:read:gfg-sby`; its account keeps using an old access token | The old token works until it expires, at most 900 s (`apps/api/src/config/env.ts:35`); the refreshed token has no key and gets 403. An act-as session is refused on the next request (`apps/api/src/middleware/auth.ts:36-52`) | S05 | auth test (refresh) | implemented |

## Release notes

- Before the release, list the Roles that hold `warehouse:update`, `warehouse:delete`, or
  `warehouse:restore` without `warehouse:read` and without a Warehouse key. Those Roles got the
  action before; they get 404 now (BR6). Read-only query per deployment database:
  `SELECT slug FROM roles WHERE permissions && ARRAY['warehouse:update','warehouse:delete','warehouse:restore'] AND NOT ('warehouse:read' = ANY(permissions)) AND NOT EXISTS (SELECT 1 FROM unnest(permissions) k WHERE k LIKE 'warehouse:read:%');`
  Give each listed Role `warehouse:read` or its Warehouse keys in the Role permission editor.
- A change of a Role's keys reaches a signed-in account at its next token refresh, at most
  900 s later (AB7).
- No migration. No environment variable.

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | No change: Warehouse keeps soft delete with `deleted_at` | The feature adds a guard (BR11), not a delete strategy |
| S01 | The warehouse read routes keep `requirePerm("warehouse:read", ...)` with a new option that also accepts one scoped key of that prefix | `requireAnyPerm` accepts only static keys; the name `requirePerm` keeps BSEC001 unchanged (`scripts/check-security-quality.ts:83`) |
| S05 | The row scope is applied in the service; out of scope answers 404 | A slug from the client must never read another Warehouse (BR4) |
| D10 | The stock table is paged: 25 per page, at most 100, with the item id as the last sort key | ASSUMPTION (Q18); same as the outlet stock view |
| S22 | The stock read has a rate limit, as the outlet stock view | It is an aggregate read per request |
| H06 | Additive contract only: new key, new schemas, longer key limit | No deployed client breaks ([api.md](api.md) → Contract changes) |
| – | No Prisma model and no migration | Keys live in `Role.permissions`; the roles table is small, so the BR11 lookup needs no index |
| – | A scoped key string, not a join table | User decision Q15; trade-off in [ADR 0008](../../../architecture/0008-scoped-permission-keys.md) |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | User request; Q1 |
| C2 | Actors, permissions, scope | Clear | User Q7, Q8, Q10, Q11, Q14, Q15; `permission.ts:7-30` |
| C3 | Scope and non-goals | Clear | User Q4, Q9 |
| C4 | Rules and examples | Clear | BR1–BR15, AC1–AC28 |
| C5 | Data, lifecycle, delete strategy | Clear | BR11; `warehouse.service.ts:230`; stock is read only |
| C6 | States and transitions | N/A | The feature adds no status |
| C7 | UX flow and list mode | Clear by ASSUMPTION | Q17, Q18 skipped; defaults below |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB7 |
| C9 | Integrations and background work | N/A | No job, sheet, storage, or integration API change |
| C10 | Non-functional, privacy, compliance | Clear | Read only; no personal data; Role saves already write the activity log |
| C11 | Impact on modules and the contract | Clear | Codebase findings → Affected |
| C12 | Terminology | Clear | Warehouse, RBAC, Role (Jabatan), Division: `docs/product-context.md` |
| C13 | Completion signal | Clear | AC1–AC28 |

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
  clean and restore need no extra rule.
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

## Ready

Ready: 2026-11-20, user — the Definition of Ready holds (`feature-discovery` step 7).

## Open questions

- None open. The key design is in [ADR 0008](../../../architecture/0008-scoped-permission-keys.md).
