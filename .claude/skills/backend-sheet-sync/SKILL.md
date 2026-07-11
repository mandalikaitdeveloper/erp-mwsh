---
name: backend-sheet-sync
description: Use when creating or modifying a Google Sheets mirror/sync for an ERP Mandalika module — per-record sync on create/update/delete, bulk resync-all, sheet header contract, rate limit (60 req/min), BullMQ sheet queue, XSheetSyncFailure recovery. Triggered by GoogleSheetsClient, enqueueXSheetSync, resync endpoints, "sheet header mismatch" errors.
---

# Backend — Google Sheet Sync SOP

One-way mirror DB → Google Sheet. Reference implementation: `src/modules/application/inventory/fg/sheet/*` (service, queue, worker, schema, utils).

## Architecture

```
CRUD service ── void enqueueXSheetSync({action, id}) ──► BullMQ queue (concurrency: 1)
Import worker done ───── enqueueXSheetResyncAll() ─────►      │
                                                              ▼
                                    worker: per-record handle() | processResyncAll()
                                    fail 3x → XSheetSyncFailure row
POST /sheet/resync/:slug  POST /sheet/resync-failed  POST /sheet/resync-all  GET /sheet/resync-all/status
```

## Iron Rules

1. **Identity column A = business slug** (write-once, generated from source at create) — NOT internal UUID, NOT mutable code. Round-trips with CSV export/import identity column.
2. **Header contract fail-fast.** Sheet header constants derive from `import.schema.ts` (single source, see `backend-export-csv`). Per-record `handle()` reads header range first; mismatch → throw `ServiceUnavailableError` with expected-vs-got → job fails → failure table. Never write to a sheet whose header drifted.
3. **Rate limit 60 req/min/user.** Bulk = ONE job doing chunked `writeRange` (5 000 rows per call, ~3 calls for 10k rows). NEVER loop per-record enqueue or per-row writeRange for bulk — 5 000 rows = 5 000 calls = quota dead.
4. **Kill-switch env** `X_SHEET_SYNC_ENABLED` — enqueue no-ops when off; resync endpoints throw 503.
5. **Fire-and-forget from CRUD**: `void enqueueXSheetSync(...)` — sheet failure must never fail the business mutation.

## Queue Config

- Per-record: `jobId = `${action}-${id}``, `attempts: 3`, exponential backoff 5000, `removeOnComplete/Fail: true`, worker `concurrency: 1` (serializes bulk vs per-record — no extra lock needed).
- Resync-all: **fixed** `jobId = "x-sheet-resync-all"` (natural dedupe). Before add: `getJob` → state `completed|failed` → `remove()` then add; state waiting/active → return `"already_running"` (endpoint maps to 409). `removeOnComplete/Fail: { age: 3600 }` so the status endpoint can still read 100%.

## Per-Record `handle()`

Upsert: fetch record + relations → header check → `readRange("A2:A")` → `findIndex(row[0] === slug)` → found: `writeRange("B{n}:I{n}", [dataRow])`; not found: `appendRange("A:I", [[slug, ...dataRow]])`.
Delete: fetch record by id WITHOUT soft-delete filter (soft-deleted row still exists → get slug); hard-gone → return (next resync-all cleans). Found in sheet → `deleteRow(n)`.
`xToDataRow(record): string[]` lives in `sheet.utils.ts` — pure, testable, column-commented.

## `processResyncAll(job)`

1. `findMany({ where: { deleted_at: null }, include, orderBy: { code: "asc" } })` — one query.
2. `writeRange("A1:I1", [HEADERS])` — header self-heals.
3. Matrix `[[slug, ...dataRow]]` → chunks of 5 000 → `writeRange("A{cursor}:I{end}", chunk)` per chunk.
4. After each chunk: `job.updateProgress({ synced, total, percent })` — object, FE polls it.
5. `clearRange("A{total+2}:I")` — wipe stale leftover rows (e.g. old identity scheme).
6. Resolve ALL open `XSheetSyncFailure` (`resolved_at = NOW()`).

## Failure Recovery

- Dedicated Prisma model `XSheetSyncFailure { x_id, action, error_message, attempt_count, last_attempted_at, resolved_at }` — NOT a flag on the business row, NOT BullMQ failed-list (volatile).
- Worker `failed` handler: only after final attempt (`attemptsMade >= attempts`), skip resync_all jobs (no per-record id).
- Worker `completed` handler + successful `handle()` auto-resolve open failures for that id.
- `resyncFailed()`: fetch open failures (cap 1000), resolve orphans (record hard-gone), re-enqueue rest.

## Endpoints

| Endpoint | Status | Notes |
|---|---|---|
| `POST /sheet/resync/:slug` | 202 / 404 / 503 | one record, action from `deleted_at` |
| `POST /sheet/resync-failed` | 202 / 503 | `{enqueued, total}` |
| `POST /sheet/resync-all` | 202 / 409 running / 503 off | `{jobId, state:"queued"}`; `logActivity` |
| `GET /sheet/resync-all/status` | 200 / 404 | `{jobId, state, synced, total, percent}` |

## Testing

`spyOn(GoogleSheetsClient.prototype, "readRange"|"writeRange"|"appendRange"|"deleteRow"|"clearRange")` — never hit real API. Cover: append vs update-in-place, delete branch (soft-deleted record), header mismatch throws, resync-all chunk ranges + progress payloads + clearRange arg + failure auto-resolve, 409/503/404 route codes. Reference: `src/test/inventory/fg/sheet/*`.

## Common Mistakes

| Mistake | Fix |
|---|---|
| Bulk resync = loop `enqueueXSheetSync` per record | One batch job, chunked writeRange |
| Col A = UUID or editable code | Business slug, write-once |
| Skip header check ("sheet is ours") | Users edit sheets. Fail fast. |
| Redis lock for bulk dedupe | Fixed jobId + queue concurrency 1 |
| `removeOnComplete: true` on resync-all | Status endpoint 404s at 100% — use `{age: 3600}` |
| Sheet failure rolls back CRUD | `void enqueue` — mirror is best-effort |
