# QC sampling standard simplified — Flows

Status of every item in this file: implemented (plan: [`docs/plans/2026-12-09-qc-sampling-standard-simplify.md`](../../../plans/2026-12-09-qc-sampling-standard-simplify.md)).

This file changes `../sampling-standard/flow.md`. Its idempotency steps (S11) apply to the three
new writes unchanged.

## Status lifecycle

```mermaid
stateDiagram-v2
    [*] --> DRAFT: Buat Versi Baru (write)
    DRAFT --> DRAFT: Simpan (write)
    DRAFT --> PUBLISHED: Terbitkan (publish), first publish sets the default
    DRAFT --> [*]: Hapus Draft (write)
    PUBLISHED --> PUBLISHED: Jadikan Default (publish)
    PUBLISHED --> ARCHIVED: Arsipkan (publish), not the default
    ARCHIVED --> PUBLISHED: Pulihkan (publish)
```

| Transition | Guard | Side effects |
|---|---|---|
| none → DRAFT | No draft (existing). The name is free (BR2) | ISO matrix of the AQL value (BR4). Event `CREATED`, activity log |
| DRAFT → DRAFT | Existing (row lock, `expected_version`). The ranges are the ISO ranges, also for a legacy draft (BR19); the name is free | Event `UPDATED`, activity log |
| DRAFT → PUBLISHED | Existing row lock and `expected_version`; BR8 | `version_number`; `is_default` when no default exists. Event `PUBLISHED`, activity log |
| DRAFT → deleted | Existing | Event `DELETED`, activity log |
| default move | Target `PUBLISHED`, `expected_version` of the target | Old default false, target true, in one transaction. Event `DEFAULT_SET` on the target with the old default slug in `before_state`, activity log |
| PUBLISHED → ARCHIVED | Not the default; `expected_version` | Event `ARCHIVED`, activity log |
| ARCHIVED → PUBLISHED | `expected_version` | Event `RESTORED`, activity log |

## Locks (D14)

One protocol for every writer of `qc_sampling_standards`, so no lock cycle exists:

1. Each standard write takes the lock of its idempotency key (existing).
2. Each standard write then takes the table lock of `qc_sampling_standards` in
   `SHARE ROW EXCLUSIVE` mode: create, save, delete, publish, default move, archive, and restore.
   Save and delete take it before their row lock. Two standard writes never interleave, and no
   writer waits on a row lock while it holds a row that another writer needs.
3. A write that changes two rows (a default move, a first publish) locks both rows `FOR UPDATE`
   in `id` order before the first `UPDATE`.
4. The decision write keeps its order (PO, Incoming, lots). It then takes the table lock in
   `SHARE` mode. `SHARE` conflicts with `SHARE ROW EXCLUSIVE`, so the decision waits for a
   standard write in progress, and a standard write waits for open decisions. Two decisions do
   not block each other.
5. After that lock, the decision reads the default and each chosen version in new statements.
   Under `READ COMMITTED` each statement sees every commit before it, so the decision reads the
   default that committed last (AB12). An empty default read means no published version exists.
6. No standard write locks a PO, an Incoming, or a lot row, so step 4 adds no cycle.
7. The plan guard of the database reads the standard `FOR SHARE` (`data.md`), for a writer that
   does not follow this protocol.

The draft save keeps its row lock and its `expected_version` check after the table lock. A
standard write is rare (a few per year), so the table lock costs no measurable wait.

## Post-replay codes (FS12, DS-M07)

A refusal from these codes comes after the key check, so a resend that receives one proves that
the key stored no effect. The page treats each as a confirmed failure. Any other refusal of a
resend keeps the uncertain outcome.

| Write | Post-replay codes |
|---|---|
| create | `SAMPLING_STANDARD_DRAFT_EXISTS`, `SAMPLING_STANDARD_NAME_TAKEN` |
| save | `SAMPLING_STANDARD_NOT_FOUND`, `STALE_VERSION`, `SAMPLING_STANDARD_PUBLISHED`, `SAMPLING_STANDARD_NAME_TAKEN` |
| publish | `SAMPLING_STANDARD_NOT_FOUND`, `STALE_VERSION`, `SAMPLING_STANDARD_PUBLISHED`, `SAMPLING_STANDARD_INCOMPLETE` |
| delete | `SAMPLING_STANDARD_NOT_FOUND`, `STALE_VERSION`, `SAMPLING_STANDARD_PUBLISHED` |
| set default | `SAMPLING_STANDARD_NOT_FOUND`, `STALE_VERSION`, `SAMPLING_STANDARD_NOT_PUBLISHED` |
| archive | `SAMPLING_STANDARD_NOT_FOUND`, `STALE_VERSION`, `SAMPLING_STANDARD_NOT_PUBLISHED`, `SAMPLING_STANDARD_IS_DEFAULT` |
| restore | `SAMPLING_STANDARD_NOT_FOUND`, `STALE_VERSION`, `SAMPLING_STANDARD_NOT_ARCHIVED` |
| decision | existing list, plus `SAMPLING_PLAN_CHANGED` (existing) |

`IDEMPOTENCY_REPLAY_UNAVAILABLE` is not a post-replay code: the first send may have had an
effect (BR20).

## Main flow — decision with a chosen version

```mermaid
sequenceDiagram
    actor U as QC staff with the choose key
    participant W as apps/web
    participant A as apps/api
    U->>W: Keputusan Kualitas, pick Kritis AQL 1,0, type the reason
    W->>A: GET /api/app/qc/incoming/:slug/sampling-plans?standard=kritis
    A-->>W: plan and plan_key per decidable lot
    U->>W: Simpan
    W->>A: POST /api/app/qc/incoming/:slug/decisions (slug, reason, plan key per item)
    A->>A: locks, replay read, stale checks, lot locks, standard table lock SHARE, default and chosen versions, key check per item
    A-->>W: 201, the plan stored with the chosen version and the reason
```

- The plan read and the decision use one calculation in `qc/internal/` (A02, A09). The web
  computes no plan (FA01).
- An item without `sampling_standard_slug` uses the default that the decision reads after its
  table lock.
- An item with `sampling_standard_slug` on a lot whose plan is not applicable answers 409
  `SAMPLING_PLAN_CHANGED` (BR12).
- The stored plan gets `was_default` (the chosen version is the default read under the lock) and
  `chosen_reason`. `chosen_reason` is set only when the item names a version that is not that
  default. An item whose slug names the default stores `was_default` true and `chosen_reason`
  empty (`incoming.service.ts:1724-1725`, `data.md` → Changed columns).
- The `sampling-plans` read loads the version once and the lots once; no query per lot (D09).
- A DIRECT lot (`docs/modules/qc/arrival-document/`, BR17 and BR18 there) uses the same plan
  rules. Only the stock move differs: its REJECT moves GOOD to REJECT on the lot destination
  (`incoming.direct-sampling.test.ts`).

## ISO matrix

One pure file in `apps/api/src/modules/application/qc/internal/` holds ISO 2859-1 Table I (lot
range and level → code letter) and Table II-A (code letter and AQL → n, Ac, Re, or an arrow) for
the six AQL values. It resolves each arrow to the plan it points to, so a cell takes n of that
plan (BR4). It reads no clock and no database. Its golden fixture: AQL 4,0 equals the 105 cells
of the built-in template (AC1), and the AQL 1,0 cells of AC2 (T13). The built-in template file
is replaced by the AQL 4,0 output of this file.

## Jobs and cross-module calls

None. The role key migration is data in the schema migration, not a job.
