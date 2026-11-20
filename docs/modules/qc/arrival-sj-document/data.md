# QC Incoming — arrival with Surat Jalan document — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and
`apps/api/prisma/migrations/`. This change adds one enum and one column. It adds no table.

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
| `QCAttachment` (`qc_attachments`) | New column `document_type`, not null, default `OTHER` | CHECK: `document_type = 'OTHER'` unless `owner_type = 'INCOMING'` | none new; the count of Surat Jalan files uses `@@index([incoming_id, deleted_at])` (at most 90 rows per arrival) | planned |

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `QCAttachmentDocumentType` | in `packages/shared/src/enums.ts` | `SURAT_JALAN`, `PACKING_LIST`, `OTHER` | planned |

`bun run check:parity` fails when the two lists differ.

## Normalization

No new model. `document_type` depends only on the attachment row (`id`); the table stays in BCNF.

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `QCAttachment` | soft delete (`deleted_at`, reason), unchanged | unchanged | The delete is refused after the receive (BR7), and when it removes the last Surat Jalan file (BR6) |

## Data rules

- Migration: add the enum and the column with default `OTHER`. Every present row gets `OTHER`
  (ASSUMPTION 2 in `README.md`). No backfill of files (ASSUMPTION 1).
- The named CHECK keeps `SURAT_JALAN` and `PACKING_LIST` on `INCOMING` rows only.
- "At least one active Surat Jalan file" is a service rule under the owner row lock, not a
  database constraint: arrivals saved before this change have none.
- The create writes the arrival, its items, its attachments, and the audit events in one
  transaction (BR2).
