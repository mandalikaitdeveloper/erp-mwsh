# FG Issuance CSV Import

Implementation scope: existing FG import pipeline, extended for wide channel
columns. Canonical contract:
`packages/shared/src/inventory/issuance/fg/import/import.schema.ts`.
Backend: `src/modules/application/inventory/issuance/fg/import/`.

## CSV formats

Wide import uses FG master `code` as `SKU`. Remaining headers are current active
issuance-channel **codes**, not labels. Channels come from the master, not a
fixed enumeration. `ALL` is excluded from wide imports to avoid adding an
aggregate to channel-level quantities in Forecast history.

```csv
SKU,OFFLINE,ONLINE,SPIN_WHEEL,GARANSI_OUT,B2B,LAIN_LAIN,BAGI_VIAL
REPLACE-WITH-FG-CODE,100,50,,0,25,10,5
```

Blank/whitespace qty cells and omitted channel columns leave existing values
untouched. Explicit `0` overwrites qty with zero. Every nonblank cell becomes
one write entry keyed by FG/channel/year/month. Quantities replace existing
values, never increment them. FG quantities must be finite integers between
0 and 2,147,483,647.

Legacy format remains supported:

```csv
CODE,QTY
REPLACE-WITH-FG-CODE,100
```

Legacy execution selects one channel; omitted selector uses the existing `ALL`
default. `CODE,QTY,CHANNEL` is not a per-row channel import format. Do not use
that sample to send several channels. Wide and legacy headers cannot be mixed.

Use comma-separated CSV, preferably UTF-8 BOM and CRLF for Excel. Keep SKU
columns as text to preserve leading zeros. Replace all example values before
execution. Select month/year in the preview form; period is not a CSV column.

## Pipeline

```mermaid
flowchart LR
  CSV --> Preview[Parse and validate]
  Preview --> Cache[Owner-scoped Redis preview]
  Cache --> Execute[Validate period and channels, acquire lock]
  Execute --> Queue[BullMQ job]
  Queue --> Worker[Revalidate cache and master data]
  Worker --> Bulk[Guarded transactional upsert per 500 entries]
  Worker --> Status[Progress and result]
```

Preview identifies mode `single` or `multi`. Wide preview includes ordered
channel code/name metadata, `source_rows`, `empty_cells`, and normalized rows
with `code`, `channel_code`, `source_row`, `qty`, `errors`. `total`, `valid` and
`invalid` count write entries, not source SKUs. Invalid qty is displayed as an
invalid entry and never written as zero. Duplicate SKU source rows invalidate
their nonblank entries. Invalid entries are skipped; valid entries may execute.

Structural failures reject the file: malformed CSV/row width, unknown/inactive/
duplicate/empty/ambiguous headers, `ALL`, or mixed format. A file with no valid
write entries cannot execute. Limits: 10 MB, 5,000 source rows, 50,000 nonblank
expanded entries. Blank cells do not count as writes.

## HTTP contract

Base: `/api/app/inventory/issuance/fg/import`.
Auth: PASETO Bearer, active account, `inventory:fg-issuance:import` on every
endpoint. Preview/status ownership is scoped to the authenticated actor.
Responses use the standard `{status,data}` envelope; errors use the standard
API error envelope. See canonical schema for precise response types.

| Method | Path | Input | Success |
| --- | --- | --- | --- |
| POST | `/preview` | Multipart `file` containing CSV | 201 preview |
| GET | `/preview/:import_id` | UUID path param | 200 owner preview |
| POST | `/execute` | Strict JSON body below | 202 queued import |
| GET | `/status/:import_id` | UUID path param | 200 state/progress/result |

Multi-channel execution omits `channel_code`; cached header channels are
authoritative. A supplied selector is rejected, not used to override CSV:

```json
{"import_id":"019d3300-0000-7000-8000-000000000001","year":2026,"month":10}
```

Legacy execution may select a channel:

```json
{"import_id":"019d3300-0000-7000-8000-000000000001","year":2026,"month":10,"channel_code":"OFFLINE"}
```

Year range: 2020–2099; month: 1–12. The period must be closed: at most the
month before the current Asia/Jakarta month (2026-11-12 decision). Execute
refuses a later period before it takes the lock, and the worker checks it again
before any write. Preview/execute mutation controllers retain activity logging.
Result distinguishes channels, source rows, empty cells, applied entries,
skipped entries and warnings. Multi result has `channel_codes`, never a
synthetic `channel_code: "ALL"`. Legacy cached preview/job/result without mode
remain single-channel compatible.

| Status | Trigger |
| --- | --- |
| 400 | Invalid CSV/header/body/qty metadata; expired or unusable execute preview; mode selector conflict; absent/inactive channel; period not closed (`PERIOD_NOT_CLOSED`) |
| 401 | Missing/invalid authentication or inactive account |
| 403 | Missing FG issuance import permission |
| 404 | Missing or foreign preview/job |
| 409 | Import already executing / execution lock conflict |
| 413 | File, source-row or expanded-entry limit exceeded |

Existing stable error codes include `INVALID_CSV_FORMAT`,
`PERIOD_NOT_CLOSED`, `CHANNEL_NOT_FOUND`, `CHANNEL_INACTIVE`.
`INVALID_IMPORT_CACHE` (400) rejects corrupt cached previews;
`INVALID_IMPORT_RESULT` (400) rejects present but invalid persisted job results.
An absent result remains an explicit unavailable-result UI state. A missing,
expired or foreign **execute** preview returns 400 consistently; preview/status
GET requests return 404 for missing/foreign records.
Failed job status exposes safe `IMPORT_FAILED`, not raw worker errors.
Additional machine error codes are recorded with final implementation evidence.

## Integrity and compatibility

Master FG must exist, be non-deleted, and not `PENDING`. Channel eligibility is
checked again at execute and worker time; missing/inactive referenced channels
fail before writes. FGs removed since preview are skipped with warnings.
The `(fg_id,channel_id,year,month)` unique key and atomic
`locked_at IS NULL` upsert guard protect distinct channels and locked rows.
Concurrent locks skipped during conflict update are counted as skipped.

Retry uses the same `import_id` job identity and replacement quantities; it
does not accumulate qty. Transactions commit per 500 entries; the whole file
is not one atomic transaction. Existing historical `ALL` records are not
deleted or recalculated. Forecast formulas are unchanged.

## Verification

Shared contract tests: adjacent `import.schema.test.ts` and
`inventory/issuance/issuance.schema.test.ts`.
API regressions: `src/test/inventory/issuance/fg/import/`.
FE regressions: `apps/web/src/test/inventory/issuance/fg/import/`.
Run API suites only against validated exclusive test DB/Redis resources.

UIT matrix: [FG import UIT](../../../docs/testing/fg-issuance-multichannel-fe-uit.md).
Browser verification was explicitly declined for this implementation scope;
unit/integration results do not constitute live visual proof.
