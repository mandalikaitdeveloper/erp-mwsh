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
| none → DRAFT | Kepala QC | No draft exists: the partial unique index decides, P2002 → 409 (BR3, D13, E03) | Copy of the active version, else of the latest published version, else the built-in template (BR15). Activity log | planned |
| DRAFT → DRAFT | Kepala QC | One conditional write on `status = DRAFT` and `version = expected_version`, count 0 → 409 (D12) | Ranges and cells replaced in the same transaction (D03). `version` + 1. Activity log | planned |
| DRAFT → PUBLISHED | Kepala QC | The draft row is locked (`FOR UPDATE`), then `expected_version`, BR5 (document fields and ranges), and the effective date are checked (D14) | `version_number` = highest number + 1, `published_by`, `published_at`. Activity log | planned |
| DRAFT → deleted | Kepala QC | One conditional delete on `status = DRAFT`, count 0 → 404 or 409 (D12) | Ranges and cells go with the cascade. Activity log | planned |

Lock order (D14): the sampling standard writes lock only the draft row. The decision write keeps
its order (PO, Incoming, lots, warehouse) and takes no lock on a standard: a published version
cannot change, and a draft is never the active version.

## Main flow — plan of a lot

```mermaid
sequenceDiagram
    actor U as QC staff
    participant W as apps/web
    participant A as apps/api
    U->>W: open /qc/incoming/$slug
    W->>A: GET /api/app/qc/incoming/:slug
    A->>A: read the Incoming, read the active version once, compute the plan per lot with HOLD
    A-->>W: 200 with sampling_plan per lot
    U->>W: Keputusan Kualitas, submit
    W->>A: POST /api/app/qc/incoming/:slug/decisions
    A->>A: one transaction: locks as today, decisions, plan row per decided lot, audit
    A-->>W: 200
```

- The calculation is one pure file in `apps/api` (A09): it takes the lot quantity, the unit, the
  count state, and the version with its ranges and cells. It reads no clock and no database.
- The detail read loads the active version with its ranges and cells in one query, and the stored
  plans with the decisions. No query runs per lot (D09).
- The decision write computes each plan from `accepted_qty` of the locked lot and the version
  that is active on the server business date (`serverBusinessDate()`, as the decision date).
- A replay of a decision (S11, existing) returns the first result. It stores no second plan.

## Main flow — publish

```mermaid
sequenceDiagram
    actor K as Kepala QC
    participant W as apps/web
    participant A as apps/api
    K->>W: Terbitkan, confirm
    W->>A: POST /api/app/qc/sampling-standard/:slug/publish
    A->>A: one transaction: lock the draft, check version, BR5, date, then set PUBLISHED and the number
    A-->>W: 200 with the published version
    W->>W: toast, the page shows Terbit
```

A resend after a lost answer is safe without an `idempotency_key`: the state guard answers 409
`SAMPLING_STANDARD_PUBLISHED`, `STALE_VERSION`, or `SAMPLING_STANDARD_DRAFT_EXISTS`, or 404 for a
deleted draft. The page treats that answer as "the first attempt landed" and reloads (DS-M07,
`postReplayCodes` of `apps/web/src/hooks/use-command-outcome.ts`).

## Jobs and cross-module calls

| Name | Queue (`src/config/queue.ts`) | Trigger | Lock / idempotency key | Retry | Status |
|---|---|---|---|---|---|
| none | – | – | – | – | – |

No job: the calculation is one lookup in at most 50 ranges (C01). No cross-module call: the
reader of the active version and the calculation live in
`apps/api/src/modules/application/qc/internal/`, the shared folder of the `qc` feature. The
`incoming` service does not import the `sampling-standard` service (A02).
