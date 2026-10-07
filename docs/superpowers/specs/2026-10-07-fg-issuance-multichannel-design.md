# FG Issuance Multi-channel CSV Import

## Status and approved intent

Design prepared on `feature/fg-issuance-multichannel`, based on `origin/main`.
User approved a single CSV with SKU followed by channel-code columns. Blank
quantity cells preserve existing values; explicit zero writes zero. User also
approved excluding `ALL` from the multi-channel format to prevent importing an
aggregate alongside its channel breakdown. Written-spec review is pending.

## Problem and outcome

Current FG import accepts `CODE,QTY` and applies one channel selected in the
preview form to every row. The database already supports separate quantities
for `(fg_id, channel_id, year, month)`. Extend the existing import pipeline so
one upload can write several channels for one selected month/year.

```csv
SKU,OFFLINE,ONLINE,SPIN_WHEEL,GARANSI_OUT,B2B,LAIN_LAIN,BAGI_VIAL
SKU-001,100,50,,0,25,10,5
```

The example uses seeded channel codes, not a fixed production allowlist.
SKU identifies `FinishGood.code`; it does not introduce a second product key.

## Approach

Use a wide CSV and normalize nonblank cells into typed SKU/channel/qty entries
in the existing preview/cache/queue/worker flow. This matches the user's
spreadsheet and keeps bulk writes keyed by the existing unique constraint.
An alternative long format (`SKU,CHANNEL,QTY`) repeats SKUs and does not match
the approved layout. Separate uploads retain the current workflow but do not
satisfy the requested single-upload outcome.

## CSV and validation rules

- Detect multi-channel mode by `SKU`; require at least one channel column.
  The column position is not significant. Normalize header whitespace/case
  using the existing CSV convention and resolve normalized codes against master
  channels. Reject ambiguous normalized master codes.
- Every other header in multi-channel mode must resolve to an active master
  channel. Reject unknown, inactive, empty, duplicate, and `ALL` headers before
  caching a preview; do not silently discard unrecognized columns.
- Reject mixed format headers (`SKU` plus legacy `CODE` or `QTY`).
- Preserve legacy `CODE,QTY` imports and their existing channel selection and
  default behavior. The previously generated `CODE,QTY,CHANNEL` sample is not a
  supported per-row-channel format and must not be advertised as such.
- Blank or whitespace-only channel cells produce no write entry. Explicit `0`
  produces a valid write entry. A channel omitted from the file is untouched.
- FG qty must be a finite integer from zero through PostgreSQL `Int` maximum
  (2,147,483,647). Invalid text, negative, fractional, or overflowing qty is an
  invalid preview entry, never silently converted to zero.
- SKU uses existing FG-code validation and master eligibility: existing,
  non-deleted, status other than `PENDING`. Keep leading-zero codes as strings.
- Reject duplicate SKU data rows through preview errors instead of applying
  first/last-row precedence. Blank data lines are ignored. A SKU-only row has
  no writes and contributes to a separate empty-cell count, not valid qty.
- Reject data rows with a different column count from the header, so a missing
  trailing field cannot be mistaken for an intentional blank or shift channels.
- Keep 10 MB file and 5,000 source-row limits. Add a 50,000 nonblank-entry cap
  before building/caching the expanded preview; respond 413 when exceeded.
- Retain partial-valid import behavior: invalid entries remain visible and are
  skipped; valid entries may execute. Structural header failures reject the
  entire file. Summary counts explicitly refer to write entries, not SKUs.

## Shared contract and API

Canonical wire schemas stay in
`packages/shared/src/inventory/issuance/fg/import/import.schema.ts`; BE re-exports
them and FE imports directly. Extend preview with mode (`single` or `multi`),
source-row count, ordered channel metadata, empty-cell count, and per-entry
source-row number/channel code. Legacy cached previews missing additions are
normalized as single-channel; multi-channel previews require channel metadata
and channel code on every entry. Preserve existing code/qty/errors fields.

Execute body remains `import_id,year,month,channel_code?`. For multi-channel
preview the cached channel codes are authoritative; reject a supplied channel
selector instead of overriding them. Single-channel execution preserves existing
behavior. Internal job payload records mode and optional single-channel code;
older jobs without mode remain single-channel. Result gains mode/channel codes
and source-row/empty-cell counts while preserving existing fields where possible;
multi-channel result uses no synthetic `ALL` channel. Validate cached/job/result
data through shared/internal schemas before consuming it.

Existing authenticated endpoint family remains unchanged:

| Method/path relative to FG import | Body/input | Response |
| --- | --- | --- |
| POST `/preview` | Multipart CSV file | 201 typed preview |
| GET `/preview/:import_id` | UUID param | 200 owner-scoped preview |
| POST `/execute` | Execute body above | 202 queued import |
| GET `/status/:import_id` | UUID param | 200 progress/result |

Keep `inventory:fg-issuance:import`, PASETO authentication, active-account checks,
owner-scoped caches/status, and mutation activity logs. Errors retain standard
envelopes: 400 invalid CSV/header/body/channel/cache/state, 401 unauthenticated,
403 missing permission, 404 missing/foreign preview or job, 409 execution lock,
413 file/source-row/expanded-entry limits. Keep `PERIOD_TOO_FAR_FUTURE`,
`CHANNEL_NOT_FOUND`, `CHANNEL_INACTIVE`, `INVALID_CSV_FORMAT`, and safe worker
failure reporting; document any new machine codes during implementation.

## Worker, integrity, and database

No Prisma schema or migration change. `IssuanceChannel.code` is unique;
`FGIssuance` has the required compound unique and FG/channel/period indexes.
Batch master resolution, normalize entries by `(code,channel_code)`, and retain
one entry per pair. Do not use the old SKU-only Map for multi-channel entries.
Recheck FG eligibility and referenced active channels at execute and worker time.
A referenced missing/inactive channel causes failure before any worker writes;
FGs removed since preview are skipped with warnings, as in the existing flow.

Keep BullMQ in the separate registered worker, cache ownership/TTL extension,
`jobId=import_id`, Redis execution lock, progress, retry, and cleanup semantics.
Use existing 500-entry chunked transactional parameterized bulk upserts; writes
replace qty instead of incrementing it, making retries idempotent. Preserve
`locked_at IS NULL` in the atomic conflict update and report locked/raced rows
as skipped. Preserve existing chunk-level commit behavior; no claim of whole
file atomicity. Import does not modify Forecast calculations or existing `ALL`
records. Existing aggregate records may coexist; this task prevents new `ALL`
entries in multi-channel files, not automatic cleanup of historical data.

## Frontend and template

Use the current upload → preview → progress → result page. Explain wide headers,
blank-versus-zero semantics, and excluded `ALL` in upload guidance. Preview has
SKU, channel, qty, source row, status, and errors, with source-row/write-entry/
empty-cell summaries. Hide the channel selector for multi-channel imports;
keep month/year selection. Legacy preview retains channel selector. Progress
and results display affected channels and entry counts without inventing a
single-channel total. Preserve typed hooks, polling, error handling, and list/
rekap invalidation. Use existing semantic tokens, bordered table, full-width
responsive layout, and keyboard-accessible controls.

After implementation, replace the Downloads Issuance FG template with the
approved wide layout. Header codes come from verified current active master
channels excluding `ALL`; never present seed codes as live-verified codes.
Example SKU is explicitly a placeholder to replace before import. Stock RM/FG
and Issuance RM templates and implementations remain outside this scope.

## Acceptance and verification

1. One SKU with two channel quantities writes two correct period-specific rows;
   two SKUs across channels remain distinct and update only selected period.
2. Existing qty survives blank/omitted cells; explicit zero overwrites qty with
   zero. Repeating execution/retrying chunks does not add quantities.
3. Unknown/inactive/duplicate/ALL/mixed headers and malformed widths fail safely.
   Duplicate SKUs, bad SKU and qty values show actionable Indonesian errors.
4. Header-only/all-empty files cannot execute; source-row and expanded-entry
   bounds return 413. Multiple valid and invalid cells preserve partial import.
5. Preview/execute/worker handle channel deactivation, deleted/pending FG,
   expired/foreign cache, corrupted payload, concurrent execute, and locked rows
   without writing to the wrong SKU, channel, account, or period.
6. Legacy file, cached preview, job/result, channel selector, permissions,
   progress polling, and list/rekap refresh remain compatible.
7. TDD for shared contracts and affected BE/FE logic; real PostgreSQL for writes,
   import skill's narrow Redis/queue mock boundary only where appropriate.
   Route tests assert HTTP status, 401/403, ownership, 409, and 413.
8. Follow bounded test execution and exclusive test-DB/Redis ownership. Complete
   affected checks before required broad check/typecheck/test/build gates.
   Browser verification requires explicit scope approval and isolated fixtures;
   never mutate development issuance merely to demonstrate import.
9. Security/code reviews, API documentation, applicable TODO and CHANGELOG, and
   fresh verification evidence accompany implementation. README/env example
   changes are N/A unless implementation adds scripts/env; architecture update
   is N/A because the existing pipeline and DB model are retained.

## SOP Compliance — Backend

| Rule | Applies? | Design compliance |
| --- | --- | --- |
| Shared schema / BE re-export (R005/CS1) | Yes | Canonical shared import contract, BE internal job schema only locally. |
| Schema pairs / Iron Law (R005) | Yes | Preserve import Request/Param/Response and existing Query pairs; no derived CRUD variants. |
| Activity logging (R002) | Yes | Retain preview/execute mutation logs in thin controllers. |
| Multiple writes transaction (R003) | Yes | Existing 500-entry transactional bulk writes. |
| Single mutation errors (R007) | N/A | No new standalone Prisma CRUD mutation; parameterized bulk conflict update retained. |
| Standard response (R004) | Yes | Named sendSuccess with existing envelopes. |
| Default route export (R006) | Yes | Existing Hono route export retained. |
| Service DB isolation (D1) | Yes | DB logic remains in service/bulk service; worker uses current pipeline boundary. No controller/route DB access. |
| Layer direction / naming / cycles | Yes | Existing import paths and route → controller → service → schema; no cross-feature services. |
| Index design | N/A | Existing unique/index coverage inspected; no migration needed. |
| Raw SQL safety | Yes | Prisma.sql/Prisma.join values, fixed identifiers, typed rows. |
| HTTP statuses | Yes | Explicit 201/202/200 and documented 4xx matrix. |
| Type safety (R001) | Yes | Derived DTOs, precise worker/entry types, schema narrowing, no any or forced double casts. |
| No coerce (R009/F007) | Yes | Strict JSON; explicit validated CSV boundary conversion. |
| Unit/integration testing | Yes | Contract, parser, worker/bulk, route, ownership and race regression coverage. |
| Import pipeline | Yes | Existing BullMQ/Redis lock/cache/separate worker and bounded chunks retained. |
| Export CSV | N/A | No export endpoint added or changed; Downloads sample uses BOM/CRLF and approved headers. |

## SOP Compliance — Frontend

| Rule | Applies? | Design compliance |
| --- | --- | --- |
| Type safety (F001) | Yes | Concrete shared DTOs and typed entry props; no any/unchecked casts. |
| Return DTO (F006) | Yes | Explicit service Promise return types. |
| Mutation names (F002) | Yes | Preserve useFormFGIssuanceImport hooks. |
| Component size (F003) | Yes | Keep components below 400 lines; split only when required. |
| Mutation generics (F004) | Yes | ResponseDTO, ApiClientError, RequestDTO generics. |
| No schema mirrors (F005) | Yes | Direct @erp/shared imports. |
| No coerce (F007) | Yes | Numeric month/year at form boundary, strict request schema. |
| Cross-feature service imports (FS1) | Yes | Reuse channel hooks/queries, never another feature service. |
| Layer direction (FL1–FL3) | Yes | Service → queries → hooks → components. |
| Leaf naming (FN1) | Yes | Existing import.service/queries/use.import/components structure. |
