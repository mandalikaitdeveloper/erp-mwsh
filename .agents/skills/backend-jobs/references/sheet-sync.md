# Google Sheets Mirror — Per-Record Sync, Resync-All, Failure Recovery

One-way mirror DB → Google Sheet. Reference implementation:
`src/modules/application/suppliers/sheet/` and `inventory/fg/sheet/` (service, queue, worker,
schema, utils). Client: `GoogleSheetsClient` (`src/lib/google-sheets.ts`: `readRange`,
`writeRange`, `appendRange`, `deleteRow`, `clearRange`).

## Architecture

```
CRUD service ── void enqueue<X>SheetSync({ action, id, slug }) ──► BullMQ queue (worker concurrency: 1)
Import worker done ──── enqueue<X>SheetResyncAll() ───────────────►        │
                                                                           ▼
                                      worker: handle(payload) | processResyncAll(job)
                                      final failure → <X>SheetSyncFailure row
POST /sheet/resync/:slug   POST /sheet/resync-failed   POST /sheet/resync-all   GET /sheet/resync-all/status
```

## Iron rules

1. **Identity column A = the business slug** (write-once, set at create). Never the internal id,
   never an editable code. It matches the identity column of the CSV export and import.
2. **Header contract, fail fast.** The sheet header constants come from the import header
   constants (single source). Per-record `handle()` reads the header range first; a mismatch
   throws `ServiceUnavailableError` with expected versus actual → the job fails → the failure
   table. Never write to a sheet whose header drifted.
3. **Rate limit: 60 requests per minute per user.** A bulk resync is ONE job that writes chunks of
   5,000 rows per `writeRange` call. Never loop a per-record enqueue or a per-row write for bulk:
   5,000 rows = 5,000 calls = quota exhausted.
4. **Kill switch** `<X>_SHEET_SYNC_ENABLED` (`src/config/env.ts`): the enqueue functions do
   nothing when off; the resync endpoints throw 503 "Sheet sync nonaktif". Tests run with it off.
5. **Fire-and-forget from CRUD:** `void enqueue<X>SheetSync(...)` after the write. A sheet failure
   never fails the business change (C03, J02). The enqueue function catches and logs its own errors.
6. **Formula safety:** writes use `valueInputOption: "USER_ENTERED"`, so a cell that starts with
   `=`, `+`, `-`, or `@` becomes a formula. Escape user text in `<x>ToDataRow` (prefix `'`) (S18).

## Queue config

- Per record: `jobId = \`${action}-${slug}\``, `attempts: 3`, exponential backoff 5,000 ms,
  `removeOnComplete: true`, `removeOnFail: true`; worker `concurrency: 1` (serializes bulk and
  per-record writes; no extra lock).
- Resync-all: a fixed `jobId` (`"supplier-sheet-resync-all"`). Before `add`: `getJob` → state
  `waiting|active|delayed` → return `"already_running"` (endpoint 409); otherwise `remove()` and
  add. `removeOnComplete/removeOnFail: { age: 3600 }`, so the status endpoint still reads 100%.

## Per-record `handle()`

- Upsert: load the record and its relations → header check → `readRange("A2:A")` → find the row
  whose column A equals the slug → found: `writeRange("B{n}:…{n}", [dataRow])`; not found:
  `appendRange("A:…", [[slug, ...dataRow]])`.
- Delete: load the record by id **without** the soft-delete filter (a trashed row still has its
  slug); the record is hard-gone → return (the next resync-all cleans the sheet). Found in the sheet → `deleteRow(n)`.
- `<x>ToDataRow(record): string[]` lives in `sheet.utils.ts`: pure, tested, one comment per column.

## `processResyncAll(job)`

1. One `findMany({ where: { deleted_at: null }, include, orderBy: { code: "asc" } })`.
2. `writeRange("A1:…1", [HEADERS])`: the header heals itself.
3. Build `[[slug, ...dataRow]]`, cut into chunks of 5,000, one `writeRange` per chunk.
4. After each chunk: `job.updateProgress({ synced, total, percent })` (an object; the UI polls it).
5. `clearRange("A{total+2}:…")`: wipe stale rows below the data.
6. Resolve every open failure row (`resolved_at = now()`).

## Failure recovery

- A dedicated model `<X>SheetSyncFailure { <x>_id, action, error_message, attempt_count,
  last_attempted_at, resolved_at }` — not a flag on the business row, not the BullMQ failed list
  (volatile).
- Worker `failed` handler: record only after the final attempt (`attemptsMade >= attempts`); skip
  resync-all jobs (no record id).
- Worker `completed` handler and a successful `handle()` resolve open failures for that id.
- `resyncFailed()`: read open failures (cap 1,000), resolve orphans (record hard-gone), re-enqueue the rest.

## Endpoints

| Endpoint | Status | Notes |
|---|---|---|
| `POST /sheet/resync/:slug` | 202 / 404 / 503 | One record; the action follows `deleted_at` |
| `POST /sheet/resync-failed` | 202 / 503 | `{ enqueued, total }` |
| `POST /sheet/resync-all` | 202 / 409 running / 503 off | `{ jobId, state: "queued" }`; `logActivity` |
| `GET /sheet/resync-all/status` | 200 / 404 | `{ jobId, state, synced, total, percent }` |

Every sheet route has its own `requirePerm` (the supplier sheet uses `supplier:update`).

## Testing

`spyOn(GoogleSheetsClient.prototype, "readRange" | "writeRange" | "appendRange" | "deleteRow" | "clearRange")`
— never call the real API. Cover: append versus update in place, the delete branch for a trashed
record, a header mismatch that throws, resync-all chunk ranges + progress payloads + the
`clearRange` argument + failure auto-resolve, and the 409/503/404 route codes. Reference:
`src/test/suppliers/sheet/`, `src/test/inventory/fg/sheet/`.

## Common mistakes

| Mistake | Fix |
|---|---|
| Bulk resync = a loop of `enqueue<X>SheetSync` per record | One resync-all job with chunked `writeRange` |
| Column A = internal id or editable code | The business slug, write-once |
| Skip the header check ("the sheet is ours") | Users edit sheets. Fail fast |
| A Redis lock for bulk dedupe | Fixed `jobId` + queue concurrency 1 |
| `removeOnComplete: true` on resync-all | The status endpoint 404s at 100%; use `{ age: 3600 }` |
| A sheet failure rolls back the CRUD change | `void enqueue` after the write; the mirror is best effort |
