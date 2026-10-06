# Immutable Forecast and Recommendation history

## Status and authority

Design approved for implementation planning by user `continue` at 21:32 WIB;
implementation has not started.

User request, 2026-10-06 21:25: review finalization across Recommendation and
Forecast FG/RM so later status, Safety and Sales Window changes cannot alter
historical data. User confirmed at 21:26: archive the complete selected-period
view, including its horizon, while subsequent anchor periods remain editable.

Working branch: `feature/rm-recommendation`. Existing allocation/sidebar changes
remain intact. This work extends finalization persistence; it does not revise
the newly approved chronological stock formula.

## Verified current gaps

1. `forecast.mutation.shared.ts:660` marks existing selected-month Forecast rows
   FINALIZED and captures three PERCENTAGE parameters. No complete read snapshot.
2. `forecast.mapper.utils.ts` still projects current opening stock on reads;
   `forecast.read.shared.ts:109` reads current Sales Window and issuance history.
3. `forecast.read.shared.ts:114` filters current master status/deletion. A FG
   becoming ineligible can disappear from its old forecast list/detail.
4. `rm-forecast.mutation.shared.ts:422` only locks existing RMForecast rows.
   FG-active recommendations without an RMForecast row are not finalized.
   The current dialog explicitly documents that limitation.
5. `rm-planning.source.shared.ts` reloads current active FG, recipes and Safety;
   `rm-planning.read.shared.ts` recomputes recommendation using current inputs.
6. `rm-planning.scope.shared.ts` classifies current preferred suppliers. Changing
   supplier can move an old recommendation between FFO/FP Import/FP Local.
7. Frontend Forecast/RM columns and PDF options use current global settings.
   Freezing numbers alone would leave labels/windows historically incorrect.
8. Master RM is redirected away when today's FG mode is active. Historical
   Master RM must remain reachable even after a mode switch.
9. `RawMaterial` has no lifecycle status enum today. Its relevant lifecycle
   state is deletion, Others classification and supplier classification; do not
   invent a new RM status feature as part of history work.

## Approach decision

Recommended: materialize complete, versioned, typed result snapshots per anchor
period. Read finalized data from snapshots; live data remains editable for
other periods.

Rejected alternatives:

- Lock every related master/source record: would block valid future operations
  and still would not protect history against later calculation-code changes.
- Save only inputs and recalculate history: better provenance, but future formula
  or rounding changes can alter old output. Store outputs plus sufficient input
  provenance instead.

## Business semantics

An October archive contains the exact October view and all months in its captured
horizon. Changing November's live forecast does not change October's archived
November column. November can have its own later archive.

Finalize scope remains explicit and independent:

- Forecast FG General and Forecast FG Others are separate scopes. Finalizing
  General must not silently finalize Others.
- RM finalization covers the entire regular-RM period, not the current page,
  selection, search or supplier tab. FFO, FP Import and FP Local are views of one
  captured dataset with frozen supplier classification. Include hidden and
  unresolved-supplier rows in the archive; visibility/group filters select them.
- When the captured source is RM_ENGINE, Master RM and all three recommendation
  views derive from that same captured dataset. When FG_BOM is active, capture
  recommendations even if no independent RMForecast rows exist.
- Finalizing FG does not silently finalize RM, or vice versa. Each archive has
  its own timestamp. RM captures its actual FG/BOM inputs and outputs at its own
  finalization; provenance identifies any source archives used. A draft/live RM
  result must not be presented as already frozen merely because FG is finalized.
- Subsequent-period edits remain possible, even for months also displayed inside
  an earlier archive. The earlier archive is an independent historical view.
- Finalized archive is immutable. No reopen, replacement or revision workflow is
  added in this scope. Duplicate identical Finalize is idempotent; conflicting
  capture settings for an already finalized scope return 409.

## Frozen information

Capture results and contextual inputs, not presentation preferences:

| Area | Stored information |
| --- | --- |
| Identity | IDs as immutable keys, code, slug, name, category, unit, size, Others flag, FG status, RM deletion/classification state |
| Configuration | Source mode, model, Sales Window, Safety Window, lead-time option, row Safety/EDAR/ACUAN parameters, growth inputs, selected horizon, row Total Need horizon |
| FG calculation | Gross and operational monthly forecast, Need Produce, stock surplus/coverage, Safety, totals, error/model metadata, sales-history values and their periods |
| BOM provenance | Contributing FG identities, recipe lines/quantities, size factors, net FG inputs, per-line rounded RM needs and actual-based Safety contributions |
| RM calculation | Engine/source/effective monthly needs, manual overrides including zero, Safety, stock, Net Stock, Open PO, Total Need and comparison, recommendation |
| Purchasing context | Preferred supplier/group at capture, PO quantities and detail rows used by the historical dialog, Work Order quantity/status/visibility at capture |
| Audit | Finalizer identity, finalized timestamp, schema version, calculation version, snapshot ID and deterministic row ordering |

Column visibility, search, page size and sort direction remain user preferences.
They can rearrange/filter the archive but never alter captured numbers or totals.
CSV/PDF use the same captured rows and calculation metadata. A print timestamp
may change; the calculation timestamp and numerical contents must not.

## Persistence and schema

Add a dedicated archive header and archive rows, separate from mutable Forecast
and RMForecast engine tables:

- Header: ID, scope (`FG_GENERAL`, `FG_OTHERS`, `RM`), anchor month/year,
  selected horizon, captured configuration, schema/calculation version,
  finalized_at/by and completeness classification.
- Unique key `(scope, year, month)` prevents double-finalization races.
- Rows: archive ID, immutable entity key, captured slug/code/name/group, stable
  ordinal, typed JSON payload and typed calculation provenance. Unique key
  `(archive_id, entity_key)`; indexes support archive pagination and group lookup.
- Child rows may cascade only from the archive header. No cascading foreign key
  from mutable FG/RM/supplier masters. Deleting a master must not delete history.
- Validate snapshot payload with canonical `@erp/shared` Zod schemas before
  persistence and when serving it. Do not trust arbitrary JSON casts.
- Store numerical precision as currently returned; screen rounding stays a
  presentation rule. Store captured periods explicitly, not implicit offsets.

No migration may fabricate original historical inputs from today's master data.
Migration is additive; generation and test migration run only against validated
test targets before any separately authorized deployment.

## Capture and concurrency

Finalize builds the full eligible scope using the same calculations as live
list/detail/report, under one consistent transaction snapshot. Do not assemble
an archive from independent paginated HTTP requests.

Use a scope/anchor transaction lock plus the unique archive key. Coordinate
existing forecast writes and finalized-period checks with this lock. Ensure
run/adjust/reset cannot commit a write to the anchor after finalization succeeds.
Define one lock order for finalize and existing mutation paths to avoid deadlocks.

All related source reads (settings, stock, issuance, recipes, supplier, PO, WO,
overrides) must observe the same transaction snapshot. Concurrent master updates
may appear wholly before or after that snapshot, never as mixed row versions.
Persist header/rows and mark the existing applicable anchor rows FINALIZED in
one transaction. Failure leaves neither partial history nor half-finalized data.
Do not create fake engine results just to make FG_BOM recommendation locks work.

Snapshot is the authority for an archived anchor. New master entities must not
appear in that historical dataset. Period mutations targeting a finalized anchor
return 409 even when the entity had no old Forecast/RMForecast row.

## Read paths and frontend

Resolve historical period metadata before deciding whether to execute live
queries. Complete snapshots never fall back to live master joins or calculations.

Existing list/detail/export paths select the snapshot for finalized anchors.
Filtering, ordering, membership and total counts use captured values. Slug-based
historical detail resolves captured slug, even if the master slug changed/deleted.
Historical Open PO and WO dialogs use captured details, clearly dated.

Responses include a shared historical context: snapshot ID, completeness, scope,
anchor, horizon, mode, captured windows, finalized_at/by and calculation version.
Frontend derives table headers, descriptions and PDF options from this context.
Changing the URL horizon cannot expand/recompute a finalized archive; normalize
to its saved horizon and show it as locked.

Provide an `Arsip Periode` entry accessible with existing read permissions. It
lists available archive periods/scopes, including historical Master RM after
FG-active mode hides live Master RM. Opening an archive must bypass the live
Master redirect without exposing any unauthorized scope.

Archived views are read-only. Run, adjust, reset, horizon, visibility and WO
mutation actions are not available there; backend independently rejects writes
to finalized anchors. Master edits elsewhere remain possible for future periods.
Operational PO workflows remain outside the archive; a later PO receipt does
not rewrite historical Open PO or recommendations.

## API contract direction

- Extend current FG General/Others and RM Finalize requests with selected horizon
  and RM report context needed for capture. Existing month/year remain required.
  Each request makes scope visible in its confirmation dialog.
- Existing read routes gain optional history metadata without FE wire mirrors.
  Add archive index/detail endpoints for explicit historical navigation under
  the Forecast module, with per-scope read permissions.
- Finalize uses existing `forecast:finalize` / `forecast:rm:finalize` permissions;
  archive reads require corresponding `forecast:read` / `forecast:rm:read`.
- Every route explicitly validates inputs and attaches permission middleware.
  Successful Finalize logs activity after service success. Services do not know
  HTTP Context or status codes; controllers map errors to normal API responses.
- Reject unsupported snapshot versions with an explicit unavailable-history
  error; never replace a corrupt/missing historical payload with live values.

## Existing FINALIZED data

Old records contain only partial history. Preserve existing stored forecast and
Safety values and mark `LEGACY_INCOMPLETE`. Do not label reconstructed live stock,
sales history, BOM or supplier context as historical.

Historical UI must clearly say `FINALIZED lama — snapshot lengkap tidak tersedia`.
Show only quantities whose provenance is actually stored; unavailable fields are
absent/null through an explicit partial-history contract, not invented zeros.
No automatic re-finalize/backfill using current data. Any later recovery requires
a separately reviewed reliable historical source and audit trail.

## Acceptance and verification

1. Finalize a fixture with multiple FG sharing RM, FFO/Import/Local suppliers,
   overrides, Safety, stock, Open PO and WO. Save all list/detail/report outputs.
2. Change FG status to DISCONTINUE, soft-delete/rename masters, change supplier
   priority/group, recipes, size, Safety percentage, Sales/Safety Windows, mode,
   stocks, issuance and PO receipts. Captured outputs and membership stay equal.
3. FG-active RM with no RMForecast rows can be finalized and remains immutable.
4. Table, detail, PDF and CSV use the same stored periods/windows/results.
5. Historical Master RM remains reachable after global FG activation.
6. Finalize captures all pages/hidden rows, not the current table slice.
7. Concurrent finalize calls yield one archive; failure rolls back everything.
   Race run/override/reset against finalize and prove no successful late write.
8. November remains editable after October is archived, while October's November
   column remains unchanged. Attempted October writes return 409.
9. Legacy finalized records remain available with explicit incomplete provenance;
   no live-value substitution and no destructive historical migration.
10. Test direct unauthorized archive access, exports and cross-scope IDs (401/403).

Required verification: RED/GREEN service and route tests on isolated real
PostgreSQL/Redis; shared contract tests; FE query/state/archive-mode tests;
typecheck, conventions, architecture, builds and security/code reviews. Browser
checks remain excluded under the user's current preference and must be reported
as unverified. Preserve backup/restore and single-runner ownership for test DBs.

## SOP compliance

Schema → service → controller → route → registration. Shared schema is canonical;
Indonesian validation, strict inputs, `.partial()` where updates are applicable.
No `any`, lazy casts or `z.coerce`. Parameterized queries only; stable indexed
pagination, batch capture (no N+1), atomic multi-write transaction, explicit
P2002/P2025 mapping and standard response/activity-log boundaries. No new tokens,
client secrets or environment variables. UI uses current semantic palette,
existing table/dialog primitives and light-only layout; print stays grayscale.

Documentation must update Finalize semantics, API and frontend integration docs,
archive/legacy caveats, migration notes, changelog and verification evidence.

## Design review checklist

- [x] Full-period archive semantics confirmed by user.
- [x] Current implementation gaps traced to source.
- [x] Snapshot vs live data, scope, later-period behavior and old-data limits explicit.
- [x] No policy that locks mutable masters or fabricates historical inputs.
- [x] User review of this written design before implementation planning (21:32 WIB).
