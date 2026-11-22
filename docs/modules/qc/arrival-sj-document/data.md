# QC Incoming — arrival with Surat Jalan document — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and
`apps/api/prisma/migrations/`. This change adds one enum and two columns. It adds no table.

## Model

```mermaid
erDiagram
    QC_INCOMING ||--o{ QC_ATTACHMENT : has
    QC_INCOMING {
        uuid id PK
        string sj_number
        date sj_date
        string status
        int version
        boolean sj_document_required "new"
    }
    QC_ATTACHMENT {
        uuid id PK
        string owner_type
        uuid incoming_id FK
        string document_type "new"
        string title
        string file_key
        datetime deleted_at
    }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `QCAttachment` (`qc_attachments`) | New column `document_type`, not null, default `OTHER` | CHECK: `document_type = 'OTHER'` unless `owner_type = 'INCOMING'` | none new; the count of Surat Jalan files uses `@@index([incoming_id, deleted_at])` (at most 90 rows per arrival) | implemented |
| `QCIncoming` (`qc_incomings`) | New column `sj_document_required`, not null, default `false`. The arrival command sets `true` through `createArrivalIncoming`. The LEGACY fixture create keeps `false`. Rows saved before this change keep `false` | Deferred constraint trigger, see Data rules | none new | implemented |

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `QCAttachmentDocumentType` | in `packages/shared/src/enums.ts` | `SURAT_JALAN`, `PACKING_LIST`, `OTHER` | implemented |

`bun run check:parity` fails when the two lists differ.

## Normalization

No new model. `document_type` depends only on the attachment row (`id`); the table stays in BCNF.

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `QCAttachment` | soft delete (`deleted_at`, reason), unchanged | unchanged | The delete is refused after the receive (BR7), and when it removes the last Surat Jalan file (BR6) |

## Data rules

- Migration: add the enum and the column with default `OTHER`. Every present row gets `OTHER`
  (ASSUMPTION A3 in `README.md`). No backfill of files (ASSUMPTION A2).
- The named CHECK keeps `SURAT_JALAN` and `PACKING_LIST` on `INCOMING` rows only.
- "At least one active Surat Jalan file" has a service check under the owner row lock and a
  database constraint (D13). The constraint is a deferred constraint trigger in the migration
  SQL, as in `20261112090000_fg_rm_pair_invariant`. At commit it refuses a transaction that
  leaves an arrival with `sj_document_required = true` and no `qc_attachments` row with
  `document_type = 'SURAT_JALAN'` and `deleted_at IS NULL`. It fires on an insert or an update of
  `sj_document_required` on `qc_incomings`, and on an update or a delete on `qc_attachments`.
- `sj_document_required` is never set back to `false`; a CHECK-style guard in the same trigger
  refuses that update. It is internal: no DTO shows it.
- Arrivals saved before this change keep `false`, so they stay valid without a file
  (ASSUMPTION A2).
- Names in the migration `20261122140000_qc_arrival_sj_document`: CHECK
  `qc_attachments_document_type_owner_check`, function `qc_arrival_sj_document_check`, triggers
  `qc_arrival_sj_document_incoming_insert`, `qc_arrival_sj_document_incoming_update`, and
  `qc_arrival_sj_document_attachment`. Each has a `WHEN` clause, so only a row that can break the
  invariant queues a deferred event (an arrival with the flag `false` queues none).
- The test reset (`apps/api/src/test/setup.ts`) deletes the QC rows in one transaction, so the
  deferred trigger checks after the arrivals are gone.
- The arrival command writes the arrival, its items, its attachments, the audit events, and the
  shipment `arrived_on` in one transaction (BR2).
