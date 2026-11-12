# Forecast — RM notes per month — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and
`apps/api/prisma/migrations/`. This file shows the model and the decisions.

## Model

```mermaid
erDiagram
    RAW_MATERIAL ||--o{ RM_PLANNING_NOTE : "has at most one per month"
    RAW_MATERIAL ||--o{ RM_PLANNING_NOTE_REVISION : "keeps every change"
    RM_PLANNING_NOTE {
        string id PK
        string rm_id FK
        int month "1-12"
        int year "2000-2100"
        string note "1-2000 chars"
        int version "starts at 1"
        string created_by "actor email"
        string updated_by "actor email"
        datetime created_at
        datetime updated_at
    }
    RM_PLANNING_NOTE_REVISION {
        string id PK "uuid"
        string rm_id FK
        int month
        int year
        string note_before "null on create"
        string note_after "null on clear"
        int version_after "0 on clear"
        string changed_by "actor email"
        datetime changed_at
        int seq
    }
```

The revision row names the RM and the month, not the note id. A clear deletes the note row
(BR3), and its revisions must stay.

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `RmPlanningNote` (`rm_planning_notes`) | The current note of one RM and month | `@@unique([rm_id, month, year])`; `note` VarChar(2000); CHECK month 1–12, year 2000–2100, `note ~ '[^[:space:]]'` (a non-space character; `btrim()` alone trims only spaces); FK `rm_id` → `raw_materials`, `onDelete: Restrict` | None extra: the unique index serves the read `rm_id = ANY(ids) AND month AND year` | implemented |
| `RmPlanningNoteRevision` (`rm_planning_note_revisions`) | Append-only log of every create, change, and clear | `id` `String @id @default(uuid())`, as `RMWorkOrderChange` (no BigInt in a response); FK `rm_id`, `onDelete: Restrict`; CHECK `note_before IS NOT NULL OR note_after IS NOT NULL` | `seq Int @default(autoincrement())` is the insert order, the history tie-breaker (L140); `@@index([rm_id, changed_at(sort: Desc), seq(sort: Desc)])` for the history; `@@index([rm_id, year, month])` for a month filter | implemented |

No new enum. The revision action is derived: `note_before` null = create, `note_after` null =
clear, else change.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `RmPlanningNote` (`rm_planning_notes`) | `id`; `(rm_id, month, year)` | Every column depends on the whole key. `version` is a stored counter for BR5, not a derived value | BCNF |
| `RmPlanningNoteRevision` (`rm_planning_note_revisions`) | `id` | Each row is one event. `note_before` repeats the previous `note_after` on purpose: the row stays readable alone, and a gap in the log stays visible | BCNF |

## Reference check

| Reference element | Decision | Reason |
|---|---|---|
| `RMRecommendationCorrection` (`schema.prisma:924-942`) | kept as the key pattern: `rm_id`, `month`, `year` SmallInt, `version`, actor email | Same grain, same optimistic lock |
| `RMRecommendationCorrection.reason` | not taken | Belongs to the Work Order correction (README → Codebase findings) |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `RmPlanningNote` | hard delete on clear (BR3) | the revision keeps the text | One current row per month; an empty note has no meaning |
| `RmPlanningNoteRevision` | never deleted | kept forever | The user's rule: history is not lost |
| `RawMaterial` delete | refused while notes or revisions exist (`Restrict`) | — | Same as the other per-month RM tables |

## Data rules

- Unique `(rm_id, month, year)` holds BR1 under parallel first saves (P2002 → 409).
- The note save and its revision insert run in one `prisma.$transaction` (BR4).
- The RM forecast run and reset (`forecast/rm/internal/rm-forecast.reset.shared.ts`) do not touch either table (BR8).
