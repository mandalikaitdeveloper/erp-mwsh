# FG Create Forecast Grouping

Scope authorized by the user: implement grouping during FG create and Create Lengkap, with backend/frontend review and the canonical UI design. Existing pending FG presentation edits are retained.

## Contract and flow

Create FG accepts optional nullable `forecast_group: { id, version, role, mirror_source_fg_slug }`. The assignment schema is canonical in the existing shared forecast group contract. Omitted/null means create without grouping. Group selection uses existing groups only; creating groups and editing existing membership remain in Forecast Settings. Roles use the shared enum. Missing roles and mirror sources remain readiness warnings, consistent with Settings; cross-group mirrors are rejected. A source is cleared when switching away from MIRROR.

Create dialog renders the selector below planning parameters. Builder adds a Forecast step before Review for actors holding forecast read and settings permissions; it can be skipped by leaving the selection empty. Existing Product/Recipe/Materials branches remain intact. Review displays the selected group and role.

Backend requires `forecast:read` and `forecast:settings` when assignment is supplied, in addition to existing FG permissions. No new permission is introduced. Assignment is part of the FG transaction: check group existence and submitted version, increment version conditionally, validate ACTIVE/FAVOURITE eligibility and mirror source membership, attach the new FG, initialize ACUAN from EDAR, and append GROUP UPDATE history with canonical before/after snapshots. A conflict/error rolls back FG, RM, recipe, supplier, group version and history. Existing members are never rewritten. Snapshot-only reads have no external side effects. Update FG does not accept this creation-only assignment; Settings remains the editor.

## Database and SOP

Existing FinishGoodForecastParam group/role/mirror fields, ForecastGroup version, ForecastConfigHistory and FK indexes cover the change. No migration or new enum is needed. Shared schemas remain the only contract; controllers use validated bodies, permissions, activity logs and sendSuccess. Shared transaction helper lives beside existing inventory write helpers. No cross-feature service import, new route, raw string SQL, unsafe casts, named Tailwind palette or theme toggle. Responses retain existing forecast field masking. Query keys reuse Forecast Settings factories; creation invalidates settings groups/detail/history and forecast caches in addition to inventory caches.

## Verification

Shared contract RED/GREEN: preserved nested assignment, invalid UUID/version/role, numeric-string rejection and invalid source-role pairing. Backend RED/GREEN: normal and builder create persist assignment/history, initial ACUAN, valid mirror, missing/stale group, cross-group source, ineligible FG, concurrent version conflict, rollback after later builder failure, and non-system permission rejection. Frontend logic covers step visibility/order and error routing; existing mutation tests plus grouping cache invalidation checks remain required. Browser fixture verification covers optional selection, search/pagination, group detail, role/source changes, review, field errors, desktop/mobile and fixed footer. Authenticated live E2E remains distinct from a mocked component browser harness.
