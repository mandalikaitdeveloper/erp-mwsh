---
name: backend-import-pipeline
description: Use when creating or modifying a file import endpoint (CSV/XLSX) for ERP Mandalika — BullMQ + Redis cache pipeline, separate worker process, preview/execute/status endpoints, Redis lock, chunked bulk upsert. Triggered by import.schema.ts, enqueueXImport, job.updateProgress patterns.
---

# Backend — Import Pipeline (BullMQ + Redis) SOP

**All file imports must use BullMQ pipeline.** Synchronous `await prisma.createMany()` inside a request handler is forbidden — HTTP timeout on large files, no idempotent retry, no progress streaming.

## Architecture

```
Frontend → POST /import/preview (CSV/XLSX)
         → API process: parse + Zod validate → Redis cache (rows + meta, TTL)
         → POST /import/execute → Redis lock → BullMQ queue (202)
         → Worker process: chunked bulk upsert via Prisma.sql
         → GET /import/status/:id (polling, 0–100% progress)
```

## Folder Structure

```
[feature]/import/
├── import.schema.ts           # Zod row schema + header constants (UPPERCASE keys)
├── import.service.ts          # preview, execute (lock+enqueue), getStatus, getPreview
├── import.controller.ts       # thin — 201/202/200 per action
├── import.route.ts            # /preview, /preview/:id, /execute, /status/:id
├── queue/
│   ├── [feature]-import.queue.ts
│   └── [feature]-import.worker.ts
└── bulk/bulk.upsert.ts        # bulkUpsertX(chunk, maps) + chunkArray(arr, size)
```

## Global Config

- `src/config/queue.ts` — single file for all modules; `NODE_ENV === "test"` prefixes queue names with `test-` to avoid staging bleed.
- `src/worker.ts` — register every new queue via `createXImportWorker()`.
- `ecosystem.config.cjs` — two PM2 apps required: `api-erp` (HTTP) + `api-erp-worker` (BullMQ consumer). Never merge worker into API process.

## Endpoints

| Endpoint | Action | Status |
|----------|--------|--------|
| `POST /import/preview` | Parse + validate → cache → return `import_id` | 201 |
| `GET /import/preview/:id` | Fetch cached rows for UI preview table | 200 / 404 |
| `POST /import/execute` | Acquire lock → enqueue job | 202 / 409 lock / 400 no cache |
| `GET /import/status/:id` | Job state + progress 0–100 | 200 / 404 |

## Key Rules

**Schema** — Zod keys must exactly match CSV headers the user uploads AND the export headers (see `backend-export-csv`). Export header constants from `import.schema.ts`.

**Execute lock pattern:**
```ts
const locked = await redis.set(`${PREFIX}:lock:${id}`, 1, "EX", 60, "NX");
if (!locked) throw new ConflictError("Import in progress");
try {
  const cache = await ImportCacheService.get(PREFIX, id);
  if (!cache || cache.valid <= 0) throw new BadRequestError(...);
  await enqueueXImport(id);
} catch (e) {
  await releaseLock(id); // always release on error
  throw e;
}
```

**Worker config:** `concurrency: 1`, `lockDuration: 60_000`. Default job options: `attempts: 3`, `backoff: { type: "exponential", delay: 5000 }`, `removeOnComplete: { age: 3600, count: 100 }`, `removeOnFail: false`.

**Bulk upsert** — use `Prisma.sql` + `Prisma.join(values)` + `INSERT ... ON CONFLICT DO UPDATE`. Never loop `prisma.x.upsert()` per row. Never `Prisma.raw` with string concat.

**Idempotency** — `jobId = import_id` so double-click on `/execute` doesn't create duplicate jobs.

## Identity Matching (SLUG + CODE files)

When the export carries a SLUG identity column (write-once, backend-generated) plus a unique user-facing CODE (always present), matching is two-path (reference: `fg/import`):

| Row state | Behavior |
|---|---|
| SLUG empty, CODE exists in DB | **UPDATE by CODE** (not create!) — warning "akan di-update" |
| SLUG empty, CODE new | CREATE, `slug = normalizeSlug(code)` |
| SLUG found, CODE same | UPDATE by slug, no warning |
| SLUG found, CODE differs, new CODE free | UPDATE by slug + CODE changes — warning "CODE berubah dari X ke Y" |
| SLUG found, CODE taken by another record | row **error** "CODE sudah dipakai produk lain" |
| SLUG unknown to DB | row **error** with actionable fix: "SLUG tidak dikenal. Hapus nilai SLUG …" — never silently fall back to CODE, never create with caller-supplied slug |

Matrix is applied at **preview** (`errors[]` → row skipped by worker; `warnings[]` → row still processed). Dedupe key in worker: `slug ?? code`.

**Bulk = two phases per chunk** (slug never in any `SET` — write-once):
- Phase U (rows with slug; skipped entirely when `mode=skip`): `UPDATE x SET code=v.code, …, deleted_at=NULL FROM (VALUES …) AS v(slug, …) WHERE x.slug = v.slug RETURNING id, code` — CAST enum/int columns from VALUES params.
- Phase I (rows without slug): `INSERT … ON CONFLICT (code) DO UPDATE / DO NOTHING`.

## Mode + Result Counters

`execute` body: `mode: "skip" | "update"` (default `update`). `skip` = insert-new-only. `update` = upsert + restore-from-trash (`deleted_at = NULL`, `restored`++, warning "dipulihkan dari trash").

Counters `{created, updated, skipped, restored}` must be **accurate — never mode-heuristics** ("mode=skip → all created" is wrong). Inside each chunk tx, pre-select existing (`findMany` where slug-IN OR code-IN, select `slug, code, deleted_at`) → classify upserted rows against that set. `skipped = total - created - updated`.

## Transaction Structure (P2002-survivable)

One `$transaction` **per chunk of 500** (`maxWait: 10000, timeout: 60000`); master-data upserts in their own tx before the loop. Postgres aborts the whole tx on any error — catching a unique-race (P2002) per chunk REQUIRES per-chunk tx. Catch `Prisma.PrismaClientKnownRequestError` code `P2002` → push warning, continue next chunk; anything else → rethrow (BullMQ retries job).

## After Import — Sheet Mirror

Module mirrors to a Google Sheet? Import worker must NOT enqueue per-record sync jobs (N rows → N+ API calls → 60 req/min quota dead). On success, fire ONE `enqueueXSheetResyncAll()` (fixed jobId dedupes; catch + log, never fail the import). See `backend-sheet-sync`.

## Verification

Tests must cover: preview happy path, invalid rows, execute lock conflict (409), execute without cache (400), status not found (404), upload over MAX\_ROWS (413). Mock Redis + queue via `src/test/setup.ts`.
