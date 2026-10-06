# Forecast History — frontend integration

Consume shared history DTOs directly. `/forecast/history` offers archive index and captured row filters. Existing FG, Others and regular RM pages resolve selected anchor context before live mode redirects.

- LIVE uses current behavior/settings; no run/finalize is inferred from date alone.
- COMPLETE uses captured mode, source, horizon, Sales/Safety windows and PO periods. Table and PDF reuse existing renderers in read-only mode. CSV exports saved data. Current account/preparer/print time may change; numerical and finalized context cannot.
- LEGACY_INCOMPLETE uses sparse known fields with an explicit incomplete-history banner, never full-table placeholder zeros.

Saved Master RM archives remain accessible when current FG Forecast mode hides live Master RM. General FG uses captured `fg_forecast_active`; Others retains its own behavior. Recommendation FFO/FP Import/FP Local share the regular RM archive and captured supplier classification.

Finalize dialogs submit selected horizon and RM PO window. Successful `{ count: 0, history: { state: "COMPLETE", ... } }` is valid FG_BOM capture. Invalidate history and affected FG/BOM/RM live caches after success. Protected cache is cleared on account/role/permission changes; index additionally filters scopes according to current permissions.

Archive views remove run, adjustment, reset, hide, horizon and WO mutation actions. PO/WO dialogs show immutable capture details. URL contains selected archive/filter state and reflects saved windows; it cannot expand historical calculations.

See [API and recovery contract](README.md). FE logic/build evidence is separate from API integration and browser verification; browser tests were explicitly declined.
