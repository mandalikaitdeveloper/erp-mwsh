# Inventory: FG Sheet Sync

## 0. Meta

|                   |                                                                   |
| ----------------- | ----------------------------------------------------------------- |
| **Base path**     | `/api/app/inventory/fg/sheet`                                     |
| **Source**        | `src/modules/application/inventory/fg/sheet/`                     |
| **Tests**         | `src/test/inventory/fg/sheet/`                                    |
| **Prisma models** | `FGSheetSyncFailure`                                              |
| **Queue**         | `QUEUES.FG_SHEET_SYNC` (`(test-)fg-sheet-sync`)                   |
| **Spec**          | `docs/superpowers/specs/2026-06-25-inventory-fg-sheets-design.md` |
| **Plan**          | `docs/superpowers/plans/2026-06-25-inventory-fg-sheets.md`        |
| **Parent module** | [`docs/application/inventory/fg/README.md`](../README.md)         |

Async DB→Google Sheets sync untuk Finish Goods. Setiap mutasi FG (create / update / softDelete / restore / hardDelete) mengantre BullMQ job yang menulis ke Google Sheet kolom A(`SLUG`)–I(`DISTRIBUTION`). Sync satu arah: DB→Sheet saja. `fg.slug` di kolom A adalah kunci lookup write-once — identik dengan kolom SLUG di CSV export/import. Resync-all batch untuk rekonsiliasi penuh (mis. setelah import).

---

## 1. Scope & Features

### Dalam scope

| Feature                                        | Endpoint                 |
| ---------------------------------------------- | ------------------------ |
| Manual resync satu FG                          | `POST /resync/:slug`     |
| Batch resync semua failure yang belum resolved | `POST /resync-failed`    |
| Resync-all (tulis ulang seluruh sheet)         | `POST /resync-all`       |
| Progress resync-all                            | `GET /resync-all/status` |

### Di luar scope

- Sheet→DB reverse sync
- Trigger sync untuk `changeStatus` (kolom STATUS tidak ada di sheet)
- Bulk upsert / import dari sheet
- Laporan detail per-failure (hanya lewat DB langsung)
- Sync untuk bulk endpoint FG (`bulkStatus/bulkDelete/bulkHardDelete/clean`) — pakai resync-all bila perlu rekonsiliasi

---

## 2. Architecture & Flow

```
Mutasi FG (create/update/softDelete/restore/hardDelete)
    └─ fg.service.ts — post-commit
           └─ enqueueFGSheetSync({ action, fgId })
                  └─ BullMQ: queue "fg-sheet-sync"
                         └─ sheet.worker.ts
                                └─ handle(payload)
                                       ├─ [PERTAMA] readRange(A1:I1) [header contract — semua aksi termasuk delete]
                                       ├─ action=upsert → readRange(A2:A) [SLUG lookup]
                                       │                → appendRange [SLUG, ...dataRow] / writeRange B:I
                                       └─ action=delete → readRange(A2:A)
                                                        → deleteRow(n)  [no-op bila slug tidak ditemukan]

Resync-all (POST /resync-all):
    └─ sheet.service.ts → enqueueFGSheetResyncAll()
           └─ BullMQ: jobId tetap "fg-sheet-resync-all" (dedupe)
                  └─ processResyncAll(job)
                         ├─ writeRange("A1:I1", FG_SHEET_HEADERS)  [header self-heal]
                         ├─ chunk 5000: writeRange("A{r}:I{r+n}")   [semua FG aktif]
                         ├─ job.updateProgress({ synced, total, percent })
                         └─ clearRange("A{total+2}:I")              [wipe baris sisa era lama]
```

```mermaid
flowchart TD
    MUT[Mutasi FG\ncreate/update/restore/softDelete/clean] -->|void| ENQ[enqueueFGSheetSync]
    ENQ -->|dedup jobId = action:fgId| Q[(BullMQ\nfg-sheet-sync)]
    Q --> W[sheet.worker.ts\nhandle payload]
    W -->|action=upsert| CHK{UUID di sheet?}
    CHK -->|tidak| APP[appendRange A:I\nA=UUID B-I=data]
    CHK -->|ya, row n| WRT[writeRange Bn:In\n8 kolom data saja]
    W -->|action=delete| DEL{UUID di sheet?}
    DEL -->|tidak| NOP[no-op]
    DEL -->|ya, row n| DLR[deleteRow n]
    W -->|on failed ≥ maxAttempts| FAIL[(FGSheetSyncFailure)]
    W -->|on completed| RES[resolve open failures\nfg_id = fgId]

    style Q fill:#f5a623,color:#000
    style FAIL fill:#e74c3c,color:#fff
```

### Resync manual flow

```mermaid
sequenceDiagram
    actor FE
    participant Route as sheet.route.ts
    participant Ctrl as sheet.controller.ts
    participant Svc as sheet.service.ts
    participant Q as BullMQ
    FE->>Route: POST /sheet/resync/:slug
    Route->>Ctrl: resyncOneHandler
    Ctrl->>Svc: resyncOne(slug)
    Svc->>Svc: findUnique FinishGood (DB)
    Svc->>Q: enqueueFGSheetSync({action, fgId})
    Q-->>Svc: jobId
    Svc-->>Ctrl: { fgId, jobId, state:"queued" }
    Ctrl-->>FE: 202 { data: { fgId, jobId, state } }
```

### File map

```
src/modules/application/inventory/fg/sheet/
├── sheet.schema.ts     # Zod schemas + DTOs
├── sheet.utils.ts      # fgToDataRow mapper
├── sheet.queue.ts      # BullMQ enqueue helper (lazy init, dedup jobId)
├── sheet.service.ts    # handle / resyncOne / resyncFailed
├── sheet.controller.ts # resyncOneHandler / resyncFailedHandler
├── sheet.route.ts      # Hono router (mounted in fg.route.ts)
└── sheet.worker.ts     # BullMQ worker + handleWorkerFailed/Completed

src/test/inventory/fg/sheet/
├── sheet.utils.test.ts
├── sheet.service.handle.test.ts
├── sheet.service.resync.test.ts
├── sheet.worker.test.ts
└── sheet.route.test.ts

src/test/inventory/fg/
└── fg.service.sheet-hook.test.ts  # Verifies post-commit hooks in fg.service.ts
```

---

## 3. DTO / Schema (SSOT)

```ts
// src/modules/application/inventory/fg/sheet/sheet.schema.ts
import { z } from "zod";

export const FGSheetSyncJobSchema = z.discriminatedUnion("action", [
    z.object({ action: z.literal("upsert"), fgId: z.string().guid() }),
    z.object({ action: z.literal("delete"), fgId: z.string().guid() }),
    z.object({ action: z.literal("resync_all") }),
]);
export type FGSheetSyncJobDTO = z.infer<typeof FGSheetSyncJobSchema>;
export type FGSheetRecordSyncJobDTO = Exclude<
    FGSheetSyncJobDTO,
    { action: "resync_all" }
>;

export type FGSheetResyncState =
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

export type ResponseResyncAllFGSheetDTO = { jobId: string; state: "queued" };
export type ResponseFGSheetResyncAllStatusDTO = {
    jobId: string;
    state: FGSheetResyncState;
    synced: number;
    total: number;
    percent: number;
};

export const ParamResyncFGSheetSchema = z.object({
    slug: z.string().min(1),
});
export type ParamResyncFGSheetDTO = z.input<typeof ParamResyncFGSheetSchema>;

export type ResponseEnqueueFGSheetSyncDTO = {
    fgId: string;
    jobId: string; // "${action}-${fgId}" — BullMQ dedup
    state: "queued";
};

export type ResponseResyncFailedFGSheetDTO = {
    enqueued: number;
    total: number;
};
```

### Field table

#### `FGSheetSyncJobSchema`

| Field    | Type                   | Constraint          |
| -------- | ---------------------- | ------------------- |
| `action` | `"upsert" \| "delete"` | discriminated union |
| `fgId`   | `string`               | UUID v4             |

#### `ParamResyncFGSheetSchema`

| Field  | Type     | Constraint                                    |
| ------ | -------- | --------------------------------------------- |
| `slug` | `string` | min 1 char — `fg.slug` (identifier publik FG) |

#### `ResponseEnqueueFGSheetSyncDTO`

| Field   | Type       | Keterangan                               |
| ------- | ---------- | ---------------------------------------- |
| `fgId`  | `string`   | UUID FG yang di-resync                   |
| `jobId` | `string`   | `"upsert:<uuid>"` atau `"delete:<uuid>"` |
| `state` | `"queued"` | Selalu `"queued"` (202)                  |

#### `ResponseResyncFailedFGSheetDTO`

| Field      | Type     | Keterangan                                     |
| ---------- | -------- | ---------------------------------------------- |
| `enqueued` | `number` | Jumlah job yang berhasil diantrean             |
| `total`    | `number` | Total failure yang ditemukan (termasuk orphan) |

---

## 4. Routing

| #   | Method | Full Path                                       | Auth perm            | Body / Param                  | Status | Error utama                                  |
| --- | ------ | ----------------------------------------------- | -------------------- | ----------------------------- | ------ | -------------------------------------------- |
| 1   | `POST` | `/api/app/inventory/fg/sheet/resync-failed`     | `inventory:fg:write` | —                             | `202`  | `401`, `403`, `503`                          |
| 2   | `POST` | `/api/app/inventory/fg/sheet/resync-all`        | `inventory:fg:write` | —                             | `202`  | `401`, `403`, `409` (sedang berjalan), `503` |
| 3   | `GET`  | `/api/app/inventory/fg/sheet/resync-all/status` | `inventory:fg:read`  | —                             | `200`  | `401`, `403`, `404` (expired >1 jam)         |
| 4   | `POST` | `/api/app/inventory/fg/sheet/resync/:slug`      | `inventory:fg:write` | param: `slug` (string, min 1) | `202`  | `401`, `403`, `404` (FG tidak ada), `503`    |

### Catatan routing

- `sheetRoute` di-mount di `fg.route.ts` **sebelum** route `/:slug`.
- `resync-failed` dan `resync-all` didaftarkan **sebelum** `resync/:slug` agar tidak tertangkap `:slug`.
- `resync-all/status` → `GET` 200; semua lain → `POST` 202.
- `logActivity` dipanggil di semua handler kecuali GET.

### Resync-all job behavior

1. Query semua FG aktif (`deleted_at IS NULL`, include relasi, urut `code`).
2. `writeRange("A1:I1", FG_SHEET_HEADERS)` — header self-heal.
3. Matrix `[[slug, ...dataRow]]` → chunk **5.000 baris** per `writeRange`.
4. Tiap chunk → `job.updateProgress({ synced, total, percent })`.
5. `clearRange("A{total+2}:I")` — wipe baris sisa (mis. sheet era UUID).
6. Resolve **semua** `FGSheetSyncFailure` open.

Dedupe: `jobId` tetap `fg-sheet-resync-all`. Job `waiting/active/delayed` → 409; `completed/failed` → remove lalu add baru. `removeOnComplete: { age: 3600 }` → status endpoint bisa baca hingga 1 jam setelah selesai.

---

## 5. Database / Index

```prisma
model FGSheetSyncFailure {
  id                Int       @id @default(autoincrement())
  fg_id             String    @db.VarChar(36)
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

### Catatan model

- **Tidak ada FK ke `FinishGood`** — record failure bertahan setelah FG di-`clean` (hard delete).
- `resolved_at = null` artinya failure masih terbuka; `resyncFailed` hanya meng-query `{ resolved_at: null }`.
- `error_message` dipotong 4000 char di worker (sesuai `@db.VarChar(4000)`).
- Komponen `action` menyimpan nilai dari `FGSheetSyncJobSchema`: `"upsert"` atau `"delete"`.

### Index design

| Index                           | Kolom         | Tujuan                                           |
| ------------------------------- | ------------- | ------------------------------------------------ |
| `@@index([fg_id])`              | `fg_id`       | Lookup per-FG (resolve on success)               |
| `@@index([resolved_at])`        | `resolved_at` | Filter `{ resolved_at: null }` pada resyncFailed |
| `@@index([fg_id, resolved_at])` | composite     | Combined filter di `updateMany`                  |

---

## 6. Error Catalog

| HTTP  | Code                  | Pesan                            | Trigger                                                    |
| ----- | --------------------- | -------------------------------- | ---------------------------------------------------------- |
| `401` | `UNAUTHORIZED`        | Token tidak ada atau expired     | Header `Authorization` absen / invalid                     |
| `403` | `FORBIDDEN`           | Tidak punya izin                 | Tidak punya perm                                           |
| `404` | `NOT_FOUND`           | `"Finish Goods tidak ditemukan"` | `resyncOne` slug tidak ada di DB                           |
| `404` | `NOT_FOUND`           | `"Job resync tidak ditemukan"`   | `GET /resync-all/status` — belum pernah / expired (>1 jam) |
| `409` | `CONFLICT`            | `"Resync sedang berjalan"`       | `POST /resync-all` saat job masih `waiting/active`         |
| `503` | `SERVICE_UNAVAILABLE` | `"Sheet sync nonaktif"`          | `FG_SHEET_SYNC_ENABLED=false` di env                       |

### Error yang dilempar oleh `handle` (worker retry)

| Error message                                         | Trigger                                                                      | Dampak                                              |
| ----------------------------------------------------- | ---------------------------------------------------------------------------- | --------------------------------------------------- |
| `"Finish Good <uuid> not found in DB"`                | FG hilang dari DB saat job diproses                                          | Worker retry; jika exhausted → `FGSheetSyncFailure` |
| `"Sheet header mismatch. Expected: [...] Got: [...]"` | Header row A1:I1 tidak cocok `EXPECTED_HEADERS` (semua aksi termasuk delete) | Worker retry → failure record                       |

---

## 7. Testing

| File                            | Suite                                          | Command                                                             |
| ------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------- |
| `sheet.utils.test.ts`           | `fgToDataRow` mapper                           | `bun test src/test/inventory/fg/sheet/sheet.utils.test.ts`          |
| `sheet.service.handle.test.ts`  | `handle` — upsert/delete/header-mismatch       | `bun test src/test/inventory/fg/sheet/sheet.service.handle.test.ts` |
| `sheet.service.resync.test.ts`  | `resyncOne` / `resyncFailed`                   | `bun test src/test/inventory/fg/sheet/sheet.service.resync.test.ts` |
| `sheet.worker.test.ts`          | `handleWorkerFailed` / `handleWorkerCompleted` | `bun test src/test/inventory/fg/sheet/sheet.worker.test.ts`         |
| `sheet.route.test.ts`           | HTTP integration                               | `bun test src/test/inventory/fg/sheet/sheet.route.test.ts`          |
| `fg.service.sheet-hook.test.ts` | Post-commit hooks fg.service.ts                | `bun test src/test/inventory/fg/fg.service.sheet-hook.test.ts`      |

**Key test cases (handle):**

- Header check guarding DELETE: `deleteRowSpy` tidak dipanggil bila header mismatch
- `throws on header mismatch before deleting anything` — Iron Rule 2

**Full suite:**

```bash
bun test src/test/inventory/fg
```

### Mock strategy

- `GoogleSheetsClient` — `spyOn(GoogleSheetsClient.prototype, "readRange")` dll. Bukan `mock.module`. Requires `export class GoogleSheetsClient` (bukan type-only).
- `enqueueFGSheetSync` — `spyOn(sheetQueue, "enqueueFGSheetSync")`.
- `resyncOne` / `resyncFailed` — `spyOn(sheetService, "resyncOne")` dll. untuk route tests.
- Prisma — real test DB (tidak di-mock). `resetDatabase()` membersihkan `fGSheetSyncFailure` sebelum `loggingActivity`.

---

## 8. Add-Feature Checklist

Saat menambah endpoint atau perubahan signifikan:

- [ ] Tambah/update Zod schema di `sheet.schema.ts`
- [ ] Bila header import FG berubah → sinkronkan `EXPECTED_HEADERS` di `sheet.service.ts` (single source = `FG_IMPORT_HEADERS` via `FG_SHEET_HEADERS`)
- [ ] Tulis failing test terlebih dahulu (TDD)
- [ ] Tambah/update index di `schema.prisma` dan buat migration
- [ ] Update doc ini (section 1, 3, 4, 5, 6, 7) + `frontend-integration.md`
- [ ] `rtk tsc --noEmit` — nol error
- [ ] `bun test src/test/inventory/fg` — semua pass

---

## 9. Cross-References

- **Parent module:** [`docs/application/inventory/fg/README.md`](../README.md)
- **Global conventions:** [`docs/CONVENTIONS.md`](../../../../CONVENTIONS.md)
- **Error handling:** [`docs/ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md)
- **RM sheet (reference architecture):** `_temp/inventory/rm/sheet/README.md`
- **Postman:** `Inventory/FG/Sheet Sync/` folder di `docs/postman/erp-mandalika.postman_collection.json`
- **Frontend contract:** [`frontend-integration.md`](./frontend-integration.md)
