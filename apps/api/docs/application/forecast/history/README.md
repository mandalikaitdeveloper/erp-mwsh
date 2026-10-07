# Finalized Forecast History

Base path: `/api/app/forecast/history`. Canonical contracts: `@erp/shared/forecast/history/history.schema`.

## Scope and finalization

Archives are keyed by scope, year and month: `FG_GENERAL`, `FG_OTHERS`, or regular `RM`. RM archives include Master RM and all FFO, FP Import and FP Local recommendation groups, hidden materials and unresolved supplier groups. RM Others is outside this archive scope.

| Endpoint | Permission | Body |
| --- | --- | --- |
| PATCH `/api/app/forecast/finalize` | `forecast:finalize` | `{ "month": 10, "year": 2026, "horizon": 4 }` |
| PATCH `/api/app/forecast/others/finalize` | `forecast:finalize` | same |
| PATCH `/api/app/forecast/rm/finalize` | `forecast:rm:finalize` | `{ "month": 10, "year": 2026, "horizon": 4, "po_months": 3 }` |

Old month/year-only callers default to horizon 4 and RM PO window 3. Scope comes from the endpoint, not client body. Response data contains `{ count, history }`; count is finalized engine rows, so successful FG_BOM RM capture can return zero. A COMPLETE context remains successful even with count zero.

Finalize captures the entire eligible scope across all pages under one transaction. It stores the complete selected horizon under the anchor; it does not finalize later anchors. Same request semantics return the existing archive. Incompatible horizon or RM PO window returns 409. Engine rows and locked SO remain their existing authoritative sources; archives preserve displayed output and mutable calculation context without moving those records.

## Read endpoints

| GET path | Result |
| --- | --- |
| `/` | paginated authorized archive headers |
| `/period?scope=RM&month=10&year=2026` | LIVE, COMPLETE or LEGACY_INCOMPLETE context |
| `/:archive_id` | header/context |
| `/:archive_id/rows` | captured rows, pagination and captured filters |
| `/:archive_id/rows/:entity_key` | captured identity, payload and provenance |
| `/:archive_id/export` | CSV from saved values |

FG scopes require `forecast:read`; RM requires `forecast:rm:read`. Every route has an any-read middleware followed by server-side authorization for the requested/resolved scope. A caller possessing only RM read cannot retrieve FG archive headers or rows. RM provenance discloses BOM contribution identities and calculation inputs rather than full FG master records.

Row query accepts captured search, supplier group, visibility, order, page and take. Export accepts selected columns and report context through the canonical history query contract. Saved horizon and PO periods override conflicting current requests. Standard response envelopes and pagination follow existing Forecast APIs; CSV returns its file response.

## Immutable values and provenance

COMPLETE reads never join today's master membership or recalculate values. Captured stock, Sales History, Safety, monthly outputs, overrides, total need, recommendation, supplier group, PO and WO remain unchanged after later settings/master/source edits. Persisted engine provenance is recorded only when an actual engine row exists; no synthetic model or status is inserted for FG_BOM.

Recipe provenance records FG identity, recipe quantity, size factor/mode, per-line rounded/floored monthly RM need and actual-based Safety contribution. Aggregate contributions preserve per-FG/per-period net quantity and RM need. With a one-month display, the second input month is also captured because existing planning computes a two-month comparison.

PO provenance freezes all open lines used by the aggregate. `original_ordered_qty`, `cancelled_qty` and `net_missing_qty` explain `open_qty = max(original_ordered_qty - cancelled_qty - received_qty - net_missing_qty, 0)`. Net receipt/missing quantities include reversals. These additional fields are archive-only and optional for older payloads. Operational purchasing/receipts may continue; historical PO/WO dialogs show the captured state.

Regular forecast/planning/WO period writers acquire the same ordered gate as Finalize before publishing. Archived anchors reject writes even without an engine row; future anchors remain writable. Delayed multi-month run publication acquires gates for the full requested window, skips archived target anchors and preserves original model/percentage projection indices for writable months; a wholly archived window rejects. General and Others FG archives are independent. Master settings remain editable for future work.

## Errors and legacy records

- 401 unauthenticated; 403 unauthorized scope; malformed request follows standard validator errors.
- 409 `FORECAST_PERIOD_FINALIZED`: archived write or incompatible repeat Finalize.
- 409 `FORECAST_CAPTURE_CONFLICT`: serialization contention exhausted retries.
- `FORECAST_HISTORY_EMPTY`: no eligible scope to capture.
- 409 `FORECAST_HISTORY_INCOMPLETE`: ordinary full-response/export requested for incomplete legacy data.
- 409 `FORECAST_HISTORY_UNAVAILABLE`: corrupt, inconsistent or unsupported snapshot; no fallback to live calculation.

LEGACY_INCOMPLETE rows preserve provable persisted facts only. Unknown labels, stock, windows and historical inputs remain unavailable. Dedicated archive CSV/PDF can show sparse facts; ordinary live tables do not invent zeros or reconstruct missing history from current data.

## Migration and recovery

Storage is additive: `ForecastArchive`, `ForecastArchiveRow`, `ForecastPeriodGate`. Before applying the migration, validate the target and retain a verified PostgreSQL backup. Legacy classification based on current master at migration is explicitly labeled. Restoring missing old BOM/stock/settings automatically is unsupported.

Do not roll back by deleting archives. An old binary without archive guards can write finalized periods; disable Forecast writes during rollback and restore the verified backup or deploy a forward fix preserving guards. No production deployment or database migration execution is implied by local test/build evidence.

Verification and remaining gates: [plan](../../../../../../docs/superpowers/plans/2026-10-06-forecast-finalized-history.md), [evidence](../../../../../../docs/superpowers/reviews/2026-10-06-forecast-history-verification.md). Browser verification remains excluded by user instruction.
