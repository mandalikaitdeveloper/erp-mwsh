# Design Spec: Suppliers Sheet Sync

**Tanggal:** 2026-07-02
**Branch:** `feature/suppliers-sheets-sync`
**Module:** `src/modules/application/suppliers/sheet/`
**Referensi pola:** `src/modules/application/inventory/fg/sheet/` (in-repo) + `_temp/inventory/{fg,rm}/sheet/README.md`
**Parent module:** `docs/application/suppliers/README.md`

Sync **DB → Google Sheet** (outbound only) untuk master supplier **non-fragrance**. Setiap mutasi inti supplier memicu job BullMQ yang menulis ke sheet (append/update/delete row) di luar request HTTP — request tetap cepat, sheet eventual consistent.

---

## 1. Keputusan desain (terkunci)

| Keputusan | Nilai |
|---|---|
| Scope | Non-fragrance only (`is_fragrance = false`). Fragrance = fase 2, `fragrance.service.ts` tidak disentuh |
| Arah | Outbound only DB → Sheet. Reverse (Sheet → DB) tetap via module import existing |
| Layout sheet | A–H = `SLUG, CODE, NAME, COUNTRY, PHONE, CURRENCY, SOURCE, ADDRESS` — identik `SUPPLIER_IMPORT_HEADERS` (SSOT). Tanpa kolom UID (beda dari FG/RM) |
| Row lookup | Chain **SLUG → CODE → PHONE**; tidak ketemu → **append** row baru |
| Triggers | `create`/`update`/`restore` → upsert; `softDelete` → delete row. `cleanTrash` **no emit** (row sudah dihapus saat softDelete). Import worker **no emit** per-row |
| Resync | `POST /sheet/resync/:slug` + `POST /sheet/resync-failed`. **Tanpa** resync-all (gradual backfill) |
| Permission | `requirePerm("supplier:update")` di kedua endpoint (beda dari FG/RM yang hanya inherit gate — comply SOP security review) |
| Identifier API | `:slug` di route + response; int `id` internal only (payload job + failure table) |
| Off-by-default | `SUPPLIER_SHEET_SYNC_ENABLED=false` → enqueue no-op, endpoint resync 503 |

## 2. Arsitektur

```
src/modules/application/suppliers/sheet/
├── sheet.schema.ts       # job payload + resync param + response DTO
├── sheet.utils.ts        # mapper supplierToRow + range constants + EXPECTED_HEADERS (pure)
├── sheet.queue.ts        # getQueue() + enqueueSupplierSheetSync() (env gate, jobId dedupe)
├── sheet.service.ts      # handle(job), resyncOne(slug), resyncFailed(), recordFailure(), resolveFailures()
├── sheet.controller.ts   # 2 handler thin, logActivity, sendSuccess 202
├── sheet.route.ts        # POST /resync/:slug, POST /resync-failed (default export)
└── sheet.worker.ts       # createSupplierSheetSyncWorker() + failure/completion hooks
```

Flow: `supplier.service.{create,update,softDelete,restore}` → post-commit `void enqueueSupplierSheetSync()` → BullMQ `QUEUES.SUPPLIER_SHEET_SYNC` (`${prefix}supplier-sheet-sync`, attempts 3, backoff exponential 5s, `jobId = "${action}-${slug}"` dedupe, removeOnComplete/Fail) → worker proses terpisah (`src/worker.ts` + `createSupplierSheetSyncWorker()`) → `GoogleSheetsClient` (lib reuse, JWT Service Account).

- Mount: `supplierRoute.route("/sheet", sheetRoute)` sejajar `/fragrance` + `/import`, **sebelum** handler `/:slug`.
- **Improvement vs FG:** `enqueueSupplierSheetSync` punya internal try/catch + `logger.error` — hook `void enqueue(...)` tidak pernah menghasilkan unhandled rejection saat Redis down; CRUD supplier tidak pernah gagal karena infra sheet.

## 3. Sheet layout & row lookup

### Layout (SSOT = `SUPPLIER_IMPORT_HEADERS`)

| Col | Header | Sumber | Format |
|---|---|---|---|
| A | `SLUG` | `suppliers.slug` | string; immutable; **row key primary** |
| B | `CODE` | `suppliers.code` | string; fallback key #1 |
| C | `NAME` | `suppliers.name` | string |
| D | `COUNTRY` | `suppliers.country` | `""` bila null |
| E | `PHONE` | `suppliers.phone` | `""` bila null; fallback key #2 |
| F | `CURRENCY` | `suppliers.currency` | enum verbatim (`IDR`/`USD`/`CNY`/`EUR`) |
| G | `SOURCE` | `suppliers.source` | enum verbatim (`LOCAL`/`IMPORT`) |
| H | `ADDRESS` | `suppliers.addresses` | `""` bila null |

Anchor ranges: `HEADER_RANGE = A1:H1` · `DATA_RANGE = A2:H` · `APPEND_ANCHOR_RANGE = A:H` · `rowDataRange(n) = A<n>:H<n>`.

Header drift (A1:H1 ≠ expected, case+space exact) → worker hard-error → failure record. Round-trip export→import tetap terjaga karena header = import schema.

### Row lookup chain (upsert & delete)

Konteks: bootstrap awal = user import full CSV dari sheet → BE generate slug saat simpan; kolom SLUG di sheet masih kosong. Worker harus tetap menemukan row lama, bukan bikin duplikat.

1. Worker baca `A2:H` **sekali** (1 API call), match in-memory.
2. Kolom A == `supplier.slug` → ketemu.
3. Else kolom B == `supplier.code` (skip cell kosong) → ketemu.
4. Else kolom E == `supplier.phone` (hanya bila phone DB non-null; skip cell kosong) → ketemu.
5. Tidak ketemu → **append** row baru (berarti memang data baru).
6. Match ganda → row pertama menang (paritas FG `findRowByCode`).

**Self-healing:** match via fallback (CODE/PHONE) → `writeRange(A<n>:H<n>)` menulis full row **termasuk SLUG** → lookup berikutnya langsung kena primary key. Kolom SLUG sheet terisi bertahap seiring supplier di-update/resync (tanpa endpoint resync-all — keputusan user).

**Delete pakai chain sama:** worker load supplier by id dari DB (masih ada — softDelete hanya set `deleted_at`) → dapat slug+code+phone. Bila supplier sudah hilang dari DB (race `cleanTrash`) → lookup slug dari payload saja → tidak ketemu → no-op.

## 4. Database

Model baru — satu-satunya perubahan `schema.prisma`:

```prisma
model SupplierSheetSyncFailure {
  id                Int       @id @default(autoincrement())
  supplier_id       Int
  action            String    @db.VarChar(16)
  error_message     String    @db.VarChar(4000)
  attempt_count     Int
  last_attempted_at DateTime
  resolved_at       DateTime?
  created_at        DateTime  @default(now())

  @@index([supplier_id])
  @@index([resolved_at])
  @@index([supplier_id, resolved_at])
  @@map("supplier_sheet_sync_failures")
}
```

- **Tanpa FK ke `Supplier`** — audit harus survive `cleanTrash` (deleteMany permanen).
- Index: `(resolved_at)` → `resyncFailed()` scan unresolved; `(supplier_id, resolved_at)` → auto-resolve di worker `on(completed)`; `(supplier_id)` → lookup per supplier.
- Model `Supplier` **tidak berubah**. Query service pakai `@unique slug` + index `is_fragrance` existing.
- Migration: `bunx prisma migrate dev --name supplier_sheet_sync_failure` + `bunx prisma generate`; deploy juga ke DB test.

## 5. Env vars (`src/config/env.ts`)

```ts
SUPPLIER_SHEET_SYNC_ENABLED: bool({ default: false }),
GOOGLE_SUPPLIER_SHEET_ID:    str({ default: "" }),
GOOGLE_SUPPLIER_TAB_NAME:    str({ default: "SUPPLIERS" }),
```

Reuse `GOOGLE_SERVICE_ACCOUNT_EMAIL` + `GOOGLE_PRIVATE_KEY` existing. `.env.example` +3 entry. Setup: share spreadsheet ke SA email (role Editor) sebelum aktivasi.

## 6. Schema / DTO (`sheet.schema.ts`)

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

// Param endpoint resync
export const ParamSupplierSheetSchema = z.object({
    slug: z.string().trim().min(1, "Slug supplier tidak valid"),
});
export type ParamSupplierSheetDTO = z.input<typeof ParamSupplierSheetSchema>;

// Response — plain types (tidak ada inbound validation)
export type ResponseEnqueueSupplierSheetSyncDTO = {
    slug:  string;
    jobId: string;      // `${action}-${slug}` — dedupe BullMQ
    state: "queued";
};
export type ResponseResyncFailedSupplierSheetDTO = {
    enqueued: number;
    total:    number;
};
```

- R005: setiap exported schema ber-DTO; tanpa derived variant. Full 4-pair (Request/Response/Query/Param) tidak berlaku — bukan CRUD feature, tidak ada body/query inbound (lihat SOP Compliance).
- Payload bawa `supplierId` (int internal — failure record + DB load) **dan** `slug` (row key + jobId). Response hanya expose `slug` — int `id` tidak pernah keluar API (aturan module suppliers).

## 7. Service / Queue / Worker

### `sheet.utils.ts` (pure — tanpa prisma)

- `EXPECTED_HEADERS = Object.values(SUPPLIER_IMPORT_HEADERS)` — 8 header, urutan object as-const.
- `supplierToRow(row: Supplier): string[]` — 8 sel; nullable → `""`; enum verbatim.
- Range constants (§3) + `rowDataRange(n)`.
- `findSupplierRow(rows: string[][], supplier): number | null` — chain SLUG → CODE → PHONE (§3), return index sheet 1-based.

### `sheet.queue.ts`

- Lazy `getQueue(): Queue<SupplierSheetSyncJobDTO>`.
- `enqueueSupplierSheetSync(payload)`: disabled → return; `jobId = "${action}-${slug}"`; attempts 3, backoff exp 5000, removeOnComplete/Fail true; **internal try/catch + `logger.error`** (tidak pernah reject).

### Hooks `supplier.service.ts` (post-commit, `void enqueue(...)`)

| Fungsi | Emit |
|---|---|
| `create` | `{upsert, supplierId, slug}` |
| `update` | `{upsert, supplierId, slug}` |
| `softDelete` | `{delete, supplierId, slug}` |
| `restore` | `{upsert, supplierId, slug}` |
| `cleanTrash` | — (no emit; row sudah dihapus saat softDelete) |
| import worker (bulk upsert) | — (no emit per-row; drift → resync) |

`fragrance.service.ts` tidak disentuh.

### `sheet.service.ts` (satu-satunya layer prisma — D1)

- `handle(job)`: `SupplierSheetSyncJobSchema.parse()` dulu (re-validate di worker — SOP security §6).
  - **upsert**: `prisma.supplier.findUnique({ where: { id: job.supplierId } })` → `!row` → throw `"Supplier <id> not found in DB"` · `row.is_fragrance` → throw `"Supplier <id> is fragrance — out of sheet scope"` (guard polarity) · `deleted_at !== null` → jalankan branch delete (race softDelete-setelah-update). Else: verify header → baca `A2:H` → `findSupplierRow` chain → ketemu: `writeRange(rowDataRange(n))`; tidak: `appendRange(A:H)`.
  - **delete**: verify header → load supplier by id (bisa sudah hilang → pakai slug payload saja) → `findSupplierRow` → ketemu: `deleteRow(n)`; tidak: no-op.
- `resyncOne(slug)`: disabled → `ApiError 503 "Sheet sync nonaktif"`; `findUnique({ where: { slug } })`; `!row || row.is_fragrance` → `NotFoundError "Supplier tidak ditemukan"`. Trash → enqueue delete; aktif → enqueue upsert. Return `{slug, jobId, state: "queued"}`.
- `resyncFailed()`: disabled → 503; failures `resolved_at IS NULL` cap 1000; per failure: supplier hilang/fragrance → auto-resolve (orphan); trash → enqueue delete; aktif → enqueue upsert. Return `{enqueued, total}`.
- `recordFailure()` / `resolveFailures()` — try/catch log-only (R007); dipanggil worker hooks (worker tidak sentuh prisma langsung).

### `sheet.worker.ts`

- `createSupplierSheetSyncWorker()` — register di `src/worker.ts`; `QUEUES.SUPPLIER_SHEET_SYNC` baru di `config/queue.ts`.
- `on(failed)`: hanya saat `attemptsMade >= 3` → `recordFailure` (error message truncate 4000).
- `on(completed)`: `resolveFailures(supplier_id)` — updateMany `resolved_at = now` untuk unresolved supplier itu.

## 8. Controller / Routes

```ts
// sheet.route.ts
const sheetRoute = new Hono<{ Variables: { user: RequestUser } }>();
sheetRoute.post("/resync-failed", requirePerm("supplier:update"), resyncFailedHandler);
sheetRoute.post("/resync/:slug",  requirePerm("supplier:update"),
    validate("param", ParamSupplierSheetSchema), resyncOneHandler);
export default sheetRoute;   // R006
```

Controller thin: `getValidated<ParamSupplierSheetDTO>(c, "param")` → service → `logActivity` → `sendSuccess(c, data, 202)` (R004). `actorEmail` tidak diteruskan ke service (tidak ada mutasi data bisnis; audit via logActivity).

| Method | Path | Status | logActivity (R002) |
|---|---|---|---|
| POST | `/api/app/suppliers/sheet/resync/:slug` | **202** | `CREATE` — `` `Resync supplier sheet ${slug}` `` |
| POST | `/api/app/suppliers/sheet/resync-failed` | **202** | `CREATE` — `` `Resync supplier sheet failures (${enqueued}/${total})` `` |

## 9. Error catalog

| HTTP | Class | Message | Trigger |
|---|---|---|---|
| 400 | `ValidationError` | `"Validation failed"` + issues | `:slug` kosong |
| 401/403 | — | auth gate | tanpa Bearer / non-ACTIVE / tanpa `supplier:update` |
| 404 | `NotFoundError` | `"Supplier tidak ditemukan"` | slug tidak ada ATAU fragrance (guard polarity) |
| 503 | `ApiError(503)` | `"Sheet sync nonaktif"` | `SUPPLIER_SHEET_SYNC_ENABLED=false` |

Worker-only (masuk `SupplierSheetSyncFailure.error_message`):

| Message | Trigger | Resolution |
|---|---|---|
| `Sheet header mismatch. Expected: ... Got: ...` | drift manual baris 1 | ops betulkan header → `POST /sheet/resync-failed` |
| `Supplier <id> not found in DB` | race: cleanTrash sebelum worker proses | self-resolve via `resyncFailed()` (orphan branch) |
| `Supplier <id> is fragrance — out of sheet scope` | anomali data (is_fragrance tidak pernah toggle via API) | orphan branch auto-resolve |
| Google API 429/5xx/network | rate limit / outage | retry 3× exp 5s → failure → resync setelah pulih |
| Google API 401/403 | SA kehilangan akses | re-share sheet ke SA email → resync |

Konsekuensi diterima: row sheet dengan SLUG+CODE+PHONE tiga-tiganya kosong tidak akan pernah ter-match → sync berikutnya append row baru (duplikat) → ops hapus row lama manual.

## 10. Testing (`src/test/suppliers/sheet/`)

| File | Cakupan |
|---|---|
| `sheet.utils.test.ts` | mapper null → `""`, enum verbatim, urutan header = `SUPPLIER_IMPORT_HEADERS`; `findSupplierRow`: match slug, fallback code, fallback phone (skip cell kosong), no-match null, match ganda → pertama |
| `sheet.service.handle.test.ts` | upsert: append (no-match), update via slug, update via code (self-heal), update via phone, trashed → delete branch, not-found throw, fragrance throw, header mismatch throw; delete: found → deleteRow, missing → no-op, supplier hilang dari DB → slug-only lookup |
| `sheet.service.resync.test.ts` | resyncOne: 503, 404 missing, 404 fragrance, upsert aktif, delete trash; resyncFailed: 503, empty, orphan auto-resolve, cap 1000 |
| `sheet.worker.test.ts` | `on(failed)` exhausted-only (attempt < 3 → no record) + truncate 4000; `on(completed)` resolve target supplier saja |
| `sheet.route.test.ts` | 202 happy ×2, 400 slug kosong, 404, 503, 401 tanpa token, 403 tanpa perm |
| `supplier.service.sheet-hook.test.ts` | create/update/softDelete/restore emit payload benar; cleanTrash **no emit**; import bulk upsert no emit |

- Mocks: stub `lib/google-sheets.ts` di `src/test/setup.ts` (pola FG), `SUPPLIER_SHEET_SYNC_ENABLED=true` di test env, `supplierSheetSyncFailure.deleteMany()` di reset.
- Auth: `TEST_SUPERADMIN_ID` / `TEST_STAFF_ID`.
- Race-condition test klasik N/A (tidak ada unique-create endpoint) → diganti assert jobId dedupe format.
- Regression: suite suppliers existing tetap hijau.

## 11. Out of scope

- Sheet → DB (reverse) — module import existing.
- Fragrance supplier sync — fase 2: tab + env flag sendiri + hooks di `fragrance.service.ts`, pola identik.
- `POST /sheet/resync-all` (bulk backfill) — keputusan user: gradual via update/resync per-supplier.
- `GET /sheet/failures` dashboard — defer sampai FE butuh.
- Frontend — BE only; FE menyusul (paritas RM sheet FE bila dibutuhkan).
- Generic SheetSyncService lintas-entitas — YAGNI.

## 12. SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema 4-pair + Iron Law (R005) | Partial | Bukan CRUD — hanya Job + Param schema, keduanya ber-DTO (`z.infer` job, `z.input` param); tanpa derived variant. Request/Response/Query schema N/A: tidak ada body/query inbound |
| Mutation handler logActivity (R002) | Yes | 2 handler POST → `logActivity(c, "CREATE", ...)` sebelum `sendSuccess`; worker tanpa request context → tidak log per-job (paritas FG) |
| ≥2 mutations → $transaction (R003) | N/A | Tidak ada fungsi dengan ≥2 mutasi DB; worker ops single-record; enqueue bukan mutasi DB |
| Single mutation try/catch (R007) | Yes | `recordFailure` (create) + `resolveFailures` (updateMany) dibungkus try/catch log-only di worker context |
| ApiResponse not c.json (R004) | Yes | Kedua handler `sendSuccess(c, data, 202)` |
| Route default export (R006) | Yes | `export default sheetRoute` |
| DB-isolation — only service touches prisma (D1) | Yes | prisma hanya di `sheet.service.ts`; worker hooks + queue lewat fungsi service; `sheet.utils.ts` pure |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | `sheet.{schema,service,controller,route}.ts` + `utils/queue/worker` (suffix set sama dengan FG sheet existing); route→controller→service→schema; hook di `supplier.service` import `sheet.queue` (sibling dalam feature yang sama, bukan cross-feature); lib google-sheets business-agnostic |
| Index design (backend-database) | Yes | 3 index di `SupplierSheetSyncFailure` (§4) + migration; model `Supplier` tidak berubah — query pakai `@unique slug`/`id` + index `is_fragrance` existing |
| Raw SQL safety (backend-service §B) | N/A | Tanpa raw SQL |
| HTTP status codes (backend-controller-routes) | Yes | 202 async enqueue; 400/404/503 matrix (§9); tidak pernah throw 500 manual |
| Type safety — no any (backend-type-safety) | Yes | Payload `SupplierSheetSyncJobDTO`; row `Supplier` dari `@prisma/client`; `readRange → string[][]`; error narrow `instanceof`; zero `any`/lazy `unknown` |
| Testing — unit + integration (backend-testing) | Yes | 6 file test (§10); integration via `app.request()` assert `res.status`; mocks global setup |
| Import pipeline (backend-import-pipeline) | N/A | Bukan file import; policy no-emit dari import worker di-test di hook regression |
| Export CSV (backend-export-csv) | N/A | Tidak ada endpoint export baru; header sheet = `SUPPLIER_IMPORT_HEADERS` (SSOT) — round-trip export↔import existing tetap terjaga |

## 13. Referensi silang

- Parent module: `docs/application/suppliers/README.md` · import: `docs/application/suppliers/import/README.md`
- Pola in-repo: `src/modules/application/inventory/fg/sheet/` · lib: `src/lib/google-sheets.ts`
- Referensi eksternal: `_temp/inventory/fg/sheet/README.md` · `_temp/inventory/rm/sheet/README.md`
- SOP: `docs/conventions/sop-design-rules.md`
- Skills: `backend-dev-flow`, `backend-database`, `backend-schema-dto`, `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-security-review`, `backend-testing`, `backend-export-csv` (header SSOT), `module-documentation`
