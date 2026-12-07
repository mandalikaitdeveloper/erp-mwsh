# FG Recommendation — Flows

## Read and report flow

```mermaid
sequenceDiagram
    actor U as PPIC
    participant W as FG Recommendation UI
    participant A as Forecast API
    participant D as Current forecast and planning data
    U->>W: Open filtered paged list
    W->>A: GET pair list
    A->>A: Check dedicated read permission
    A->>D: Read paged FG, batch recipes and BOM projection
    A->>D: Batch all FG contributors for page RM IDs
    A->>D: Read shared RM recommendation context
    A-->>W: Pair rows, placeholders, completeness signals, context
    W-->>U: Flat FG-grouped table
    U->>W: Export ALL or SELECTED
    W->>A: POST CSV or print request
    A->>A: Rebuild filtered result, validate IDs and row cap
    A-->>W: Report
```

## Correction flow

```mermaid
sequenceDiagram
    actor U as PPIC
    participant W as FG Recommendation UI
    participant R as Canonical RM/Purchase correction UI
    participant A as Existing correction API
    U->>W: Choose Koreksi for RM row
    W->>R: Open with RM and start period
    R->>A: Load canonical RM context and correction proposal
    A->>A: Resolve category and enforce permission, scope, sign-off and Work Order guards
    A-->>R: Shared RM-period correction state
    U->>R: Save or clear proposal
    R->>A: Existing correction action with expected version
    A->>A: Lock RM period and write/audit through existing flow
    A-->>R: Updated shared proposal
    R-->>W: Invalidate RM context and pair list
```

The new screen does not own a correction lifecycle. It passes only RM identity and period into the canonical correction surface. The server resolves purchase category and applies existing category/scope checks, expected-version concurrency, audit, and sign-off/Work Order state restrictions.

## Batched read constraints

- Select the requested page of FG groups first. Fetch recipes for those FGs in one bounded query and allocate their FG forecast through the existing BOM projection helpers.
- Collect distinct page RM IDs. Batch-load every eligible recipe contributor for those RM IDs across all pages, then batch-load the contributor forecast needed for shared totals. Do not let list search or page boundaries truncate contributor context.
- Reuse existing Recommendation RM read logic for stock, Open PO, recommendation, Work Order, and correction context when its permission and query inputs fit. Preserve its source selection and period semantics.
- Keep query work bounded by page FG cap, distinct RM count, and configured horizons. Never issue a query per pair or contributor.
- Reports rebuild through the same read path and validate selection membership before serializing output.

## Correction permissions and audit

The list/report requires `forecast:fg-recommendation:read`. Correction permission is measured separately against the canonical RM context. The action is hidden unless the user can correct that RM through its existing purchase category and scope. Direct write requests still pass the existing backend guards. Existing activity/audit records, expected-version checks, RM period lock, and Work Order/sign-off gates remain authoritative. No new correction record or audit format is introduced.

## States

- A recipe-less eligible FG renders a stable FG placeholder row.
- A forecast row missing for a contributing FG marks RM shared subtotal incomplete and reports the known subtotal. Numeric zero remains a valid amount.
- RM recommendation may remain available from an independent RM engine calculation even when pair-level FG forecast is missing. Keep source and missing signal separate.
- A report selection changed since page load fails with conflict; refresh the result before selecting again.
