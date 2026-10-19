# CSV Import Pipeline — Preview, Execute, Status (BullMQ + Redis)

**Every file import uses this pipeline.** A synchronous `createMany` inside a request handler is
forbidden: large files hit the HTTP timeout, retries are not idempotent, and the user sees no
progress. Reference: `src/modules/application/suppliers/import/` (also `inventory/fg/import/`,
`inventory/rm/import/`, stock and issuance imports, `forecast/recipe/import/`).
Verification playbook: `docs/testing/import-export-queue.md`.

## Architecture

```
FE → POST /import/preview (multipart CSV)
   → API: GetUploadedFile (size, MIME) → ParseCSV → zod row schema → in-file and DB checks
   → ImportCacheService.save(prefix, import_id, { rows, total, valid, invalid }, ownerEmail, ttl)
   → 201 { import_id, rows, total, valid, invalid }
FE → GET /import/preview/:import_id            → cached rows (owner only) or 404
FE → POST /import/execute { import_id, mode }  → Redis lock SET NX → cache check → enqueue (jobId = import_id) → 202
worker → parse payload → read cache (owner) → dedupe → batch code/slug resolution → chunked bulk upsert → progress
FE → GET /import/status/:import_id (polling)   → state + progress 0–100 + result, owner only
```

## Folder structure

```
<feature>/import/
├─ import.schema.ts           # re-export of @erp/shared (headers, row schema, DTOs, job payload) + BE sanitizers
├─ import.service.ts          # preview, getPreview, execute (lock + enqueue), getStatus
├─ import.controller.ts       # thin: 201 preview, 200 getPreview, 202 execute, 200 status
├─ import.route.ts            # /preview, /preview/:import_id, /execute, /status/:import_id
├─ queue/<feature>-import.queue.ts
├─ queue/<feature>-import.worker.ts
└─ bulk/bulk.upsert.ts        # bulkUpsert<X>(tx, chunk, mode) + chunkArray(arr, size)
```

Global: the queue name in `QUEUES` (`src/config/queue.ts`); the worker registered in `src/worker.ts`.

## Endpoints

| Endpoint | Permission | Action | Status |
|---|---|---|---|
| `POST /import/preview` | read (or the module's import key) | Parse + validate → cache → `import_id` | 201 / 400 bad file / 413 over `IMPORT_MAX_ROWS` (or 400 per module contract) |
| `GET /import/preview/:import_id` | read | Cached rows for the preview table | 200 / 404 |
| `POST /import/execute` | create (or import key) | Lock → enqueue | 202 / 409 lock / 400 no or invalid cache |
| `GET /import/status/:import_id` | read | Job state + progress | 200 / 404 |

Every route has its own `requirePerm` (S01): preview and status are the most common misses.

## Key rules

**Header contract.** The zod row schema keys are the uppercase CSV headers
(`SUPPLIER_IMPORT_HEADERS`). The export uses the same constants, so an exported file re-imports
without renaming (`backend-endpoint` → `references/export-csv.md`).

**Preview** (in the API process):
- `GetUploadedFile(c)` checks multipart, `Content-Length`, 10 MB, and the CSV MIME allowlist
  before reading (S06, S19).
- Row cap: `IMPORT_MAX_ROWS` (10,000 for suppliers) before row validation.
- Per-row zod `safeParse`; errors go into the row (`errors: string[]`), never a thrown error.
- In-file duplicates and DB conflicts are checked with batched queries (`in`), never per row (D09).
- Cache with an owner (`ImportCacheService.save(…, ownerEmail, ttl)`); `get` returns `null` for
  another user (S05).

**Execute lock:**

```ts
const lockKey = `${PREFIX}:lock:${importId}`;
const locked = await redisClient.set(lockKey, "1", "EX", 1800, "NX");
if (!locked) throw new ConflictError("Proses import sedang berjalan");
try {
    const cache = await ImportCacheService.get<Preview>(PREFIX, importId, actorEmail);
    if (!cache || cache.valid <= 0) throw new BadRequestError("Data preview tidak valid atau sudah kadaluwarsa");
    await enqueueSupplierImport(importId, mode, actorEmail);
    return { import_id: importId, jobId: importId, state: "queued" };
} catch (err) {
    await redisClient.del(lockKey);          // always release on error
    throw err;
}
```

The worker releases the lock on success and in its `failed` handler.

**Queue and worker:** `jobId = import_id` (a double click creates one job), `attempts: 3`,
`backoff: { type: "exponential", delay: 5000 }`, `removeOnComplete: { age: 3600, count: 100 }`,
`removeOnFail: false`; worker `concurrency: 1`, `lockDuration: 60_000`.

**Bulk upsert:** `Prisma.sql` + `Prisma.join(values)` + `INSERT … ON CONFLICT (slug) DO UPDATE`,
one statement per chunk of 500 rows, one `$transaction` per chunk with
`{ maxWait: 60_000, timeout: 120_000 }`. Never loop `prisma.x.upsert()` per row. Never
`Prisma.raw` with string concatenation. Batch any code generation per prefix (one query per
prefix group), not per row.

**After the import:** remove the cache, release the lock, and, when the module mirrors to Google
Sheets, enqueue one resync-all (`sheet-sync.md`), never one sync per row.

**Activity log:** `executeHandler` logs `CREATE "Enqueued <entity> import <id> mode=<mode>"`.
`previewHandler` is exempt from R002 (it writes only the Redis cache).

## Tests

Required: preview happy path, invalid rows, upload over `IMPORT_MAX_ROWS`, execute lock conflict
(409), execute without cache (400), status not found (404), another user's preview or status
(404), two parallel executes → one job.

Service tests may `spyOn` the queue (`supplierImportQueue.add`/`getJob`), `redisClient`, `ParseCSV`,
and `ImportCacheService` in the test file (`src/test/suppliers/import/import.service.test.ts`).
Never mock Prisma. Bulk upsert tests run against the test database (`import.bulk.test.ts`
pattern). A worker test calls the exported process function with a fake job.
