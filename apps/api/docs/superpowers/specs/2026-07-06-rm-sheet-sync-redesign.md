# Spec: RM Sheet Sync Redesign

**Date:** 2026-07-06
**Branch:** `feature/inventory-rm-sheet-sync`
**Status:** Approved — ready for implementation plan
**Supersedes:** `_temp/inventory/rm/sheet/README.md` (Juni 2026 — outdated)

---

## 1. Background & Motivation

Module RM Sheet Sync pernah dirancang di Juni 2026 (`_temp/inventory/rm/sheet/README.md`) tapi tidak pernah diimplementasi. Sejak itu terjadi dua redesign besar:

1. **RM Import SOP Redesign (2026-07-04)** — identity berubah dari BARCODE ke **SLUG** (write-once, backend-generated). Import sekarang pakai SLUG+BARCODE 6-case matrix. Column SUPPLIER di import = `supplier.code` (bukan name).
2. **RM Export Redesign (2026-07-06)** — tambah CURRENCY + PRICE IDR display columns, BOM, visibleColumns filter, exchange rate injection.

Akibatnya design sheet sync Juni sudah tidak valid:

- Col A = UID managed → harus SLUG (SOP backend-sheet-sync + konsisten import)
- BARCODE-required error → tidak relevan (SLUG identity, barcode opsional)
- `oldBarcode` handling → tidak perlu (worker cari row by SLUG, bukan barcode)
- SUPPLIER = `supplier.name` → harus `supplier.code` (konsisten import)
- `needs_currency_review` → field tidak ada di model
- 2 endpoints → 4 endpoints (sama pola FG)
- `:id` param → `:slug` (konsisten RM API)

---

## 2. Scope

| Item                                                                    | In Scope | Out of Scope                          |
| ----------------------------------------------------------------------- | -------- | ------------------------------------- |
| DB model `RawMaterialSheetSyncFailure`                                  | ✅       |                                       |
| `sheet.schema.ts`                                                       | ✅       |                                       |
| `sheet.utils.ts` — mapper                                               | ✅       |                                       |
| `sheet.queue.ts` + `sheet.worker.ts`                                    | ✅       |                                       |
| `sheet.service.ts` — handle, resync\*, processResyncAll                 | ✅       |                                       |
| `sheet.controller.ts` + `sheet.route.ts`                                | ✅       |                                       |
| Hooks di `rm.service.ts` (create/update/softDelete/restore/forceDelete) | ✅       |                                       |
| Worker registered di `src/worker.ts`                                    | ✅       |                                       |
| Env vars di `config/env.ts`                                             | ✅       |                                       |
| Tests (utils + service + route + hooks)                                 | ✅       |                                       |
| PRICE IDR column di sheet                                               | ❌       | No exchange rate dependency in worker |
| Sheet → DB (reverse import)                                             | ❌       | One-way mirror only                   |
| Emit dari bulk/clean/import worker                                      | ❌       | Pakai resync-all setelah bulk ops     |
| Frontend                                                                | ❌       | Fase FE terpisah                      |

---

## 3. Architecture

```
CRUD service ── void enqueueRMSheetSync({action, ...}) ──► BullMQ (rm-sheet-sync)
Import worker done ────── enqueueRMSheetResyncAll() ────►         │
                                                                  ▼
                              worker: handle() | processResyncAll()
                              fail 3× → RawMaterialSheetSyncFailure row

POST /sheet/resync/:slug         → 202 / 404 / 503
POST /sheet/resync-failed        → 202 / 503
POST /sheet/resync-all           → 202 / 409 running / 503 off
GET  /sheet/resync-all/status    → 200 / 404
```

**Layer map:**

```
rm.route.ts → rmRoute.route("/sheet", sheetRoute)  [sebelum /:slug]
  sheet.route.ts
    sheet.controller.ts
      sheet.service.ts
        GoogleSheetsClient (lib/google-sheets.ts)
        prisma (config/prisma.ts)
        sheet.queue.ts → BullMQ (rm-sheet-sync)
          sheet.worker.ts [src/worker.ts]
```

---

## 4. Sheet Column Layout (A..L, 12 kolom)

| Col | Header (row 1)      | Source                        | Notes                                               |
| --- | ------------------- | ----------------------------- | --------------------------------------------------- |
| A   | _(SLUG — identity)_ | `raw_materials.slug`          | Write-once, append-only; tidak disentuh saat update |
| B   | `BARCODE`           | `raw_materials.barcode`       | `""` bila null                                      |
| C   | `CATEGORY`          | `raw_mat_categories.name`     | `""` bila null                                      |
| D   | `MATERIAL NAME`     | `raw_materials.name`          |                                                     |
| E   | `UOM`               | `units.name`                  | `""` bila null                                      |
| F   | `SUPPLIER`          | preferred `supplier.code`     | `""` bila no supplier                               |
| G   | `CURRENCY`          | preferred `supplier.currency` | `""` bila no supplier                               |
| H   | `PRICE`             | preferred `unit_price`        | Decimal stringified; `""` bila no supplier          |
| I   | `MOQ`               | preferred `min_buy`           | Decimal stringified; `""` bila null                 |
| J   | `LEAD TIME`         | preferred `lead_time`         | integer stringified; `""` bila null                 |
| K   | `MIN STOCK`         | `raw_materials.min_stock`     | Decimal stringified; `"0"` bila null                |
| L   | `LOCAL/IMPORT`      | preferred `supplier.source`   | `LOCAL`/`IMPORT` verbatim; `""` bila no supplier    |

**Anchor ranges:**

| Konstanta             | Range         |
| --------------------- | ------------- |
| `HEADER_RANGE`        | `B1:L1`       |
| `SLUG_COLUMN_RANGE`   | `A2:A`        |
| `APPEND_ANCHOR_RANGE` | `A:L`         |
| `rowDataRange(n)`     | `B${n}:L${n}` |

**Preferred supplier picker** (`sheet.utils.ts`):

1. `supplier_materials.find(s => s.is_preferred === true)` → kalau ada, return
2. Fallback: entry dengan `id` terkecil (autoincrement)
3. Empty list → semua kolom F..L = `""`

---

## 5. Database

### Model baru: `RawMaterialSheetSyncFailure`

```prisma
model RawMaterialSheetSyncFailure {
  id                Int       @id @default(autoincrement())
  raw_material_id   String    @db.VarChar(36)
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

- No FK ke `RawMaterial` — failure log survive hardDelete
- `raw_material_id` = UUID string, VarChar(36) konsisten dengan `FGSheetSyncFailure.fg_id`
- `id Int autoincrement` — audit table, bukan business entity

### Env vars baru (`config/env.ts`)

```ts
RM_SHEET_SYNC_ENABLED: bool({ default: false, desc: "Aktifkan sync RM ke Google Sheet" }),
GOOGLE_RM_SHEET_ID:    str({ default: "", desc: "spreadsheetId Google Sheet RM Master" }),
GOOGLE_RM_TAB_NAME:    str({ default: "RM", desc: "Tab/worksheet name di Google Sheet RM" }),
```

Reuse: `GOOGLE_SERVICE_ACCOUNT_EMAIL` + `GOOGLE_PRIVATE_KEY` (sudah ada untuk FG/Supplier).

---

## 6. Schema (`sheet/sheet.schema.ts`)

```ts
import { z } from "zod";

// ── Job payload ───────────────────────────────────────────────────────────────
export const RMSheetSyncJobSchema = z.discriminatedUnion("action", [
    z.object({
        action: z.literal("upsert"),
        rawMaterialId: z.string().guid(),
    }),
    z.object({
        action: z.literal("delete"),
        rawMaterialId: z.string().guid(),
        slug: z.string().min(1), // pass pre-deletion (hardDelete hapus record)
    }),
    z.object({ action: z.literal("resync_all") }),
]);
export type RMSheetSyncJobDTO = z.infer<typeof RMSheetSyncJobSchema>;
export type RMSheetRecordSyncJobDTO = Exclude<
    RMSheetSyncJobDTO,
    { action: "resync_all" }
>;

// ── Param ─────────────────────────────────────────────────────────────────────
export const ParamResyncRMSheetSchema = z.object({
    slug: z.string().min(1),
});
export type ParamResyncRMSheetDTO = z.input<typeof ParamResyncRMSheetSchema>;

// ── Response types (TS-only — consistent dengan FG reference pattern) ─────────
export type ResponseEnqueueRMSheetSyncDTO = {
    rawMaterialId: string;
    jobId: string;
    state: "queued";
};
export type ResponseResyncFailedRMSheetDTO = {
    enqueued: number;
    total: number;
};
export type ResponseResyncAllRMSheetDTO = {
    jobId: string;
    state: "queued";
};
export type RMSheetResyncState =
    | "queued"
    | "active"
    | "completed"
    | "failed"
    | "delayed"
    | "waiting-children"
    | "prioritized"
    | "unknown";
export type ResyncAllProgress = {
    synced: number;
    total: number;
    percent: number;
};
export type ResponseRMSheetResyncAllStatusDTO = {
    jobId: string;
    state: RMSheetResyncState;
    synced: number;
    total: number;
    percent: number;
};
```

---

## 7. Service (`sheet/sheet.service.ts`)

### `handle(payload: RMSheetRecordSyncJobDTO)` — per-record

```
1. Header contract: readRange("B1:L1") → compare EXPECTED_HEADERS
   Mismatch → throw ServiceUnavailableError (job fails → failure table)

2. action === "upsert":
   - findFirst({ where: { id: rawMaterialId }, include: RM_INCLUDE })
   - not found → throw NotFoundError (hard-deleted sebelum worker ran)
   - slugs = readRange("A2:A")
   - rowIndex = findIndex(row[0] === rm.slug)
   - not found: appendRange("A:L", [[rm.slug, ...rmToDataRow(rm)]])
   - found:     writeRange(`B${rowIndex+2}:L${rowIndex+2}`, [rmToDataRow(rm)])

3. action === "delete":
   - slug dari payload (pre-deletion)
   - slugs = readRange("A2:A")
   - rowIndex = findIndex(row[0] === slug)
   - not found → return (stale/clean)
   - found: deleteRow(rowIndex + 2)

4. Auto-resolve: RawMaterialSheetSyncFailure.updateMany({
     where: { raw_material_id: rawMaterialId, resolved_at: null },
     data:  { resolved_at: new Date() }
   })
```

### `processResyncAll(job: Job)` — bulk rebuild

```
1. findMany({ where: { deleted_at: null }, include: RM_INCLUDE, orderBy: { slug: "asc" } })
2. writeRange("A1:L1", [["SLUG", ...EXPECTED_HEADERS]])  ← self-heal
3. matrix = rms.map(rm => [rm.slug, ...rmToDataRow(rm)])
4. chunks of 5000: writeRange("A{cursor}:L{end}", chunk) per chunk
   → job.updateProgress({ synced, total, percent })
5. clearRange("A{total+2}:L")  ← wipe stale rows
6. RawMaterialSheetSyncFailure.updateMany(resolved_at = NOW())
```

### `resyncOne(slug)` → `ResponseEnqueueRMSheetSyncDTO`

```ts
if (!env.RM_SHEET_SYNC_ENABLED) throw ServiceUnavailableError;
const rm = await prisma.rawMaterial.findFirst({ where: { slug } });
if (!rm) throw NotFoundError("Raw material tidak ditemukan");
const action = rm.deleted_at !== null ? "delete" : "upsert";
const payload =
    action === "delete"
        ? { action, rawMaterialId: rm.id, slug: rm.slug }
        : { action, rawMaterialId: rm.id };
await enqueueRMSheetSync(payload);
return { rawMaterialId: rm.id, jobId: `${action}-${rm.id}`, state: "queued" };
```

### `resyncFailed()` → `ResponseResyncFailedRMSheetDTO`

```
if (!env.RM_SHEET_SYNC_ENABLED) throw ServiceUnavailableError
failures = findMany({ where: { resolved_at: null }, take: 1000 })
total = failures.length; if 0 → return { enqueued: 0, total: 0 }

ids = [...new Set(failures.map(f => f.raw_material_id))]
existing = prisma.rawMaterial.findMany({ where: { id: { in: ids } }, select: { id } })
existSet = new Set(...)

orphans → updateMany(resolved_at = NOW())
rest → re-enqueue (action dari failure.action)
return { enqueued, total }
```

### `resyncAll()` / `getResyncAllStatus()` — mirror FG exact

Fixed `jobId = "rm-sheet-resync-all"`. Dedupe: getJob → state check → remove if completed/failed → add. `removeOnComplete: { age: 3600 }`.

---

## 8. Hooks di `rm.service.ts`

Post-commit, fire-and-forget — sheet failure tidak fail business mutation.

| Function          | Hook                                                                                                        |
| ----------------- | ----------------------------------------------------------------------------------------------------------- |
| `create`          | `void enqueueRMSheetSync({ action: "upsert", rawMaterialId: rm.id })`                                       |
| `update`          | `void enqueueRMSheetSync({ action: "upsert", rawMaterialId: updated.id })`                                  |
| `softDelete`      | `void enqueueRMSheetSync({ action: "delete", rawMaterialId: rm.id, slug: rm.slug })`                        |
| `restore`         | `void enqueueRMSheetSync({ action: "upsert", rawMaterialId: rm.id })`                                       |
| `forceDelete`     | `void enqueueRMSheetSync({ action: "delete", rawMaterialId: rm.id, slug: rm.slug })` ← ambil SEBELUM delete |
| `clean`, bulk ops | **no hook** — pakai resync-all                                                                              |

---

## 9. Controller & Routes

### Controller (`sheet.controller.ts`)

```ts
// POST /resync/:slug → 202
resyncOneHandler: getValidated param → sheetService.resyncOne(slug) → logActivity("CREATE") → sendSuccess 202

// POST /resync-failed → 202
resyncFailedHandler: sheetService.resyncFailed() → logActivity("CREATE") → sendSuccess 202

// POST /resync-all → 202
resyncAllHandler: sheetService.resyncAll() → logActivity("CREATE") → sendSuccess 202

// GET /resync-all/status → 200
getResyncAllStatusHandler: sheetService.getResyncAllStatus() → sendSuccess 200  [no logActivity — GET]
```

### Routes (`sheet.route.ts`)

```ts
// Urutan: spesifik sebelum dinamis
sheetRoute.post(
    "/resync-all",
    requirePerm("inventory:rm:write"),
    resyncAllHandler,
);
sheetRoute.get(
    "/resync-all/status",
    requirePerm("inventory:rm:read"),
    getResyncAllStatusHandler,
);
sheetRoute.post(
    "/resync-failed",
    requirePerm("inventory:rm:write"),
    resyncFailedHandler,
);
sheetRoute.post(
    "/resync/:slug",
    requirePerm("inventory:rm:write"),
    validate("param", ParamResyncRMSheetSchema),
    resyncOneHandler,
);

export default sheetRoute;
```

Mount di `rm.route.ts` **sebelum** `/:slug`:

```ts
rmRoute.route("/sheet", sheetRoute);
```

**Endpoint summary:**

| #   | Method | Path                                    | Perm                 | Status          |
| --- | ------ | --------------------------------------- | -------------------- | --------------- |
| 1   | POST   | `/inventory/rm/sheet/resync/:slug`      | `inventory:rm:write` | 202 / 404 / 503 |
| 2   | POST   | `/inventory/rm/sheet/resync-failed`     | `inventory:rm:write` | 202 / 503       |
| 3   | POST   | `/inventory/rm/sheet/resync-all`        | `inventory:rm:write` | 202 / 409 / 503 |
| 4   | GET    | `/inventory/rm/sheet/resync-all/status` | `inventory:rm:read`  | 200 / 404       |

---

## 10. Error Catalog

| HTTP    | Class                     | Message                          | Trigger                        |
| ------- | ------------------------- | -------------------------------- | ------------------------------ |
| 404     | `NotFoundError`           | `"Raw material tidak ditemukan"` | resyncOne — slug tidak ada     |
| 409     | `ConflictError`           | `"Resync sedang berjalan"`       | resyncAll — job active/waiting |
| 503     | `ServiceUnavailableError` | `"Sheet sync nonaktif"`          | `RM_SHEET_SYNC_ENABLED=false`  |
| 401/403 | —                         | auth gate                        | tanpa Bearer / non-ACTIVE      |

**Worker-only errors** (masuk `RawMaterialSheetSyncFailure.error_message`):

| Message                                         | Trigger                                  | Resolution                                              |
| ----------------------------------------------- | ---------------------------------------- | ------------------------------------------------------- |
| `Sheet header mismatch. Expected: ... Got: ...` | Drift manual baris 1                     | Ops betulkan header → resync-failed                     |
| `Raw material {id} not found in DB`             | Race: hard-deleted sebelum worker upsert | Auto-resolve via resyncFailed orphan branch             |
| Google API 429/5xx                              | Rate limit / outage                      | Retry 3× exp 5s → failure table → resync setelah outage |
| Google API 401/403                              | SA hilang akses                          | Re-share sheet ke SA → resync                           |

---

## 11. Testing

**Lokasi:**

```
api/src/test/inventory/rm/sheet/
├── sheet.utils.test.ts
├── sheet.service.test.ts
└── sheet.route.test.ts
api/src/test/inventory/rm/
└── rm.service.sheet-hook.test.ts
```

**Coverage per file:**

| File                            | Cases                                                                                                                                                                                                                                                                                                                      |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sheet.utils.test.ts`           | `pickPreferredSupplier` (preferred wins, fallback min-id, empty list); `rmToDataRow` (null barcode→"", null unit→"", null category→"", no supplier→all"", source verbatim LOCAL/IMPORT)                                                                                                                                    |
| `sheet.service.test.ts`         | upsert append (new slug), upsert update (existing slug), delete found, delete not-found (no-op), header mismatch throws ServiceUnavailableError, rm not-found throws NotFoundError; resyncOne (404/upsert/delete/slug); resyncFailed (empty, orphan auto-resolve, re-enqueue); resyncAll (202/409/503); getResyncAllStatus |
| `sheet.route.test.ts`           | 202 resync/:slug happy, 404 rm not found, 503 disabled, 202 resync-failed, 202 resync-all, 409 already running, 200 resync-all/status, 401 unauth                                                                                                                                                                          |
| `rm.service.sheet-hook.test.ts` | create→upsert emitted; update→upsert emitted; softDelete→delete+slug emitted; restore→upsert emitted; forceDelete→delete+slug emitted (pre-deletion); clean→no emit; bulkDelete→no emit                                                                                                                                    |

**Mock strategy:** `spyOn(GoogleSheetsClient.prototype, ...)` — tidak hit real API. Auth: `encryptAccess` dengan `TEST_SUPERADMIN_ID`/`TEST_STAFF_ID`.

---

## 12. Activity Log

| Operasi                     | `activity` | `description`                                           |
| --------------------------- | ---------- | ------------------------------------------------------- |
| `POST /sheet/resync/:slug`  | `CREATE`   | `` `Resync RM sheet ${slug}` ``                         |
| `POST /sheet/resync-failed` | `CREATE`   | `` `Resync RM sheet failures (${enqueued}/${total})` `` |
| `POST /sheet/resync-all`    | `CREATE`   | `` `Resync all RM sheet` ``                             |

Worker mutations → tidak `logActivity` (tanpa request context).

---

## 13. SOP Compliance

| Rule (ID)                                                        | Applies? | How the design satisfies it                                                                                                                                                                                         |
| ---------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema 4-pair + Iron Law (R005)                                  | Yes      | `ParamResyncRMSheetSchema`+DTO (`z.input`); Response types TS-only (consistent dengan FG reference pattern, no request body); no derived variants                                                                   |
| Mutation handler logActivity (R002)                              | Yes      | Semua POST handler call `logActivity`; GET /status exempt                                                                                                                                                           |
| ≥2 mutations → $transaction (R003)                               | N/A      | Tidak ada ≥2 DB mutations dalam satu service call                                                                                                                                                                   |
| Single mutation try/catch (R007)                                 | Yes      | `resyncFailed` updateMany + `processResyncAll` updateMany → single mutations, try/catch via global error handler                                                                                                    |
| ApiResponse not c.json (R004)                                    | Yes      | Semua handler pakai `sendSuccess(c, data, status)`                                                                                                                                                                  |
| Route default export (R006)                                      | Yes      | `export default sheetRoute`                                                                                                                                                                                         |
| DB isolation — only service touches prisma (D1)                  | Yes      | Hanya `sheet.service.ts` import prisma; controller tidak                                                                                                                                                            |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes      | route→controller→service→schema; `sheet.utils.ts` pure (no prisma); tidak ada cross-feature import                                                                                                                  |
| Index design (backend-database)                                  | Yes      | `@@index([raw_material_id])`, `@@index([resolved_at])`, `@@index([raw_material_id, resolved_at])` — semua kolom used in `where`                                                                                     |
| Raw SQL safety (backend-service §B)                              | N/A      | Tidak ada raw SQL di sheet service                                                                                                                                                                                  |
| HTTP status codes                                                | Yes      | 202 async; 200 GET; 404 not found; 409 lock conflict; 503 disabled                                                                                                                                                  |
| Type safety — no any (backend-type-safety)                       | Yes      | Job payload typed via `RMSheetSyncJobSchema.parse()`; `BullMQ returnvalue` di-cast dengan `// reason:` comment                                                                                                      |
| Testing — unit + integration (backend-testing)                   | Yes      | Unit: utils + service (spyOn Google Sheets); integration: route via `app.request`; hook tests di `rm.service.sheet-hook.test.ts`                                                                                    |
| Import pipeline (backend-import-pipeline)                        | N/A      | Bukan import pipeline; BullMQ queue/worker pattern via `backend-sheet-sync` SOP                                                                                                                                     |
| Export CSV (backend-export-csv)                                  | N/A      | Tidak ada export CSV                                                                                                                                                                                                |
| Sheet sync (backend-sheet-sync)                                  | Yes      | Col A = business slug (write-once); header contract fail-fast; bulk = ONE job chunked writeRange 5000; kill-switch env; fire-and-forget from CRUD; fixed jobId dedupe resync-all; `removeOnComplete: { age: 3600 }` |

---

## 14. File Map

| File                                                             | Action                                                                  |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `prisma/schema.prisma`                                           | Add `RawMaterialSheetSyncFailure` model + migration                     |
| `src/config/env.ts`                                              | Add `RM_SHEET_SYNC_ENABLED`, `GOOGLE_RM_SHEET_ID`, `GOOGLE_RM_TAB_NAME` |
| `src/modules/application/inventory/rm/sheet/sheet.schema.ts`     | New                                                                     |
| `src/modules/application/inventory/rm/sheet/sheet.utils.ts`      | New                                                                     |
| `src/modules/application/inventory/rm/sheet/sheet.queue.ts`      | New                                                                     |
| `src/modules/application/inventory/rm/sheet/sheet.worker.ts`     | New                                                                     |
| `src/modules/application/inventory/rm/sheet/sheet.service.ts`    | New                                                                     |
| `src/modules/application/inventory/rm/sheet/sheet.controller.ts` | New                                                                     |
| `src/modules/application/inventory/rm/sheet/sheet.route.ts`      | New                                                                     |
| `src/modules/application/inventory/rm/rm.service.ts`             | Modify — add 5 hooks                                                    |
| `src/modules/application/inventory/rm/rm.route.ts`               | Modify — mount `/sheet` subroute                                        |
| `src/worker.ts`                                                  | Modify — register `createRMSheetSyncWorker`                             |
| `src/test/inventory/rm/sheet/sheet.utils.test.ts`                | New                                                                     |
| `src/test/inventory/rm/sheet/sheet.service.test.ts`              | New                                                                     |
| `src/test/inventory/rm/sheet/sheet.route.test.ts`                | New                                                                     |
| `src/test/inventory/rm/rm.service.sheet-hook.test.ts`            | New                                                                     |
| `src/test/setup.ts`                                              | Modify — add `rawMaterialSheetSyncFailure.deleteMany` to resetDatabase  |

---

## 15. Referensi

- **FG sheet reference:** `src/modules/application/inventory/fg/sheet/`
- **RM service (hooks target):** `src/modules/application/inventory/rm/rm.service.ts`
- **Import redesign spec:** `docs/superpowers/specs/2026-07-04-rm-import-sop-redesign-design.md`
- **Export redesign spec:** `docs/superpowers/specs/2026-07-06-rm-export-redesign.md`
- **SOP gate:** `docs/conventions/sop-design-rules.md`
- **Skills:** `backend-dev-flow`, `backend-database`, `backend-schema-dto`, `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `backend-sheet-sync`
