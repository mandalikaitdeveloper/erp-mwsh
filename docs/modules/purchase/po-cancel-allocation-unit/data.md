# Purchase — PO cancel allocation unit — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/`.
This file shows the delta and the decisions, not every column type. Global ERD: `apps/api/docs/DATABASE.md`.

## Model

```mermaid
erDiagram
    PURCHASE_ORDER_ITEM ||--o{ PO_WORK_ORDER_ALLOCATION : "holds"
    RM_WORK_ORDER ||--o{ PO_WORK_ORDER_ALLOCATION : "is allocated"
    PURCHASE_ORDER_ITEM {
        string id PK
        decimal ordered_qty "line unit"
        decimal cancelled_qty "line unit"
        decimal manual_qty "line unit"
        decimal item_unit_ratio_n "item qty of one line unit, numerator"
        decimal item_unit_ratio_d "denominator"
    }
    PO_WORK_ORDER_ALLOCATION {
        string id PK
        int work_order_id FK
        string po_item_id FK
        decimal allocated_qty "item unit"
        decimal cancelled_qty "item unit"
        decimal cancelled_line_qty "line unit, running total, new"
    }
    PO_ALLOCATION_CANCEL_REPAIR {
        string id PK
        string allocation_id "snapshot, no FK, unique"
        int work_order_id "snapshot, no FK"
        string po_item_id "snapshot, no FK"
        decimal old_cancelled_qty
        decimal new_cancelled_qty
        decimal ratio_n
        decimal ratio_d
        datetime repaired_at
    }
```

## Models

| Prisma model (table) | Change | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `POWorkOrderAllocation` (`po_work_order_allocations`) | `cancelled_qty` keeps its name and scale; its unit is the item unit, like `allocated_qty` (BR1). New column `cancelled_line_qty numeric(18,2)` NOT NULL default 0: the running total of the allocation cancels in the PO line unit (BR2). The PO cancel adds to it and derives `cancelled_qty` from it (BR4). A close stores `cancelled_qty = allocated_qty` on a closed allocation and adds its share to `cancelled_line_qty` (BR7) | New CHECK `po_work_order_allocations_cancelled_line_check`: `cancelled_line_qty >= 0`. The existing CHECK `po_work_order_allocations_quantity_check` (`cancelled_qty <= allocated_qty`) stays and still holds. The upper bound of a partial cancel lives in the service (Data rules) | none new | planned |
| `POAllocationCancelRepair` (`po_allocation_cancel_repairs`) | New. One row per allocation that the repair migration changed (BR12). A snapshot with **no foreign key** (R30): `allocation_id varchar(36)`, `work_order_id int`, `po_item_id varchar(36)` (copies of the ids), `old_cancelled_qty numeric(18,2)`, `new_cancelled_qty numeric(18,2)`, `ratio_n`, `ratio_d` (copies of the line ratio), `repaired_at timestamp(3)` | Unique `(allocation_id)`: the repair runs once. CHECK `old_cancelled_qty >= 0` and `new_cancelled_qty >= 0` (a ratio below 1 is possible, so no order between the two values) | `@@index([po_item_id])`, `@@index([work_order_id])` | planned |

Facts that are **derived, not stored**:

- `active_line_qty` of an allocation (BR5, A31): `max(0, floor2(allocated_qty × d / n) − cancelled_line_qty)`, with the
  exact helpers of `@erp/shared/lib/unit-ratio` and factor 1 for a line without a ratio. The PO detail read computes it.
- `active_qty` of an allocation stays `allocated_qty − cancelled_qty`, in the item unit (`po.service.ts:255`).

## Normalization

| Table | Key | Dependencies | Form |
|---|---|---|---|
| `po_work_order_allocations` | `id` | `cancelled_line_qty` depends on the allocation: it is the sum of its cancels. `cancelled_qty` is derived from it and from the line ratio, and stays stored on purpose: every reservation query reads it (`fetchReservedByWorkOrder`, `po.service.ts:960-979`), and a closed allocation stores `allocated_qty`, which no formula of `cancelled_line_qty` gives | 3NF with one documented denormalization |
| `po_allocation_cancel_repairs` | `id`; `allocation_id` unique | The old and the new value, the ratio, the ids, and the time are facts of the repair. They are copies on purpose: the allocation row holds only the new value afterwards and may be deleted later | BCNF |

## Delete strategy (D11)

| Model | Strategy | Retention | Reason |
|---|---|---|---|
| `POAllocationCancelRepair` | never delete | forever | The audit of the one-time repair (BR12). No FK, so it never blocks the delete of an allocation (an amend cut to 0, `amend.service.ts:512`) |
| `POWorkOrderAllocation` | unchanged | – | Hard delete with its draft or by an amend cut to 0, as today |

## Data rules

- **Running cancel total (R28).** `cancelled_line_qty` is in the PO line unit. The PO cancel is the only writer that adds
  to it. It runs under the PO row lock and the WO row locks, and writes `cancelled_line_qty` and `cancelled_qty` in one
  statement. After a partial cancel the exact value `cancelled_line_qty × n / d` is at most `allocated_qty`, and
  `cancelled_qty` is that value rounded half up to 2 decimals, or `allocated_qty` when the two are equal (BR3, BR4).
- **Close (RA1, RB1).** A closed allocation stores `cancelled_qty = allocated_qty`. Its `cancelled_line_qty` can exceed
  the line equivalent of `allocated_qty` by at most 0.01 line unit. A partly filled allocation of a close keeps the rule
  of the partial cancel: its share is rounded down, so its exact value stays at or below `allocated_qty`
  ([flow.md](flow.md#po-cancel-and-the-allocation-unit) part 8).
- **Readers.** No reader derives `cancelled_qty` again from `cancelled_line_qty`. `active_line_qty` gives 0 for a closed
  allocation. The manual part of the cancel and of the amend reads `Σ cancelled_line_qty` of the line. The amend cut reads
  the larger of the stored `cancelled_qty` and the rounded-up exact cancel, never below 0 (BR10). The repair migration and
  the rehearsal read data from before the first close.
- **Writers.** The writers of `po_work_order_allocations` are the draft create and replace (`po.service.ts`), the amend
  (`amend.service.ts:498-512`), the cancel, and the draft delete. Only the cancel writes `cancelled_qty` and
  `cancelled_line_qty`. A new allocation starts with both at 0. The plan lists each writer (CodeGraph) and proves it.
- **Fixtures (L137, L144).** The repair table has no FK, so `resetDatabase()` deletes it in any order. Grep
  `po_work_order_allocations` and `cancelled_qty` in `scripts/`, the seeds, and the test fixtures before the
  migration task. Known fixtures that write the allocation `cancelled_qty`: `apps/api/src/test/purchase/po/po-item-qc.fixture.ts`,
  `apps/api/src/test/purchase/po/candidates/prodev-source.fixture.ts`.

## Migration notes

Production data stays: `migrate deploy` only, never a reset. Two migrations, both data-preserving. Their timestamps sort
after `20261223100000_qc_internal_delivery_note_repair` (the newest on the base `72f15a9da9`) and so after
`20261214140000_po_qc_item_key`, which adds the ratio columns (R29). The migrations of `feature/recommendation-approval-v3`
sort after both (merge order, user 2026-12-24).

1. **Migration 1, `<ts1>_po_allocation_cancel_line_qty`, one transaction.**
   1. `ADD COLUMN cancelled_line_qty numeric(18,2) NOT NULL DEFAULT 0` on `po_work_order_allocations`.
   2. `UPDATE ... SET cancelled_line_qty = cancelled_qty` for every row. The old writer was the only writer, and it
      stored each cancel as sent, in the line unit, so the stored `cancelled_qty` of every row is its running total in
      the line unit (R28).
   3. `ADD CONSTRAINT po_work_order_allocations_cancelled_line_check CHECK (cancelled_line_qty >= 0)`. It accepts
      every old row, because the old CHECK holds `cancelled_qty >= 0` (L548).
   4. `CREATE TABLE po_allocation_cancel_repairs` with its unique index, its two indexes, and its CHECK, no FK (R30).
2. **Migration 2, `<ts2>_po_allocation_cancel_repair`, own file, after migration 1, one transaction (BR12, Q40).**
   1. Select every allocation whose PO line has a ratio (`item_unit_ratio_n` and `_d` not null) with `n / d` other than
      1 and `cancelled_line_qty > 0`. Lock the rows (`FOR UPDATE`).
   2. For each, compute the exact value `cancelled_line_qty * n / d`. When any exact value is above `allocated_qty`,
      `RAISE EXCEPTION` with the allocation ids, and change nothing. Otherwise the new `cancelled_qty` is the exact value
      rounded half up to 2 decimals, and it is `allocated_qty` when the two are equal (BR4).
   3. Insert one `po_allocation_cancel_repairs` row per allocation (ids, old value, new value, ratio, time), update
      `cancelled_qty` (`cancelled_line_qty` stays: it holds the old running total), and `RAISE NOTICE` with the row
      count.
   4. A line without a ratio (an old RM line) or with the ratio 1/1 (a line of the item migration,
      `stage-item-keys.ts:85`) is not touched. On a database where no such line exists, migration 2 finds 0 rows and
      ends normally. The name of migration 2 sorts after migration 1 and after `20261214140000_po_qc_item_key`; a
      migration test asserts both orders. No step tests for a missing column.
3. **Runs once.** Both run before the new API starts. Until then every stored `cancelled_qty` is in the unconverted
   form, because the old writer was the only writer, so no row is converted twice.
4. **Rehearsal** on a clone of a production dump (never on a server) after the item release 1 migrations: the row count
   of migration 2, the sum of the allocation `cancelled_qty` before and after, no allocation with `cancelled_qty` above
   `allocated_qty`, and the lines with a negative manual part (`manual_qty − (cancelled_qty − Σ cancelled_line_qty) < 0`,
   Q-R23b): count and list each PO slug and line. No stored value changes for those lines.
5. **Deploy order.** Stop the API and the worker, run `migrate deploy` (migrations 1 and 2), start the new API. Deploy the
   API and the web together ([api.md](api.md#contract-changes)).
6. **Merge rule (L138).** After a merge of `staging` into this branch, rename an unmerged migration whose name sorts
   before the newest `staging` migration.
