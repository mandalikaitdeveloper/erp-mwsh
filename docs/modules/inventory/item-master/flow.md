# Inventory — Item master — Flows

## Status

```mermaid
stateDiagram-v2
    [*] --> ACTIVE: create FG or RM item
    [*] --> NEW_LAUNCHING: Prodev projection creates the FG item
    ACTIVE --> DISCONTINUE: status change (IM5)
    DISCONTINUE --> ACTIVE: status change (IM5)
    ACTIVE --> NEW_LAUNCHING: status change (IM5)
    NEW_LAUNCHING --> ACTIVE: Prodev finish, or status change (IM5)
    NEW_LAUNCHING --> DISCONTINUE: status change (IM5)
    DISCONTINUE --> NEW_LAUNCHING: status change (IM5)
```

Create and transitions:

| Path | Allowed values | Permission | Guard | Status |
|---|---|---|---|---|
| Create FG item (form, builder, import) | any `ItemStatus`, default `ACTIVE` (as `fg.schema.ts:36` today, minus the removed values) | `inventory:fg:write` | — | planned |
| Create RM item (form, import) | `ACTIVE` | `inventory:rm:write` | — | planned |
| Status change, bulk status | any → any `ItemStatus` (today's FG endpoints accept every value) | write key of every active role (IM5) | Prodev BR12 (IM12), after the item lock (IM4) | planned |
| Prodev projection create | `NEW_LAUNCHING` | Prodev keys | Prodev rules | planned |
| Prodev finish | `NEW_LAUNCHING` → `ACTIVE` | Prodev finish key only: an exception to IM5, because the item has the FG role only while it is a Prodev member | Prodev rules | planned |

Effects (user decision D12):

| Status | FG forecast | RM Recommendation | New PO line | Issuance and stock postings |
|---|---|---|---|---|
| `ACTIVE` | yes | yes | yes | yes |
| `NEW_LAUNCHING` | no (Prodev forecast) | no (Prodev Recommendation) | yes | yes |
| `DISCONTINUE` | no | no | no (IM15) | yes |

A status change updates `items.updated_at` (integration incremental sync).

## Release

P1–P4 are implementation and review slices on the branch. Production gets one release (user decision, review r1 F1):

```mermaid
sequenceDiagram
    participant Op as Operator
    participant API as API + worker
    participant DB as Postgres
    Op->>API: stop the API and the worker (no writer runs)
    Op->>DB: back up the database
    Op->>DB: prisma migrate deploy: new tables, preconditions (BF-P1..P7), backfill, FK retarget
    Op->>DB: run the reconciliation queries (RC1..RC8); stop and restore on a mismatch
    Op->>API: start the new API and worker build
```

The same sequence runs first on a copy of production. Its run log goes to the plan ledger.

## Roles

```mermaid
sequenceDiagram
    actor U as Editor
    participant A as apps/api
    U->>A: POST /inventory/fg/:slug/rm-role (or /inventory/rm/:slug/fg-role)
    A->>A: requirePerm write key of the added role
    A->>A: transaction: lock the item (IM4); read the roles; refuse a trashed item
    A->>A: guards (table below); insert the role row, or clear removed_at
    A->>A: logActivity; refresh both views (IM20)
    U->>A: DELETE /inventory/fg/:slug/rm-role
    A->>A: requirePerm delete key of the removed role; lock the item; read the roles
    A->>A: guards; set removed_at
```

| Operation | Refused when | Rule |
|---|---|---|
| Add FG role | the item has a fractional `item_stocks` or `item_issuances` quantity | IM9 |
| Add RM role | — | — |
| Remove FG role | it is the last active role; the item is a Prodev member under BR12; the item is the header of a recipe used by an open Prodev projection | IM6, IM12 |
| Remove RM role | it is the last active role; a `HOLD` balance is nonzero; a QC lot of the item is open; an open PO line or an open Work Order uses it; a live FG recipe uses it as a component | IM6, IM10 |

A removed role keeps its child rows. Readers of a role ignore an item whose role row has `removed_at`.

## Locks

1. Domain and document locks (unchanged).
2. Warehouse row `FOR SHARE`, outlet rows `FOR SHARE` (unchanged).
3. Item rows `FOR UPDATE`, **all item ids of the operation sorted ascending, in one statement**, before any other item-level read. This covers stock postings, issuance writes, role add and removal, status, bulk status, Trash, restore, clean Trash, imports, recipe save (header and every component), Prodev writes, and PO line writes. After the lock, read the roles and check permissions and guards (IM4).
4. `item_stocks` rows in `item_id`, `location_id`, `stock_condition`, `period_month` order.

The recipe save today locks the FG, then each material (`forecast/recipe/recipe.service.ts:167,177`). It moves to step 3, so recipe A → B and recipe B → A cannot deadlock.

## QC handover

New handovers (after the release): QC handover to FG BR1, BR3, BR4, and BR6 stay. BR2 reads "every PO item has the FG role".

```mermaid
sequenceDiagram
    participant Q as Handover receive
    participant L as stock-ledger
    Q->>L: lock the item (step 3)
    Q->>L: item −qty GOOD at the QC warehouse
    Q->>L: item +qty GOOD at the FG warehouse (whole quantity, IM9)
```

Handovers received before the release: the reverse reads the stored `qc_handover_items.fg_id` and the RM id of the lot, maps both through `item_legacy_refs`, and posts those items (IM18, AC10). It never reads the current pair.

## RM planning

Demand and stock of a dual-role item (IM13):

| Input | `FG_BOM` mode | `RM_ENGINE` mode | Prodev |
|---|---|---|---|
| Own demand | its own gross FG forecast (line multiplier 1) | the stored RM forecast (as PS5 today) | its Prodev forecast while `NEW_LAUNCHING`; Prodev Recommendation lists it as an item with the RM role, also without a recipe |
| Other demand | BOM need of other FG recipes that use it | — | BOM need of other Prodev members |
| Safety | its own FG safety line, one time | stored RM safety | Prodev rules |
| Stock | its item balance, GOOD outside QC warehouses, once | same | same pool as today |

Anchor groups (Kertas Tester): a member is an item with both roles. BR7 and BR14 use line multiplier 1. BR8 member stock = the member item balance.

## Refresh both views (IM20)

A mutation of a shared field, a status, Trash, restore, a role add or removal, or an import:
- invalidates the FG and RM web query roots (`fg.queries.ts`, `rm.queries.ts`) and the forecast roots;
- enqueues the FG sheet sync when the item has the FG role, and the RM sheet sync when it has the RM role.

## Jobs and cross-module calls

| Name | Queue (`src/config/queue.ts`) | Trigger | Lock / idempotency key | Retry | Status |
|---|---|---|---|---|---|
| Item retention | new repeatable job (name in the plan) | daily | Redis `SET NX` per run | `backend-jobs` retention pattern | planned |
| FG import, RM import | existing queues | upload | existing locks + item lock (IM4) | existing | planned |
| FG sheet sync, RM sheet sync | existing queues | IM20 | existing locks | existing | planned |
| FG stock import, RM stock import | existing queues | upload | existing locks; ledger | existing | planned |
| Issuance import FG, RM | existing queues | upload | existing locks + item lock (IM9) | existing | planned |
