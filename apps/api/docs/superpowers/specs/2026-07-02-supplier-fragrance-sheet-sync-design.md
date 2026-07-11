# Design Spec: Supplier Fragrance Sheet Sync (Fase 2)

**Tanggal:** 2026-07-02
**Branch:** `feature/suppliers-sheets-sync` (lanjutan fase 1)
**Module:** `src/modules/application/suppliers/fragrance/sheet/`
**Base spec (fase 1):** `docs/superpowers/specs/2026-07-02-suppliers-sheet-sync-design.md`
**Referensi pola:** `src/modules/application/suppliers/sheet/` (non-fragrance, implemented) + sub-module fragrance existing (CRUD/import — duplikat + re-export)

Sync **DB → Google Sheet** (outbound only) untuk supplier **fragrance** (`is_fragrance = true`). Delta dari fase 1 non-fragrance — semua yang tidak disebut di spec ini **identik** dengan base spec (layout A–H, lookup chain SLUG→CODE→PHONE→append, self-healing, jobId dedupe, off-by-default, retry 3× exp 5s, dedupe orphan, no emit dari cleanTrash/import).

---

## 1. Keputusan desain (terkunci)

| Keputusan | Nilai |
|---|---|
| Pendekatan | **A — mirror pola sub-module fragrance existing**: folder sendiri, service duplikat dengan polarity flip, schema re-export, queue + worker terpisah |
| Failure table | **Shared** `SupplierSheetSyncFailure` + kolom baru `is_fragrance Boolean @default(false)` + index `[is_fragrance, resolved_at]`; kedua `resyncFailed` filter flag masing-masing |
| Utils | **Reuse penuh** `../../sheet/sheet.utils.js` — tanpa file utils fragrance (tabel, layout, mapper, chain identik) |
| Queue | Terpisah: `QUEUES.SUPPLIER_FRAGRANCE_SHEET_SYNC = "${prefix}supplier-fragrance-sheet-sync"` (precedent: `SUPPLIER_FRAGRANCE_IMPORT`) |
| Enable flag | Terpisah: `SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED` — fragrance bisa aktif independen dari non-fragrance |
| Sheet destination | Env sendiri (`GOOGLE_SUPPLIER_FRAGRANCE_SHEET_ID` + `TAB_NAME` default `"FRAGRANCE"`) — spreadsheet sama beda tab ATAU spreadsheet terpisah = keputusan ops via env |
| Permission | `requirePerm("supplier:fragrance:update")` di kedua endpoint resync |
| Hooks | `fragrance.service.ts` create/update/restore → upsert, softDelete → delete; cleanTrash + fragrance import worker no emit |
| Perubahan kode non-fragrance | **1 baris**: `resyncFailed()` where + `is_fragrance: false` (lihat §4) |

## 2. Struktur

```
src/modules/application/suppliers/fragrance/sheet/
├── sheet.schema.ts       # re-export dari ../../sheet/sheet.schema.js (rename *Fragrance*)
├── sheet.queue.ts        # getQueue + enqueueSupplierFragranceSheetSync
├── sheet.service.ts      # handle / resyncOne / resyncFailed / recordFailure / resolveFailures (polarity TRUE)
├── sheet.controller.ts   # 2 handler thin, logActivity, sendSuccess 202
├── sheet.route.ts        # POST /resync/:slug, POST /resync-failed (default export)
└── sheet.worker.ts       # createSupplierFragranceSheetSyncWorker + hooks
```

Mount: `fragrance.route.ts` → `fragranceRoute.route("/sheet", sheetRoute)` **sebelum** handler `/:slug` (sejajar `/import`). Worker register di `src/worker.ts` (pola blok existing).

## 3. Database

Perubahan pada model **existing** `SupplierSheetSyncFailure` (satu-satunya migration):

```prisma
model SupplierSheetSyncFailure {
  id                Int       @id @default(autoincrement())
  supplier_id       Int
  is_fragrance      Boolean   @default(false)   // ← baru
  action            String    @db.VarChar(16)
  error_message     String    @db.VarChar(4000)
  attempt_count     Int
  last_attempted_at DateTime
  resolved_at       DateTime?
  created_at        DateTime  @default(now())

  @@index([supplier_id])
  @@index([resolved_at])
  @@index([supplier_id, resolved_at])
  @@index([is_fragrance, resolved_at])           // ← baru — scan resyncFailed per polarity
  @@map("supplier_sheet_sync_failures")
}
```

- `@default(false)` → row existing (semua non-fragrance) otomatis benar; `recordFailure` non-fragrance tidak perlu diubah.
- Migration: `bunx prisma migrate dev --name supplier_sheet_sync_failure_is_fragrance` + `bunx prisma generate` + deploy test DB.

## 4. Perubahan kode non-fragrance existing (regression-sensitive)

`src/modules/application/suppliers/sheet/sheet.service.ts` — **hanya** `resyncFailed()`:

```ts
const failures = await prisma.supplierSheetSyncFailure.findMany({
    where:  { resolved_at: null, is_fragrance: false },   // ← + is_fragrance: false
    take:   1000,
    select: { supplier_id: true },
});
```

Orphan guard existing (`!s || s.is_fragrance`) **dibiarkan** — defensif, harmless. `handle`/`recordFailure`/`resolveFailures`/`resyncOne` non-fragrance tidak berubah. Rasional: tanpa filter ini, resync-failed non-fragrance akan auto-resolve failure fragrance sebagai "orphan" tanpa enqueue → drift fragrance hilang diam-diam.

## 5. Env vars

```ts
// Supplier fragrance sheet sync
SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED: bool({ default: false }),
GOOGLE_SUPPLIER_FRAGRANCE_SHEET_ID: str({ default: "" }),
GOOGLE_SUPPLIER_FRAGRANCE_TAB_NAME: str({ default: "FRAGRANCE" }),
```

`.env.example` +3 entry. Reuse `GOOGLE_SERVICE_ACCOUNT_EMAIL` + `GOOGLE_PRIVATE_KEY`. Share spreadsheet fragrance ke SA (Editor) sebelum aktivasi.

## 6. Schema (re-export — pola `fragrance.schema.ts`)

```ts
// src/modules/application/suppliers/fragrance/sheet/sheet.schema.ts
// Re-exports supplier sheet schema — review setiap kali ../../sheet/sheet.schema.ts berubah.
export {
    SupplierSheetSyncJobSchema        as SupplierFragranceSheetSyncJobSchema,
    type SupplierSheetSyncJobDTO      as SupplierFragranceSheetSyncJobDTO,
    ParamSupplierSheetSchema          as ParamSupplierFragranceSheetSchema,
    type ParamSupplierSheetDTO        as ParamSupplierFragranceSheetDTO,
    type ResponseEnqueueSupplierSheetSyncDTO      as ResponseEnqueueSupplierFragranceSheetSyncDTO,
    type ResponseResyncFailedSupplierSheetDTO     as ResponseResyncFailedSupplierFragranceSheetDTO,
} from "../../sheet/sheet.schema.js";
```

Tanpa duplikasi field. R005: setiap schema tetap ber-DTO via re-export rename.

## 7. Service fragrance — polarity table (inti perbedaan)

| Fungsi | Non-fragrance (existing) | Fragrance (baru) |
|---|---|---|
| `getClient()` env | `GOOGLE_SUPPLIER_SHEET_ID` / `TAB_NAME` | `GOOGLE_SUPPLIER_FRAGRANCE_SHEET_ID` / `TAB_NAME` |
| Enable gate | `SUPPLIER_SHEET_SYNC_ENABLED` | `SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED` |
| `handle` upsert guard | `supplier.is_fragrance` → throw `"... is fragrance — out of sheet scope"` | `!supplier.is_fragrance` → throw `"Supplier <id> is non-fragrance — out of fragrance sheet scope"` |
| `resyncOne` guard | `!row \|\| row.is_fragrance` → 404 | `!row \|\| !row.is_fragrance` → 404 |
| `resyncFailed` where | `{ resolved_at: null, is_fragrance: false }` | `{ resolved_at: null, is_fragrance: true }` |
| `resyncFailed` orphan | `!s \|\| s.is_fragrance` | `!s \|\| !s.is_fragrance` |
| `recordFailure` | tanpa flag (default false) | `is_fragrance: true` eksplisit |
| Queue | `QUEUES.SUPPLIER_SHEET_SYNC` | `QUEUES.SUPPLIER_FRAGRANCE_SHEET_SYNC` |

Semua lainnya identik: verify header `A1:H1`, baca `A2:H` sekali, `findSupplierRow` chain, trashed-upsert → delete branch, delete via DB row load (hilang → slug payload → no-op), `resolveFailures` by `supplier_id`, error message truncate 4000, worker `on(failed)` exhausted-only / `on(completed)` resolve, concurrency 1, payload re-parse di worker entry.

## 8. Routes / Controller

| Method | Path | Perm | Status | logActivity (R002) |
|---|---|---|---|---|
| POST | `/api/app/suppliers/fragrance/sheet/resync/:slug` | `supplier:fragrance:update` | **202** | `CREATE` — `` `Resync fragrance supplier sheet ${slug}` `` |
| POST | `/api/app/suppliers/fragrance/sheet/resync-failed` | `supplier:fragrance:update` | **202** | `CREATE` — `` `Resync fragrance supplier sheet failures (${enqueued}/${total})` `` |

Controller thin identik pola non-fragrance (`getValidated` → service → `logActivity` → `sendSuccess 202`).

## 9. Hooks `fragrance.service.ts`

| Fungsi | Emit |
|---|---|
| `create` / `update` / `restore` | `void enqueueSupplierFragranceSheetSync({upsert, supplierId, slug})` |
| `softDelete` | `void enqueueSupplierFragranceSheetSync({delete, supplierId, slug})` |
| `cleanTrash` | — no emit |
| fragrance import worker | — no emit per-row |

`supplier.service.ts` non-fragrance tidak disentuh (kecuali 1 baris §4).

## 10. Error catalog

Identik base spec dengan varian pesan:

| HTTP | Message | Trigger |
|---|---|---|
| 400 | `"Validation failed"` | `:slug` whitespace |
| 401/403 | auth gate | tanpa Bearer / non-ACTIVE / tanpa `supplier:fragrance:update` |
| 404 | `"Supplier tidak ditemukan"` | slug tidak ada ATAU **non-fragrance** (guard polarity) |
| 503 | `"Sheet sync nonaktif"` | `SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED=false` |

Worker-only: `Supplier <id> is non-fragrance — out of fragrance sheet scope` (anomali) + katalog Google API sama.

## 11. Testing

**Lokasi:** `src/test/suppliers/fragrance/sheet/` — mirror 6 file non-fragrance:

| File | Delta cakupan |
|---|---|
| `sheet.service.handle.test.ts` | polarity: upsert supplier **non-fragrance** → throw; sisanya mirror (append/slug/code/phone/trashed/not-found/header) |
| `sheet.service.resync.test.ts` | resyncOne 404 untuk slug **non-fragrance**; resyncFailed hanya proses `is_fragrance: true` |
| `sheet.worker.test.ts` | recordFailure set `is_fragrance: true` |
| `sheet.route.test.ts` | 202/400/404/503/401/403 dengan perm `supplier:fragrance:update` |
| `fragrance.service.sheet-hook.test.ts` | 4 mutasi emit ke queue **fragrance**; cleanTrash no emit |
| **Cross-contamination (kritis)** | resyncFailed non-frag tidak menyentuh failure `is_fragrance: true` dan sebaliknya; resyncOne polarity dua arah; hook fragrance tidak memanggil enqueue non-fragrance |

Regression wajib: suite `src/test/suppliers/sheet/` (non-fragrance) tetap hijau — khusus `resyncFailed` yang berubah 1 baris, tambah test: failure fragrance ada di tabel → non-frag resyncFailed tidak enqueue & TIDAK resolve row itu.

Tanpa `sheet.utils.test.ts` fragrance — utils reuse, sudah tertest.

## 12. Out of scope

- Reverse Sheet → DB · resync-all · failures dashboard · FE (kontrak dicatat di frontend-integration) · generic cross-entity service.

## 13. SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema 4-pair + Iron Law (R005) | Partial | Re-export rename dari sheet non-fragrance (pola `fragrance.schema.ts`) — setiap schema ber-DTO; tanpa derived variant; Request/Query/Response schema N/A (tidak ada body/query inbound) |
| Mutation handler logActivity (R002) | Yes | 2 handler POST → `logActivity(c, "CREATE", ...)` sebelum `sendSuccess` |
| ≥2 mutations → $transaction (R003) | N/A | Semua fungsi single-mutation; enqueue bukan mutasi DB |
| Single mutation try/catch (R007) | Yes | `recordFailure`/`resolveFailures` fragrance try/catch log-only (mirror non-fragrance) |
| ApiResponse not c.json (R004) | Yes | `sendSuccess(c, data, 202)` |
| Route default export (R006) | Yes | `export default sheetRoute` |
| DB-isolation (D1) | Yes | prisma hanya di `fragrance/sheet/sheet.service.ts`; worker/queue lewat fungsi service |
| Layer direction / naming / cycles | Yes | Suffix set sama; re-export schema dari sibling dalam module suppliers yang sama (precedent `fragrance.schema.ts`); reuse utils `../../sheet/sheet.utils.js` — bukan cross-feature (S1 aman, satu module) |
| Index design (backend-database) | Yes | Kolom `is_fragrance` + index `[is_fragrance, resolved_at]` + migration; dipakai kedua `resyncFailed` |
| Raw SQL safety | N/A | Tanpa raw SQL |
| HTTP status codes | Yes | 202 async; 400/404/503 matrix (§10) |
| Type safety — no any | Yes | DTO re-export; `Supplier` generated; zero `any` |
| Testing — unit + integration | Yes | 6 file + cross-contamination + regression non-fragrance (§11) |
| Import pipeline | N/A | Bukan import; no-emit policy di-test |
| Export CSV | N/A | Tanpa endpoint export; header = SSOT import (terjaga via reuse utils) |

## 14. Referensi silang

- Base spec fase 1: `docs/superpowers/specs/2026-07-02-suppliers-sheet-sync-design.md`
- Kode non-fragrance: `src/modules/application/suppliers/sheet/` · fragrance CRUD: `src/modules/application/suppliers/fragrance/`
- Docs: `docs/application/suppliers/sheet/README.md` · `docs/application/suppliers/fragrance/README.md`
- SOP: `docs/conventions/sop-design-rules.md`
