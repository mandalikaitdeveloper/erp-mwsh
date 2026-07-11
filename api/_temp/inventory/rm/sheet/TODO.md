# RM Sheet Sync — TODO

## Backend (post-launch)

- [ ] Surface `RM_SHEET_SYNC_ENABLED` di response `/api/app/auth/me` agar FE bisa disable tombol tanpa dry-call (sejajar dengan FG TODO).
- [ ] `GET /sheet/failures` listing endpoint kalau FE menambah dashboard kegagalan sync.
- [ ] Tambah Postman folder `Inventory → RM → Sheet` (2 request) — saat ini Postman collection belum maintain folder untuk FG sheet sync juga; di-defer sampai ada inisiatif update collection.

## Frontend (post-launch)

- [ ] Replace 503 dry-probe + atom latch dengan `/me` feature flag setelah BE TODO di atas selesai.

## Ops

- [ ] Share Google Sheet ke `GOOGLE_SERVICE_ACCOUNT_EMAIL` (Editor role) sebelum flip `RM_SHEET_SYNC_ENABLED=true`.
- [ ] Verifikasi tidak ada producer lain (linked-sheet/external script) yang menulis kolom A RM sheet — sync owns kolom A (auto-iterate UID). Beda dengan FG sheet yang kolom A managed external.
- [ ] Pastikan header baris 1 sheet RM persis: `UID | BARCODE | CATEGORY | MATERIAL NAME | UOM | SUPPLIER | PRICE | MOQ | LEAD TIME | MIN STOCK | LOCAL/IMPORT` — drift manual = hard-error worker.
- [ ] Document expected behaviour: RM tanpa barcode menghasilkan failure row di `raw_material_sheet_sync_failures` (auto-dedup per `(raw_material_id, resolved_at IS NULL)`). Fix barcode lalu `POST /sheet/resync/:id` untuk clear.
- [ ] Monitor Google Sheets API quota: RM mutations + FG mutations share Service Account quota (60 req/min). Worker concurrency 2 per queue (4 total). Bila rate-limit jadi masalah, lower concurrency atau split Service Account.

## Decisions deferred (revisit kalau ops minta)

- [ ] **Preferred supplier picker:** sekarang fallback ke `supplier_materials.id` terkecil. Bila ops mau ordering lain (mis. cheapest price / latest updated), update `pickPreferredSupplier` di `sheet.mapper.ts`.
- [ ] **UID column policy:** sekarang sync auto-iterate. Bila ingin pindah ke pola FG (external-managed UID), hapus `computeNextUid` call dari `sheet.service.handle` dan ubah append payload jadi `["", ...values]` atau shift anchor ke `B:K`.

## Done (history)

- ✅ 2026-06-06 — Spec, plan, BE (7 file + 5 test files + Prisma model + worker reg + hook integration), FE (3 file + 2 component + RMList integration + 4 test files), docs (README, frontend-integration, TODO, parent RM README link).
