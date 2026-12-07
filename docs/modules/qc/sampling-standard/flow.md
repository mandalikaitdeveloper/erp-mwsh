# QC sampling standard — Flows

Status of every item in this file: implemented ([plan](../../../plans/2026-12-04-qc-sampling-standard.md)).

## Status lifecycle

```mermaid
stateDiagram-v2
    [*] --> DRAFT: Buat Versi Baru (qc:sampling-standard:manage)
    DRAFT --> DRAFT: Simpan (qc:sampling-standard:manage)
    DRAFT --> PUBLISHED: Terbitkan (qc:sampling-standard:manage)
    DRAFT --> [*]: Hapus Draft (qc:sampling-standard:manage)
    PUBLISHED --> PUBLISHED: no change, never deleted
```

"Active" is not a stored status. The active version is read: the published version with the
latest `effective_from` on or before today in Asia/Jakarta, then the highest `version_number` (BR6).

| Transition | Who | Guard | Side effects | Status |
|---|---|---|---|---|
| none → DRAFT | Kepala QC | The create locks `qc_sampling_standards` in `SHARE ROW EXCLUSIVE` mode, then reads the source of its copy (`data.md` → Seed). No draft exists: the partial unique index decides, P2002 → 409 (BR3, D13, E03) | The source of the copy is the active version, else the published version with the highest `version_number`, else the built-in template (BR15). The draft takes today in Asia/Jakarta as its effective date (AC3). Event row with `after_state`, activity log | implemented |
| DRAFT → DRAFT | Kepala QC | The draft row is locked (`FOR UPDATE`), then `status` and `expected_version` are checked: a difference → 409 (D12). `before_state` is read under that lock, before the matrix changes | Ranges and cells replaced in the same transaction (D03). `version` + 1. Event row with both states, activity log | implemented |
| DRAFT → PUBLISHED | Kepala QC | The draft row is locked (`FOR UPDATE`), then `expected_version`, BR5 (document fields, ranges, cells), and the effective date are checked (D14). The publish guard of the database checks the matrix again (`data.md`) | `version_number` = highest number + 1, `published_by`, `published_at`. Event row with both states, activity log | implemented |
| DRAFT → deleted | Kepala QC | The draft row is locked (`FOR UPDATE`), then `status` and `expected_version` are checked. No row → 404 `SAMPLING_STANDARD_NOT_FOUND`; else 409 `SAMPLING_STANDARD_PUBLISHED` or 409 `STALE_VERSION` (D12). `before_state` is read under that lock, before the delete | Ranges and cells go with the cascade. Event row with `before_state`, activity log | implemented |

Lock order (D14): each sampling standard write takes the lock of its idempotency key first. A
create then takes the table lock. A save, a publish, and a delete then lock the standard row.
Then the write changes the ranges, then the cells. A matrix trigger does not wait for a row lock
on the standard (`data.md` → Lock protocol). Each write is one `READ COMMITTED` transaction; the
database guards refuse another isolation level. The decision write keeps its order (PO, Incoming,
lots, warehouse) and takes no lock on a standard: a published version cannot change, and a draft
is never the active version.

## Idempotency of the four standard writes (S11)

Each write carries an `idempotency_key` (UUID). The service uses the QC helpers `qcScope` and
`qcRequestHash` (`apps/api/src/modules/application/qc/internal/qc.shared.ts:164-169`).

- Scope: the operation and the actor.
- Key form: the service turns `idempotency_key` into lower case once. The lock, the read, and
  the stored row use that one form. The column is a UUID, which reads both cases as one value.
- Request hash: the slug of the path (empty for create), the validated body without
  `idempotency_key`, and `expected_version` of the delete query. So one key with another slug is
  a conflict, and the letter case of the key does not change the hash.

The transaction of each write does these steps in this order:

1. It takes a transaction-scoped advisory lock on scope and key (`pg_advisory_xact_lock`, as
   `apps/api/src/modules/integration/stock-document/stock-document.service.ts:152`). A parallel
   send of the same key waits here. The decision write reads its replay under the Incoming row
   lock for the same reason. A create has no row to lock, so the key is the lock.
2. It reads `qc_sampling_standard_events` by scope and key. The read comes after the lock, so it
   sees the event of a first send that is committed.
3. A row with the same request hash is a replay: the answer is the stored `result` with
   `replayed: true`. A row with another hash answers 409 `IDEMPOTENCY_CONFLICT`.
4. Without a row, the state guards of the transition run, then the write. Its event row is
   inserted in the same transaction. The unique key on scope and key stays as the database
   guard (D13).

So a resend after a lost answer returns the first result, also when another session changed,
published, or deleted the draft in between. Two parallel sends of one key give one effect and the
same result.

Every state refusal comes from step 4: 404 `SAMPLING_STANDARD_NOT_FOUND`, 409 `STALE_VERSION`, 409
`SAMPLING_STANDARD_DRAFT_EXISTS`, 409 `SAMPLING_STANDARD_PUBLISHED`, 422
`SAMPLING_STANDARD_INCOMPLETE`, and 422 `SAMPLING_STANDARD_EFFECTIVE_DATE_PAST`. Such an answer
to a resend proves that the key stored no effect. The page lists exactly these codes as
`postReplayCodes` (`apps/web/src/hooks/use-command-outcome.ts:246`): a confirmed failure. Any
other refusal of a resend keeps the outcome uncertain. The generic 404 `NOT_FOUND` is not on the
list: the router sends it for a path without a route, before any service runs
(`apps/api/src/app.ts:155-168`).

## Main flow — plan of a lot

```mermaid
sequenceDiagram
    actor U as QC staff
    participant W as apps/web
    participant A as apps/api
    U->>W: open /qc/incoming/$slug
    W->>A: GET /api/app/qc/incoming/:slug
    A->>A: read the Incoming, read the active version once, compute the plan per lot with HOLD
    A-->>W: 200 with sampling_plan and its plan_key per lot
    U->>W: Keputusan Kualitas, submit
    W->>A: POST /api/app/qc/incoming/:slug/decisions (sampling_plan_key per item)
    A->>A: one transaction: locks and stale checks as today, plan check, decisions, plan row per decided lot, audit
    A-->>W: 201 (a replay of the same key: 200)
```

- The calculation is one pure file in `apps/api` (A09): it takes the lot quantity, the unit, the
  count state, and the version with its ranges and cells. It reads no clock and no database.
- One resolver gives the effective unit of a lot for both paths: `uom_snapshot` of the Incoming
  item, then the unit name of the RM (`effectiveLotUnit`, `apps/api/src/modules/application/qc/internal/lot-unit.shared.ts:11`). An empty result is a unit that
  is not `PCS`.
- The detail read loads the active version with its ranges and cells in one read: one statement
  for each of the three tables, never one per range or per lot. The stored plans come in the
  read of the decisions: one statement for all decisions. No query runs per lot (D09).
- The decision write loads the unit source of every locked lot in one query, and reads the
  active version once per request. No query runs per lot (D09).
- The decision write computes each plan from `accepted_qty` of the locked lot and the version
  that is active on the server business date (`serverBusinessDate()`, as the decision date).
- Plan check (BR12): the service computes the plan of each locked lot and its key (`api.md` →
  Plan key). It compares that key with `sampling_plan_key` of the item. A difference answers 409
  `SAMPLING_PLAN_CHANGED`. Nothing is stored. An item without the field skips the check.
- Order of the decision write: the PO and Incoming locks, the replay read under those locks
  (`apps/api/src/modules/application/qc/incoming/incoming.service.ts:1571`), the existing stale
  checks, the lot locks, then the plan check. So a resend that waited for a first send is a
  replay. `SAMPLING_PLAN_CHANGED` on a resend proves that the key stored nothing; the dialog
  lists it as a `postReplayCodes` value.
- The unit of the plan check is the unit at the decision. With an empty `uom_snapshot` it is the
  current unit name of the RM. The key of a `UNIT_NOT_PCS` state holds that unit text. So each
  rename of that unit changes the key, and the decision is refused
  (`apps/api/src/modules/application/master/unit/unit.service.ts:125-140` raises no lot version).
- Request hash of the decision (S11): the hash of an item gets `sampling_plan_key` only when the
  item has the field. An item without it keeps the present hash shape
  (`apps/api/src/modules/application/qc/incoming/incoming.service.ts:1536-1547`), so a retry
  that started before the deploy still replays. `qcRequestHash` reads an absent value as null
  (`qc.shared.ts:155-166`); the service therefore adds the property itself only when it is
  present.
- One key with another `sampling_plan_key`, or with the field on one send and not on the other,
  answers 409 `IDEMPOTENCY_CONFLICT`.
- A replay of a decision (S11, existing) returns the first result. It stores no second plan.

## Main flow — publish

```mermaid
sequenceDiagram
    actor K as Kepala QC
    participant W as apps/web
    participant A as apps/api
    K->>W: Terbitkan, confirm
    W->>A: POST /api/app/qc/sampling-standard/:slug/publish (expected_version, idempotency_key)
    A->>A: one transaction: key lock, replay check, lock the draft, check version, BR5, date, set PUBLISHED and the number, event row
    A-->>W: 200 with the published version
    W->>W: toast, the page shows Terbit
```

A lost answer shows the uncertain outcome (DS-M07). "Kirim Ulang" sends the same key and the same
body, and the API returns the first result (see Idempotency above).

## Jobs and cross-module calls

| Name | Queue (`src/config/queue.ts`) | Trigger | Lock / idempotency key | Retry | Status |
|---|---|---|---|---|---|
| none | – | – | – | – | – |

No job: the calculation is one lookup in at most 50 ranges (C01). No cross-module call: the
reader of the active version, the unit resolver, and the calculation live in
`apps/api/src/modules/application/qc/internal/`, the shared folder of the `qc` feature. The
`incoming` service does not import the `sampling-standard` service (A02).

## Notes for S4 (item master)

Slice S4 (`docs/modules/item/slices-todo.md`) moves `QCIncomingItem.rm_id` and `QCLot.rm_id` to
`item_id`. It changes two parts of this feature:

- BR7 compares the unit text (`uom_snapshot`, else the RM unit name) with `PCS`. No unit id
  exists on the PO and QC path (`purchase/po/po.service.ts:1398` stores a text snapshot), and a
  unit slug changes with its name (`master/unit/unit.service.ts:136`). A rename of the `PCS`
  unit therefore makes every open lot `UNIT_NOT_PCS`. S4 stores the unit id of the item with the
  Incoming item and compares that id.
- `readLotUnits` and `effectiveLotUnit` (`qc/internal/lot-unit.shared.ts`) join
  `raw_materials`. S4 reads the unit of the item instead. The sampling tables, the calculation,
  and the migration of this feature hold no RM column.
