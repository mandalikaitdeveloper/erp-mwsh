# Forecast — RM notes per month — Flow

## Save a note

```mermaid
sequenceDiagram
    actor P as Planner
    participant W as Web (note dialog)
    participant A as API PUT /forecast/rm/notes/:rm_slug
    participant DB as Postgres
    P->>W: Edit "Catatan" of RM X, month M
    W->>A: month, year, note, version (read value; 0 = none)
    A->>A: requirePerm forecast:rm:adjust, validate (strict)
    A->>DB: find RM by slug (404 if missing)
    alt note empty after trim
        A->>DB: tx: delete note where version = v; insert revision (before, null)
    else no current note and version = 0
        A->>DB: tx: insert note version 1; insert revision (null, after)
    else current note
        A->>DB: tx: update note set version + 1 where version = v; insert revision (before, after)
    end
    DB-->>A: 0 rows or P2002 → 409
    A->>A: logActivity UPDATE
    A-->>W: 200, the note or null
    W->>W: invalidate the RM list, the Discontinue material list, and the note history
```

Same text as the current note: 200 with the current note, no write, no revision (BR6).

## Read

- RM list (`GET /forecast/rm`, all groups) and its reports: the page query joins
  `rm_planning_notes` on `rm_id` and the read month (`start_month`, `start_year`).
- Discontinue material view and its reports: the material query joins the same table on the
  view's `month` and `year`.
- History (`GET /forecast/rm/notes/:rm_slug/history`): revisions of one RM, newest first, paged,
  with an optional month and year filter.

## Cross-module read

The Discontinue material service (`forecast/discontinue/material/`) reads notes through one
reader in `forecast/rm/internal/` (for example `rm-note.read.shared.ts`), the same way it reads
other RM data today. It never imports the note service. The reader returns a map
`rm_id → note` for one month and a list of `rm_id`, or a SQL fragment for the existing join.
The plan picks one of the two forms after it reads the material query.

## Not affected

The RM forecast run, reset, finalize, unfinalize, Work Order save, and PO Candidate do not read
or write notes (BR7, BR8).
