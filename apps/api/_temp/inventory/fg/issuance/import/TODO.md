# FG Issuance Import — Implementation TODO

Checklist Fase 0-7. **Status: ✅ BE complete (FE TBD).**

> Konteks: spec → [`docs/superpowers/specs/2026-06-03-fg-issuance-import-design.md`](../../../../../superpowers/specs/2026-06-03-fg-issuance-import-design.md) · plan → [`docs/superpowers/plans/2026-06-03-fg-issuance-import.md`](../../../../../superpowers/plans/2026-06-03-fg-issuance-import.md).
> Parent scope: ✅ BE complete (commits `3e69e05` → `5b98535`).

---

## Fase 0 — Middleware ✅ DONE

- [x] **F0.1 `requireRole(...slugs)` middleware** — `src/middleware/role.ts` (22 baris). Read `c.get('user').role` dari PASETO claims; throw 401 if user undefined, 403 if role mismatch. Commit `cbc401a`.
- [x] **F0.2 Test `role.test.ts`** — 4 unit tests (match single, multi-allowed, mismatch 403, no-user 401). Pakai typed `Hono<{Variables:{user:{role:string}}}>` agar `c.set("user", ...)` tsc-clean.
- [x] **F0.3 tsc + conventions clean.**

## Fase 1 — Foundation ✅ DONE

- [x] **F1.1 `ISSUANCE_IMPORT_QUEUE_NAME`** — append constant di `src/config/queue.ts` (test-prefix branch saat `NODE_ENV === "test"`). Commit `1972dba`.
- [x] **F1.2 `import.schema.ts`** — 141 baris, semua schema + DTO + 1 internal type:
  - [x] Constants: `ISSUANCE_IMPORT_HEADERS`, `ISSUANCE_IMPORT_MAX_ROWS = 5_000`
  - [x] `IssuanceImportRowSchema` dgn `.passthrough()` + sanitizeIntegerQty preprocess
  - [x] `RequestExecuteIssuanceImportSchema`
  - [x] `IssuanceImportPreviewRowSchema`
  - [x] `ResponsePreviewIssuanceImportSchema`, `ResponseGetPreviewIssuanceImportSchema`
  - [x] `ResponseEnqueueIssuanceImportSchema`
  - [x] `IssuanceImportJobResultSchema`
  - [x] `ImportJobStateSchema`
  - [x] `ResponseStatusIssuanceImportSchema`
  - [x] `IssuanceImportJobData` type (internal)
- [x] **F1.3 tsc + R005 single-line DTO format** — semua 6 DTO single-line agar lolos R005 regex linter.

## Fase 2 — Queue + Worker scaffold ✅ DONE

- [x] **F2.1 `queue/issuance-import.queue.ts`** — Queue instance + `enqueueIssuanceImport` helper (jobId = import_id idempotent). Commit `b5857f9`.
- [x] **F2.2 `queue/issuance-import.worker.ts` (scaffold)** — `workerHandler` stub + `createIssuanceImportWorker` factory (concurrency 1, lockDuration 60_000ms). Real impl di Fase 4.
- [x] **F2.3 `bulk/bulk.upsert.ts`** — `CHUNK_SIZE = 500` + `chunkArray<T>` generic helper.
- [x] **F2.4 Register worker** di `src/worker.ts` — spawn `createIssuanceImportWorker()` bersama RM/FG/dst. workers + SIGTERM/SIGINT close handler.
- [x] **F2.5 tsc clean** (note: path depth 7 ups dari `issuance/import/queue/` ke `src/config/`, bukan 6 ups seperti `fg/import/queue/`).

## Fase 3 — Service (TDD, 4 commits) ✅ DONE

- [x] **F3.1 `preview()`** + `preview.test.ts` (8 tests) — Commit `5785a51`:
  - Empty array, valid 3 rows w/ DB product_name override, GHOST code,
    PENDING status, soft-deleted FG, CODE empty Zod error, "1,000"
    preprocess → 1000, .passthrough extra cols ignored
- [x] **F3.2 `getPreview()`** + `get-preview.test.ts` (4 tests) — Commit `75c931f`:
  - Cache hit preview/executing/completed same shape, cache miss 404
- [x] **F3.3 `execute()`** + `execute.test.ts` (9 tests) — Commit `6a453b6`:
  - Cutover I1/I2/I3 pre-check, cache miss 404, state ≠ preview 400,
    valid=0 400, lock conflict 409 (pre-set SET NX), happy path
    enqueue, enqueue fail rollback cache + release lock
- [x] **F3.4 `getStatus()`** + `get-status.test.ts` (5 tests) — Commit `e61fd36`:
  - preview → unknown, executing → BullMQ active+progress / failed+
    reason, completed → cached result, cache miss 404

## Fase 4 — Worker handler ✅ DONE

- [x] **F4.1 `workerHandler` full impl** — 9-step flow. Commit `0741bba`:
  1. Re-read cache (throw if missing → BullMQ retry)
  2. Dedup by CODE (last wins)
  3. Re-fetch FG state (deleted_at:null filter, race-safe)
  4. Re-fetch existing FGIssuance (lock + mode check)
  5. Bucket: insert | update | skip_existing | skip_locked | skip_invalid
     (errors sample capped MAX_ERRORS_SAMPLE=100)
  6. Chunked $transaction CHUNK_SIZE=500 timeout 120_000ms:
     - inserts: createMany skipDuplicates
     - updates: Promise.all per chunk (parallel, beda unique key safe)
  7. job.updateProgress per chunk boundary (0-100%)
  8. Cache → 'completed' + result + jobId
  9. Release Redis lock
- [x] **F4.2 `worker.test.ts`** (12 tests):
  - W1 insert 3 baru, W2 update existing, W3 skip existing, W4 locked
    row skip, W5 mixed 5/3/2, W6 dedup CODE last-wins, W7 FG
    soft-deleted between preview&worker, W8 FG PENDING at worker,
    W9 progress reported, W11 cache completed + result, W12 lock
    released, W10 600 rows chunked (>CHUNK_SIZE)

## Fase 5 — Controller + Routes ✅ DONE

- [x] **F5.1 `import.controller.ts`** — 4 thin handlers. Commit `2a29b0c`:
  - previewHandler (201): GetUploadedFile + MAX_ROWS 413 check + service.
    preview. No logActivity (conventions-ignore R002 — preview cache write
    bukan DB mutation)
  - getPreviewHandler (200): service.getPreview
  - executeHandler (202): getValidated + service.execute + logActivity
    UPDATE w/ jobId
  - getStatusHandler (200): service.getStatus
- [x] **F5.2 `import.route.ts`** — 4 endpoint + middleware chain:
  - GET /preview/:import_id
  - POST /preview (multipart parse di handler, BUKAN validate json)
  - POST /execute (requireRole('ADMIN','SUPERADMIN','DEVELOPER') +
    validate json) — note: slug UPPERCASE match seed-roles
  - GET /status/:import_id
  - Default export Hono (R006)
- [x] **F5.3 Mount** `issuanceRoute.route('/import', importRoute)` di parent
  `issuance.route.ts`.
- [x] **F5.4 tsc + conventions clean** (R002 valid ignore + R004 sendSuccess
  explicit + R006 default export).

## Fase 6 — Integration tests ✅ DONE

- [x] **F6.1 `routes.test.ts`** (12 integration tests via `app.request()`) —
  Commit `65151bd`:
  - R1 401 tanpa Bearer, R2 201 multipart happy, R4 400 MIME wrong
    (GetUploadedFile convention, BUKAN 415), R5 200 GET preview rows,
    R6 404 GET preview not found, R7 403 STAFF non-admin, R8 202 admin
    happy enqueue, R9 400 invariant I1 cutover, R10 400/409 second
    execute, R14 logActivity UPDATE recorded, R11 200 GET status state=
    'unknown', R15 round-trip CSV (export rekap → upload preview → valid
    > 0)
- [x] **F6.2 Sitewide green** — **734/734 tests pass** (680 existing +
  4 middleware + 50 import).

## Fase 7 — Docs gate ✅ DONE

- [x] **F7.1 Scope README** — top Status 🟡 Design-first → ✅ BE
  implemented (FE TBD); strip "(belum dibuat)" suffixes; endpoint table
  BE column 🚧 TBD → ✅ Ready (4 endpoints).
- [x] **F7.2 frontend-integration.md** — Gate §C #2 BE ✅ implemented (54
  tests pass); strip "(belum dibuat)" di source-of-truth pointer.
- [x] **F7.3 Inventory README** — sub-modul row "Transaction · Issuance ·
  Import" status flip 🟡 → ✅; deskripsi diperbarui ke "admin/superadmin/
  dev via requireRole" + "54/54 tests pass".
- [x] **F7.4 Postman folder** — verified valid (4 items: Preview Upload,
  Get Preview, Execute, Get Status). Root tidak ke-rewrite.
- [x] **F7.5 TODO.md** — semua Fase 0-7 checked + commits journal
  populated.

---

## Definition of Done (DoD) — ✅ ALL MET

- [x] 4 endpoint return status code sesuai matrix (201/200/202/200)
- [x] `requireRole(...)` middleware berfungsi (403 untuk STAFF, 202 utk
  ADMIN/SUPERADMIN/DEVELOPER di POST /execute)
- [x] Worker handler covers semua bucket: insert / update / skip_existing
  / skip_locked / skip_invalid
- [x] Chunked transaction CHUNK_SIZE=500 dgn timeout 120_000ms eksplisit
- [x] `job.updateProgress` reported tiap chunk boundary
- [x] Race conditions handled: Redis SET NX lock + cache state guard
- [x] Cutover invariants I1/I2/I3 pre-check di execute (sebelum enqueue,
  fail-fast tanpa DB call)
- [x] FG validation re-fetch di worker (race-safe vs preview)
- [x] Lock guard re-check di worker (locked_at !== null → skip)
- [x] CSV header alignment: CODE+PRODUK+TOTAL present di kedua export
  (verified — R15 round-trip test)
- [x] `.passthrough()` di row schema (extra cols silent ignored — P8 test)
- [x] logActivity recorded di execute UPDATE (preview conventions-ignore
  R002 — no DB mutation)
- [x] tsc clean, conventions clean (R002/R003/R004/R005/R006/R007)
- [x] **54/54 import tests pass + 734/734 sitewide tests still green**
- [x] Postman folder valid + 4 items
- [x] Docs status `✅ BE implemented (FE TBD)` di README

---

## Phase 2/3 — Deferred (tetap relevant utk roadmap)

> Tidak masuk MVP. Catat di sini supaya tidak hilang.

- [ ] **P2 — Channel-aware parser** — auto-baca kolom matching `type` (mis. type=OFFLINE → baca kolom OFFLINE, fallback ke TOTAL). Otomatisasi round-trip dgn rekap export channeled.
- [ ] **P2 — Per-row period/type override** — saat ini global di execute body.
- [ ] **P2 — Excel template generator** — endpoint atau FE utility download empty CSV dgn semua FG codes ACTIVE prefilled (CODE + PRODUK + empty TOTAL).
- [ ] **P2 — Import history endpoint** — `GET /history` list past imports dgn pagination (untuk audit/UI).
- [ ] **P2 — RBAC matrix di AUTH.md** — dokumen lengkap saat semua RBAC endpoint tersedia.
- [ ] **P2 — FE implementation** — schema mirror + service + 5 hooks per `frontend-integration.md` kontrak.
- [ ] **P3 — Add/accumulate mode** — risk silent double; tunggu kebutuhan eksplisit (e.g., weekly cumulative import).
- [ ] **P3 — Webhook notification** saat job completed — untuk integrasi external (e.g., notify Slack channel).

---

## Implementation Commits

| Phase | Commit | Tests |
|---|---|---|
| 0 Middleware | `cbc401a` | 4 |
| 1 Foundation | `1972dba` | — |
| 2 Queue scaffold | `b5857f9` | — |
| 3.1 preview | `5785a51` | 8 |
| 3.2 getPreview | `75c931f` | 4 |
| 3.3 execute | `6a453b6` | 9 |
| 3.4 getStatus | `e61fd36` | 5 |
| 4 worker | `0741bba` | 12 |
| 5 controller+routes | `2a29b0c` | — |
| 6 integration | `65151bd` | 12 |
| 7 docs gate | (this commit) | verify |
| **Total** | **11 commits** | **54 tests** |

**Sitewide verification:** 734/734 tests pass, tsc 0, conventions 0/0.
