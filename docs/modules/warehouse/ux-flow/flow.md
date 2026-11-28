# Warehouse UX and flow revision — Flows

Slice 1 items (BR1–BR12, BR23–BR25) are `implemented` ([plan slice 1](../../../plans/2026-11-28-warehouse-ux-flow-slice-1.md)); slice 2 items (BR13–BR22) are `implemented` ([plan slice 2](../../../plans/2026-11-29-warehouse-ux-flow-slice-2.md)). The transfer and opname state machines do not change (README BR19); see
[transfer flow](../transfer/flow.md) and [stock-opname flow](../stock-opname/flow.md). This file adds
the derived "next step" of each state, the "Perlu Tindakan Saya" filter, and the Outlet supply save.

## Next steps — transfer (BR16, BR18)

One function in `transfer/internal/transfer-next-steps.shared.ts` (API, approved suffix) gives the open steps of one transfer for
one actor. The T6 free-difference condition reads one tagged `$queryRaw` id query limited to the actor's destination
Warehouses and capped at 5000 ids, with a logged warning above the cap (be security SEC-1, CODE be r3 F1). The list filter `status_group=my_tasks` applies the same conditions in SQL
(one query, no loop per row). A test compares the two on the same fixtures.

| # | Code | Condition on the transfer | Key | Side (scope) | Actor rule | Label | Peran |
|---|---|---|---|---|---|---|---|
| T1 | `SUBMIT` | `DRAFT` | `warehouse:transfer:write` | source | the actor created the transfer (A2) | Ajukan draft | Staf Gudang |
| T2 | `PREPARE` | `PACKING_LIST` | `warehouse:transfer:prepare` | source | – | Siapkan barang | Staf Gudang |
| T3 | `REQUEST_SEND` | `PREPARED` | `warehouse:transfer:prepare` | source | – | Ajukan persetujuan kirim | Staf Gudang |
| T4 | `APPROVE_SEND` | `PENDING_SEND_APPROVAL` | `warehouse:transfer:approve-send` | source | the actor has no `PREPARE` or `REQUEST_SEND` event on the transfer (transfer BR6) | Setujui kirim | Kepala Gudang |
| T5 | `SEND` | `READY_TO_SEND` | `warehouse:transfer:send` | source | – | Kirim barang | Staf Gudang |
| T6 | `RECEIVE` | `IN_TRANSIT`; no receipt check is `PENDING_APPROVAL`; one line has a free difference above 0 | `warehouse:transfer:receive` | destination | – | Catat penerimaan | Staf Gudang |
| T7 | `APPROVE_RECEIPT` | `IN_TRANSIT`; a receipt check is `PENDING_APPROVAL` | `warehouse:transfer:approve-receive` | destination | the actor did not enter that check (transfer BR13) | Setujui penerimaan | Kepala Gudang |
| T8 | `APPROVE_LOSS` | `IN_TRANSIT`; a loss is `PENDING` | `warehouse:transfer:approve-loss` | destination | the actor did not record that loss and entered no receipt check of the transfer (transfer BR17) | Setujui kehilangan | Kepala Gudang |
| T9 | `CONFIRM_RETURN` | `IN_TRANSIT`; a return is `PENDING` | `warehouse:transfer:send` | source | – | Konfirmasi retur | Staf Gudang |

Free difference of a line = `sent_qty` − `received_qty` − `returned_qty` − `lost_qty` −
`pending_qty` (transfer README). An `IN_TRANSIT` transfer can have several open steps at once (for
example T7 and T9). `COMPLETED` and `CANCELLED` have none.

`can_act` of a step is true when the actor holds the key, the side Warehouse is in the actor's scope
(`warehouseScopeOf`, transfer BR28), and the actor rule allows it. `reason` takes the first failing
check in that order: `NO_PERMISSION`, `OUT_OF_SCOPE`, `ACTOR_RULE`. A system position passes the key
and the scope checks and not the actor rule, as on the server.

`status_group=my_tasks` = transfers with at least one step whose `can_act` is true. Sort and paging
are the same as the other tabs. The filter also keeps the read scope of transfer BR31: a step side in
scope implies it.

## Next steps — stock opname (BR20, BR21)

| # | Code | Condition on the opname | Who | Label | Peran |
|---|---|---|---|---|---|
| S1 | `START` | `PLANNED`; today (Asia/Jakarta) ≥ `scheduled_on` | the PJ (opname BR7) | Mulai hitung | PJ |
| S2 | `COUNT` | `COUNTING` | the PJ | Isi dan selesaikan hitungan | PJ |
| S3 | `POST` | `COUNTED` | the PJ | Posting hasil | PJ |
| S4 | `DECIDE` | `WAITING_APPROVAL` | `warehouse:opname:approve`, Warehouse in scope, not the PJ (opname BR18) | Setujui atau kembalikan | Kepala Gudang |

A `PLANNED` opname before its date has one step S1 with `can_act` false and `reason` `NOT_YET` (the
card reads "Dijadwalkan <tanggal>, PJ <nama>"). For S1–S3, `can_act` is true only for the PJ account.
A system position that is not the PJ gets `can_act` false on S1–S3 in the list filter, so its
"Perlu Tindakan Saya" holds only S4 rows; the detail still shows the server buttons of opname BR7 for it.

`view=my_tasks` = opname with one step whose `can_act` is true. `view=active` = status `COUNTING`,
`COUNTED`, or `WAITING_APPROVAL`.

## Badge count (BR17)

```mermaid
sequenceDiagram
  participant W as Web (sidebar)
  participant A as API /warehouse/my-tasks/count
  participant T as transfer my_tasks filter
  participant O as opname my_tasks filter
  W->>A: GET (page open, own action, window focus)
  A->>T: count (only with warehouse:transfer:read)
  A->>O: count (only with warehouse:opname:read)
  A-->>W: { transfer, opname }
```

The endpoint lives in the `warehouse` module. Each count is a function in the `*.shared.ts` file of
its feature folder (`transfer/transfer.shared.ts`, `stock-opname/stock-opname.shared.ts`), and the
list filter uses the same function (AB3). Transfer and stock-opname are folders of the top-level
feature `warehouse`, so archunit S1 allows the import (`apps/api/src/test/arch/slices.arch.test.ts:3-20`).

## Outlet supply save from Detail Gudang (BR8–BR12)

`PUT /api/app/warehouse/:slug/outlet-supplies`, one transaction:

1. Lock the Warehouse row `FOR SHARE`. Check: exists in the actor's scope (else 404), not in the
   trash, type `FINISH_GOODS` (else 400). `FOR SHARE` blocks a soft delete and a type or role change of
   this Warehouse, which take `FOR UPDATE` (`warehouse.service.ts:330`, `:561`). It does not block the
   `FOR KEY SHARE` that a foreign key insert into `outlet_warehouses` takes, so "Tambah Outlet" (BR23) can
   still write a row that names this Warehouse.
2. Resolve `outlet_slugs` in one query. A missing or deleted Outlet → 400 naming it.
3. Compute `added` = next − current and `removed` = current − next of this Warehouse.
4. Lock the Outlet rows of `added ∪ removed` `FOR UPDATE` in sorted id order. The Outlet update
   locks the same row (`outlet.service.ts:180`), so the two writers run one after the other (BR12,
   AB4).

Lock order (D14). Every writer of `outlet_warehouses` takes the locks in this order: Warehouse rows
with a lock that does not conflict with `FOR KEY SHARE` (`FOR SHARE` here and in "Tambah Outlet", be security SEC-6),
then Outlet rows `FOR UPDATE` in sorted id order, then the row writes (whose foreign keys take
`FOR KEY SHARE` on the Warehouses). No writer holds an Outlet lock and then waits for a Warehouse lock
that conflicts with `FOR KEY SHARE`. Cases:

| T1 | T2 | Result |
|---|---|---|
| Detail Gudang W saves O (`FOR SHARE` W, then waits for O) | An Outlet update of O holds the O row (`FOR UPDATE`); it writes no supply row (BR23) | T2 commits, then T1 reads the rows of O. No deadlock |
| Detail Gudang W saves its Outlets (`FOR SHARE` W) | "Tambah Outlet" creates O9 with W (`FOR SHARE` W, then the insert → `FOR KEY SHARE` W) | Compatible locks; O9 is new, so T1 does not lock it unless it names O9 after the commit. A soft delete of W (`FOR UPDATE`) waits for either |
| Detail Gudang W1 saves O | Detail Gudang W2 saves O | Both take their own Warehouse `FOR SHARE`, then queue on O; the second reads the rows of the first |
| Detail Gudang W saves O | Soft delete or type change of W (`FOR UPDATE` W) | One waits for the other on W before any Outlet lock; the soft delete then sees the new rows (supply BR5 guard) |
5. Read the `outlet_warehouses` rows of those Outlets after the lock. Refuse with 400, naming each
   Outlet, when a removal leaves 0 rows or an addition makes 21 rows (BR10).
6. Per touched Outlet, compute its next list. The old order is the order of the integration supplier
   read: priority, then Warehouse name, then slug (it also orders equal priorities of old rows). The next
   list is the old order without this Warehouse when removed;
   the old order plus this Warehouse at the end when added. Write each touched Outlet with
   `deleteMany` of its rows and one `createMany` with priority = position + 1. For an Outlet in
   `primary_outlet_slugs` (BR25), this Warehouse goes first and the other Warehouses keep their old order after it. Unchanged Outlets are not written.
7. Activity log on the Warehouse; return the detail.

No step reads outside the transaction after the lock. No database constraint backs the 1..n order
(`data.md` → Constraints); the lock and the full rewrite keep it.

## Supply relation, one direction (BR7)

The dialog "Ubah Gudang yang Dipasok" is the only writer of the relation in the web app. The API
keeps `supplies_to_warehouse_slugs` and its locks (supply `flow.md` → Relation save) and drops
`supplied_from_warehouse_slugs` (api.md C2). The supply BR2, BR5, BR6, and BR8 checks do not change.
