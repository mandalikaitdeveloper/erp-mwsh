# Spec: Inventory / FG / Sheet Sync

**Date:** 2026-06-25
**Branch:** `feature/inventory-fg-sheets`
**Module path:** `api/src/modules/application/inventory/fg/sheet/`
**Base path:** `/api/app/inventory/fg/sheet`

---

## 1. Tujuan

Sync data FG dari DB ke Google Sheet secara otomatis saat user melakukan mutasi FG. Google Sheet masih digunakan oleh beberapa user selama tahap development, sehingga data harus tetap konsisten.

**Arah:** DB → Sheet only (outbound). Tidak ada Sheet → DB.

---

## 2. Keputusan Desain

| Keputusan           | Value                                                  |
| ------------------- | ------------------------------------------------------ |
| Timing sync         | Async — BullMQ + Redis (eventual consistent)           |
| Lookup key di sheet | UUID (`fg.id`) — kolom A                               |
| oldCode handling    | Tidak perlu — UUID tidak pernah berubah                |
| Trigger mutations   | create / update / softDelete / restore / clean         |
| No-emit             | changeStatus / bulk operations                         |
| z_value / lead_time | Tidak masuk sheet; import module baca sebagai optional |
| Off-by-default      | `FG_SHEET_SYNC_ENABLED=false`                          |

---

## 3. Column Layout (SSOT)

| Col | Header                  | Source                                       | Format                                                     |
| --- | ----------------------- | -------------------------------------------- | ---------------------------------------------------------- |
| A   | _(UUID — managed sync)_ | `finish_goods.id`                            | UUID string; write saat append, tidak disentuh saat update |
| B   | `CODE`                  | `finish_goods.code`                          | string                                                     |
| C   | `SAFETY`                | `fg_forecast_params.safety_percentage`       | raw Decimal string; `"0"` bila null                        |
| D   | `NAME`                  | `finish_goods.name`                          | string                                                     |
| E   | `CATEGORY`              | `finish_good_categories.name`                | string; `""` bila null                                     |
| F   | `GENDER`                | `finish_goods.gender`                        | enum verbatim (`UNISEX`/`MEN`/`WOMEN`)                     |
| G   | `SIZE`                  | `finish_good_sizes.size`                     | integer string; `""` bila null                             |
| H   | `UOM`                   | `units.name`                                 | string; `""` bila null                                     |
| I   | `DISTRIBUTION`          | `fg_forecast_params.distribution_percentage` | raw Decimal string; `"0"` bila null                        |

**Anchor ranges (SSOT constants):**

```ts
const HEADER_RANGE = "B1:I1";
const UUID_COLUMN_RANGE = "A2:A";
const APPEND_ANCHOR = "A:I";
const rowDataRange = (n: number) => `B${n}:I${n}`;
```

**Expected headers:**

```ts
["CODE", "SAFETY", "NAME", "CATEGORY", "GENDER", "SIZE", "UOM", "DISTRIBUTION"];
```

---

## 4. Arsitektur

### File structure

```
api/src/modules/application/inventory/fg/sheet/
  sheet.mapper.ts
  sheet.queue.ts
  sheet.schema.ts
  sheet.service.ts
  sheet.controller.ts
  sheet.route.ts
  sheet.worker.ts
```

### Layer flow

```
fg.route.ts
  └─ mount("/sheet", sheet.route.ts)   ← sebelum /:id

sheet.route.ts → sheet.controller.ts → sheet.service.ts
                                              ├─ sheet.queue.ts → BullMQ → sheet.worker.ts
                                              │                                └─ sheet.service.handle()
                                              └─ GoogleSheetsClient (lib/google-sheets.ts)

fg.service.ts (hooks post-commit)
  └─ sheet.queue.ts (enqueueFGSheetSync)
```

**Import direction:** route → controller → service → queue/schema. `lib/google-sheets.ts` tidak import `modules/**`. No cycles.

### Sequence: Create FG → Sheet upsert

```mermaid
sequenceDiagram
    actor FE
    participant C as fg.controller.create
    participant S as fg.service.create
    participant DB as Prisma/PG
    participant Q as BullMQ (fg-sheet-sync)
    participant W as sheet.worker
    participant SH as Google Sheets API

    FE->>C: POST /api/app/inventory/fg
    C->>S: create(body)
    S->>DB: $transaction (create FG)
    DB-->>S: FG { id: uuid }
    S->>Q: enqueueFGSheetSync({ upsert, fgId: uuid })
    C-->>FE: 201 { fg DTO }

    Q-->>W: job { upsert, fgId }
    W->>DB: findUnique(include: category/size/unit/forecast_param)
    W->>SH: readHeader B1:I1
    W->>SH: scan A2:A → cari fgId
    alt UUID tidak ditemukan
        W->>SH: appendRow A:I [uuid, ...8 cols]
    else UUID ditemukan di baris n
        W->>SH: updateRow B{n}:I{n}
    end
    W->>DB: FGSheetSyncFailure.updateMany(resolved_at=now)
```

---

## 5. Database

### Model baru: `FGSheetSyncFailure`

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

- `fg_id` → String UUID, **bukan FK** — log survive `clean`
- Index `(resolved_at)` untuk `resyncFailed` query
- Index `(fg_id, resolved_at)` untuk auto-resolve di worker `on(completed)`
- Tidak ada perubahan ke `FinishGood`, `FinishGoodCategory`, `FinishGoodSize`, `Unit`

---

## 6. Schema / DTO

```ts
// Job payload (BullMQ)
export const FGSheetSyncJobSchema = z.discriminatedUnion("action", [
    z.object({ action: z.literal("upsert"), fgId: z.string().guid() }),
    z.object({ action: z.literal("delete"), fgId: z.string().guid() }),
]);
export type FGSheetSyncJobDTO = z.infer<typeof FGSheetSyncJobSchema>;

// Endpoint param
export const ParamResyncFGSheetSchema = z.object({
    id: z.string().guid(),
});
export type ParamResyncFGSheetDTO = z.input<typeof ParamResyncFGSheetSchema>;

// Responses
export type ResponseEnqueueFGSheetSyncDTO = {
    fgId: string;
    jobId: string; // "${action}:${fgId}" — BullMQ dedup key
    state: "queued";
};

export type ResponseResyncFailedFGSheetDTO = {
    enqueued: number;
    total: number;
};
```

---

## 7. Routing

Auth diwarisi dari `fg.route.ts` (Bearer + ACTIVE).

| #   | Method | Path                                | Param     | Response                         | Status |
| --- | ------ | ----------------------------------- | --------- | -------------------------------- | ------ |
| 1   | POST   | `/inventory/fg/sheet/resync/:id`    | `id` UUID | `ResponseEnqueueFGSheetSyncDTO`  | 202    |
| 2   | POST   | `/inventory/fg/sheet/resync-failed` | —         | `ResponseResyncFailedFGSheetDTO` | 202    |

> **Urutan registrasi:** `fgRoute.route("/sheet", sheetRoute)` **sebelum** `/:id` di `fg.route.ts`.

---

## 8. Service Logic

### `handle(job: FGSheetSyncJobDTO)`

**Upsert:**

1. `prisma.finishGood.findUnique({ include: category/size/unit/forecast_param })`
2. Validate `B1:I1` vs `EXPECTED_HEADERS` → throw jika mismatch
3. Scan `A2:A` cari row dengan value = `job.fgId`
4. Tidak ditemukan → `appendRow(APPEND_ANCHOR, [[fgId, ...mapRow(fg)]])`
5. Ditemukan di baris n → `writeRange(rowDataRange(n), [mapRow(fg)])` (tidak sentuh kolom A)
6. `FGSheetSyncFailure.updateMany({ fg_id, resolved_at: now })`

**Delete:**

1. Scan `A2:A` cari row = `job.fgId`
2. Tidak ditemukan → no-op (idempoten)
3. Ditemukan → `deleteRow(n)`
4. Auto-resolve failures untuk fg_id ini

### `resyncOne(id, actorEmail)`

- `FG_SHEET_SYNC_ENABLED=false` → throw 503
- `findFirst({ where: { id } })` → 404 jika tidak ada
- `deleted_at !== null` → enqueue delete; `deleted_at === null` → enqueue upsert
- Return `ResponseEnqueueFGSheetSyncDTO`

### `resyncFailed()`

- `FG_SHEET_SYNC_ENABLED=false` → throw 503
- Query `FGSheetSyncFailure` where `resolved_at IS NULL` limit 1000
- Per failure: cek FG di DB → tidak ada → auto-resolve (orphan); ada → enqueue
- Return `{ enqueued, total }`

---

## 9. Mapper

```ts
// sheet.mapper.ts

// Returns 8 values (B-I only). Caller prepends UUID for append.
export const fgToDataRow = (fg: FGWithRelations): string[] => [
    fg.code, // B: CODE
    fg.forecast_param?.safety_percentage.toString() ?? "0", // C: SAFETY
    fg.name, // D: NAME
    fg.category?.name ?? "", // E: CATEGORY
    fg.gender, // F: GENDER
    fg.size?.size?.toString() ?? "", // G: SIZE
    fg.unit?.name ?? "", // H: UOM
    fg.forecast_param?.distribution_percentage.toString() ?? "0", // I: DISTRIBUTION
];

// Usage in service:
// append → [[fg.id, ...fgToDataRow(fg)]]  to APPEND_ANCHOR (A:I)
// update → [fgToDataRow(fg)]              to rowDataRange(n) (B{n}:I{n})
```

---

## 10. Worker

```ts
// sheet.worker.ts
export const createFGSheetSyncWorker = () =>
  new Worker("fg-sheet-sync", handle, {
    connection: redis,
    concurrency: 1,
  });

// on("failed") — hanya saat attempts exhausted
FGSheetSyncFailure.create({ fg_id, action, error_message (truncate 4000), attempt_count, last_attempted_at })

// on("completed")
FGSheetSyncFailure.updateMany({ where: { fg_id }, data: { resolved_at: now } })
```

**JobId dedup:** `${action}:${fgId}` → 5 update beruntun FG sama = 1 job aktif.
**Retry:** 3× exponential backoff 5s.
**Registration:** `src/worker.ts` → `createFGSheetSyncWorker()`

---

## 11. fg.service.ts Hooks

| Fungsi         | Emit | Payload                             |
| -------------- | ---- | ----------------------------------- |
| `create`       | ✅   | `{ action: "upsert", fgId: fg.id }` |
| `update`       | ✅   | `{ action: "upsert", fgId: fg.id }` |
| `softDelete`   | ✅   | `{ action: "delete", fgId: fg.id }` |
| `restore`      | ✅   | `{ action: "upsert", fgId: fg.id }` |
| `clean`        | ✅   | `{ action: "delete", fgId: fg.id }` |
| `changeStatus` | ❌   | — (STATUS tidak di sheet)           |
| bulk ops       | ❌   | — pakai resync-failed jika drift    |

---

## 12. Env Vars

```ts
// api/src/config/env.ts — tambah:
FG_SHEET_SYNC_ENABLED: z.coerce.boolean().default(false);
GOOGLE_FG_SHEET_ID: z.string().default("");
GOOGLE_FG_TAB_NAME: z.string().default("FG");
// reuse existing: GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY
```

---

## 13. Error Catalog

### HTTP (endpoints)

| HTTP    | Trigger                       | Message                          |
| ------- | ----------------------------- | -------------------------------- |
| 400     | `:id` bukan UUID valid        | `"Validation failed"`            |
| 404     | FG.id tidak ditemukan         | `"Finish Goods tidak ditemukan"` |
| 503     | `FG_SHEET_SYNC_ENABLED=false` | `"Sheet sync nonaktif"`          |
| 401/403 | token absen / non-ACTIVE      | auth gate                        |

### Worker-only (`FGSheetSyncFailure.error_message`)

| Message                                             | Trigger                           | Resolution                            |
| --------------------------------------------------- | --------------------------------- | ------------------------------------- |
| `Sheet header mismatch. Expected: [...] Got: [...]` | drift manual row 1                | ops betulkan header → `resync-failed` |
| `Finish Good ${id} not found in DB`                 | FG di-clean sebelum worker proses | auto-resolve via `resyncFailed`       |
| Google API 429/5xx/network                          | rate limit / outage               | retry 3× → failure → resync           |
| Google API 401/403                                  | SA kehilangan akses               | re-share sheet ke SA email            |

---

## 14. Activity Log

| Operasi                     | `activity` | `description`                                           |
| --------------------------- | ---------- | ------------------------------------------------------- |
| `POST /sheet/resync/:id`    | `CREATE`   | `` `Resync FG sheet #${id}` ``                          |
| `POST /sheet/resync-failed` | `CREATE`   | `` `Resync FG sheet failures (${enqueued}/${total})` `` |

Worker mutasi sheet → tidak `logActivity` (tanpa request context).

---

## 15. Testing Plan

**Lokasi:** `src/test/inventory/fg/sheet/`

| File                            | Cakupan                                                                                                                                                        |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sheet.mapper.test.ts`          | null category/size/uom → `""`, null forecast → `"0"`, urutan A-I persis                                                                                        |
| `sheet.service.handle.test.ts`  | upsert row baru (append), upsert existing (update B-I only, tidak sentuh A), delete found, delete not found (no-op), header mismatch throw, FG not found throw |
| `sheet.service.resync.test.ts`  | resyncOne: 503/404/upsert(non-trash)/delete(trash); resyncFailed: empty/orphan auto-resolve/cap 1000                                                           |
| `sheet.worker.test.ts`          | `on(failed)` hanya saat attempts exhausted, truncate 4000; `on(completed)` resolve fg_id only                                                                  |
| `sheet.route.test.ts`           | 202 resync/:id, 202 resync-failed, 404, 503, 401 gate                                                                                                          |
| `fg.service.sheet-hook.test.ts` | create/update/softDelete/restore/clean → emit benar; changeStatus/bulk → tidak emit                                                                            |

**Global mock:** stub `lib/google-sheets.ts` di `src/test/setup.ts`, `FG_SHEET_SYNC_ENABLED=true` default test env, `fgSheetSyncFailure.deleteMany()` di `resetDatabase`.

---

## 16. SOP Compliance

| Rule (ID)                                                        | Applies? | How the design satisfies it                                                                                 |
| ---------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------- |
| Schema 4-pair + Iron Law (R005)                                  | Yes      | `ParamResyncFGSheetSchema`+DTO, 2 Response types. Tidak ada `RequestCreate*`/`RequestUpdate*`               |
| Mutation handler logActivity (R002)                              | Yes      | `resyncOneHandler` dan `resyncFailedHandler` keduanya call `logActivity(CREATE, ...)`                       |
| ≥2 mutations → $transaction (R003)                               | N/A      | Tidak ada multi-table write dalam satu fungsi                                                               |
| Single mutation try/catch (R007)                                 | Yes      | `FGSheetSyncFailure.create` dan `updateMany` di worker event handlers                                       |
| ApiResponse not c.json (R004)                                    | Yes      | `sendSuccess(c, data, 202)` di semua handler                                                                |
| Route default export (R006)                                      | Yes      | `export default sheetRoute`                                                                                 |
| DB-isolation — only service touches prisma (D1)                  | Yes      | `sheet.service.ts` satu-satunya yang import prisma                                                          |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes      | route→controller→service→queue; `lib/google-sheets.ts` tidak import modules; tidak ada cross-feature import |
| Index design (backend-database)                                  | Yes      | `(fg_id)`, `(resolved_at)`, `(fg_id, resolved_at)` — semua dipakai di query aktif                           |
| Raw SQL safety (backend-service §B)                              | N/A      | Semua via Prisma ORM                                                                                        |
| HTTP status codes (backend-controller-routes)                    | Yes      | 202 async, 404 not found, 503 disabled, 400 validation                                                      |
| Type safety — no any (backend-type-safety)                       | Yes      | `fgId: string` UUID typed, discriminated union job schema                                                   |
| Testing — unit + integration (backend-testing)                   | Yes      | Unit: mapper/service/worker; Integration: route via `app.request()`                                         |
| Import pipeline (backend-import-pipeline)                        | Yes      | BullMQ + Redis, worker di `src/worker.ts`, retry 3× exp backoff                                             |
| Export CSV (backend-export-csv)                                  | N/A      | Tidak ada CSV export                                                                                        |

---

## 17. Referensi

- **RM sheet pattern:** `_temp/inventory/rm/sheet/README.md`
- **FG sheet \_temp spec:** `_temp/inventory/fg/sheet/README.md`
- **FG module:** `src/modules/application/inventory/fg/`
- **GoogleSheetsClient:** `src/lib/google-sheets.ts`
- **Worker entry:** `src/worker.ts`
