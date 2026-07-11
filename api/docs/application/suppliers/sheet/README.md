# Sub-module: Suppliers / Sheet Sync

## 0. Meta

| | |
|---|---|
| **Base path** | `/api/app/suppliers/sheet` |
| **Source** | `src/modules/application/suppliers/sheet/` |
| **Tests** | `src/test/suppliers/sheet/` |
| **Prisma model** | `SupplierSheetSyncFailure` (audit kegagalan terminal, tanpa FK) |
| **Worker** | `src/worker.ts` → `createSupplierSheetSyncWorker()` (proses terpisah `bun src/worker.ts`) |
| **Queue** | BullMQ `supplier-sheet-sync` |
| **Lib reuse** | `src/lib/google-sheets.ts` (`GoogleSheetsClient` — JWT Service Account) |
| **Spec** | `docs/superpowers/specs/2026-07-02-suppliers-sheet-sync-design.md` |
| **Plan** | `docs/superpowers/plans/2026-07-02-suppliers-sheet-sync.md` |
| **Parent module** | [`../README.md`](../README.md) |

Sync **DB → Google Sheet** (outbound only) untuk supplier **non-fragrance**. Mutasi inti supplier memicu job BullMQ post-commit; worker menulis row sheet (append/update/delete) di luar request HTTP — request tetap cepat, sheet eventual consistent.

> **Catatan khusus (baca sebelum integrasi):**
> 1. **Outbound only.** Tidak ada flow Sheet → DB — pakai [`../import/`](../import/README.md).
> 2. **Non-fragrance only.** Fragrance supplier tidak pernah disync; `fragrance.service.ts` tidak punya hook. Resync slug fragrance → 404 (guard polarity).
> 3. **Off-by-default.** `SUPPLIER_SHEET_SYNC_ENABLED=false` → enqueue no-op, endpoint resync **503**.
> 4. **`cleanTrash` TIDAK emit** — row sheet sudah dihapus saat `softDelete`; restore re-append.
> 5. **Import worker TIDAK emit per-row** — drift pasca-import diatasi via resync (SLUG sheet terisi bertahap, lihat lookup chain).
> 6. **Header drift = hard error.** Row 1 `A1:H1` harus persis `SUPPLIER_IMPORT_HEADERS`.
> 7. **Dedupe via `jobId = "${action}-${slug}"`** — update beruntun cepat menghasilkan 1 job aktif.
> 8. **Enqueue tidak pernah reject** (try/catch internal + logger) — Redis down tidak menggagalkan CRUD supplier.

---

## 1. Scope & Fitur

| Fitur | Trigger / Endpoint | Catatan |
|---|---|---|
| Sync `create` | `supplier.service.create` post-commit | `{upsert, supplierId, slug}` → append/update row |
| Sync `update` | `supplier.service.update` post-commit | `{upsert, supplierId, slug}` — slug immutable, tanpa oldKey fallback |
| Sync `softDelete` | `supplier.service.softDelete` post-commit | `{delete, supplierId, slug}` → hapus row |
| Sync `restore` | `supplier.service.restore` post-commit | `{upsert, supplierId, slug}` → re-append |
| Resync 1 supplier | `POST /suppliers/sheet/resync/:slug` | trash → delete; aktif → upsert |
| Resync semua failure | `POST /suppliers/sheet/resync-failed` | unresolved cap 1000; orphan auto-resolve |
| Pencatatan failure | otomatis worker `on(failed)` | record setelah attempt terakhir (3×); auto-resolve `on(completed)` |

### Out of scope

- Sheet → DB (reverse) — module import existing.
- Fragrance supplier sync → **implemented fase 2**, lihat [`../fragrance/sheet/README.md`](../fragrance/sheet/README.md).
- `POST /sheet/resync-all` (bulk backfill) — keputusan user: gradual via update/resync per-supplier.
- `GET /sheet/failures` dashboard — defer sampai FE butuh.
- `cleanTrash` emit — lihat catatan #4.

---

## 2. Arsitektur & Flow

```text
┌─ supplier.route.ts → supplierRoute.route("/sheet", sheetRoute) ────────┐
│  (sejajar /fragrance + /import, sebelum handler /:slug)                │
└─────────────────────────┬──────────────────────────────────────────────┘
                          ▼
┌─ sheet.route.ts ───────────────────────────────────────────────────────┐
│  POST /resync/:slug   POST /resync-failed   (requirePerm supplier:update)
└─────────────────────────┬──────────────────────────────────────────────┘
                          ▼
┌─ sheet.controller.ts ──────────────────────────────────────────────────┐
│  getValidated(param) → sheetService.resync*; logActivity; 202          │
└─────────────────────────┬──────────────────────────────────────────────┘
                          ▼
┌─ sheet.service.ts ─────────────────────────────────────────────────────┐
│  handle(job) (worker) · resyncOne · resyncFailed                       │
│  recordFailure · resolveFailures (dipanggil worker hooks — D1)         │
└───────┬──────────────────────────────────────┬─────────────────────────┘
        │ (hook post-commit supplier.service)  │
        ▼                                       ▼
   sheet.queue.ts                          GoogleSheetsClient
        │                                       │
        ▼                                       ▼
   BullMQ (supplier-sheet-sync) ◄── Redis ──► Google Sheets API
        │
        ▼ worker proses terpisah (src/worker.ts)
┌─ sheet.worker.ts ──────────────────────────────────────────────────────┐
│  parse payload → handle · on(failed exhausted) → recordFailure         │
│                         · on(completed) → resolveFailures              │
└────────────────────────────────────────────────────────────────────────┘
```

```mermaid
sequenceDiagram
    autonumber
    actor FE as Client
    participant C as supplier.controller.create
    participant S as supplier.service.create
    participant DB as Prisma/PG
    participant Q as BullMQ (supplier-sheet-sync)
    participant W as sheet.worker
    participant SH as Google Sheets API

    FE->>C: POST /api/app/suppliers
    C->>S: create(body, actorEmail)
    S->>DB: supplier.create({..., is_fragrance: false})
    DB-->>S: Supplier #id
    S->>Q: void enqueueSupplierSheetSync({upsert, supplierId, slug})
    C-->>FE: 201 {supplier DTO}

    Q-->>W: job {upsert, supplierId, slug}
    W->>DB: findUnique({id})
    W->>SH: readRange A1:H1 (verify header)
    W->>SH: readRange A2:H (1 call, match in-memory)
    alt lookup chain SLUG→CODE→PHONE ketemu
        W->>SH: writeRange A<n>:H<n> (full row, self-heal SLUG)
    else tidak ketemu
        W->>SH: appendRange A:H
    end
    W->>DB: resolveFailures(supplierId)
```

### Row lookup chain (kunci desain)

Konteks bootstrap: import full CSV → BE generate slug — kolom `SLUG` di sheet masih kosong. Worker harus menemukan row lama, bukan bikin duplikat:

1. Kolom `A` == `supplier.slug` → ketemu.
2. Else kolom `B` == `supplier.code` (skip cell kosong).
3. Else kolom `E` == `supplier.phone` (hanya bila phone DB non-null; skip cell kosong).
4. Tidak ketemu → **append** (berarti memang data baru).
5. Match ganda → row pertama.

**Self-healing:** match via fallback → full row A–H ditulis ulang **termasuk SLUG** → lookup berikutnya kena primary key. Delete pakai chain sama (worker load supplier dari DB; hilang karena race `cleanTrash` → slug payload saja → no-op).

**Konsekuensi diterima:** row sheet dengan SLUG+CODE+PHONE tiga-tiganya kosong tidak akan ter-match → sync berikutnya append duplikat → ops hapus row lama manual.

---

## 3. Sheet column layout (SSOT)

| Col | Header (row 1) | Sumber | Format |
|---|---|---|---|
| A | `SLUG` | `suppliers.slug` | string; immutable; **row key primary** |
| B | `CODE` | `suppliers.code` | string; fallback key #1 |
| C | `NAME` | `suppliers.name` | string |
| D | `COUNTRY` | `suppliers.country` | `""` bila null |
| E | `PHONE` | `suppliers.phone` | `""` bila null; fallback key #2 |
| F | `CURRENCY` | `suppliers.currency` | enum verbatim (`IDR`/`USD`/`CNY`/`EUR`) |
| G | `SOURCE` | `suppliers.source` | enum verbatim (`LOCAL`/`IMPORT`) |
| H | `ADDRESS` | `suppliers.addresses` | `""` bila null |

**Anchor ranges (`sheet.utils.ts`):**

| Konstanta | Range |
|---|---|
| `HEADER_RANGE` | `A1:H1` |
| `DATA_RANGE` | `A2:H` |
| `APPEND_ANCHOR` | `A:H` |
| `rowDataRange(n)` | `A<n>:H<n>` |

> Header **identik** `SUPPLIER_IMPORT_HEADERS` di [`../import/`](../import/README.md) (`EXPECTED_HEADERS = Object.values(SUPPLIER_IMPORT_HEADERS)` — single source of truth). Tanpa kolom UID (beda dari FG/RM sheet). Round-trip sheet → CSV → re-import supplier aman.

---

## 4. DTO / Schema (SSOT)

**Source:** `src/modules/application/suppliers/sheet/sheet.schema.ts`

```ts
import { z } from "zod";

// Job payload (BullMQ) — worker re-validate via .parse() di entry
export const SupplierSheetSyncJobSchema = z.discriminatedUnion("action", [
    z.object({
        action:     z.literal("upsert"),
        supplierId: z.number().int().positive(),
        slug:       z.string().min(1),
    }),
    z.object({
        action:     z.literal("delete"),
        supplierId: z.number().int().positive(),
        slug:       z.string().min(1),
    }),
]);
export type SupplierSheetSyncJobDTO = z.infer<typeof SupplierSheetSyncJobSchema>;

export const ParamSupplierSheetSchema = z.object({
    slug: z.string().trim().min(1, "Slug supplier tidak valid"),
});
export type ParamSupplierSheetDTO = z.input<typeof ParamSupplierSheetSchema>;

export type ResponseEnqueueSupplierSheetSyncDTO = {
    slug:  string;
    jobId: string;
    state: "queued";
};

export type ResponseResyncFailedSupplierSheetDTO = {
    enqueued: number;
    total:    number;
};
```

> Payload bawa `supplierId` (int internal — failure record + DB load) **dan** `slug` (row key + jobId). Response hanya expose `slug` — int `id` tidak pernah keluar API (aturan module suppliers).

---

## 5. Routing

| # | Method | Path | Perm | Body / Param | Resp (status) | Error utama |
|---|---|---|---|---|---|---|
| 1 | POST | `/suppliers/sheet/resync/:slug` | `supplier:update` | `slug` (path) | `ResponseEnqueueSupplierSheetSyncDTO` (**202**) | 400, 404, 503 |
| 2 | POST | `/suppliers/sheet/resync-failed` | `supplier:update` | — | `ResponseResyncFailedSupplierSheetDTO` (**202**) | 503 |

Semua protected: Bearer + ACTIVE + `requirePerm("supplier:update")` eksplisit per route.
**Urutan registrasi:** `supplier.route.ts` mount `/sheet` sejajar `/fragrance` + `/import`, **sebelum** handler `/:slug`.

---

## 6. Database / Index

Model **baru** `SupplierSheetSyncFailure` — tracking job sync gagal terminal:

```prisma
model SupplierSheetSyncFailure {
  id                Int       @id @default(autoincrement())
  supplier_id       Int
  is_fragrance      Boolean   @default(false)
  action            String    @db.VarChar(16)
  error_message     String    @db.VarChar(4000)
  attempt_count     Int
  last_attempted_at DateTime
  resolved_at       DateTime?
  created_at        DateTime  @default(now())

  @@index([supplier_id])
  @@index([resolved_at])
  @@index([supplier_id, resolved_at])
  @@index([is_fragrance, resolved_at])
  @@map("supplier_sheet_sync_failures")
}
```

- **Tanpa FK ke `Supplier`** — audit harus survive `cleanTrash` (deleteMany permanen).
- **Kolom `is_fragrance` (fase 2)** — tabel di-share dengan [fragrance sheet sync](../fragrance/sheet/README.md); `resyncFailed()` non-fragrance filter `is_fragrance: false`, fragrance filter `true`. Index `[is_fragrance, resolved_at]` untuk scan keduanya.
- Migration: `20260702_supplier_sheet_sync_failure` + `supplier_sheet_sync_failure_is_fragrance` (dev + test DB).
- Index `(resolved_at)` → `resyncFailed()`; `(supplier_id, resolved_at)` → auto-resolve `on(completed)`.
- Model `Supplier` **tidak berubah**.

---

## 7. Env vars

`src/config/env.ts`:

```ts
SUPPLIER_SHEET_SYNC_ENABLED: bool({ default: false }),
GOOGLE_SUPPLIER_SHEET_ID: str({ default: "" }),
GOOGLE_SUPPLIER_TAB_NAME: str({ default: "SUPPLIERS" }),
```

Reuse `GOOGLE_SERVICE_ACCOUNT_EMAIL` + `GOOGLE_PRIVATE_KEY` existing. Setup: share spreadsheet ke SA email (role **Editor**) sebelum aktivasi.

---

## 8. Error catalog

| HTTP | Class | Message | Trigger |
|---|---|---|---|
| 400 | `ValidationError` | `"Validation failed"` + issues | `:slug` whitespace/kosong |
| 401/403 | — | auth gate | tanpa Bearer / non-ACTIVE / tanpa `supplier:update` |
| 404 | `NotFoundError` | `"Supplier tidak ditemukan"` | slug tidak ada ATAU fragrance |
| 503 | `ServiceUnavailableError` | `"Sheet sync nonaktif"` | `SUPPLIER_SHEET_SYNC_ENABLED=false` |

**Worker-only** (masuk `SupplierSheetSyncFailure.error_message`):

| Message | Trigger | Resolution |
|---|---|---|
| `Sheet header mismatch. Expected: ... Got: ...` | drift manual baris 1 | ops betulkan header → `POST /sheet/resync-failed` |
| `Supplier <id> not found in DB` | race: cleanTrash sebelum worker proses upsert | self-resolve via `resyncFailed()` (orphan branch) |
| `Supplier <id> is fragrance — out of sheet scope` | anomali data (is_fragrance tidak toggle via API) | orphan branch auto-resolve |
| Google API 429/5xx/network | rate limit / outage | retry 3× exp 5s → failure → resync setelah pulih |
| Google API 401/403 | SA kehilangan akses | re-share sheet ke SA email → resync |

---

## 9. Testing

**Lokasi:** `src/test/suppliers/sheet/` (6 file):

| File | Cakupan |
|---|---|
| `sheet.utils.test.ts` | mapper null → `""`, enum verbatim, header = `SUPPLIER_IMPORT_HEADERS`, `findSupplierRow` chain lengkap |
| `sheet.service.handle.test.ts` | upsert append/slug/code-fallback/phone-fallback/trashed→delete/not-found/fragrance/header-mismatch; delete found/missing/DB-gone |
| `sheet.service.resync.test.ts` | resyncOne 503/404×2/upsert/delete; resyncFailed 503/empty/orphan/fragrance/dedupe |
| `sheet.worker.test.ts` | `on(failed)` exhausted-only + truncate 4000; `on(completed)` resolve target saja |
| `sheet.route.test.ts` | 202×2, 400, 404, 503×2, 401×2, 403×2 |
| `supplier.service.sheet-hook.test.ts` | 4 mutasi emit benar; cleanTrash no emit; create gagal no emit |

Mocks: `spyOn(GoogleSheetsClient.prototype, ...)` per file; env flag toggle per test; auth `TEST_SUPERADMIN_ID`/`TEST_STAFF_ID`.

```bash
NODE_ENV=test bun test --serial src/test/suppliers/
```

---

## 10. Checklist tambah fitur

- [ ] Update `sheet.schema.ts` (job/param/response) — jaga diff FE = 0.
- [ ] TDD: test utils/service/worker dulu, baru implementasi.
- [ ] Bila `SUPPLIER_IMPORT_HEADERS` berubah → layout sheet + template Google + mapper ikut berubah (SSOT otomatis, template manual).
- [ ] Mutasi baru di `supplier.service.ts` yang ubah kolom A–H → pasang hook `enqueueSupplierSheetSync` post-commit.
- [ ] Update doc ini + parent `../README.md` + `frontend-integration.md` + Postman folder `Suppliers → Sheet Sync`.
- [ ] `bun run gate` bersih · `bun test src/test/suppliers/` hijau.

---

## 11. Activity log

| Operasi | `activity` | `description` |
|---|---|---|
| `POST /sheet/resync/:slug` | `CREATE` | `` `Resync supplier sheet ${slug}` `` |
| `POST /sheet/resync-failed` | `CREATE` | `` `Resync supplier sheet failures (${enqueued}/${total})` `` |

Mutasi sheet aktual di **worker** (tanpa request context) → tidak ber-`logActivity` per-job.

---

## 12. Referensi silang

- **Frontend integration:** [`./frontend-integration.md`](./frontend-integration.md)
- **Parent suppliers:** [`../README.md`](../README.md) · [Import](../import/README.md) · [Fragrance](../fragrance/README.md)
- **Spec:** `docs/superpowers/specs/2026-07-02-suppliers-sheet-sync-design.md` · **Plan:** `docs/superpowers/plans/2026-07-02-suppliers-sheet-sync.md`
- **Pola sibling:** [`FG sheet`](../../inventory/fg/sheet/README.md) (UID kolom A + key by uuid — suppliers tanpa UID, key by slug chain)
- **Konvensi global:** [`CONVENTIONS.md`](../../../CONVENTIONS.md) · [`ERROR_HANDLING.md`](../../../ERROR_HANDLING.md) · [`AUTH.md`](../../../AUTH.md) · [`DATABASE.md`](../../../DATABASE.md)
- **Skill:** `backend-dev-flow`, `backend-database`, `backend-schema-dto`, `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `module-documentation`
