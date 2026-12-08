# QC sampling standard simplified — Data

Status of every item in this file: planned (plan: written by `feature-plan`).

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
        date effective_from "now optional, history only"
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
| `QCSamplingStandard` | `effective_from` | Becomes optional. A new version stores none. Old versions keep their date as history. The index `qc_sampling_standards_active_idx` is dropped | BR11, BR17 |
| `QCSamplingStandard` | `document_code`, `revision` | Stay; no longer required at publish | BR8 |
| `QCDecisionSamplingPlan` | `chosen_reason` | New, text up to 500, optional. Set only when the decision chose a version other than the default | BR13 |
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
| `qc_sampling_standards_default_exists` | constraint trigger, deferred to commit: when a `PUBLISHED` row exists, one default exists | BR9 (at least one) |
| `qc_sampling_standards_published_fields_check` | Changed: the document code and the revision are no longer required | BR8 |
| `qc_sampling_standards_state_guard` | Changed. A `PUBLISHED` or `ARCHIVED` row refuses a delete. Its update may change only `status` (`PUBLISHED` ↔ `ARCHIVED`), `is_default`, `version`, and `updated_at` | BR7, BR10 |
| `qc_decision_sampling_plans_published_standard_guard` | Changed: it reads the standard `FOR SHARE`, not `FOR KEY SHARE`. A published version can now change status, so the guard must wait for an archive (L457) | BR12, AB2 |
| `qc_decision_sampling_plans_chosen_reason_check` | CHECK: `chosen_reason` is empty or holds a character that is not a space | BR13 |
| `qc_sampling_standard_events_states_check` | Changed: the three new types need both states | S17 |

## Migration (one schema migration, one data migration)

1. Schema: the enum values, the columns, the indexes, the checks, and the changed triggers above.
2. Data (BR17): each `PUBLISHED` row gets the name `Versi <version_number>`; the draft gets the
   name `Draft`. The default is the version active on the deploy date in Asia/Jakarta (the old
   BR6 read). When no version is active, it is the published version with the highest
   `version_number`. The stored plans do not change.
3. Data (BR16): each `roles.permissions` array that holds `qc:sampling-standard:manage` gets
   `qc:sampling-standard:read`, `:write`, and `:publish`, and loses `manage`. Each array that
   holds `qc:incoming:read` gets `qc:sampling-standard:read`. No array gets
   `qc:incoming:sampling-choose`. No key appears twice.

Before the migration is written, grep `qc:sampling-standard:manage` and `effective_from` in
`apps/api/prisma/seed*`, `apps/api/scripts/`, and the test fixtures (L137). The development seed
publishes IK.QC.01.01 Rev 00 as version 1; it now also sets its name and the default.

## Delete strategy (D11)

Unchanged: the draft is hard deleted. A published or archived version and a stored plan are never
deleted. An archive is a status, not a delete.
