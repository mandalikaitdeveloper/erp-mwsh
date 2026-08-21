# Inventory: RM Sheet Sync

## 0. Meta

|                   |                                                                                        |
| ----------------- | -------------------------------------------------------------------------------------- |
| **Base path**     | `/api/app/inventory/rm/sheet`                                                          |
| **Source**        | `src/modules/application/inventory/rm/sheet/`                                          |
| **Tests**         | `src/test/inventory/rm/sheet/` + `src/test/inventory/rm/rm.service.sheet-hook.test.ts` |
| **Prisma models** | `RawMaterialSheetSyncFailure`                                                          |
| **Queue**         | `QUEUES.RM_SHEET_SYNC` (`(test-)rm-sheet-sync`)                                        |
| **Spec**          | `docs/superpowers/specs/2026-07-06-rm-sheet-sync-redesign.md`                          |
| **Plan**          | `docs/superpowers/plans/2026-07-06-rm-sheet-sync.md`                                   |
| **Parent module** | [`docs/application/inventory/rm/README.md`](../README.md)                              |

Async DB→Google Sheets sync untuk Raw Material. Setiap mutasi RM (create / update / softDelete / restore / forceDelete) mengantre BullMQ job yang menulis ke Google Sheet kolom A(`SLUG`)–L(`LOCAL/IMPORT`). Sync satu arah: DB→Sheet saja. `rm.slug` di kolom A adalah kunci lookup write-once — identik dengan kolom SLUG di CSV export/import. Resync-all batch untuk rekonsiliasi penuh.

---

## 1. Scope & Features

### Dalam scope

| Feature                                        | Endpoint                 |
| ---------------------------------------------- | ------------------------ |
| Manual resync satu RM                          | `POST /resync/:slug`     |
| Batch resync semua failure yang belum resolved | `POST /resync-failed`    |
| Resync-all (tulis ulang seluruh sheet)         | `POST /resync-all`       |
| Progress resync-all                            | `GET /resync-all/status` |

### Di luar scope

- Sheet→DB reverse sync
- Trigger sync untuk `clean` (bulk hard delete — pakai resync-all bila perlu rekonsiliasi)
- Bulk upsert / import dari sheet
- Laporan detail per-failure (hanya lewat DB langsung)
- PRICE IDR di sheet (menghindari dependency exchange rate di worker)

---

## 2. Architecture & Flow

```
Mutasi RM (create/update/softDelete/restore/forceDelete)
    └─ rm.service.ts — post-commit (void enqueueRMSheetSync)
           └─ sheet.queue.ts → BullMQ: queue "rm-sheet-sync"
                  └─ sheet.worker.ts
                         └─ handle(payload)
                                ├─ readRange("B1:L1") — header contract fail-fast
                                ├─ action=upsert → findFirst by rawMaterialId
                                │               → readRange("A2:A") [SLUG lookup]
                                │               → appendRange "A:L" [SLUG + 11 cols]
                                │               → writeRange "B{n}:L{n}" [11 cols saja, no slug overwrite]
                                └─ action=delete → readRange("A2:A")
                                                 → deleteRow(n) [no-op bila slug tidak ditemukan]

forceDelete (special case):
    slug di-capture SEBELUM prisma.rawMaterial.delete()
    payload delete dikirim SETELAH deletion berhasil
    worker pakai slug dari payload — tidak query DB

Resync-all (POST /resync-all):
    └─ sheet.service.ts → enqueueRMSheetResyncAll()
           └─ BullMQ: jobId tetap "rm-sheet-resync-all" (dedupe alami)
                  └─ processResyncAll(job)
                         ├─ writeRange("A1:L1", ["SLUG", ...EXPECTED_HEADERS])
                         ├─ findMany deleted_at:null orderBy slug:asc
                         ├─ chunk 5000: writeRange("A{r}:L{r+n}") + job.updateProgress
                         └─ clearRange("A{total+2}:L") + resolve semua open failures
```

```mermaid
flowchart TD
    MUT[Mutasi RM\ncreate/update/softDelete/restore/forceDelete] -->|void| ENQ[enqueueRMSheetSync]
    ENQ -->|jobId=action-uuid| Q[(BullMQ\nrm-sheet-sync)]
    Q --> W[sheet.worker.ts\nRMSheetSyncJobSchema.parse]
    W -->|action=upsert| HDR{Header B1:L1\nsesuai?}
    HDR -->|tidak| ERR[throw ServiceUnavailableError\njob failed → failure table]
    HDR -->|ya| LKP{SLUG di A2:A?}
    LKP -->|tidak| APP[appendRange A:L\nA=slug B-L=11 cols]
    LKP -->|ya row n| WRT[writeRange Bn:Ln\n11 data cols saja]
    W -->|action=delete| DEL{SLUG di A2:A?}
    DEL -->|tidak| NOP[no-op]
    DEL -->|ya row n| DLR[deleteRow n]
    W -->|on failed ≥ maxAttempts| FAIL[(RawMaterialSheetSyncFailure)]
    W -->|on completed| RES[resolve open failures\nraw_material_id = uuid]

    style Q fill:#f5a623,color:#000
```

### Kolom Sheet (A–L, 12 total)

| Col | Header        | Source                                          |
| --- | ------------- | ----------------------------------------------- |
| A   | SLUG          | `rm.slug` — identity, write-once on append      |
| B   | BARCODE       | `rm.barcode ?? ""`                              |
| C   | CATEGORY      | `rm.raw_mat_category?.name ?? ""`               |
| D   | MATERIAL NAME | `rm.name`                                       |
| E   | UOM           | `rm.unit?.name ?? ""`                           |
| F   | SUPPLIER      | `preferredSupplier.code ?? ""`                  |
| G   | CURRENCY      | `preferredSupplier.currency ?? ""`              |
| H   | PRICE         | `preferredSupplier.unit_price.toString()`       |
| I   | MOQ           | `preferredSupplier.min_buy?.toString() ?? ""`   |
| J   | LEAD TIME     | `preferredSupplier.lead_time?.toString() ?? ""` |
| K   | MIN STOCK     | `rm.min_stock?.toString() ?? "0"`               |
| L   | LOCAL/IMPORT  | `preferredSupplier.source ?? ""`                |

**Preferred supplier:** `is_preferred=true` → fallback ke `id` terkecil → undefined (semua kolom F–L kosong).

---

## 3. DTO / Schema (SSOT)

```ts
// src/modules/application/inventory/rm/sheet/sheet.schema.ts
import { z } from "zod";

export const RMSheetSyncJobSchema = z.discriminatedUnion("action", [
    z.object({
        action: z.literal("upsert"),
        rawMaterialId: z.string().guid(),
    }),
    z.object({
        action: z.literal("delete"),
        rawMaterialId: z.string().guid(),
        slug: z.string().min(1),
    }),
    z.object({ action: z.literal("resync_all") }),
]);
export type RMSheetSyncJobDTO = z.infer<typeof RMSheetSyncJobSchema>;
export type RMSheetRecordSyncJobDTO = Exclude<
    RMSheetSyncJobDTO,
    { action: "resync_all" }
>;

export const ParamResyncRMSheetSchema = z.object({
    slug: z.string().min(1),
});
export type ParamResyncRMSheetDTO = z.infer<typeof ParamResyncRMSheetSchema>;

// Response types (TS-only — no Zod runtime schema, consistent with FG reference)
export type ResponseEnqueueRMSheetSyncDTO = {
    rawMaterialId: string;
    jobId: string;
    state: "queued";
};
export type ResponseResyncFailedRMSheetDTO = {
    enqueued: number;
    total: number;
};
export type ResponseResyncAllRMSheetDTO = { jobId: string; state: "queued" };
export type RMSheetResyncState =
    | "queued"
    | "active"
    | "completed"
    | "failed"
    | "delayed"
    | "waiting-children"
    | "prioritized"
    | "unknown";
export type ResponseRMSheetResyncAllStatusDTO = {
    jobId: string;
    state: RMSheetResyncState;
    synced: number;
    total: number;
    percent: number;
};
```

---

## 4. Routing

| Method | Path                 | Permission           | Status          | Body / Param | Notes                                            |
| ------ | -------------------- | -------------------- | --------------- | ------------ | ------------------------------------------------ |
| `POST` | `/resync/:slug`      | `inventory:rm:write` | 202 / 404 / 503 | param `slug` | action = `deleted_at !== null ? delete : upsert` |
| `POST` | `/resync-failed`     | `inventory:rm:write` | 202 / 503       | —            | max 1000 failures; auto-resolve orphans          |
| `POST` | `/resync-all`        | `inventory:rm:write` | 202 / 409 / 503 | —            | 409 bila resync sedang aktif                     |
| `GET`  | `/resync-all/status` | `inventory:rm:read`  | 200 / 404       | —            | poll ~2s; stop saat state `completed`/`failed`   |

**Route ordering penting:** `/resync-all` dan `/resync-all/status` di-register sebelum `/resync/:slug` (Hono top-down match).

### Response shapes

**POST /resync/:slug → 202**

```json
{
    "status": "success",
    "data": {
        "rawMaterialId": "uuid",
        "jobId": "upsert-uuid",
        "state": "queued"
    }
}
```

**POST /resync-failed → 202**

```json
{ "status": "success", "data": { "enqueued": 3, "total": 5 } }
```

**POST /resync-all → 202**

```json
{
    "status": "success",
    "data": { "jobId": "rm-sheet-resync-all", "state": "queued" }
}
```

**GET /resync-all/status → 200**

```json
{
    "status": "success",
    "data": {
        "jobId": "rm-sheet-resync-all",
        "state": "active",
        "synced": 5000,
        "total": 12000,
        "percent": 41.7
    }
}
```

---

## 5. Database / Index

```prisma
model RawMaterialSheetSyncFailure {
  id                Int       @id @default(autoincrement())
  raw_material_id   String    @db.VarChar(36)   // UUID string — NO FK (survives hardDelete)
  action            String    @db.VarChar(16)   // "upsert" | "delete"
  error_message     String    @db.VarChar(4000)
  attempt_count     Int
  last_attempted_at DateTime
  resolved_at       DateTime?                   // null = unresolved
  created_at        DateTime  @default(now())

  @@index([raw_material_id])
  @@index([resolved_at])
  @@index([raw_material_id, resolved_at])
  @@map("raw_material_sheet_sync_failures")
}
```

**Design decisions:**

- No FK ke `RawMaterial` — row bertahan setelah `forceDelete` untuk audit trail
- `id` = autoincrement Int (audit table pattern, matches `FGSheetSyncFailure`)
- Composite index `[raw_material_id, resolved_at]` untuk `resyncFailed` query

### Env vars

| Var                     | Default | Desc                                   |
| ----------------------- | ------- | -------------------------------------- |
| `RM_SHEET_SYNC_ENABLED` | `false` | Kill-switch; enqueue no-ops bila false |
| `GOOGLE_RM_SHEET_ID`    | `""`    | spreadsheetId Google Sheet RM          |
| `GOOGLE_RM_TAB_NAME`    | `"RM"`  | Tab/worksheet name                     |

---

## 6. Error Catalog

| HTTP | Error                                               | Trigger                                                                                                |
| ---- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| 404  | `Raw material tidak ditemukan`                      | `/resync/:slug` — RM tidak ada di DB                                                                   |
| 404  | `Job resync tidak ditemukan`                        | `/resync-all/status` — job belum pernah jalan atau sudah expired (>1 jam)                              |
| 409  | `Resync sedang berjalan`                            | `/resync-all` — job dengan `jobId="rm-sheet-resync-all"` sudah active/waiting/delayed                  |
| 503  | `Sheet sync nonaktif`                               | Semua endpoint — `RM_SHEET_SYNC_ENABLED=false`                                                         |
| 503  | `Sheet header mismatch. Expected: [...] Got: [...]` | Worker `handle()` — kolom B1:L1 berbeda dari `EXPECTED_HEADERS`; job di-fail, dicatat ke failure table |

---

## 7. Testing

```bash
# Utils (pure mapper)
bun test src/test/inventory/rm/sheet/sheet.utils.test.ts

# Service handle() — upsert/delete/header mismatch/not-found
bun test src/test/inventory/rm/sheet/sheet.service.test.ts

# Service resync* — resyncOne/resyncFailed/resyncAll/getResyncAllStatus
bun test src/test/inventory/rm/sheet/sheet.service.resync.test.ts

# Worker handleWorkerFailed/handleWorkerCompleted
bun test src/test/inventory/rm/sheet/sheet.worker.test.ts

# Route — 4 endpoints, auth/perm/status codes
bun test src/test/inventory/rm/sheet/sheet.route.test.ts

# Hooks — 5 hook calls di rm.service (create/update/softDelete/restore/forceDelete)
bun test src/test/inventory/rm/rm.service.sheet-hook.test.ts

# Full RM suite
bun test src/test/inventory/rm/
```

**Test strategies:**

- `spyOn(GoogleSheetsClient.prototype, "readRange"|"writeRange"|"appendRange"|"deleteRow"|"clearRange")` — tidak hit real API
- Route tests: `spyOn(sheetService, "resyncOne"|...)` untuk isolasi HTTP layer
- Hook tests: `spyOn(sheetQueue, "enqueueRMSheetSync")` — verify call payload

---

## 8. Add-Feature Checklist

- [ ] Schema updated (`sheet.schema.ts`) + `rtk tsc --noEmit` green
- [ ] TDD: failing test dulu sebelum implementasi
- [ ] Index migration jika kolom baru di `where`/`orderBy`
- [ ] `EXPECTED_HEADERS` di `sheet.service.ts` sinkron dengan kolom sheet aktual
- [ ] `rmToDataRow` di `sheet.utils.ts` diupdate jika kolom bertambah/berubah
- [ ] `processResyncAll` range `A:L` update jika kolom berubah
- [ ] Postman `docs/postman/erp-flamboyan.postman_collection.json` upsert di folder `RM → Sheet Sync`
- [ ] README ini diupdate (§3 schema, §4 routing, §6 error catalog)
- [ ] `bun test src/test/inventory/rm/` semua pass

---

## 9. Cross-references

| Resource                  | Link                                                                        |
| ------------------------- | --------------------------------------------------------------------------- |
| Global conventions        | [`docs/CONVENTIONS.md`](../../../../CONVENTIONS.md)                         |
| Error handling            | [`docs/ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md)                   |
| Auth                      | [`docs/AUTH.md`](../../../../AUTH.md)                                       |
| RM parent module          | [`docs/application/inventory/rm/README.md`](../README.md)                   |
| FG Sheet Sync (referensi) | [`docs/application/inventory/fg/sheet/README.md`](../../fg/sheet/README.md) |
| RM Import                 | [`docs/application/inventory/rm/import/README.md`](../import/README.md)     |
| Spec                      | `docs/superpowers/specs/2026-07-06-rm-sheet-sync-redesign.md`               |
