# QC sampling standard simplified — Data

Status of every item in this file: implemented (plan: [`docs/plans/2026-12-09-qc-sampling-standard-simplify.md`](../../../plans/2026-12-09-qc-sampling-standard-simplify.md)).

The models stay those of `../sampling-standard/data.md`. This file names the changed columns,
the new rules, and the migration. `schema.prisma` and the migration are the source after the
contract lock.

```mermaid
erDiagram
    QCSamplingStandard ||--o{ QCSamplingRange : has
    QCSamplingRange ||--|{ QCSamplingCell : has
    QCSamplingStandard ||--o{ QCDecisionSamplingPlan : "used by"
    QCDecision ||--o| QCDecisionSamplingPlan : stores
    QCSamplingStandard {
        string name "new, required"
        enum status "DRAFT PUBLISHED ARCHIVED"
        bool is_default "new"
        date effective_from "history only"
    }
    QCDecisionSamplingPlan {
        string chosen_reason "new, optional"
    }
```

## Changed columns

| Model | Column | Change | Rule |
|---|---|---|---|
| `QCSamplingStandard` | `name` | New, text up to 100, required on every row | BR1, BR2 |
| `QCSamplingStandard` | `status` | Enum `QCSamplingStandardStatus` gains `ARCHIVED` | BR7, BR10 |
| `QCSamplingStandard` | `is_default` | New boolean, default false | BR9 |
| `QCSamplingStandard` | `iso_based` | New boolean. True on every version created after this change (its matrix comes from the ISO table); false on every row from before it (BR19) | BR3, BR4, BR19 |
| `QCSamplingStandard` | `effective_from` | Stays required, so the contract lock changes no column to nullable (L212). A new version stores its creation date in Asia/Jakarta. No logic reads it; the page shows it only on a legacy version. The index `qc_sampling_standards_active_idx` is dropped | BR11, BR17 |
| `QCSamplingStandard` | `document_code`, `revision` | Stay; no longer required at publish | BR8 |
| `QCDecisionSamplingPlan` | `chosen_reason` | New, text up to 500, optional. Set only when the decision chose a version other than the default | BR13 |
| `QCDecisionSamplingPlan` | `was_default` | New boolean, optional. True when the version was the default at the decision; empty on every plan from before this change | BR13 |
| `QCSamplingStandardEvent` | `result_version` | New small integer. 1 on every row from before this change, 2 on new rows. A replay of a version 1 row answers `IDEMPOTENCY_REPLAY_UNAVAILABLE` (BR20). The column is added with a default, so the append-only trigger does not fire | BR20, S11 |
| `QCSamplingStandardEvent` | `event_type` | Enum gains `DEFAULT_SET`, `ARCHIVED`, `RESTORED`. Each holds both states | S11, S17 |
| `Role` | `permissions` | Data only: the key migration of BR16 | BR16 |

The ranges and the cells keep their tables. The matrix of every new version has the 15 ISO
ranges; the service enforces it (BR4). The database keeps its range policy check (publish guard).
"Dikoreksi" is not stored: the read compares each cell with the ISO table of the version's AQL
value (`api.md` → Version response).

## Data rules (D13)

| Name | Kind | Rule |
|---|---|---|
| `qc_sampling_standards_name_key` | unique index on `lower(btrim(name))` | BR2 |
| `qc_sampling_standards_name_check` | CHECK: the name holds a character that is not a space | BR1 |
| `qc_sampling_standards_one_default_key` | partial unique index on `is_default` where it is true | BR9 (at most one) |
| `qc_sampling_standards_default_published_check` | CHECK: `is_default` only on `PUBLISHED` | BR9, BR10 |
| `qc_sampling_standards_default_exists` | constraint trigger, deferred to commit: when a `PUBLISHED` or `ARCHIVED` row exists, exactly one `PUBLISHED` default exists. So the last published version cannot leave `PUBLISHED`, in one statement or in two | BR9, BR10, AB7 |
| `qc_sampling_standards_published_fields_check` | Changed: the document code and the revision are no longer required | BR8 |
| `qc_sampling_standards_state_guard` | Changed. A `PUBLISHED` or `ARCHIVED` row refuses a delete. Its update may change only `status` (`PUBLISHED` ↔ `ARCHIVED`), `is_default`, `version`, and `updated_at`. An update to `ARCHIVED` of a row whose old `is_default` is true is refused, whatever else the statement changes | BR7, BR10, AB7 |
| `qc_sampling_standards_iso_check` | CHECK: `iso_based` → the AQL value is one of the six (BR3) | BR3, AB11 |
| `qc_sampling_standards_insert_guard` | Changed: an insert needs `iso_based` true. Only the migration leaves `false` on old rows | BR19, AB11 |
| `qc_sampling_standards_state_guard` (marker part) | Added: an update never changes `iso_based` | BR19, AB11 |
| `qc_sampling_standards_name_trgm` | GIN trigram index (`pg_trgm`, as `outlets_name_trgm`) on `name`, not on `lower(name)`. The list `search` matches with `ILIKE`, which ignores case, so the index serves it (`sampling-standard.service.ts:315`) | S22, D02 |
| `qc_sampling_standards_state_guard` (publish part) | Added: a row with `iso_based` true publishes only with the 15 ISO ranges, bound for bound. A legacy row keeps the old range policy | BR4, AB11 |
| `qc_decision_sampling_plans_published_standard_guard` | Changed: it reads the standard `FOR SHARE`, not `FOR KEY SHARE`. A published version can now change status, so the guard must wait for an archive (L457) | BR12, AB2 |
| `qc_decision_sampling_plans_chosen_reason_check` | CHECK: `chosen_reason` is empty or holds a character that is not a space | BR13 |
| `qc_sampling_standard_events_states_check` | Changed: the three new types need both states | S17 |

## Migration

Two migration folders. Each runs in one transaction; the `ALTER TABLE` statements hold an
`ACCESS EXCLUSIVE` lock on the changed tables until the commit, so no API writer sees a state
between the steps. The plan task checks that `prisma migrate deploy` runs each file in one
transaction; if it does not, the file opens and commits its own transaction.

- Folder 1: the new enum values (`ARCHIVED`, the three event types). PostgreSQL cannot use a new
  enum value in the transaction that adds it.
- Folder 2, in this order:
  1. Expand: add `name`, `is_default`, `iso_based`, `was_default`, `chosen_reason`, and
     `result_version` as optional or with a default. Drop the old checks that the new ones
     replace.
  2. Replace `qc_sampling_standards_state_guard` with the new function before the backfill: the
     new guard lets a published row change `name` only while `name` is null (the backfill), so
     no guard is disabled. The plan task may instead drop the old guard, backfill, and create the
     new one in the same transaction.
  3. Backfill: the two data items below.
  4. Validate: set `NOT NULL` on `name`, create the indexes, the checks, and the deferred
     default trigger, then replace the plan guard function.
- Data (BR17): each `PUBLISHED` row gets the name `Versi <version_number>`; the draft gets the
   name `Draft`. The default is the version active on the deploy date in Asia/Jakarta (the old
   BR6 read). When no version is active, it is the published version with the highest
   `version_number`. The stored plans do not change.
- Data (BR16): each `roles.permissions` array that holds `qc:sampling-standard:manage` gets
   `qc:sampling-standard:read`, `:write`, and `:publish`, and loses `manage`. Each array that
   holds `qc:incoming:read` gets `qc:sampling-standard:read`. No array gets
   `qc:incoming:sampling-choose`. No key appears twice.

Before the migration is written, grep `qc:sampling-standard:manage` and `effective_from` in
`apps/api/prisma/seed*`, `apps/api/scripts/`, and the test fixtures (L137). The development seed
publishes IK.QC.01.01 Rev 00 as version 1; it now also sets its name and the default.

## Delete strategy (D11)

Unchanged: the draft is hard deleted. A published or archived version and a stored plan are never
deleted. An archive is a status, not a delete.
