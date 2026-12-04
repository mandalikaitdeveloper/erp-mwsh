# QC sampling standard — Flows

Status of every item in this file: planned (plan path comes from `feature-plan`).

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
| none → DRAFT | Kepala QC | No draft exists: the partial unique index decides, P2002 → 409 (BR3, D13, E03) | Copy of the active version, else of the latest published version, else the built-in template (BR15). Event row, activity log | planned |
| DRAFT → DRAFT | Kepala QC | One conditional write on `status = DRAFT` and `version = expected_version`, count 0 → 409 (D12). That write locks the draft row before the matrix changes | Ranges and cells replaced in the same transaction (D03). `version` + 1. Event row, activity log | planned |
| DRAFT → PUBLISHED | Kepala QC | The draft row is locked (`FOR UPDATE`), then `expected_version`, BR5 (document fields, ranges, cells), and the effective date are checked (D14). The publish guard of the database checks the matrix again (`data.md`) | `version_number` = highest number + 1, `published_by`, `published_at`. Event row, activity log | planned |
| DRAFT → deleted | Kepala QC | One conditional delete on `status = DRAFT` and `version = expected_version`. Count 0 → 404 for an unknown slug, 409 `SAMPLING_STANDARD_PUBLISHED` or 409 `STALE_VERSION` for a row that exists (D12) | Ranges and cells go with the cascade. Event row, activity log | planned |

Lock order (D14): each sampling standard write locks the standard row first, then changes its
ranges, then its cells. The matrix triggers take the same order (`data.md` → Lock protocol). The
decision write keeps its order (PO, Incoming, lots, warehouse) and takes no lock on a standard: a
published version cannot change, and a draft is never the active version.

## Idempotency of the four standard writes (S11)

Each write carries an `idempotency_key` (UUID). The service uses the QC helpers `qcScope` and
`qcRequestHash` (`apps/api/src/modules/application/qc/internal/qc.shared.ts:158-162`).

1. Before any state guard, the service reads `qc_sampling_standard_events` by scope and key. The
   scope is the operation and the actor.
2. A row with the same request hash is a replay: the answer is the stored first result with
   `replayed: true`. A row with another hash answers 409 `IDEMPOTENCY_CONFLICT`.
3. Without a row, the write runs. Its event row, with the first result, is inserted in the same
   transaction as the effect.
4. Two parallel sends of one key: the unique key lets one insert pass. The other transaction
   rolls back, then answers as a replay.

So a resend after a lost answer returns the first result, also when another session changed,
published, or deleted the draft in between. The page never reads a 409 or a 404 as a success.

## Main flow — plan of a lot

```mermaid
sequenceDiagram
    actor U as QC staff
    participant W as apps/web
    participant A as apps/api
    U->>W: open /qc/incoming/$slug
    W->>A: GET /api/app/qc/incoming/:slug
    A->>A: read the Incoming, read the active version once, compute the plan per lot with HOLD
    A-->>W: 200 with sampling_standard and sampling_plan per lot
    U->>W: Keputusan Kualitas, submit
    W->>A: POST /api/app/qc/incoming/:slug/decisions (with sampling_standard_slug)
    A->>A: one transaction: locks as today, version check, decisions, plan row per decided lot, audit
    A-->>W: 201 (a replay of the same key: 200)
```

- The calculation is one pure file in `apps/api` (A09): it takes the lot quantity, the unit, the
  count state, and the version with its ranges and cells. It reads no clock and no database.
- One resolver gives the effective unit of a lot for both paths: `uom_snapshot` of the Incoming
  item, then the unit name of the RM (`incoming.service.ts:337`). An empty result is a unit that
  is not `PCS`.
- The detail read loads the active version with its ranges and cells in one query, and the stored
  plans with the decisions. No query runs per lot (D09).
- The decision write loads the unit source of every locked lot in one query, and reads the
  active version once per request. No query runs per lot (D09).
- The decision write computes each plan from `accepted_qty` of the locked lot and the version
  that is active on the server business date (`serverBusinessDate()`, as the decision date).
- Version check (BR12): when the request carries `sampling_standard_slug`, the service compares
  it with the slug of that active version (null when none is active). A difference answers 409
  `SAMPLING_STANDARD_CHANGED`. Nothing is stored. A request without the field skips the check;
  the web app always sends it.
- A replay of a decision (S11, existing) returns the first result. It stores no second plan.

## Main flow — publish

```mermaid
sequenceDiagram
    actor K as Kepala QC
    participant W as apps/web
    participant A as apps/api
    K->>W: Terbitkan, confirm
    W->>A: POST /api/app/qc/sampling-standard/:slug/publish (expected_version, idempotency_key)
    A->>A: replay check, then one transaction: lock the draft, check version, BR5, date, set PUBLISHED and the number, event row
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
