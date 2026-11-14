# Inventory — Item master — Flows

## Status

```mermaid
stateDiagram-v2
    [*] --> ACTIVE: create (FG or RM editor)
    [*] --> NEW_LAUNCHING: Prodev projection creates the FG item
    NEW_LAUNCHING --> ACTIVE: Prodev "Selesai Proyeksi"
    ACTIVE --> DISCONTINUE: status change (IM5)
    DISCONTINUE --> ACTIVE: status change (IM5)
```

Effects per status (user decision D12):

| Status | FG forecast | RM Recommendation | New PO line | Issuance and stock postings |
|---|---|---|---|---|
| `ACTIVE` | yes | yes | yes | yes |
| `NEW_LAUNCHING` | no (Prodev forecast) | no (Prodev Recommendation) | yes | yes |
| `DISCONTINUE` | no | no | no (IM15) | yes: the remaining stock can still go out |

| Transition | Who | Guard | Side effects | Status |
|---|---|---|---|---|
| any → `ACTIVE` / `DISCONTINUE` | write key of every role of the item (IM5) | item live; Prodev BR12 protection as today | activity log; `items.updated_at` (integration incremental sync) | planned |
| `NEW_LAUNCHING` → `ACTIVE` | Prodev finish | Prodev rules | as today, on `items` | planned |

## Create an item

```mermaid
sequenceDiagram
    actor U as FG or RM editor
    participant W as apps/web
    participant A as apps/api
    U->>W: fill the FG or RM form; tick "Juga dibeli sebagai RM" / "Juga dijual sebagai FG"
    W->>A: POST /api/app/inventory/fg (or /rm) with the role fields
    A->>A: requirePerm write key of the menu; check the write key of the second role when ticked (IM6)
    A->>A: one prisma.$transaction: insert items, insert role row(s); P2002 on code → 409
    A->>A: logActivity
    A-->>W: 201 with the item and its roles
```

## Add or remove a role

```mermaid
sequenceDiagram
    actor U as Editor
    participant A as apps/api
    U->>A: POST /inventory/fg/:slug/rm-role (or /inventory/rm/:slug/fg-role)
    A->>A: requirePerm write key of the added role
    A->>A: transaction: SELECT items … FOR UPDATE (level 3); refuse a missing or trashed item
    A->>A: insert the role row; P2002 → 409 "role exists"
    A->>A: logActivity
    U->>A: DELETE /inventory/fg/:slug/rm-role
    A->>A: requirePerm delete key of the removed role; lock the item row
    A->>A: refuse the last role; delete the role row; P2003 → 409 (IM7)
```

## Locks

Stock posting lock order (`apps/api/src/lib/stock-ledger.ts`), changed at level 3 only:

1. Domain and document locks (unchanged).
2. Warehouse row `FOR SHARE`, outlet rows `FOR SHARE` (unchanged).
3. The `items` row `FOR UPDATE`. Role add and role removal take the same lock. The ledger reads the role rows after this lock and checks IM9, IM10, and IM11.
4. `item_stocks` rows in `item_id`, `location_id`, `stock_condition`, `period_month` order.

A pair took two level-3 locks in two tables before. A dual-role item now takes one.

## QC handover of an item with both roles

The PO destination rules of [QC handover to FG](../../qc/handover-to-fg/README.md) BR1, BR3, BR4, and BR6 stay. BR2 reads "every PO item has the FG role" instead of "has a paired FG".

```mermaid
sequenceDiagram
    participant Q as QC handover receive
    participant L as stock-ledger
    Q->>L: lock the item (level 3)
    Q->>L: item −qty GOOD at the QC warehouse
    Q->>L: item +qty GOOD at the FG warehouse (whole quantity, IM9)
    Note over Q,L: same item on both lines; no pair read, no FG id to store
```

Reverse posts the same two lines with the signs swapped. Old handover rows keep their `qc_handover_items.fg_id` as history.

## RM planning of an item with both roles

| Input | Before | After |
|---|---|---|
| Need | Paired FG gross forecast through the 1:1 recipe line (PS4) | The item's own gross FG forecast + BOM need from other FG recipes (IM13) |
| Stock | RM stock + paired FG stock × line multiplier when the setting is on (PS3) | The item balance, GOOD outside QC warehouses, counted once |
| Anchor member (Kertas Tester) | Paired FG stock × recipe multiplier (anchor BR8) | The member item balance |

## Cutover per phase

```mermaid
flowchart LR
    P1["P1 items, roles, categories, status"] --> P2["P2 item_stocks, item_issuances, movements, ledger"]
    P2 --> P3["P3 forecast, recipe, RM planning, discontinue"]
    P3 --> P4["P4 prodev, purchase, QC, outlet, integration, warehouse"]
    P4 --> P5["P5 freeze check, remove pair code paths; old tables stay"]
```

Each phase: preconditions → backfill migration → switch reads and writes → freeze check (IM16) → phase gate (impact checklist §2). The old tables of a phase stop receiving writes at its cutover.

## Jobs and cross-module calls

| Name | Queue (`src/config/queue.ts`) | Trigger | Lock / idempotency key | Retry | Status |
|---|---|---|---|---|---|
| Item retention | new repeatable job (name in the plan) | daily | Redis `SET NX` per run | per `backend-jobs` retention pattern | planned |
| FG import, RM import | existing queues | upload | existing locks | existing | planned: write `items` + role rows |
| FG sheet sync, RM sheet sync | existing queues | existing | existing locks | existing | planned: read and write `items` + role rows |
| FG stock import, RM stock import | existing queues | upload | existing locks | existing | planned: post to `item_stocks` through the ledger |
| Issuance import FG, RM | existing queues | upload | existing locks | existing | planned: write `item_issuances` |
