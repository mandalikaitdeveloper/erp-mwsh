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
        decimal old_cancelled_line_qty
        decimal new_cancelled_line_qty
        decimal ratio_n
        decimal ratio_d
        datetime repaired_at
    }
```

## Models

| Prisma model (table) | Change | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `POWorkOrderAllocation` (`po_work_order_allocations`) | `cancelled_qty` keeps its name and scale; its unit is the item unit, like `allocated_qty` (BR1). New column `cancelled_line_qty numeric(18,2)` NOT NULL default 0: the running total of the allocation cancels in the PO line unit (BR2). The PO cancel adds to it and derives `cancelled_qty` from it (BR4). A close stores `cancelled_qty = allocated_qty` on a closed allocation and adds its share to `cancelled_line_qty` (BR7) | New CHECK `po_work_order_allocations_cancelled_line_check`: `cancelled_line_qty >= 0`. The existing CHECK `po_work_order_allocations_quantity_check` (`cancelled_qty <= allocated_qty`) stays and still holds. The upper bound of a partial cancel lives in the service (Data rules) | none new | implemented |
| `POAllocationCancelRepair` (`po_allocation_cancel_repairs`) | New. One row per allocation that the migration changed: its `cancelled_qty`, its `cancelled_line_qty` (a closed-line replay, Q-D9-2), or both (BR12; D9 CODE review r2, M-R2-F1). A snapshot with **no foreign key** (R30): `allocation_id varchar(36)`, `work_order_id int`, `po_item_id varchar(36)` (copies of the ids), `old_cancelled_qty numeric(18,2)`, `new_cancelled_qty numeric(18,2)`, `old_cancelled_line_qty numeric(18,2)`, `new_cancelled_line_qty numeric(18,2)`, `ratio_n`, `ratio_d` (copies of the line ratio), `repaired_at timestamp(3)` | Unique `(allocation_id)`: the repair runs once. CHECK `old_cancelled_qty >= 0` and `new_cancelled_qty >= 0` (a ratio below 1 is possible, so no order between the two values) | `@@index([po_item_id])`, `@@index([work_order_id])` | implemented |

Facts that are **derived, not stored**:

- Closed allocation (BR14): `cancelled_qty = allocated_qty`. No flag is stored.
- `active_line_qty` of an allocation (BR5, A31): 0 when closed, else `max(0, floor2(allocated_qty × d / n) − cancelled_line_qty)`,
  with the exact helpers of `@erp/shared/lib/unit-ratio` and factor 1 for a line without a ratio. The PO detail read computes it
  and sends it as `cancel_capacity[<item slug>].allocations[<work_order_id>]` (DC1, api.md → PO detail).
- `active_qty` of an allocation stays `allocated_qty − cancelled_qty`, in the item unit (`po.service.ts:255`).
- `cancel_room_qty` of a line (BR13): `arrivalRoomQty(coverage)` (`coverage.ts:247-248`), or `ordered_qty − cancelled_qty`
  without a coverage row, as the cancel reads it (`po.service.ts:1647-1650`). The PO detail sends it as
  `cancel_capacity[<item slug>].room_qty`. No item or allocation object of the response gets a new key (H06, L034).
- The manual part of a line (BR6): `manual_qty − (cancelled_qty − Σ cancelled_line_qty)`, floor 0. Only the server computes it.

## Normalization

| Table | Key | Dependencies | Form |
|---|---|---|---|
| `po_work_order_allocations` | `id` | `cancelled_line_qty` depends on the allocation: it is the sum of its cancels. `cancelled_qty` is derived from it and from the line ratio, and stays stored on purpose: every reservation query reads it (`fetchReservedByWorkOrder`, `po.service.ts:960-979`), and a closed allocation stores `allocated_qty`, which no formula of `cancelled_line_qty` gives | 3NF with one documented denormalization |
| `po_allocation_cancel_repairs` | `id`; `allocation_id` unique | The old and the new value, the ratio, the ids, and the time are facts of the repair. They are copies on purpose: the allocation row holds only the new value afterwards and may be deleted later | BCNF |

## Delete strategy (D11)

| Model | Strategy | Retention | Reason |
|---|---|---|---|
| `POAllocationCancelRepair` | never delete | forever | The audit of the one-time repair (BR12). No FK, so it never blocks the delete of an allocation (draft delete, `deleted-draft.service.ts:152`; draft replace, `po.service.ts:1928`; amend cut to 0, `amend.service.ts:511`) |
| `POWorkOrderAllocation` | unchanged | – | Hard delete with its draft, by a draft replace, or by an amend cut to 0, as today |

## Data rules

- **Running cancel total (R28).** `cancelled_line_qty` is in the PO line unit. At runtime the PO cancel is the only writer
  that adds to it. It runs under the PO row lock and the WO row locks, and writes `cancelled_line_qty` and `cancelled_qty` of
  every changed allocation in one batch `UPDATE ... FROM (VALUES ...)` with parameters (`Prisma.sql`, `Prisma.join`) and the
  UTC time, as the cancel does today (`po.service.ts:1709-1720`). After a partial cancel the exact value
  `cancelled_line_qty × n / d` is at most `allocated_qty`, and `cancelled_qty` is that value rounded half up to 2 decimals,
  or `allocated_qty` when the two are equal (BR3, BR4).
- **Closed allocation (BR14).** `cancelled_qty = allocated_qty` closes the allocation. A partial cancel that rounds up to
  `allocated_qty` also closes it (AC7 (3)). A closed allocation takes no later cancel or amend cut. Its `cancelled_line_qty`
  can be below its line equivalent (a rounding close) or above it by at most 0.01 line unit (a close share).
- **Close (RA1, RB1).** A closed allocation of a close stores `cancelled_qty = allocated_qty`. A partly filled allocation of
  a close keeps the rule of the partial cancel: its share is rounded down, so its exact value stays at or below
  `allocated_qty` ([flow.md](flow.md#close-storage-rule-ra1--rb1)).
- **Fixtures (L137, L144).** The repair table has no FK, so `resetDatabase()` deletes it in any order. Grep
  `po_work_order_allocations` and `cancelled_qty` in `scripts/`, the seeds, and the test fixtures before the
  migration task. Known writers outside the modules: `apps/api/scripts/reset-purchase-v15.ts:13` (delete),
  `apps/api/src/test/purchase/po/po-item-qc.fixture.ts`, `apps/api/src/test/purchase/po/candidates/prodev-source.fixture.ts`.

### Readers

Each reader uses the stored `cancelled_qty` as an item-unit value next to `allocated_qty`. "Compute" uses it in a quantity;
"copy" only passes the stored value on. A reader that filters `allocated_qty > cancelled_qty` already skips a closed allocation.

| Reader | Path | Kind | Closed allocation (BR14) |
|---|---|---|---|
| `fetchReservedByWorkOrder` (the WO reservation, the WO floor proof on staging) | `purchase/po/po.service.ts:960-979` | compute | adds 0 |
| `assertWorkOrderCommitment` (the WO cap on submit and approve) | `purchase/po/po.service.ts:1300-1314` | compute | adds 0 |
| Kandidat WO remainder | `purchase/po/candidates/candidates.open-work-orders.shared.ts:27` | compute | adds 0 |
| Forecast RM open PO per WO | `forecast/rm/internal/rm-open-po.shared.ts:128-134`, `:284-297` | compute | filtered out |
| Recommendation stage read (staging file) | `forecast/internal/sign-off/recommendation-stage.shared.ts:203` | compute | filtered out |
| Prodev source lines | `purchase/po/prodev-source/prodev-source.service.ts:34` | compute | filtered out |
| WO list coverage (`mapWorkOrderCoverage`: `draft_reserved_qty`, `ordered_covered_qty`) | `forecast/rm/rm-forecast.service.ts:553`, `:583-615` | compute | adds 0 |
| `resolveDetail` and `mapPurchaseOrderDetail` (`active_qty`; `active_line_qty` in `cancel_capacity`) | `po.service.ts:128-139`, `:248-258`; `purchase-order.mapper.shared.ts:295-303` | compute + copy | 0 and 0 |
| Amend cut | `purchase/po/amend/amend.service.ts:320-355`, `amend.utils.ts:148-186` | compute | capacity 0 |
| PO cancel | `po.service.ts:1600-1692` | compute | partial refused, close skips it |
| Deleted draft snapshot (the whole allocation row, also the new column) | `purchase/po/deleted-draft/deleted-draft.service.ts:90-108` | copy | – |
| Deleted draft audit read (`publicAuditSnapshot`, the snapshot of `GET /deleted-drafts/:id`) | `deleted-draft.service.ts:18-23`, `:57-60` | copy, filtered | – |

The stored snapshot keeps `cancelled_line_qty`, because it copies the whole row. The public snapshot read removes the key
`cancelled_line_qty` next to `id`, the `*_id` keys, and `deleted_at`, so `GET /deleted-drafts/:id` never sends it. A snapshot
stored before the migration has no such key and reads the same.

After the cancel of 1 ROLL on an allocation of 200 PCS at ratio 100, each compute reader counts `200 − 100 = 100 PCS` for that
allocation (for example `ordered_covered_qty` of the WO list).

Line readers that read only the line `cancelled_qty` (`lib/purchase-coverage/coverage.ts`, `purchase/tracking/*`) do not
change. Every response built by `resolveDetail` carries the PO-level map `cancel_capacity` with both derived values
(api.md → Contract changes).

### Writers

| Writer | Path | Columns |
|---|---|---|
| Create allocations (draft create, replace, add to draft) | `purchase/internal/purchase-order-lines.shared.ts:93` | inserts rows; `cancelled_qty` and `cancelled_line_qty` take the default 0 |
| Draft replace delete | `po.service.ts:1928` | deletes rows |
| Draft delete | `deleted-draft.service.ts:152` | deletes rows |
| Amend | `amend.service.ts:505-511` | `allocated_qty`; deletes rows cut to 0 |
| PO cancel (runtime, the only writer of the two cancel columns) | `po.service.ts:1709-1720` | `cancelled_qty`, `cancelled_line_qty` in one batch UPDATE |
| Migration (one time) | `<ts>_po_allocation_cancel_unit` | adds `cancelled_line_qty`, copies, repairs `cancelled_qty`, inserts audit rows |
| Test reset | `apps/api/src/test/setup.ts:88`, `scripts/reset-purchase-v15.ts:13` | deletes rows |

## Migration notes

Production data stays: `migrate deploy` only, never a reset. **One** migration, `<ts>_po_allocation_cancel_unit`, in one
transaction. Prisma Migrate does not wrap a PostgreSQL migration in a transaction, so the SQL file starts with `BEGIN;` and
ends with `COMMIT;` itself. An error between them (also the `RAISE EXCEPTION` of step 3) stops the file before `COMMIT;`,
and PostgreSQL rolls back every step. Its timestamp sorts after
`20261223100000_qc_internal_delivery_note_repair` (the newest on the base `72f15a9da9`), so after
`20261214140000_po_qc_item_key`, and before `20261230000000`, the first migration of `feature/recommendation-approval-v3`
(merge order, user 2026-12-24). Planned name: `20261224120000_po_allocation_cancel_unit`. The release uses one final
folder name, `<D9 migration folder>`: the planned name, or the name of the step 7 rename. It is read from the folder in
the checkout under test, never typed. The plan defines it once (N2), and every use takes it: the T5 checksum row, the T13
predecessor cutoff (every migration folder that sorts before it), the runbook, the rehearsal, and the recovery (DC7, DD5).

1. **Column and backfill.**
   1. `ADD COLUMN cancelled_line_qty numeric(18,2) NOT NULL DEFAULT 0` on `po_work_order_allocations`.
   2. `UPDATE ... SET cancelled_line_qty = cancelled_qty` for every row. The old writer was the only writer, and it stored
      each cancel as sent, in the line unit, so the stored `cancelled_qty` of every row is its running total in the line
      unit (R28).
   3. `ADD CONSTRAINT po_work_order_allocations_cancelled_line_check CHECK (cancelled_line_qty >= 0)`. It accepts every old
      row, because the old CHECK holds `cancelled_qty >= 0` (L548).
2. **Audit table.** `CREATE TABLE po_allocation_cancel_repairs` with its unique index, its two indexes, and its CHECK, no FK (R30).
3. **Repair (BR12, Q40).**
   1. Select every allocation whose PO line has a ratio (`item_unit_ratio_n` and `_d` not null) with `n / d` other than 1
      and `cancelled_line_qty > 0` (the eligible rows). Lock them (`FOR UPDATE`).
   2. For each, compute the exact value `cancelled_line_qty * n / d`. When any exact value is above `allocated_qty`,
      `RAISE EXCEPTION` with the allocation ids. The transaction then rolls back the column, the backfill, and the table too.
   3. Otherwise the new `cancelled_qty` is the exact value rounded half up to 2 decimals, and `allocated_qty` when the two are
      equal (BR4). Update `cancelled_qty` only where the new value differs from the old one, and insert one audit row for
      each such row. `cancelled_line_qty` keeps the old running total.
   4. `RAISE NOTICE` with two counts: the eligible rows and the changed rows (= the audit rows, one per updated allocation of
      steps 3 and 5).
   5. **A closed line (Q-D9-2).** A line whose `open_qty` is 0 (the open quantity of the coverage reader: ordered − line
      `cancelled_qty` − received, in the line unit) and whose line `cancelled_qty` is above 0 was closed by the old dialog,
      whose split between the allocations and the manual part can be wrong. Its allocations do not take steps 2–3. The repair
      replays the close storage rule (flow.md → Close storage rule, RA1, RB1) once from a fresh state: `C` = the line
      `cancelled_qty`, every `cancelled_line_qty` starts at 0, and every allocation is open. The result: each allocation that
      the replay closes stores `cancelled_qty = allocated_qty` and its share in `cancelled_line_qty`; the partly filled
      allocation stores `floor2(f)` and `half_up2(x(p))`; the allocations after the stop store 0 in both. So no reservation
      opens again on a closed line. Each updated allocation gets one audit row with the old and new value of both columns. The rehearsal reports the count of closed lines and of
      their changed allocations.
   6. **Rounding in whole cents.** Every half-up rounding of an exact value `v = a × n ÷ d` (steps 3 and 5) computes in whole
      cents with integer arithmetic, `div(200 × a × n + d, 2 × d) × 0.01` for `a ≥ 0`, never `ROUND(a × n ÷ d, 2)`: the numeric
      division of PostgreSQL rounds first and can round a value just below the half cent up (D9 CODE review r1, B3-R1-F2).
      `repaired_at` of each audit row is written as `NOW() AT TIME ZONE 'UTC'`.
   7. A line without a ratio (an old RM line) or with the ratio 1/1 (a line of the item migration,
      `stage-item-keys.ts:85`) is not eligible. A line with a negative manual part (Q-R23b) is repaired like every other
      line; its manual part is not touched. On a database without eligible rows the repair finds 0 rows and ends normally.
4. **Runs once.** It runs before the new API starts. Until then every stored `cancelled_qty` is in the unconverted form,
   because the old writer was the only writer, so no row is converted twice.
5. **Rehearsal** on a clone of a production dump (never on a server) after the item release 1 migrations: the eligible
   count, the changed count, the audit count, the sum of the allocation `cancelled_qty` before and after, no allocation
   with `cancelled_qty` above `allocated_qty`, and the lines with a negative manual part
   (`manual_qty − (cancelled_qty − Σ cancelled_line_qty) < 0`, Q-R23b): count and list each PO slug and line. That list is
   a read-only report: it changes no manual part. The rehearsal also runs the failure path of step 6 once: a copy of the
   SQL with an injected failure after the repair, the rollback check, `migrate resolve --rolled-back`, then the real file.
6. **Deploy order and failure.** D9 merges into `staging` before release 1, so it ships with release 1 (D9 CODE branch
   review r1, X2-R1-F1). In release 1 the [release runbook](../../item/release/runbook.md) owns the order:
   - The D9 migration runs inside runbook §4 step 3 (`migrate deploy`). The writers stay stopped until runbook §4 step 6,
     after `item:migrate --apply`. Step 4 of this list does not apply in release 1.
   - Before runbook §4 step 3, the release owner reconciles the 17 QC migrations that production ran under their `main`
     names and `staging` holds under new names (L657). Without it, `migrate deploy` stops with P3018 before D9.
   - A D9 failure inside runbook §4 step 3 follows runbook §8 (forward fix, no return to `main`). Steps 3.1 and 3.2 below
     still tell a D9 failure from another one, and steps 3.4 to 3.6 are the forward fix.
   The list below is the full order for a release in which D9 is the only pending migration.
   1. Stop the API and the worker. No writer of the allocation table runs until step 4.
   2. Run `migrate deploy`.
   3. When it fails, keep the API and the worker stopped. Then do these steps in order:
      1. Verify the failed entry: `_prisma_migrations` holds one row for `<D9 migration folder>` with `finished_at`
         null and `rolled_back_at` null, and no other unfinished row.
      2. Verify the rollback: the column `cancelled_line_qty` and the table `po_allocation_cancel_repairs` do not exist, and
         the sum of the allocation `cancelled_qty` equals the value before step 2.
      3. When step 1 or step 2 shows a different state, keep the API and the worker stopped. Do not run `migrate resolve`.
         Reconcile the database with the release owner first, then repeat steps 1 and 2.
      4. Fix the cause (the raise lists the allocation ids).
      5. Run `bunx prisma migrate resolve --rolled-back <D9 migration folder>`. Prisma marks the failed entry as rolled
         back. Without this step the next deploy stops with P3009.
      6. Run step 2 of this list (`migrate deploy`) again.
      The old API may start again on the unchanged database only when the release is called off and D9 was the only
      pending migration. In release 1 the old API never starts again (runbook §8). The rehearsal (step 5)
      runs this recovery once on the clone, with `<D9 migration folder>`.
   4. When it succeeds, deploy the new API, the new worker, and the new web together, then open the traffic
      ([api.md](api.md#contract-changes)).
7. **Merge rule (L138).** After a merge of `staging` into this branch, rename the migration when its name sorts before the
   newest `staging` migration, and keep it before `20261230000000`. A rename is allowed only before the first deploy to
   the staging server; after that deploy the name is fixed (DE3). The track dev and test databases of T5 already hold
   the old name, and the renamed folder would run `ADD COLUMN cancelled_line_qty` again on them and fail. So after a
   rename, do these steps in order:
   1. The orchestrator recreates the track dev and test databases empty.
   2. It runs `migrate deploy` on them with every predecessor migration and `<D9 migration folder>` under the new name.
   3. Run again every check that takes `<D9 migration folder>`: the T5 checksum check (now under the new name), the T13
      migration test (its predecessor cutoff now includes the new `staging` migration), and the T23 rehearsal on a new
      clone of the production dump.
   4. Write the new name in the plan (N2, Execution Context) and in the release note (DC7, DD5).
   Never run the renamed folder on a database that holds the old name.
