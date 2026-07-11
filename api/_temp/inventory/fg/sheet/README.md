# Module: Inventory / FG / Sheet Sync

> **Status:** ✅ **BACKEND IMPLEMENTED.** Kode di `api/src/modules/application/inventory/fg/sheet/` (mapper/queue/worker/service/schema/controller/route) + lib `api/src/lib/google-sheets.ts` + model Prisma `FGSheetSyncFailure` + worker registered di `src/worker.ts` (`createFGSheetSyncWorker`). Hooks di `fg.service.ts` (create/update/softDelete/restore/hardDelete). Test hijau di `api/src/test/inventory/fg/sheet/`. **FE belum.** Spec: [`../../../../superpowers/specs/2026-06-04-fg-sheet-sync-design.md`](../../../../superpowers/specs/2026-06-04-fg-sheet-sync-design.md).

**Base path**: `/api/app/inventory/fg/sheet`
**Source (rencana)**: `api/src/modules/application/inventory/fg/sheet/`
**Worker (rencana)**: `api/src/worker.ts` → `createFGSheetSyncWorker()` (proses terpisah `bun src/worker.ts`)
**Tests (rencana)**: `api/src/test/inventory/fg/sheet/*.test.ts`
**Prisma model (baru)**: `FGSheetSyncFailure` (audit kegagalan sync terminal)
**Lib baru**: `api/src/lib/google-sheets.ts` (`GoogleSheetsClient` — JWT Service Account)

Sync **DB → Google Sheet** untuk master FG. Setiap mutasi inti FG memicu job BullMQ yang menulis ke sheet (append/update/delete row by `CODE`) di luar request HTTP — request tetap fast, sheet eventual consistent. Kolom A (`UID`) **tidak disentuh** sync; dikelola linked-sheet eksternal.

> **Catatan khusus (baca sebelum integrasi):**
> 1. **Outbound only.** Tidak ada flow Sheet → DB. Untuk import file ke DB pakai [`../import/`](../import/README.md).
> 2. **Bulk endpoint TIDAK trigger sync.** `bulkStatus`/`bulkDelete`/`bulkHardDelete`/`clean`/`status` di `fg.service` sengaja tidak emit job (instruksi user) — ops pakai `POST /sheet/resync-failed` setelah bulk operation bila perlu rekonsiliasi.
> 3. **Worker import TIDAK emit per-row.** Sheet drift sehabis import diatasi dengan endpoint resync.
> 4. **Off-by-default.** `FG_SHEET_SYNC_ENABLED=false` → enqueue jadi no-op, endpoint resync return **503**. Wajib set env + share spreadsheet ke Service Account email sebelum aktif.
> 5. **Header sheet = `FG_IMPORT_HEADERS`** (kecuali UID di kolom A). Worker tolak hard-error bila B1..J1 ≠ urutan import — drift manual harus dibetulkan ops.
> 6. **Dedupe via `jobId`.** `jobId = "${action}:${fgId}"` → 5 update beruntun cepat untuk FG#42 hanya menghasilkan 1 job aktif. Mengurangi rate ke Google API.
> 7. **Auth:** endpoint protected (Bearer + ACTIVE, gate diwarisi). Worker tanpa request context → mutasi sheet tidak ber-`logActivity` per-job; hanya enqueue endpoint resync yang dicatat.

---

## 1. Scope & Fitur

| Fitur | Trigger / Endpoint | Catatan |
| :--- | :--- | :--- |
| Sync `create` FG | `fg.service.create` post-commit | `{upsert, fgId}` → worker append row baru di sheet + auto next UID |
| Sync `update` FG | `fg.service.update` post-commit | `{upsert, fgId, oldCode?}` — `oldCode` di-set bila `code` berubah; worker cari oldCode dulu fallback ke code baru |
| Sync `softDelete` FG | `fg.service.softDelete` post-commit | `{delete, fgId, code}` → worker hapus row by code |
| Sync `restore` FG | `fg.service.restore` post-commit | `{upsert, fgId}` → re-create row di sheet (sama persis behavior template) |
| Sync `hardDelete` FG | `fg.service.hardDelete` post-commit | `{delete, fgId, code}` → worker no-op bila row sudah hilang |
| Resync 1 FG manual | `POST /api/app/inventory/fg/sheet/resync/:id` | enqueue ulang upsert (non-trash) atau delete (trash) |
| Resync semua failure | `POST /api/app/inventory/fg/sheet/resync-failed` | ambil `FGSheetSyncFailure` `resolved_at IS NULL` (cap 1000) → enqueue ulang |
| Pencatatan failure | otomatis di worker `on(failed)` | record `FGSheetSyncFailure` setelah attempt terakhir (3×); auto-resolve di `on(completed)` |

### Out of scope

- **Sheet → DB** (reverse import).
- **Bulk endpoint FG** (`bulkStatus/bulkDelete/bulkHardDelete/clean/status`) — tidak emit; pakai resync.
- **FG import worker per-row emit** — pakai resync setelah import.
- **`GET /sheet/failures`** (listing) — di-defer sampai FE butuh dashboard.
- **Generic SheetSyncService lintas-entitas** (RM/Product) — YAGNI.

---

## 2. Arsitektur & Flow

### Layer map

```text
┌─ fg.route.ts → fgRoute.route("/sheet", sheetRoute) (sebelum /:id) ─────┐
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
│  FGSheetSyncService.handle(job) (worker), resyncOne, resyncFailed      │
└───────┬──────────────────────────────────────┬─────────────────────────┘
        │ (dipanggil dari fg.service post-tx)  │
        ▼                                       ▼
   sheet.queue.ts                          GoogleSheetsClient
        │                                       │
        ▼                                       ▼
   BullMQ (fg-sheet-sync) ◄── Redis ──► Google Sheets API
        │
        ▼ worker proses terpisah (src/worker.ts)
┌─ sheet.worker.ts ──────────────────────────────────────────────────────┐
│  handle job · on(failed) → FGSheetSyncFailure.create                   │
│           · on(completed) → FGSheetSyncFailure.updateMany(resolved)    │
└────────────────────────────────────────────────────────────────────────┘
```

### Mermaid: Create FG → Sheet upsert

```mermaid
sequenceDiagram
    autonumber
    actor FE as Frontend
    participant C as fg.controller.create
    participant S as fg.service.create
    participant DB as Prisma/PG
    participant Q as BullMQ (fg-sheet-sync)
    participant W as sheet.worker
    participant SH as Google Sheets API

    FE->>C: POST /api/app/inventory/fg
    C->>S: create(body)
    S->>DB: $transaction (getOrCreateSize + Slug + FG.create)
    DB-->>S: created FG #id
    S->>Q: enqueueFGSheetSync({upsert, fgId})
    C-->>FE: 201 {fg DTO}

    Q-->>W: job {upsert, fgId}
    W->>DB: findUnique(include: type/size)
    W->>SH: readHeader B1:J1
    W->>SH: findRowByCode B2:B
    alt row tidak ditemukan
        W->>SH: readColumn A2:A → next UID
        W->>SH: appendRow A:J [UID, ...9 sel]
    else row ditemukan
        W->>SH: updateRow B<n>:J<n>
    end
    W->>DB: FGSheetSyncFailure.updateMany(resolved_at=now)
```

---

## 3. Sheet column layout (SSOT)

| Col | Header (row 1) | Sumber | Format |
| :-- | :--- | :--- | :--- |
| A | *(UID — managed eksternal)* | linked sheet | sync **tidak menulis** (read-only saat append) |
| B | `CODE` | `finish_goods.code` | string |
| C | `NAME` | `finish_goods.name` | string |
| D | `TYPE` | `finish_good_types.name` | string (`""` bila null) |
| E | `GENDER` | `finish_goods.gender` | enum verbatim (UNISEX/MEN/WOMEN) |
| F | `SIZE` | `finish_good_sizes.size` | integer murni (`60`) — round-trip ready dgn FG import |
| G | `DISTRIBUTION %` | `finish_goods.distribution_percentage` | raw Decimal stringified; `0` bila null |
| H | `SAFETY %` | `finish_goods.safety_percentage` | raw Decimal stringified; `0` bila null |
| I | `Z VALUE` | `finish_goods.z_value` | raw Decimal stringified |
| J | `LEAD TIME` | `finish_goods.lead_time` | integer |

**Anchor ranges:**

| Konstanta | Range |
| :--- | :--- |
| `HEADER_RANGE` | `B1:J1` |
| `CODE_COLUMN_RANGE` | `B2:B` |
| `UID_COLUMN_RANGE` | `A2:A` |
| `APPEND_ANCHOR_RANGE` | `A:J` |
| `rowDataRange(n)` | `B<n>:J<n>` |

> Header B..J **identik** dengan `FG_IMPORT_HEADERS` di [`../import/import.schema.ts`](../import/README.md#31-header--row-schema-verbatim-rancangan) (single source of truth). Export sheet → CSV → re-import FG round-trip OK karena format SIZE = integer murni, percentages = raw decimal string.

---

## 4. DTO / Schema (SSOT)

**Source (rencana):** `sheet.schema.ts`.

```ts
// Job payload (untuk BullMQ)
export const FGSheetSyncJobSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("upsert"),
    fgId:   z.number().int().positive(),
    oldCode: z.string().optional(),
  }),
  z.object({
    action: z.literal("delete"),
    fgId:   z.number().int().positive(),
    code:   z.string().min(1),
  }),
]);
export type FGSheetSyncJob = z.infer<typeof FGSheetSyncJobSchema>;

// Endpoint resync
export const RequestResyncFGSheetParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});
export type RequestResyncFGSheetParamDTO = z.infer<typeof RequestResyncFGSheetParamSchema>;

// Response
export type ResponseEnqueueFGSheetSyncDTO = {
  fgId: number;
  jobId: string;       // `${action}:${fgId}` — BullMQ dedup
  state: "queued";
};
export type ResponseResyncFailedFGSheetDTO = {
  enqueued: number;
  total: number;
};
```

---

## 5. Routing

Semua protected (Bearer + ACTIVE, gate diwarisi via `fg.route.ts`).

| # | Method | Path | Body / Param | Resp (status) | Error utama |
| :- | :--- | :--- | :--- | :--- | :--- |
| 1 | POST | `/inventory/fg/sheet/resync/:id` | `id` (path int) | `ResponseEnqueueFGSheetSyncDTO` (**202**) | 404 FG tak ada / 503 disabled |
| 2 | POST | `/inventory/fg/sheet/resync-failed` | — | `ResponseResyncFailedFGSheetDTO` (**202**) | 503 disabled |

> **Urutan registrasi:** `fg.route.ts` mount `fgRoute.route("/sheet", sheetRoute)` **sebelum** `/:id`.

**Header klien:** `Authorization: Bearer <accessToken>`, `Content-Type: application/json` (body kosong).

---

## 6. Database / Index

Model **baru** `FGSheetSyncFailure` — tracking job sync yang gagal terminal:

```prisma
model FGSheetSyncFailure {
  id                Int       @id @default(autoincrement())
  fg_id             Int
  action            String    @db.VarChar(16)
  error_message     String    @db.VarChar(4000)
  attempt_count     Int
  last_attempted_at DateTime
  resolved_at       DateTime?
  created_at        DateTime  @default(now())

  @@index([fg_id])
  @@index([resolved_at])
  @@index([fg_id, resolved_at])
  @@map("fg_sheet_sync_failures")
}
```

- **Tanpa FK ke `FinishGood`** — log audit harus survive `hardDelete` FG.
- Migration: `cd api && bunx prisma migrate dev --name fg_sheet_sync_failure` + `bunx prisma generate`. Lalu `NODE_ENV=test bunx prisma migrate deploy` ke `erp_v1_test`.
- Index `(resolved_at)` untuk `resyncFailed()`; `(fg_id, resolved_at)` untuk auto-resolve di worker `on(completed)`.

Tidak ada perubahan ke model `FinishGood`/`FinishGoodType`/`FinishGoodSize`.

---

## 7. Env vars

`api/src/config/env.ts` tambah:

```ts
FG_SHEET_SYNC_ENABLED:  z.coerce.boolean().default(false),
GOOGLE_FG_SHEET_ID:     z.string().default(""),
GOOGLE_FG_TAB_NAME:     z.string().default("FG"),
GOOGLE_SERVICE_ACCOUNT_EMAIL: z.string().default(""),
GOOGLE_PRIVATE_KEY:  z.string().default(""),    // PEM; '\n' literal di-replace newline saat init JWT
```

- `.env.example` ditambah 5 entry; production set lewat secret manager.
- **Off-by-default**: `FG_SHEET_SYNC_ENABLED=false` → enqueue no-op + endpoint 503.
- Setup: share Google Sheet ke `GOOGLE_SERVICE_ACCOUNT_EMAIL` (role **Editor**) sebelum aktifkan.

---

## 8. Error catalog

| HTTP | Class | Message | Trigger |
| :--- | :--- | :--- | :--- |
| 400 | `ValidationError` | `"Validation failed"` + issues | `:id` bukan integer |
| 404 | `ApiError(404)` | `"Finish Goods tidak ditemukan"` | `resyncOne` FG.id tidak ada |
| 503 | `ApiError(503)` | `"Sheet sync nonaktif"` | `FG_SHEET_SYNC_ENABLED=false` |
| 401/403 | — | auth gate | tanpa Bearer / non-ACTIVE |

**Worker-only** (di `state:"failed"` + `FGSheetSyncFailure.error_message`):

| Message | Trigger | Resolution |
| :--- | :--- | :--- |
| `Sheet header mismatch. Expected: ... Got: ...` | drift manual baris 1 | ops betulkan header → `POST /sheet/resync-failed` |
| `Finish Good <id> not found in DB` | race: FG di-hard-delete sebelum worker proses upsert | self-resolve via `resyncFailed()` |
| Google API 429 / 5xx / network | rate limit / outage | retry 3× exp 5s → `FGSheetSyncFailure` → resync setelah outage |
| Google API 401/403 | SA hilang akses | re-share sheet ke SA email → resync |

---

## 9. Testing (rencana)

**Lokasi:** `api/src/test/inventory/fg/sheet/`.

**Cakupan minimum:**
- **mapper:** null type/size → "", null percentages → "0", urutan B..J persis.
- **service `handle`:**
  - `upsert` row baru → readColumn UID → computeNextUid → appendRow.
  - `upsert` row existing → findRowByCode → updateRow.
  - `upsert` dengan `oldCode` → cari `oldCode` dulu, fallback `fg.code`.
  - `delete` row ada → deleteRow; row tidak ada → no-op.
  - header mismatch → throw.
- **service `resyncOne`:** 503, 404, upsert (non-trash), delete (trash).
- **service `resyncFailed`:** cap 1000, FG hilang → auto-resolve, idempoten.
- **worker hooks:** `on(failed)` only at exhausted attempts; `on(completed)` updateMany resolved.
- **route:** 202 happy path, 404, 503, gate auth 401/403.
- **hook regression (`fg.service.sheet-hook.test.ts`):**
  - `create/update/softDelete/restore/hardDelete` → `enqueueFGSheetSync` dipanggil dengan payload benar.
  - `bulkStatus/bulkDelete/bulkHardDelete/clean/status` → enqueue **tidak** dipanggil.

Mock global di `src/test/setup.ts`: stub `lib/google-sheets.ts`, default `FG_SHEET_SYNC_ENABLED=true`.

```bash
cd api && bun test src/test/inventory/fg/sheet
```

---

## 10. Checklist tambah fitur

- [ ] Update `sheet.schema.ts` (job/resync) + DTO; jaga diff FE = 0.
- [ ] TDD: test mapper/service/worker dulu, baru implementasi.
- [ ] Bila header import FG berubah → sinkronkan `EXPECTED_HEADERS` di `sheet.service.ts` (single source = `FG_IMPORT_HEADERS`).
- [ ] Mutasi baru di `fg.service.ts` yang ubah kolom B..J → pasang hook `enqueueFGSheetSync` post-commit.
- [ ] Update doc ini + parent `../README.md` + `frontend-integration.md` + `TODO.md`.
- [ ] `rtk tsc --noEmit` bersih · `bun test src/test/inventory/fg/sheet` hijau · FG suite lama tetap hijau.
- [ ] Postman folder `Inventory → FG → Sheet` lengkap.

---

## 11. Activity log

| Operasi | `activity` | `description` |
| :--- | :--- | :--- |
| `POST /sheet/resync/:id` | `CREATE` | `` `Resync FG sheet #${id}` `` |
| `POST /sheet/resync-failed` | `CREATE` | `` `Resync FG sheet failures (${enqueued}/${total})` `` |

Mutasi sheet aktual di **worker** (tanpa request context) → tidak ber-`logActivity`.

---

## 12. Referensi silang

- **Frontend integration:** [`./frontend-integration.md`](./frontend-integration.md) · **TODO:** [`./TODO.md`](./TODO.md)
- **Parent FG:** [`../README.md`](../README.md) · [Size](../size/README.md) · [Type](../type/README.md) · [Import](../import/README.md)
- **Spec desain:** [`../../../../superpowers/specs/2026-06-04-fg-sheet-sync-design.md`](../../../../superpowers/specs/2026-06-04-fg-sheet-sync-design.md)
- **Pola sibling (pipeline):** [`../import/README.md`](../import/README.md)
- **Module index:** [`../../README.md`](../../README.md)
- **Konvensi global:** [`../../../../CONVENTIONS.md`](../../../../CONVENTIONS.md) · [`../../../../ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md) · [`../../../../AUTH.md`](../../../../AUTH.md) · [`../../../../DATABASE.md`](../../../../DATABASE.md)
- **Sumber porting:** `_temp/api/src/module/application/product/sheet/` (5 file: mapper/queue/schema/service/worker)
- **Skill:** `backend-dev-flow`, `backend-database`, `backend-schema-dto`, `backend-service`, `backend-controller-routes`, `backend-import-pipeline` (pola queue/worker), `backend-type-safety`, `backend-testing`, `module-documentation`.
