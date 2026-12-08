# QC sampling standard simplified — Flows

Status of every item in this file: planned (plan: written by `feature-plan`).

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
| DRAFT → DRAFT | Existing (row lock, `expected_version`). The ranges are the ISO ranges; the name is free | Event `UPDATED`, activity log |
| DRAFT → PUBLISHED | Existing row lock and `expected_version`; BR8 | `version_number`; `is_default` when no default exists. Event `PUBLISHED`, activity log |
| DRAFT → deleted | Existing | Event `DELETED`, activity log |
| default move | Target `PUBLISHED`, `expected_version` of the target | Old default false, target true, in one transaction. Event `DEFAULT_SET` on the target with the old default slug in `before_state`, activity log |
| PUBLISHED → ARCHIVED | Not the default; `expected_version` | Event `ARCHIVED`, activity log |
| ARCHIVED → PUBLISHED | `expected_version` | Event `RESTORED`, activity log |

## Locks (D14)

- Each standard write first takes the lock of its idempotency key (existing).
- Publish, default move, archive, and restore then take the table lock of
  `qc_sampling_standards` in `SHARE ROW EXCLUSIVE` mode, as the create does today. So two default
  changes never interleave, and the deferred default check sees one result (AB6, AB7).
- Save and delete of the draft keep their row lock; they never touch the default.
- The decision write keeps its order (PO, Incoming, lots). It then reads the default and each
  chosen version `FOR SHARE`, in `id` order. A default move or an archive waits for the
  decision; a decision that comes after it reads the new state and refuses a stale key (BR14).
  No standard write locks an Incoming row, so no cycle exists.
- The plan guard of the database reads the standard `FOR SHARE` too (`data.md`).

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
    A->>A: locks, replay read, stale checks, lot locks, version rows FOR SHARE, key check per item
    A-->>W: 201, the plan stored with the chosen version and the reason
```

- The plan read and the decision use one calculation in `qc/internal/` (A02, A09). The web
  computes no plan (FA01).
- An item without `sampling_standard_slug` uses the default that the decision reads under its
  lock.
- The `sampling-plans` read loads the version once and the lots once; no query per lot (D09).

## ISO matrix

One pure file in `apps/api/src/modules/application/qc/internal/` holds ISO 2859-1 Table I (lot
range and level → code letter) and Table II-A (code letter and AQL → n, Ac, Re, or an arrow) for
the six AQL values. It resolves each arrow to the plan it points to, so a cell takes n of that
plan (BR4). It reads no clock and no database. Its golden fixture: AQL 4,0 equals the 105 cells
of the built-in template (AC1), and the AQL 1,0 cells of AC2 (T13). The built-in template file
is replaced by the AQL 4,0 output of this file.

## Jobs and cross-module calls

None. The role key migration is data in the schema migration, not a job.
