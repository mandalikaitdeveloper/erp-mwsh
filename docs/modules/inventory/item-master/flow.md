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
| Create FG item (form, builder, import) | any `ItemStatus`, default `ACTIVE` (as `fg.schema.ts:36` today, minus the removed values) | `inventory:fg:write` | — | implemented |
| Create RM item (form, import) | `ACTIVE` | `inventory:rm:write` | — | implemented |
| Status change, bulk status | any → any `ItemStatus` (today's FG endpoints accept every value) | write key of every active role (IM5) | Prodev BR12 (IM12), after the item lock (IM4) | implemented |
| Prodev projection create | `NEW_LAUNCHING` | Prodev keys | Prodev rules | implemented |
| Prodev finish | `NEW_LAUNCHING` → `ACTIVE` | Prodev finish key only: an exception to IM5. It is safe because a Prodev member stays FG-only (IM12): the backfill checks it (BF-P10), adoption takes only items without an active RM role, adding the RM role to an open member is refused, and finish re-checks under the item lock that no RM role is active (409 otherwise) | Prodev rules | implemented |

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
    Op->>API: stop the API (no new request, no new enqueue)
    Op->>API: let the old worker drain every queue, discard a job that fails during the drain
    Op->>API: stop the old worker, delete the import preview keys in Redis, obliterate the remaining old jobs
    Op->>DB: back up the database
    Op->>DB: prisma migrate deploy: new tables, preconditions (BF-P1..BF-P12), backfill, FK retarget
    Op->>DB: run the reconciliation queries (RC1..RC8), stop and restore on a mismatch
    Op->>API: start the new API and worker build
```

The same sequence runs first on a copy of production. Its run log goes to the plan ledger.

No job of the old build runs on the new build. An import preview made before the release is gone; the user uploads the file again (AC17). Reason: an import sets absolute balances (`inventory/rm/stock/import/bulk/bulk.upsert.ts:6,110-112`) and reads its preview from Redis at execute (`rm-stock-import.worker.ts:30-41`), so an old job could overwrite a merged balance.

## Roles

```mermaid
sequenceDiagram
    actor U as Editor
    participant A as apps/api
    U->>A: POST /inventory/fg/:slug/rm-role (or /inventory/rm/:slug/fg-role)
    A->>A: requirePerm write key of the added role
    A->>A: transaction: lock the item (IM4), read the roles, refuse a trashed item
    A->>A: guards (table below), insert the role row, or clear removed_at
    A->>A: logActivity, refresh both views (IM20)
    U->>A: DELETE /inventory/fg/:slug/rm-role
    A->>A: requirePerm delete key of the removed role, lock the item, read the roles
    A->>A: guards, set removed_at
```

| Operation | Refused when | Rule |
|---|---|---|
| Add FG role | the item has a fractional obligation (below) | IM9 |
| Add RM role | the item is an open Prodev member (members stay FG-only); the actor lacks fragrance access and the item has a stored fragrance supplier link (re-activation) | IM12, IM19 |
| Remove FG role | it is the last active role; the item is a Prodev member under BR12; the item is the header of a recipe used by an open Prodev projection; an open PO line has an FG warehouse destination; an open QC lot of the item (any destination, IM10) or an open handover with `destination_kind = FG` | IM6, IM10, IM12 |
| Remove RM role | it is the last active role; a `HOLD` balance is nonzero; a QC lot of the item is open; an open PO line or an open Work Order uses it; a live FG recipe uses it as a component; the actor lacks fragrance access and the item has a stored fragrance supplier link | IM6, IM10, IM19 |

### Fractional obligation

One predicate for Add FG (IM9), BF-P11, and AC15. An item has a fractional obligation when any of these holds:
- an `item_stocks` balance or an `item_issuances` quantity is fractional;
- an open PO line has a fractional ordered, cancelled, or remaining quantity;
- a QC incoming lot, count, or handover of the item is not final and has a fractional quantity;
- a QC issue event of the item can still be reversed (settlement included, `qc/issue/issue.service.ts:609-631`) and has a fractional quantity.

A whole quantity in an open document does not block Add FG. After the FG role is active, PO amend and cancel, and every QC write, refuse a fractional quantity under the item lock (IM9).

A removed role keeps its child rows. Readers of a role ignore an item whose role row has `removed_at`. QC document creation locks the item (IM4) and requires a role item, so a role removal and a new QC document cannot both pass. PO line creation locks the item and refuses only a trashed or `DISCONTINUE` item (IM15); any item kind is valid.

## Locks

1. Domain and document locks (unchanged). QC paths lock their QC rows first, in one global order: incomings and lots, then the issue or handover row. `lockIssueWithLots` locks the lots and their incomings, then the issue row. `lockHandoverWithLots` locks the lots, then the handover row.
2. Warehouse row `FOR SHARE`, outlet rows `FOR SHARE` (unchanged). In QC, every path that posts stock locks the warehouse before the items: receive, count record, QC decision, issue create, issue return. The QC order is QC rows → warehouse → item → balance (CODE review r1 F2).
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
| Own demand | its own gross FG forecast (line multiplier 1) | the stored RM forecast (as PS5 today) | n/a: a Prodev member stays FG-only (IM12) |
| Other demand | BOM need of other FG recipes that use it | — | BOM need of Prodev members whose recipe uses it |
| Usage history (RM engine run, safety, "Riwayat Pemakaian") | — | own `item_issuances` + BOM consumption of other FG recipes. The ignored self recipe line (IM14) adds nothing, so no sale counts twice. Today `fetchBomSalesMap` returns an empty map without a recipe (`rm-forecast.bom.shared.ts:20-33`); it gains the own-issuance term | — |
| Safety | its own FG safety line, one time | stored RM safety | Prodev rules |
| Stock | its item balance, GOOD outside QC warehouses, once | same | same pool as today |

Anchor groups (Kertas Tester): a member is an item with both roles. BR7 and BR14 use line multiplier 1. BR8 member stock = the member item balance.

## Refresh both views (IM20)

A mutation of a shared field, a status, Trash, restore, a role add or removal, or an import:
- invalidates the FG and RM web query roots (`fg.queries.ts`, `rm.queries.ts`) and the forecast roots;
- compares the roles before and after the mutation: an upsert job for each active role, a delete job for each role that the mutation removed or trashed (`inventory/fg/sheet/sheet.service.ts:45-71`).

At the release, a one-time rekey job rewrites both sheets from `items`, so the rows keyed by an old RM slug of a merged pair are replaced (`inventory/rm/sheet/sheet.service.ts:53-58`).

## Jobs and cross-module calls

| Name | Queue (`src/config/queue.ts`) | Trigger | Lock / idempotency key | Retry | Status |
|---|---|---|---|---|---|
| Item retention | new repeatable job (name in the plan) | daily | Redis `SET NX` per run | `backend-jobs` retention pattern | implemented |
| FG import, RM import | existing queues | upload | existing locks + item lock (IM4) | existing | implemented |
| FG sheet sync, RM sheet sync | existing queues | IM20 | existing locks | existing | implemented |
| FG stock import, RM stock import | existing queues | upload | existing locks; ledger | existing | implemented |
| Issuance import FG, RM | existing queues | upload | existing locks + item lock (IM9) | existing | implemented |

## PO receipt by item kind (IM25)

| Item kind | Receipt path |
|---|---|
| Role item (RM, FG, or both) | QC Incoming → lots → QC decision → handover → `item_stocks` (unchanged path, FG warehouse destination when the item has the FG role) |
| General item | The receipt marks the line received. No QC Incoming, no lot, no `item_stocks` posting, no movement |

The receipt service reads the item kind under the item lock (IM4), never from the request (AB16).

General line receipt (IM25):
- Entry: `POST /api/app/purchase/po/:slug/general-receipts` with the lines and quantities and an `idempotency_key` (S11). Only lines of general items are accepted.
- Locks: the PO row first, then the items (IM4).
- It writes a purchase receipt and its receipt items with no lot and no movement. A quantity above the remaining quantity is refused. Partial receipts are allowed.
- The PO status counts general lines by their receipt items and role lines by their QC path (mixed PO).
- Reversal: `POST /api/app/purchase/po/:slug/general-receipts/:receipt_slug/reverse` with a `reason` and an `idempotency_key` (S11). It locks the PO, then the receipt row, checks that the receipt is not reversed (409 otherwise, D12), marks it reversed, and reopens the remaining quantity. One effect per receipt; a replay returns the first result. It posts no stock, unlike the legacy reversal (`purchase/po/receipt/receipt.service.ts:363-408`).
- Permission: the existing receive and reverse keys of the PO category (`purchase:po:{fragrance,import,local}:receive` and `:reverse`), with the category check in the service, as the current receipt route. No new key.
- UI: the PO detail shows a "Terima" action on general lines and a "Batalkan penerimaan" action on each general receipt (ConfirmDialog with a reason). Role lines keep the QC path.
