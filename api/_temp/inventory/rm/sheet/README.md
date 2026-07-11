# Module: Inventory / RM / Sheet Sync

> **Status:** ✅ **BACKEND + FRONTEND IMPLEMENTED.** Kode di `api/src/modules/application/inventory/rm/sheet/` (mapper/queue/worker/service/schema/controller/route) + reuse `api/src/lib/google-sheets.ts` + model Prisma `RawMaterialSheetSyncFailure` + worker registered di `src/worker.ts` (`createRMSheetSyncWorker`). Hooks di `rm.service.ts` (create/update/softDelete/restore/hardDelete). FE di `app/src/features/inventory/rm/sheet/` + 2 component (`rm-sheet-link-button.tsx`, `rm-sheet-sync-drawer.tsx`) + integrasi di `RMList` header dropdown + row context action. Test BE 593/0 hijau + FE 29/29 hijau. Spec: [`../../../../superpowers/specs/2026-06-06-rm-sheet-sync-design.md`](../../../../superpowers/specs/2026-06-06-rm-sheet-sync-design.md).

**Base path**: `/api/app/inventory/rm/sheet`
**Source**: `api/src/modules/application/inventory/rm/sheet/`
**Worker**: `api/src/worker.ts` → `createRMSheetSyncWorker()` (proses terpisah `bun src/worker.ts`)
**Tests**: `api/src/test/inventory/rm/sheet/*.test.ts` + `api/src/test/inventory/rm/rm.service.sheet-hook.test.ts`
**Prisma model**: `RawMaterialSheetSyncFailure` (audit kegagalan sync terminal)
**Lib reuse**: `api/src/lib/google-sheets.ts` (`GoogleSheetsClient` — JWT Service Account)

Sync **DB → Google Sheet** untuk master RM. Setiap mutasi inti RM memicu job BullMQ yang menulis ke sheet (append/update/delete row by `BARCODE`) di luar request HTTP — request tetap fast, sheet eventual consistent. Single-row per RM, kolom F..K diisi dari **preferred supplier** (`is_preferred=true` → fallback supplier dengan id terkecil → empty kalau RM tanpa supplier).

> **Catatan khusus (baca sebelum integrasi):**
> 1. **Outbound only.** Tidak ada flow Sheet → DB. Untuk import file ke DB pakai [`../import/`](../import/README.md).
> 2. **Bulk endpoint TIDAK trigger sync.** `bulkDelete`/`bulkHardDelete`/`clean` di `rm.service` sengaja tidak emit job (mirror policy FG) — ops pakai `POST /sheet/resync-failed` setelah bulk operation bila perlu rekonsiliasi.
> 3. **Worker import TIDAK emit per-row.** Sheet drift sehabis import diatasi dengan endpoint resync.
> 4. **Off-by-default.** `RM_SHEET_SYNC_ENABLED=false` → enqueue jadi no-op, endpoint resync return **503**. Wajib set env + share spreadsheet ke Service Account email sebelum aktif.
> 5. **Header sheet drift = hard-error.** Worker tolak hard-error bila B1..K1 ≠ urutan expected — drift manual harus dibetulkan ops.
> 6. **Barcode-required.** RM tanpa `barcode` tidak bisa disync — worker throws `Raw material X has no barcode — cannot sync to sheet` dan masuk failure table sampai barcode diisi & user resync manual.
> 7. **UID kolom A managed sync** (beda dengan FG yang external). Worker auto-iterate `max(existing) + 1` saat append; tidak menyentuh kolom A saat update. Konfirmasi tidak ada producer external untuk kolom A RM sheet sebelum aktivasi.
> 8. **Auth:** endpoint protected (Bearer + ACTIVE, gate diwarisi). Worker tanpa request context → mutasi sheet tidak ber-`logActivity` per-job; hanya enqueue endpoint resync yang dicatat.

---

## 1. Scope & Fitur

| Fitur | Trigger / Endpoint | Catatan |
| :--- | :--- | :--- |
| Sync `create` RM | `rm.service.create` post-commit | `{upsert, rawMaterialId}` → worker append row baru di sheet + auto next UID |
| Sync `update` RM | `rm.service.update` post-commit | `{upsert, rawMaterialId, oldBarcode?}` — `oldBarcode` di-set bila `barcode` berubah; worker cari oldBarcode dulu fallback ke barcode baru |
| Sync `softDelete` RM | `rm.service.softDelete` post-commit | `{delete, rawMaterialId, barcode}` → worker hapus row by barcode (skip enqueue kalau RM tanpa barcode) |
| Sync `restore` RM | `rm.service.restore` post-commit | `{upsert, rawMaterialId}` → re-create row di sheet |
| Sync `hardDelete` RM | `rm.service.hardDelete` post-commit | `{delete, rawMaterialId, barcode}` → worker no-op bila row sudah hilang |
| Resync 1 RM manual | `POST /api/app/inventory/rm/sheet/resync/:id` | enqueue ulang upsert (non-trash) atau delete (trash) |
| Resync semua failure | `POST /api/app/inventory/rm/sheet/resync-failed` | ambil `RawMaterialSheetSyncFailure` `resolved_at IS NULL` (cap 1000) → enqueue ulang; orphan auto-resolved |
| Pencatatan failure | otomatis di worker `on(failed)` | record `RawMaterialSheetSyncFailure` setelah attempt terakhir (3×); auto-resolve di `on(completed)` |

### Out of scope

- **Sheet → DB** (reverse import).
- **Bulk endpoint RM** (`bulkDelete/bulkHardDelete/clean`) — tidak emit; pakai resync.
- **RM import worker per-row emit** — pakai resync setelah import.
- **`GET /sheet/failures`** (listing) — di-defer sampai FE butuh dashboard.
- **Generic SheetSyncService lintas-entitas** — YAGNI.

---

## 2. Arsitektur & Flow

### Layer map

```text
┌─ rm.route.ts → rmRoute.route("/sheet", sheetRoute) (sebelum /:id) ─────┐
│  gate authMiddleware + requireActive diwarisi                          │
└─────────────────────────┬──────────────────────────────────────────────┘
                          ▼
┌─ sheet.route.ts ───────────────────────────────────────────────────────┐
│  POST /resync/:id         POST /resync-failed                          │
└─────────────────────────┬──────────────────────────────────────────────┘
                          ▼
┌─ sheet.controller.ts ──────────────────────────────────────────────────┐
│  getValidated(param) → sheetService.resync*; logActivity; 202          │
└─────────────────────────┬──────────────────────────────────────────────┘
                          ▼
┌─ sheet.service.ts ─────────────────────────────────────────────────────┐
│  RMSheetSyncService.handle(job) (worker), resyncOne, resyncFailed      │
└───────┬──────────────────────────────────────┬─────────────────────────┘
        │ (dipanggil dari rm.service post-tx)  │
        ▼                                       ▼
   sheet.queue.ts                          GoogleSheetsClient
        │                                       │
        ▼                                       ▼
   BullMQ (rm-sheet-sync) ◄── Redis ──► Google Sheets API
        │
        ▼ worker proses terpisah (src/worker.ts)
┌─ sheet.worker.ts ──────────────────────────────────────────────────────┐
│  handle job · on(failed) → RawMaterialSheetSyncFailure.create          │
│           · on(completed) → RawMaterialSheetSyncFailure.updateMany     │
└────────────────────────────────────────────────────────────────────────┘
```

### Mermaid: Create RM → Sheet upsert

```mermaid
sequenceDiagram
    autonumber
    actor FE as Frontend
    participant C as rm.controller.create
    participant S as rm.service.create
    participant DB as Prisma/PG
    participant Q as BullMQ (rm-sheet-sync)
    participant W as sheet.worker
    participant SH as Google Sheets API

    FE->>C: POST /api/app/inventory/rm
    C->>S: create(body)
    S->>DB: $transaction (getOrCreateSlug + RM.create + supplier_materials)
    DB-->>S: created RM #id
    S->>Q: enqueueRMSheetSync({upsert, rawMaterialId})
    C-->>FE: 201 {rm DTO}

    Q-->>W: job {upsert, rawMaterialId}
    W->>DB: findUnique(include: unit/category/supplier_materials.supplier)
    W->>SH: readHeader B1:K1
    W->>SH: findRowByCode B2:B (by barcode)
    alt row tidak ditemukan
        W->>SH: readColumn A2:A → next UID
        W->>SH: appendRow A:K [UID, ...10 sel]
    else row ditemukan
        W->>SH: updateRow B<n>:K<n>
    end
    W->>DB: RawMaterialSheetSyncFailure.updateMany(resolved_at=now)
```

---

## 3. Sheet column layout (SSOT)

| Col | Header (row 1) | Sumber | Format |
| :-- | :--- | :--- | :--- |
| A | *(UID — managed sync)* | `computeNextUid` saat append | sync write saat append (`max(existing)+1`), TIDAK disentuh saat update |
| B | `BARCODE` | `raw_materials.barcode` | string (RM tanpa barcode → worker throw → failure record) |
| C | `CATEGORY` | `raw_mat_categories.name` | string (`""` bila null) |
| D | `MATERIAL NAME` | `raw_materials.name` | string |
| E | `UOM` | `units.name` | string (`""` bila `unit_id` null) |
| F | `SUPPLIER` | preferred `supplier.name` | string (`""` bila tak ada supplier_materials) |
| G | `PRICE` | preferred `supplier_materials.unit_price` | raw Decimal stringified; `""` bila no preferred |
| H | `MOQ` | preferred `supplier_materials.min_buy` | raw Decimal stringified; `""` bila null |
| I | `LEAD TIME` | preferred `supplier_materials.lead_time` | integer; `""` bila null |
| J | `MIN STOCK` | `raw_materials.min_stock` | raw Decimal stringified; `"0"` bila null |
| K | `LOCAL/IMPORT` | preferred `supplier.source` | enum verbatim (`LOCAL`/`IMPORT`); `""` bila no preferred |

**Anchor ranges:**

| Konstanta | Range |
| :--- | :--- |
| `HEADER_RANGE` | `B1:K1` |
| `CODE_COLUMN_RANGE` | `B2:B` (lookup by barcode) |
| `UID_COLUMN_RANGE` | `A2:A` |
| `APPEND_ANCHOR_RANGE` | `A:K` |
| `rowDataRange(n)` | `B<n>:K<n>` |

### Preferred supplier picker (`sheet.mapper.ts`)

1. `supplier_materials.find(s => s.is_preferred)` → kalau ada, return.
2. Fallback: supplier_material dengan `id` terkecil.
3. Tidak ada (empty list): return `undefined` → kolom F, G, H, I, K semua `""`.

> **Gap vs FG sheet:** RM mapper TIDAK ada field `status` (schema sekarang `SupplierMaterial` tanpa `status`). `LOCAL/IMPORT` pure dari `supplier.source` (tidak ada `RawMaterial.source` denormalized).

---

## 4. DTO / Schema (SSOT)

**Source:** `sheet.schema.ts`.

```ts
// Job payload (untuk BullMQ)
export const RMSheetSyncJobSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("upsert"),
    rawMaterialId: z.number().int().positive(),
    oldBarcode: z.string().optional(),
  }),
  z.object({
    action: z.literal("delete"),
    rawMaterialId: z.number().int().positive(),
    barcode: z.string().min(1),
  }),
]);
export type RMSheetSyncJob = z.infer<typeof RMSheetSyncJobSchema>;

// Endpoint resync
export const RequestResyncRMSheetParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});
export type RequestResyncRMSheetParamDTO = z.infer<typeof RequestResyncRMSheetParamSchema>;

// Response
export type ResponseEnqueueRMSheetSyncDTO = {
  rawMaterialId: number;
  jobId: string;       // BullMQ id, fallback `${action}-${rawMaterialId}` kalau enqueue return null
  state: "queued";
};
export type ResponseResyncFailedRMSheetDTO = {
  enqueued: number;
  total: number;
};
```

---

## 5. Routing

Semua protected (Bearer + ACTIVE, gate diwarisi via `rm.route.ts`).

| # | Method | Path | Body / Param | Resp (status) | Error utama |
| :- | :--- | :--- | :--- | :--- | :--- |
| 1 | POST | `/inventory/rm/sheet/resync/:id` | `id` (path int) | `ResponseEnqueueRMSheetSyncDTO` (**202**) | 404 RM tak ada / 503 disabled |
| 2 | POST | `/inventory/rm/sheet/resync-failed` | — | `ResponseResyncFailedRMSheetDTO` (**202**) | 503 disabled |

> **Urutan registrasi:** `rm.route.ts` mount `rmRoute.route("/sheet", sheetRoute)` **sebelum** `/:id` (sejajar dengan `/suppliers`, `/categories`, `/import`).

**Header klien:** `Authorization: Bearer <accessToken>`, `Content-Type: application/json` (body kosong).

---

## 6. Database / Index

Model **baru** `RawMaterialSheetSyncFailure` — tracking job sync yang gagal terminal:

```prisma
model RawMaterialSheetSyncFailure {
  id                Int       @id @default(autoincrement())
  raw_material_id   Int
  action            String    @db.VarChar(16)
  error_message     String    @db.VarChar(4000)
  attempt_count     Int
  last_attempted_at DateTime
  resolved_at       DateTime?
  created_at        DateTime  @default(now())

  @@index([raw_material_id])
  @@index([resolved_at])
  @@index([raw_material_id, resolved_at])
  @@map("raw_material_sheet_sync_failures")
}
```

- **Tanpa FK ke `RawMaterial`** — log audit harus survive `hardDelete` RM.
- Migration: `20260606043458_rm_sheet_sync_failure` (applied ke dev + test DB).
- Index `(resolved_at)` untuk `resyncFailed()`; `(raw_material_id, resolved_at)` untuk auto-resolve di worker `on(completed)`.

Tidak ada perubahan ke model `RawMaterial`/`Unit`/`RawMatCategories`/`Supplier`/`SupplierMaterial`.

---

## 7. Env vars

`api/src/config/env.ts` tambah:

```ts
RM_SHEET_SYNC_ENABLED: bool({ default: false, desc: "Aktifkan sync RM ke Google Sheet" }),
GOOGLE_RM_SHEET_ID:    str({ default: "", desc: "spreadsheetId Google Sheet RM Master" }),
GOOGLE_RM_TAB_NAME:    str({ default: "RM", desc: "Tab/worksheet name di Google Sheet RM" }),
```

Plus reuse `GOOGLE_SERVICE_ACCOUNT_EMAIL` & `GOOGLE_PRIVATE_KEY` (sudah ada untuk FG).

- `.env.example` ditambah 3 entry; production set lewat secret manager.
- **Off-by-default**: `RM_SHEET_SYNC_ENABLED=false` → enqueue no-op + endpoint 503.
- Setup: share Google Sheet ke `GOOGLE_SERVICE_ACCOUNT_EMAIL` (role **Editor**) sebelum aktifkan.

---

## 8. Error catalog

| HTTP | Class | Message | Trigger |
| :--- | :--- | :--- | :--- |
| 400 | `ValidationError` | `"Validation failed"` + issues | `:id` bukan integer |
| 404 | `ApiError(404)` | `"Raw material tidak ditemukan"` | `resyncOne` RM.id tidak ada |
| 503 | `ApiError(503)` | `"Sheet sync nonaktif"` | `RM_SHEET_SYNC_ENABLED=false` |
| 401/403 | — | auth gate | tanpa Bearer / non-ACTIVE |

**Worker-only** (di `state:"failed"` + `RawMaterialSheetSyncFailure.error_message`):

| Message | Trigger | Resolution |
| :--- | :--- | :--- |
| `Sheet header mismatch. Expected: ... Got: ...` | drift manual baris 1 | ops betulkan header → `POST /sheet/resync-failed` |
| `Raw material <id> not found in DB` | race: RM di-hard-delete sebelum worker proses upsert | self-resolve via `resyncFailed()` (orphan branch) |
| `Raw material <id> has no barcode — cannot sync to sheet` | data RM belum lengkap | user fills barcode → manual `POST /sheet/resync/:id` |
| Google API 429 / 5xx / network | rate limit / outage | retry 3× exp 5s → `RawMaterialSheetSyncFailure` → resync setelah outage |
| Google API 401/403 | SA hilang akses | re-share sheet ke SA email → resync |

---

## 9. Testing

**Lokasi BE:** `api/src/test/inventory/rm/sheet/` + `api/src/test/inventory/rm/rm.service.sheet-hook.test.ts`.

**Cakupan (BE, 45 test):**
- `mapper.test.ts` (10): pickPreferredSupplier (preferred wins, fallback id terkecil, empty), `rawMaterialToRow` (semua null-handling, IMPORT/LOCAL verbatim)
- `sheet.service.handle.test.ts` (10): computeNextUid + upsert (new/existing/oldBarcode-fallback), delete (found/missing), barcode-null throw, RM not found throw, header mismatch throw
- `sheet.service.resync.test.ts` (7): resyncOne (404/upsert/delete/fallback jobId), resyncFailed (empty, orphan auto-resolve, delete-wins)
- `sheet.worker.test.ts` (4): failure hook (exhausted-only, truncate 4000), completion hook (resolve only target RM)
- `sheet.route.test.ts` (4): 202 happy / 404 / 401 / 202 resync-failed empty
- `rm.service.sheet-hook.test.ts` (10): create/update/softDelete/restore/hardDelete emit benar; update barcode-change → oldBarcode; softDelete dgn barcode null → no emit; bulkDelete/bulkHardDelete/clean → no emit

**FE:** `app/src/test/inventory/rm/sheet/` (4 files, 13 test) — service URL, hook (success/503-latch/notification format), 2 component tests.

Mock global di `src/test/setup.ts`: stub `lib/google-sheets.ts` via `googleSheetsMocks`, `rawMaterialSheetSyncFailure.deleteMany()` di `resetDatabase`.

```bash
cd api && bun test src/test/inventory/rm   # 593 pass (full inventory incl. RM sheet)
cd app && bun run test -- src/test/inventory/rm   # 29 pass (RM FE incl. sheet)
```

---

## 10. Checklist tambah fitur

- [ ] Update `sheet.schema.ts` (job/resync) + DTO; jaga diff FE = 0.
- [ ] TDD: test mapper/service/worker dulu, baru implementasi.
- [ ] Bila kolom B..K berubah → update `EXPECTED_HEADERS` di `sheet.service.ts` + mapper output + sheet template Google.
- [ ] Mutasi baru di `rm.service.ts` yang ubah kolom B..K → pasang hook `enqueueRMSheetSync` post-commit.
- [ ] Update doc ini + parent `../README.md` + `frontend-integration.md` + `TODO.md`.
- [ ] `rtk tsc --noEmit` bersih (BE + FE) · BE: `bun test src/test/inventory/rm` hijau · FE: `bun run test -- src/test/inventory/rm` hijau · FG suite lama tetap hijau.

---

## 11. Activity log

| Operasi | `activity` | `description` |
| :--- | :--- | :--- |
| `POST /sheet/resync/:id` | `CREATE` | `` `Resync RM sheet #${id}` `` |
| `POST /sheet/resync-failed` | `CREATE` | `` `Resync RM sheet failures (${enqueued}/${total})` `` |

Mutasi sheet aktual di **worker** (tanpa request context) → tidak ber-`logActivity`.

---

## 12. Referensi silang

- **Frontend integration:** [`./frontend-integration.md`](./frontend-integration.md) · **TODO:** [`./TODO.md`](./TODO.md)
- **Parent RM:** [`../README.md`](../README.md) · [Supplier](../supplier/README.md) · [Category](../category/README.md) · [Import](../import/README.md)
- **Spec desain:** [`../../../../superpowers/specs/2026-06-06-rm-sheet-sync-design.md`](../../../../superpowers/specs/2026-06-06-rm-sheet-sync-design.md)
- **Implementation plan:** [`../../../../superpowers/plans/2026-06-06-rm-sheet-sync.md`](../../../../superpowers/plans/2026-06-06-rm-sheet-sync.md)
- **Sibling FG sheet:** [`../../fg/sheet/README.md`](../../fg/sheet/README.md) (pola yang sama, beda kolom layout & UID handling)
- **Module index:** [`../../README.md`](../../README.md)
- **Konvensi global:** [`../../../CONVENTIONS.md`](../../../CONVENTIONS.md) · [`../../../ERROR_HANDLING.md`](../../../ERROR_HANDLING.md) · [`../../../AUTH.md`](../../../AUTH.md) · [`../../../DATABASE.md`](../../../DATABASE.md)
- **Skill:** `backend-dev-flow`, `backend-database`, `backend-schema-dto`, `backend-service`, `backend-controller-routes`, `backend-import-pipeline` (pola queue/worker), `backend-type-safety`, `backend-testing`, `frontend-dev-flow`, `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`, `frontend-ui-design`, `frontend-testing`, `module-documentation`.

---

## Changelog

**Multi-currency (2026-06-08):** template Google Sheet di-extend dari 10 kolom (B..K) ke 12 kolom (B..M). Tambahan: `CURRENCY` (di antara `SUPPLIER` dan `PRICE`) dan `PRICE IDR` (di antara `PRICE` dan `MOQ`). Sheet writes pakai `convertToIdr` snapshot dari pivot. Import schema menerima kolom `CURRENCY` optional: kalau diisi, override supplier currency saat upsert (juga flip `needs_currency_review=false`); kalau kosong, derive dari `supplier.currency` di DB. `PRICE IDR` di-ignore saat import (BE recompute via `convertToIdr`).

Layout final:

```
A    | B       | C        | D             | E   | F        | G        | H     | I         | J   | K         | L         | M
UID  | BARCODE | CATEGORY | MATERIAL NAME | UOM | SUPPLIER | CURRENCY | PRICE | PRICE IDR | MOQ | LEAD TIME | MIN STOCK | LOCAL/IMPORT
```

Resync existing rows: dispatch sheet-sync jobs untuk semua RM aktif (lewat `RMSheetSyncService.handle` bulk atau backfill cron) untuk mempopulate kolom baru.
