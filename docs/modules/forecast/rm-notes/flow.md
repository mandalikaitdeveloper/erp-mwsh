# Forecast — RM notes per month — Flow

## Save a note

```mermaid
sequenceDiagram
    actor P as Planner
    participant W as Web (note dialog)
    participant A as API PUT /forecast/rm/notes/:rm_slug
    participant DB as Postgres
    P->>W: Edit "Catatan" of RM X, month M
    W->>A: month, year, text, version (read value; 0 = none)
    A->>A: requirePerm forecast:rm:adjust, validate (strict)
    A->>DB: find RM by slug (404 if missing)
    A->>DB: tx begin: read current note of (RM, M)
    alt trimmed text equals current text, or empty and no note (BR6)
        A-->>W: 200, current note, no write
    else version differs from current version, 0 when none (BR5)
        A-->>W: 409
    else empty text
        A->>DB: delete note where version = v; insert revision (before, null)
    else no current note
        A->>DB: insert note version 1; insert revision (null, after)
    else current note
        A->>DB: update note set version + 1 where version = v; insert revision (before, after)
    end
    DB-->>A: 0 rows (parallel change) or P2002 (parallel create) → rollback, 409
    A->>A: logActivity UPDATE
    A-->>W: 200, the note or null
    W->>W: invalidate the RM list, the Discontinue material list, and the note history
```

BR6 runs before BR5, so a retried save of the same text returns 200. The `before` text comes
from the read inside the transaction. The write keeps the `version` guard, so a change committed
between the read and the write gives 0 rows and a 409. No `FOR UPDATE` is needed (D12).

## Read

- RM list (`GET /forecast/rm`, all groups) and its reports: the RM reader adds one reader
  call to its existing `Promise.all` batch (`rm-forecast.read.shared.ts`). The reader runs one
  `$queryRaw` with `rm_id = ANY(ids)`, `start_month`, and `start_year`: one bound array, even for
  a 50,000-row report (L131).
- Discontinue material view and its reports: the material service calls the same reader once
  with the RM ids of its rows and the view's `month` and `year`.
- History (`GET /forecast/rm/notes/:rm_slug/history`): revisions of one RM, newest first, paged,
  with an optional month and year filter.

## Cross-module read

The Discontinue material service (`forecast/discontinue/material/`) reads notes through one
reader in `forecast/rm/internal/` (for example `rm-note.read.shared.ts`), the same way it reads
other RM data today. It never imports the note service. The reader takes a list of `rm_id`, a month, and a year,
and returns a map `rm_id → note` from one query.

## Not affected

The RM forecast run, reset, finalize, unfinalize, Work Order save, and PO Candidate do not read
or write notes (BR7, BR8).
