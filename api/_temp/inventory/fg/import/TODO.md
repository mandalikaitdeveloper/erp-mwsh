# TODO — Inventory / FG / Import

> Kontrak: [`./README.md`](./README.md) + [`./frontend-integration.md`](./frontend-integration.md). Spec: [`../../../../superpowers/specs/2026-05-26-fg-import-design.md`](../../../../superpowers/specs/2026-05-26-fg-import-design.md). BE = `backend-dev-flow` + `backend-import-pipeline`. FE = `frontend-dev-flow`.

**Status global:** ✅ **BACKEND SELESAI (Fase BE-0…BE-5)** — modul FG import diimplement & di-test (14 test hijau: 8 worker + 6 service, `tsc` bersih), di-mount `fg.route.ts`, worker terdaftar di `src/worker.ts`. **Retrofit RM** & **Fase FE** menyusul. Sibling 1:1 RM import.

---

## Fase BE-0 — Infra shared (sebagian besar SUDAH ADA dari RM)
- [x] `csv-parse`, `exceljs`, `bullmq` terinstal · `lib/get.file.ts` · `lib/csv.ts` · `lib/excel.ts` · `lib/utils/import.cache.ts` · `lib/utils/{upsert-size,upsert-slug}.ts` · `src/worker.ts` (entry).
- [x] `config/queue.ts` — tambah `FG_IMPORT_QUEUE_NAME` (`env.NODE_ENV==="test" ? "test-fg-import" : "fg-import"`).

## Fase BE-2 — Schema (`backend-schema-dto`)
- [x] `fg/import/import.schema.ts`: `FG_IMPORT_HEADERS` (9 kolom), `sanitizeNumber`/`sanitizeString`, `FGImportRowSchema`, `RequestExecuteFGImportSchema` (**`mode: z.enum(["skip","update"]).default("update")`**), DTO (`FGImportPreviewDTO`, preview/enqueue/status, `FGImportJobResult`). Import `GENDER`.

## Fase BE-3 — Service + queue + bulk (`backend-service` + `backend-import-pipeline`) — TDD
- [x] `fg/import/queue/fg-import.queue.ts` — `fgImportQueue` (attempts 3, backoff exp 5s, removeOnComplete) + `FGImportJobData` (`{import_id, mode}`) + `enqueueFGImport(import_id, mode)` (jobId=import_id).
- [x] `fg/import/bulk/bulk.upsert.ts` — `bulkUpsertFinishGoods(tx, chunk, maps, mode)`:
  - pre-scan `SELECT code, deleted_at WHERE code = ANY(...)` → `existingMap`.
  - `mode=update`: `ON CONFLICT (code) DO UPDATE SET … , deleted_at=NULL` (**tanpa `status`**).
  - `mode=skip`: `ON CONFLICT (code) DO NOTHING`.
  - kembalikan info untuk klasifikasi created/updated/skipped/restored + `chunkArray`.
- [x] `fg/import/queue/fg-import.worker.ts` — `processFGImportJob(import_id, onProgress)` (dedupe code, `$tx` getOrCreate type via `getOrCreateSlug` + size via `getOrCreateSize`, chunk 500, akumulasi result + warnings, updateProgress, hapus cache + release lock) + `createFGImportWorker`.
- [x] `fg/import/import.service.ts` — `preview` (parseRow Zod → cache), `getPreview`, `execute` (lock NX 60s + cek valid + enqueue dgn `mode`), `getStatus` (`STATE_MAP` + `isImportJobResult` guard; release lock terminal).
- [x] Test service + `processFGImportJob` langsung (README §7): dedupe, inline master, **mode skip vs update**, **restore-from-trash + warning**, batas chunk; tutup queue di `afterAll`.

## Fase BE-4 — Controller & Route (`backend-controller-routes`)
- [x] `fg/import/import.controller.ts` — `previewHandler` (GetUploadedFile + ParseCSV/ParseXLSX → 201), `executeHandler` (`getValidated` + 202 + `logActivity` "Import FG enqueued (mode=…)"), `getStatusHandler`/`getPreviewHandler` (200).
- [x] `fg/import/import.route.ts` — `/preview/:import_id`, `/preview`, `/execute` (`validate("json", RequestExecuteFGImportSchema)`), `/status/:import_id`; `export default importRoute`.
- [x] `fg.route.ts` — `fgRoute.route("/import", importRoute)` **sebelum** `/:id`.
- [x] `src/worker.ts` — spawn `createFGImportWorker()` berdampingan RM.

## Fase BE-5 — Verifikasi
- [x] `rtk tsc --noEmit` clean · `bun test src/test/inventory/fg/import` hijau · pastikan FG suite lama tetap hijau.
- [ ] (Round-trip) bila export FG ada → selaraskan header export dengan `FG_IMPORT_HEADERS`.
- [x] Update Postman folder `Inventory → FG → Import` (body real, termasuk `mode`).
- [ ] Smoke-test worker lokal (`bun src/worker.ts`): preview→execute→status completed.

## Fase RETROFIT-RM (commit terpisah)
- [ ] `rm/import/import.schema.ts` — `RequestExecuteRMImportSchema` tambah `mode` (default `update`); `RMImportJobData` + `enqueueRMImport` bawa `mode`.
- [ ] `rm/import/bulk/bulk.upsert.ts` — `bulkUpsertRawMaterials`: `DO UPDATE SET … , deleted_at=NULL` + varian skip (`DO NOTHING`) + pre-scan barcode untuk counter.
- [ ] `rm/import/queue/rm-import.worker.ts` — akumulasi result `{created,updated,skipped,restored,warnings}`; supplier-materials hanya untuk baris yang di-upsert.
- [ ] Update test RM import + jalankan (`bun test src/test/inventory/rm/import`) — baseline 87/87 wajib tetap hijau.
- [ ] Update `rm/import/{README,frontend-integration}.md` (tambah `mode` + warning).

## Fase FE — `frontend-dev-flow` (dikerjakan agent lain)
- [ ] `import.{schema,service,queries}.ts` + `use.import.ts` (preview/execute mutation dgn `mode` + status polling + tampilkan warnings).
- [ ] Komponen wizard (dropzone, tabel preview + errors, mode toggle, progress bar, ringkasan result) → `frontend-dev-flow` + `frontend-ui-design`.
- [ ] Test FE → `frontend-testing`.
- [ ] Update gate §C → ✅ Ready per endpoint.
