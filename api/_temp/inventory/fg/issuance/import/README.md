# FG Issuance Import (Backend Scope)

**Status:** ✅ BE implemented (FE TBD)
**Base path:** `/api/app/inventory/fg/issuance/import`
**Source path:** `api/src/modules/application/inventory/fg/issuance/import/`
**Tests path:** `api/src/test/inventory/fg/issuance/import/` (54/54 tests pass)
**Parent scope:** [`../README.md`](../README.md) (FG Issuance — Phase 1-5 complete)
**Design spec:** [`docs/superpowers/specs/2026-06-03-fg-issuance-import-design.md`](../../../../../superpowers/specs/2026-06-03-fg-issuance-import-design.md)

---

## §0. Overview & Ownership

Bulk-entry data FG Issuance via upload file CSV/XLSX — alternatif paralel ke `PUT /` (manual entry single FG) yang sudah ada di parent scope. Pipeline **async** via BullMQ + Redis cache + worker process terpisah (PM2 `api-erp-worker`).

**Use case:** Admin upload CSV bulanan berisi qty pengeluaran per FG → preview validasi → execute → worker chunked bulk-upsert ke `fg_issuances`.

**Karakter MVP:**
- **Async BullMQ.** Preview sinkron, execute enqueue job + return jobId. UI polling status.
- **Global period+type.** CSV cuma `CODE | PRODUK? | TOTAL` (3 kolom); month/year/type di execute body.
- **Mode `skip | update`.** Existing row di-overwrite (`update`) atau dilewati (`skip`).
- **Lock guard.** Row dgn `locked_at != null` di-skip + dilaporkan `skipped_locked` (tidak menghalangi import lain).
- **Admin-only execute.** Preview boleh any ACTIVE user; execute butuh `requireRole("admin")` (Phase 2 RBAC preview).
- **Full Prisma ORM** — NO raw SQL (konsisten parent scope Phase 2).

Owner: backend team. Konsumen FE: dashboard accounting/forecasting (upload UI + progress monitor).

## §1. Database Model

**Tidak ada model baru.** Import nulis ke table `fg_issuances` existing (Parent scope Phase 1).

- Table: `fg_issuances` — unique `(fg_id, year, month, type)` + 2 index (`year_month`, `fg_id_year_month`)
- Worker upsert sequence: `createMany skipDuplicates` (insert baru) + `update` per row existing (qty differs)
- Locked rows (`locked_at != null`) di-skip — tidak dimodifikasi

Ref ke parent: [`../README.md#1-database-model`](../README.md#1-database-model).

## §2. Zod Schema & DTO

**Single source of truth:** [`import.schema.ts`](../../../../../../src/modules/application/inventory/fg/issuance/import/import.schema.ts). FE wajib mirror 1:1.

### §2.1 Constants

```ts
export const ISSUANCE_IMPORT_HEADERS = ["CODE", "PRODUK", "TOTAL"] as const;
export const ISSUANCE_IMPORT_MAX_ROWS = 5_000;
```

### §2.2 CSV row schema (parse 1 baris)

```ts
function sanitizeIntegerQty(val: unknown): unknown {
    if (val === "" || val === null || val === undefined) return 0;
    if (typeof val === "string") {
        const cleaned = val.replace(/[^\d]/g, "");
        return cleaned === "" ? 0 : Number(cleaned);
    }
    return val;
}

export const IssuanceImportRowSchema = z
    .object({
        CODE: z.string().min(1, "CODE wajib diisi").max(100),
        PRODUK: z.string().max(200).optional(),
        TOTAL: z.preprocess(
            sanitizeIntegerQty,
            z.coerce.number()
                .int("Qty harus integer")
                .nonnegative("Qty tidak boleh negatif"),
        ),
    })
    .passthrough();   // kolom extra silent ignored
export type IssuanceImportRow = z.infer<typeof IssuanceImportRowSchema>;
```

### §2.3 Request: execute body

```ts
export const RequestExecuteIssuanceImportSchema = z.object({
    import_id: z.string().min(1, "Import ID wajib diisi"),
    year: z.number().int().min(2020).max(2099),
    month: z.number().int().min(1).max(12),
    type: IssuanceTypeSchema.default("ALL"),
    mode: z.enum(["skip", "update"]).default("update"),
});
export type RequestExecuteIssuanceImportDTO = z.infer<typeof RequestExecuteIssuanceImportSchema>;
```

### §2.4 Preview row + response

```ts
export const IssuanceImportPreviewRowSchema = z.object({
    row_index: z.number().int(),
    code: z.string(),
    product_name: z.string().nullable(),
    fg_type: z.string().nullable(),
    amount: z.number().int().nonnegative(),
    errors: z.array(z.string()),
});

export const ResponsePreviewIssuanceImportSchema = z.object({
    import_id: z.string(),
    total: z.number().int().nonnegative(),
    valid: z.number().int().nonnegative(),
    invalid: z.number().int().nonnegative(),
});

export const ResponseGetPreviewIssuanceImportSchema = ResponsePreviewIssuanceImportSchema.extend({
    createdAt: z.number().int(),
    rows: z.array(IssuanceImportPreviewRowSchema),
});
```

### §2.5 Execute response (202 enqueue)

```ts
export const ResponseEnqueueIssuanceImportSchema = z.object({
    import_id: z.string(),
    jobId: z.string(),
    state: z.literal("queued"),
});
```

### §2.6 Job result (cached saat completed)

```ts
export const IssuanceImportJobResultSchema = z.object({
    total: z.number().int().nonnegative(),
    inserted: z.number().int().nonnegative(),
    updated: z.number().int().nonnegative(),
    skipped_existing: z.number().int().nonnegative(),
    skipped_locked: z.number().int().nonnegative(),
    skipped_invalid: z.number().int().nonnegative(),
    errors: z.array(z.object({
        code: z.string(),
        message: z.string(),
    })).optional(),
});
```

### §2.7 Status response

```ts
export const ImportJobStateSchema = z.enum([
    "waiting", "active", "completed", "failed", "delayed", "queued", "unknown",
]);

export const ResponseStatusIssuanceImportSchema = z.object({
    import_id: z.string(),
    jobId: z.string().nullable(),
    state: ImportJobStateSchema,
    progress: z.number().int().min(0).max(100),
    result: IssuanceImportJobResultSchema.optional(),
    failedReason: z.string().nullable().optional(),
});
```

### §2.8 Header alignment (round-trip dgn export)

| Endpoint | Headers |
|---|---|
| **Import row** | `CODE` (req) · `PRODUK` (opt) · `TOTAL` (req) |
| **exportIssuance (list)** | `CODE` · `PRODUK` · `TIPE` · `UKURAN` · `JAN '26` · ... · `TOTAL` |
| **exportRekapIssuance** | `CODE` · `PRODUK` · `TIPE` · `UKURAN` · `OFFLINE` · ... · `BAGI VIAL` · `TOTAL` |

✅ `CODE` + `PRODUK` + `TOTAL` present di kedua export → round-trip baseline terpenuhi.

⚠️ **Semantic catatan:**
- List export TOTAL = sum 6 periode (multi-period) — tidak round-trip semantik utk single-period import
- Rekap export TOTAL legacy (≤ cutover) = sum ALL → round-trip sempurna
- Rekap export TOTAL channeled (> cutover) = sum non-ALL — user harus edit CSV manual untuk import 1 channel. Phase 2 channel-aware parser akan otomatisasi.

## §3. Endpoint

| # | Method | Path | Status | Auth | Body / Query | BE | FE |
|---|--------|------|--------|------|--------------|----|-----|
| 1 | POST   | `/preview`               | 201 | ✅ ACTIVE | multipart file (CSV/XLSX) | ✅ Ready | 🚧 TBD |
| 2 | GET    | `/preview/:import_id`    | 200 | ✅ ACTIVE | param `import_id` | ✅ Ready | 🚧 TBD |
| 3 | POST   | `/execute`               | 202 | ✅ ACTIVE + **admin** | `RequestExecuteIssuanceImportSchema` | ✅ Ready | 🚧 TBD |
| 4 | GET    | `/status/:import_id`     | 200 | ✅ ACTIVE | param `import_id` | ✅ Ready | 🚧 TBD |

Auth: Bearer PASETO + `requireActive` (warisan parent) + `requireRole("admin")` di POST /execute.

**Status code rationale:**
- 201 utk preview (creates Redis cache session)
- 202 utk execute (async BullMQ enqueue, hasil belum final)
- 200 utk read endpoint (get-preview, status)

## §4. Business Rules & Invariants

| # | Rule | Trigger | HTTP | Message |
|---|---|---|---|---|
| **Cutover** | I1 periode ≤ THRESHOLD + tipe non-ALL | `execute` | 400 | `Untuk periode {month}/{year} dan sebelumnya, sistem hanya menerima tipe pengeluaran 'ALL'` |
| **Cutover** | I2 periode > THRESHOLD + tipe ALL | `execute` | 400 | `Untuk periode {month}/{year}, gunakan tipe pengeluaran channel-spesifik (OFFLINE/ONLINE/dst.)` |
| **Future** | I3 periode > current+1 bulan | `execute` | 400 | `Tidak dapat mencatat pengeluaran untuk periode yang terlalu jauh ke depan` |
| **State** | Cache state ≠ preview | `execute` | 400 | `Import session sudah dieksekusi atau sedang diproses` |
| **Valid** | Tidak ada baris valid | `execute` | 400 | `Tidak ada baris valid untuk diimport` |
| **MIME** | File bukan CSV/XLSX | `preview` | 415 | (handler) |
| **Size** | File > 5,000 rows | `preview` | 413 | `File melebihi batas maksimum 5000 baris` |
| **Auth** | Role bukan admin | `execute` | 403 | `Akses ditolak. Role admin diperlukan.` |
| **Lock** | Concurrent execute (Redis SET NX gagal) | `execute` | 409 | `Import sedang diproses, coba lagi sebentar` |

**Worker behavior (per row):**
- FG tidak ditemukan / soft-deleted → `skipped_invalid` + error msg
- FG status PENDING → `skipped_invalid` + error msg
- Row locked (`locked_at != null`) → `skipped_locked`
- Row existing + mode=skip → `skipped_existing`
- Row existing + mode=update → `updated`
- Row baru → `inserted`

## §5. Pipeline Workflow (state machine)

```mermaid
stateDiagram-v2
    [*]       --> preview : POST /preview (parse + cache)
    preview   --> executing : POST /execute (acquire lock + enqueue)
    preview   --> [*] : TTL expired (15 min)
    executing --> completed : worker success (release lock)
    executing --> preview : worker error / rollback
    executing --> failed : 3 attempts gagal (BullMQ removeOnFail)
    completed --> [*] : TTL expired
```

**Cache structure** (Redis prefix `issuance:import:`):
```ts
{
    status: "preview" | "executing" | "completed",
    createdAt: number,           // ms epoch
    jobId?: string,              // set saat execute
    result?: IssuanceImportJobResult,  // set saat worker complete
    total, valid, invalid: number,
    rows: PreviewRow[],
}
```

TTL: 15 menit (900 detik).
Lock: `SET NX EX 60` di key `lock:issuance:import:{import_id}`.

## §6. Error Catalog

| HTTP | Trigger | Message (verbatim) | Source |
|---|---|---|---|
| 400 | Zod validation gagal | (auto `{errors: ZodIssue[]}`) | middleware `validate(...)` |
| 400 | I1 cutover legacy + non-ALL | `Untuk periode {month}/{year} dan sebelumnya, sistem hanya menerima tipe pengeluaran 'ALL'` | service.execute |
| 400 | I2 cutover channeled + ALL | `Untuk periode {month}/{year}, gunakan tipe pengeluaran channel-spesifik (OFFLINE/ONLINE/dst.)` | service.execute |
| 400 | I3 periode terlalu jauh | `Tidak dapat mencatat pengeluaran untuk periode yang terlalu jauh ke depan` | service.execute |
| 400 | Cache state ≠ preview | `Import session sudah dieksekusi atau sedang diproses` | service.execute |
| 400 | Tidak ada baris valid | `Tidak ada baris valid untuk diimport` | service.execute |
| 400 | File kosong / format error | `File harus CSV atau XLSX` | controller.preview |
| 401 | Tanpa Bearer | (authMiddleware) | parent |
| 403 | Role tidak match admin | `Akses ditolak. Role admin diperlukan.` | requireRole middleware |
| 404 | import_id tidak ada di cache | `Import session tidak ditemukan atau telah kadaluarsa` | service |
| 409 | Concurrent execute (lock conflict) | `Import sedang diproses, coba lagi sebentar` | service.execute |
| 413 | File > 5,000 rows | `File melebihi batas maksimum 5000 baris` | controller.preview |
| 415 | MIME bukan csv/xlsx | (GetUploadedFile helper) | controller |

## §7. Testing Strategy

**Suite layout:** `api/src/test/inventory/fg/issuance/import/`

```
preview.test.ts            unit: service.preview() — 8 tests
get-preview.test.ts        unit: service.getPreview() — 4 tests
execute.test.ts            unit: service.execute() — 10 tests
get-status.test.ts         unit: service.getStatus() — 5 tests
worker.test.ts             unit: workerHandler — 12 tests
routes.test.ts             integration: 4 endpoint — 15 tests
```

Plus `src/test/middleware/role.test.ts` (4 tests).

**Coverage target:**
- Service ≥ 90% line, ≥ 85% branch
- Worker handler ≥ 90% line (heart of business logic)
- Integration: 4 endpoint × min 1 happy + critical errors
- Race tests: lock conflict, FG soft-deleted between preview & worker, locked row skipped
- Round-trip CSV: export rekap → upload → preview lolos

**Command:** `bun test src/test/inventory/fg/issuance/import`

## §8. Checklist Tambah Fitur

Saat menambah field/endpoint di scope ini:

1. **Update Zod schema** + ekspor DTO (R005)
2. **TDD:** test case dulu (unit di service, integration di routes)
3. **Implement service** + Prisma operations (NO raw SQL)
4. **Implement worker handler** kalau ada bulk logic baru
5. **Implement controller** + route registrasi
6. **Update doc:** README §2 (schema), §3 (endpoint), §6 (error); frontend-integration.md; Postman folder
7. **Verify:** `bunx tsc --noEmit`, `bun run check:conventions`, `bun test src/test/inventory/fg/issuance/import`
8. **Integration-ready gate (§C):** diff schema BE↔FE = 0, contract test, Postman entry

## §9. Out-of-scope & Deferred

**Phase 2:**
- **Channel-aware parser** — auto-baca kolom matching `type` (mis. type=OFFLINE → baca kolom OFFLINE). Round-trip channeled export tanpa manual edit.
- **Per-row period/type override** — saat ini global di execute body.
- **Excel template generator** — download empty CSV with FG codes prefilled.
- **Import history endpoint** — list past imports (audit/UI).
- **RBAC matrix di AUTH.md** — saat semua RBAC endpoint tersedia.

**Phase 3:**
- **Add/accumulate mode** — risk silent double; tunggu kebutuhan eksplisit.
- **Webhook notification** saat job completed.

## §10. Lihat juga

- [`../README.md`](../README.md) — Parent Issuance scope (manual entry via PUT /).
- [`./frontend-integration.md`](./frontend-integration.md) — kontrak BE→FE (schema mirror + 4 endpoints + Mermaid + edge cases).
- [`./TODO.md`](./TODO.md) — checklist Fase 0-7 + DoD.
- [Spec design](../../../../../superpowers/specs/2026-06-03-fg-issuance-import-design.md) — keputusan arsitektural.
- [`api/docs/CONVENTIONS.md`](../../../../../CONVENTIONS.md) · [`api/docs/AUTH.md`](../../../../../AUTH.md) · [`api/docs/ERROR_HANDLING.md`](../../../../../ERROR_HANDLING.md) — konvensi global.
- Skill `backend-import-pipeline` — SOP utama (BullMQ + Redis cache + worker terpisah).
- Pattern reference: `inventory/fg/import/` — same async BullMQ flow.
- Legacy reference: `api_temp/src/module/application/issuance/import/` — business logic source.
- Postman: folder `Inventory → Transaction → Issuance → Import` di [`erp-mandalika.postman_collection.json`](../../../../../postman/erp-mandalika.postman_collection.json).
