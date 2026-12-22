# QC Incoming item names — Flow

## Main flow

Implemented on the existing paged read. No QC status changes.

```mermaid
sequenceDiagram
    actor Reader
    participant List as QC Incoming
    participant API
    participant DB as PostgreSQL
    Reader->>List: Open the existing list
    List->>API: GET /api/app/qc/incoming on a query cache miss
    API->>API: Check permission and validate query
    API->>DB: Read scoped page with item slugs and PO item IDs and count matching records
    DB-->>API: Incoming records and total
    opt Nonempty item set
        API->>DB: Resolve all page names with one array parameter
        DB-->>API: PO item IDs and resolved names
    end
    API->>API: Keep summaries and map ordered names per Incoming
    API-->>List: Page with names
    List-->>Reader: Up to three names per row
    opt More than three items
        Reader->>List: Select +N lainnya
        List-->>Reader: All names from the current row
        Reader->>List: Dismiss popover
        List-->>Reader: Same row and page
    end
```

## Access and failure

Reject unauthenticated or unauthorized reads before loading rows. Apply the same purchase category predicate to the page and total.
Show the existing retry state on list failure. Keep names within the active row when data refreshes.
Unmount the popover if its row disappears. Use the existing number link for detail.

## Jobs and cross-module calls

Read the PO item through Prisma. No cross-feature service call, write, new cache, background job, lock or idempotency key applies.
