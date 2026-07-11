# TODO — Inventory / RM / Import

> Kontrak: [`./README.md`](./README.md) + [`./frontend-integration.md`](./frontend-integration.md). BE = `backend-dev-flow` + `backend-import-pipeline`. FE = `frontend-dev-flow`.

**Status global:** ✅ **BACKEND SELESAI** (Fase BE-0…BE-5 implemented & hijau: 13 test import, `rtk tsc` bersih, round-trip export aktif). **Fase FE belum** → `frontend-dev-flow`.

---

## Fase BE-0 — Deps & infra shared
- [x] `bun add csv-parse` (ParseCSV). `exceljs`, `bullmq` sudah ada.
- [x] `config/queue.ts` — tambah `RM_IMPORT_QUEUE_NAME` (`env.NODE_ENV==="test" ? "test-rm-import" : "rm-import"`).
- [x] `lib/get.file.ts` — `GetUploadedFile(c)` (multipart `c.req.parseBody`, validasi mime/ukuran) + `MAX_ROWS=5000`, `MAX_FILE_SIZE=10MB`, `ALLOWED_FILE_TYPES`.
- [x] `lib/csv.ts` — `ParseCSV(buffer)` (csv-parse/sync, delimiter auto, bom, trim).
- [x] `lib/excel.ts` — `ParseXLSX(buffer)` (exceljs, header row → objek).
- [x] `lib/utils/import.cache.ts` — `ImportCacheService` (key/save TTL 300s/get/exists/remove).
- [x] `src/worker.ts` — entry worker (`createRMImportWorker`; ensureRedisConnected; graceful shutdown) + script `package.json` `"worker": "bun src/worker.ts"`.

## Fase BE-2 — Schema (`backend-schema-dto`)
- [x] `import/import.schema.ts`: `RM_IMPORT_HEADERS`, `sanitizeNumber`/`sanitizeString`, `RMImportRowSchema`, `RequestExecuteRMImportSchema`, DTO (preview/enqueue/status/`RMImportPreviewDTO`). Import `SupplierSource` (bukan `RawMaterialSource`).

## Fase BE-3 — Service + queue + bulk (`backend-service` + `backend-import-pipeline`) — TDD
- [x] `import/queue/rm-import.queue.ts` — `rmImportQueue` (attempts 3, backoff exp 5s, removeOnComplete) + `enqueueRMImport(import_id)` (jobId=import_id).
- [x] `import/bulk/bulk.upsert.ts` — `bulkUpsertRawMaterials` (unnest + ON CONFLICT barcode), `bulkUpsertSupplierMaterials` (**tanpa kolom `status`**; reset is_preferred), `chunkArray`.
- [x] `import/queue/rm-import.worker.ts` — `processRMImportJob` (dedupe barcode, getOrCreate masters via `$tx` raw SQL `upsertSuppliers` + `getOrCreateSlug`, chunk 500, updateProgress, hapus cache + release lock) + `createRMImportWorker`. Supplier inline addresses `""`.
- [x] `import/import.service.ts` — `preview` (parseRow Zod → cache), `getPreview`, `execute` (lock NX 60s + cek valid + enqueue), `getStatus` (map state BullMQ; release lock terminal).
- [x] Test service + `processRMImportJob` langsung (lihat README §7); tutup queue di afterAll.

## Fase BE-4 — Controller & Route (`backend-controller-routes`)
- [x] `import/import.controller.ts` — `preview` (GetUploadedFile + ParseCSV/ParseXLSX → 201), `execute` (202 + `logActivity` "Import RM enqueued"), `getStatus`/`getPreview` (200).
- [x] `import/import.route.ts` — `/preview/:import_id`, `/preview`, `/execute` (`validate("json", RequestExecuteRMImportSchema)`), `/status/:import_id`; `export default importRoute`.
- [x] `rm.route.ts` — `rmRoute.route("/import", importRoute)` **sebelum** `/:id`.

## Fase BE-5 — Round-trip export + verifikasi
- [x] **`rm.service.ts` export** — `import { RM_IMPORT_HEADERS } from "./import/import.schema.js"`; ganti label header kolom round-trip agar = `RM_IMPORT_HEADERS` (export→import konsisten tanpa edit header). Sesuaikan test export bila ada.
- [x] `rtk tsc --noEmit` clean · `bun test src/test/inventory/rm` hijau (termasuk import).
- [x] Update Postman folder `Inventory → RM → Import` (body example real).
- [x] Jalankan worker lokal (`bun src/worker.ts`) untuk smoke-test end-to-end (preview→execute→status completed).

## Fase FE — `frontend-dev-flow`
- [ ] `import.{schema,service,queries}.ts` + `use.import.ts` (preview/execute mutation + status polling).
- [ ] Komponen wizard (dropzone, tabel preview + errors, progress bar) → `frontend-dev-flow` + `frontend-ui-design`.
- [ ] Test FE → `frontend-testing`.
- [ ] Update gate §C → ✅ Ready per endpoint.
</content>
