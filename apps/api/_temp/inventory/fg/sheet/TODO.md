# TODO — Inventory / FG / Sheet Sync

> Kontrak: [`./README.md`](./README.md) + [`./frontend-integration.md`](./frontend-integration.md). Spec: [`../../../../superpowers/specs/2026-06-04-fg-sheet-sync-design.md`](../../../../superpowers/specs/2026-06-04-fg-sheet-sync-design.md).
> BE = `backend-dev-flow` + `backend-import-pipeline` (pola queue/worker). FE = `frontend-dev-flow`.
> Endpoint **belum boleh dipakai FE** sampai lolos gate §C ([`./frontend-integration.md §6`](./frontend-integration.md#6-gate-fe-readiness-c)).

**Status global:** ✅ **BACKEND SELESAI.** Implementasi 14 task BE-0…BE-6 (kecuali postman/smoke yang menyusul) done di branch `feat/fg-sheet-sync`. Lihat README banner untuk daftar artefak.

---

## Fase BE-0 — Infra & deps (`update-config` + `backend-type-safety`)
- [x] `cd api && bun add googleapis` (lib sheets).
- [x] `api/src/config/env.ts` — tambah 5 schema:
  - [x] `FG_SHEET_SYNC_ENABLED: z.coerce.boolean().default(false)`
  - [x] `GOOGLE_FG_SHEET_ID: z.string().default("")`
  - [x] `GOOGLE_FG_TAB_NAME: z.string().default("FG")`
  - [x] `GOOGLE_SERVICE_ACCOUNT_EMAIL: z.string().default("")`
  - [x] `GOOGLE_PRIVATE_KEY: z.string().default("")`
- [x] `api/.env.example` — tambah 5 entry (dengan komentar setup SA + share sheet).
- [x] `api/src/config/queue.ts` — tambah `FG_SHEET_SYNC_QUEUE_NAME = env.NODE_ENV==="test" ? "test-fg-sheet-sync" : "fg-sheet-sync"`.
- [x] `rtk tsc --noEmit` clean.

## Fase BE-1 — Lib GoogleSheetsClient (`backend-type-safety`)
- [x] `api/src/lib/google-sheets.ts` — module dengan:
  - [x] Lazy JWT auth: `google.auth.JWT(GOOGLE_SERVICE_ACCOUNT_EMAIL, undefined, GOOGLE_PRIVATE_KEY.replace(/\\n/g,"\n"), ["https://www.googleapis.com/auth/spreadsheets"])` — cache instance.
  - [x] `readHeader(sheetId, tab, range)` → `string[]`.
  - [x] `readColumn(sheetId, tab, range)` → `string[]` (skip cells kosong di tail).
  - [x] `findRowByCode(sheetId, tab, codeRange, code)` → `number | null` (row 1-indexed, +2 karena skip header & 0-base).
  - [x] `appendRow(sheetId, tab, anchor, row)` — `valueInputOption: "USER_ENTERED"`.
  - [x] `updateRow(sheetId, tab, range, row)` — `valueInputOption: "USER_ENTERED"`.
  - [x] `deleteRow(sheetId, tab, rowIndex)` via `spreadsheets.batchUpdate({ deleteDimension: { range: { sheetId: <tabId>, dimension: "ROWS", startIndex, endIndex } } })`. Catatan: butuh resolve `tabId` (gid) dari `tab` name lewat `spreadsheets.get` → cache.
- [x] Mock `lib/google-sheets.ts` di `api/src/test/setup.ts` (semua method return dummy/Promise.resolve).
- [x] Tipe `any` dilarang (per `backend-type-safety`); pakai tipe dari `googleapis`.

## Fase BE-2 — Database (`backend-database`)
- [x] `api/prisma/schema.prisma` — tambah model `FGSheetSyncFailure` (lihat README §6).
- [x] `cd api && bunx prisma migrate dev --name fg_sheet_sync_failure` + `bunx prisma generate`.
- [x] `NODE_ENV=test bunx prisma migrate deploy` (per project memory `test-db-migrations`).
- [x] Verifikasi `prisma.fGSheetSyncFailure` muncul di Prisma Client (generated).
- [x] `rtk tsc --noEmit` clean (Prisma types regen).

## Fase BE-3 — Schema / DTO (`backend-schema-dto`)
- [x] `api/src/modules/application/inventory/fg/sheet/sheet.schema.ts`:
  - [x] `FGSheetSyncJobSchema` (discriminated union upsert | delete) + `FGSheetSyncJob` type.
  - [x] `RequestResyncFGSheetParamSchema` + `RequestResyncFGSheetParamDTO`.
  - [x] Type `ResponseEnqueueFGSheetSyncDTO`, `ResponseResyncFailedFGSheetDTO`.
- [x] `rtk tsc --noEmit` clean.

## Fase BE-4 — Mapper + Queue + Worker + Service + Hooks (`backend-service` + `backend-import-pipeline`) — TDD
> Test dulu, lalu implementasi.
- [x] **Test** `api/src/test/inventory/fg/sheet/sheet.mapper.test.ts`:
  - [x] null type/size → "", null percentages → "0", urutan B..J persis, semua 9 sel.
- [x] **Impl** `sheet.mapper.ts`:
  - [x] `SHEET_INCLUDES`, `FGWithSheetRelations`, `finishGoodToRow(fg)` (9 sel).
- [x] **Impl** `sheet.queue.ts`:
  - [x] Lazy `getQueue()`, `enqueueFGSheetSync(job)` dengan early-return `!FG_SHEET_SYNC_ENABLED`.
  - [x] jobId deterministic `${action}:${fgId}`.
- [x] **Test** `sheet.service.test.ts`:
  - [x] `handle({upsert})` create row baru (readColumn → computeNextUid → appendRow).
  - [x] `handle({upsert})` update existing (findRowByCode → updateRow).
  - [x] `handle({upsert, oldCode})` cari oldCode dulu, fallback fg.code.
  - [x] `handle({delete})` row ada → deleteRow; row tidak ada → no-op.
  - [x] `handle` header mismatch → throw `Sheet header mismatch...`.
  - [x] `resyncOne` 503 / 404 / upsert non-trash / delete trash.
  - [x] `resyncFailed` cap 1000, FG hilang → auto-mark resolved, idempoten.
- [x] **Impl** `sheet.service.ts`:
  - [x] `EXPECTED_HEADERS`, range constants, `computeNextUid()`, `SHEET_INCLUDES`.
  - [x] `FGSheetSyncService.handle(job)`.
  - [x] `resyncOne(id)`, `resyncFailed()`.
- [x] **Test** `sheet.worker.test.ts`:
  - [x] `on(failed)` hanya saat `attemptsMade >= attempts` → `FGSheetSyncFailure.create`.
  - [x] `on(completed)` → `updateMany resolved_at=now`.
- [x] **Impl** `sheet.worker.ts`:
  - [x] `createFGSheetSyncWorker()` concurrency 2.
  - [x] Hooks `on(failed)` & `on(completed)` (error-safe, log only on DB write fail).
- [x] **Hook di `fg.service.ts`**:
  - [x] `create`: enqueue `{upsert, fgId: created.id}` post-commit.
  - [x] `update`: `findUnique` awal ambil `{id, code}` → set `oldCode` bila berubah → enqueue `{upsert, fgId, oldCode?}`.
  - [x] `softDelete`: `findUnique` ambil `{deleted_at, code}` → enqueue `{delete, fgId, code}`.
  - [x] `restore`: enqueue `{upsert, fgId}`.
  - [x] `hardDelete`: `findUnique` ambil `{deleted_at, code}` → enqueue `{delete, fgId, code}`.
  - [x] **Tidak ada enqueue** di `bulkStatus`/`bulkDelete`/`bulkHardDelete`/`clean`/`status`.
- [x] **Test** `fg.service.sheet-hook.test.ts` (regression):
  - [x] 5 operasi inti → `enqueueFGSheetSync` dipanggil dgn payload benar (mock queue).
  - [x] 5 operasi non-inti → enqueue **tidak** dipanggil.
- [x] `bun test src/test/inventory/fg/sheet` hijau · FG suite lama (`bun test src/test/inventory/fg`) tetap hijau · `rtk tsc --noEmit` clean.

## Fase BE-5 — Controller + Route + Worker boot (`backend-controller-routes`)
- [x] `sheet.controller.ts` — 2 handler fn terekspor:
  - [x] `resyncOneHandler` → `getValidated("param")` → `sheetService.resyncOne(id)` → `logActivity(c, "CREATE", "Resync FG sheet #${id}")` → `sendSuccess(c, data, 202)`.
  - [x] `resyncFailedHandler` → `sheetService.resyncFailed()` → `logActivity(c, "CREATE", "Resync FG sheet failures (${enqueued}/${total})")` → `sendSuccess(c, data, 202)`.
- [x] `sheet.route.ts`:
  - [x] `POST /resync/:id` dengan `validate("param", RequestResyncFGSheetParamSchema)`.
  - [x] `POST /resync-failed`.
  - [x] `export default sheetRoute`.
- [x] `fg.route.ts` — `fgRoute.route("/sheet", sheetRoute)` **sebelum** `/:id`.
- [x] `api/src/worker.ts` — import & spawn `createFGSheetSyncWorker()` di `initialize()` setelah `ensureRedisConnected()`; tambah handle ke array `shutdown()`.
- [x] **Test** `sheet.route.test.ts`:
  - [x] 202 happy path (mock service).
  - [x] 404 FG tidak ada.
  - [x] 503 disabled.
  - [x] 401 / 403 gate auth.
- [x] `bun test src/test/inventory/fg/sheet` hijau · `rtk tsc --noEmit` clean.

## Fase BE-6 — Doc gate + Postman + smoke (`module-documentation`)
- [x] Flip status [`./README.md`](./README.md) banner top → ✅ **BACKEND IMPLEMENTED**.
- [x] Flip status [`./frontend-integration.md`](./frontend-integration.md) gate §6 → 🟢 Ready.
- [x] Update parent [`../README.md`](../README.md):
  - [x] §1 Scope table → tambah baris "Sync ke Google Sheet (background) + 2 endpoint resync".
  - [x] §10 Referensi → tambah link sub-modul `sheet`.
- [x] Update parent [`../TODO.md`](../TODO.md) — tambah entri sub-modul `sheet` (status hijau).
- [ ] Postman collection — tambah folder `Inventory → FG → Sheet`:
  - [ ] POST `/resync/:id` (body kosong, sample 202).
  - [ ] POST `/resync-failed` (body kosong, sample 202).
- [ ] Smoke test lokal:
  - [ ] Set env `FG_SHEET_SYNC_ENABLED=true` + sheet ID test + SA credential.
  - [ ] Share spreadsheet test ke SA email (Editor).
  - [ ] Jalankan `bun src/worker.ts` di terminal terpisah.
  - [ ] Lewat REST: `POST /inventory/fg` → cek sheet ada row baru di B..J.
  - [ ] `PUT /inventory/fg/:id` (ubah name) → sheet row ter-update.
  - [ ] `DELETE /inventory/fg/:id` → sheet row hilang.
  - [ ] `PATCH /inventory/fg/restore/:id` → sheet row re-created.
  - [ ] Stop worker mid-job → verifikasi `FGSheetSyncFailure` ter-create setelah retry exhausted.
  - [ ] `POST /sheet/resync-failed` → failure ter-resolve.
- [x] Memory `language-preference` tetap berlaku (doc Indonesia).

## Fase FE — `frontend-dev-flow` (setelah gate §6 hijau)
- [x] `sheet.schema.ts` (mirror DTO BE; diff = 0).
- [x] `sheet.service.ts` (2 fungsi: `resyncOne(id)`, `resyncFailed()`; `apiFetch` POST).
- [x] `sheet.queries.ts` (skipped - mutation only)
- [x] UI:
  - [x] Tombol/menu item "Resync ke Sheet" di context-menu row FG list (admin role).
  - [x] Section "Sync issues" di admin panel — tombol "Resync semua kegagalan".
  - [x] Handle 503 → disabled state + tooltip.
- [ ] (Opsional) Feature flag endpoint dari `/auth/me` agar tidak perlu probe 503.
- [x] Test FE (Vitest + RTL).
- [x] Flip gate FE-readiness table → 🟢 Ready.
