# Import Pipeline CSV Migration — Design Spec

**Date:** 2026-07-04  
**Branch:** `feature/inventory-rm-import`  
**Scope:** `lib/get.file.ts` + 4 import modules (suppliers, fragrance, fg, rm)  
**Status:** Approved — pending implementation plan

---

## Problem

All 4 import modules (suppliers, suppliers/fragrance, inventory/fg, inventory/rm) use `ParseXLSX`
and inline XLSX MIME validation in controllers. `lib/get.file.ts` and `lib/csv.ts` exist but are
never used. This contradicts the project standard: CSV is the canonical import format.

Symptoms:
- `lib/get.file.ts` says `"File CSV wajib dilampirkan"` but no module calls it
- `lib/csv.ts` (`ParseCSV`) exists but is unused across all import modules
- Controllers duplicate file-validation logic (MIME check, size check) independently

---

## Goals

1. Migrate all 4 import modules to accept CSV (not XLSX)
2. Centralize file validation in `GetUploadedFile` (MIME + size)
3. Keep all existing import logic unchanged (supplier-by-code, getOrCreate unit/category, bulk upsert, worker, lock pattern — all stay)
4. Fix inconsistency: FG controller logs activity on `previewHandler` (preview is not a DB mutation — logActivity belongs on `executeHandler` only)

---

## Out of Scope

- Logic changes to any import pipeline (supplier matching, getOrCreate patterns, bulk upsert SQL)
- Adding new columns to RM import schema (`source`, `country` — rejected, supplier stays by CODE)
- Export module changes
- Sheet sync changes

---

## Architecture

No structural change. Same folder layout, same endpoints, same BullMQ pattern. Only the file ingestion path changes:

```
Before:  Controller inline (parseBody + MIME + size) → ParseXLSX (async) → string[][]
After:   GetUploadedFile(c) → ParseCSV (sync) → string[][]
```

---

## Layer 1 — `lib/get.file.ts` (enhanced)

Add size limit and CSV MIME validation. Current implementation has neither.

```ts
export const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_CSV_MIME = [
    "text/csv",
    "application/csv",
    "text/plain",
    "application/octet-stream", // some OS/browsers send this for .csv
];

export async function GetUploadedFile(c: Context): Promise<Buffer> {
    const contentType = c.req.header("content-type") ?? "";
    if (!contentType.includes("multipart/form-data")) {
        throw new BadRequestError("File CSV wajib dilampirkan");
    }
    const formData = await c.req.formData();
    const file = formData.get("file");
    if (!file || !(file instanceof File)) {
        throw new BadRequestError("File CSV wajib dilampirkan");
    }
    if (!ALLOWED_CSV_MIME.includes(file.type)) {
        throw new BadRequestError("Format file tidak valid. Hanya .csv yang diterima");
    }
    if (file.size > MAX_FILE_BYTES) {
        throw new BadRequestError("Ukuran file melebihi batas 10 MB");
    }
    return Buffer.from(await file.arrayBuffer());
}
```

`MAX_ROWS` per-module limit stays in each service (suppliers=10k, rm=10k; fg has no row cap check — not added in this PR). Only file-level guards live here.

---

## Layer 2 — Controllers (4 files)

Pattern for all 4:

```ts
// BEFORE
export const previewHandler = async (c: Context) => {
    const body = await c.req.parseBody();
    const file = body["file"];
    if (!file || !(file instanceof File)) throw new BadRequestError(...);
    if (!ALLOWED_XLSX_MIME.includes(file.type)) throw new BadRequestError(...);  // remove
    if (file.size > MAX_FILE_BYTES) throw new BadRequestError(...);               // remove
    const buffer = Buffer.from(await file.arrayBuffer());
    const data = await importService.preview(buffer);
    return sendSuccess(c, data, 201);
};

// AFTER
export const previewHandler = async (c: Context) => {
    const buffer = await GetUploadedFile(c);
    const data = await importService.preview(buffer);
    return sendSuccess(c, data, 201);
};
```

**FG controller additional fix:** remove `logActivity` from `previewHandler` (preview creates
Redis cache only — not a DB mutation; only `executeHandler` should log per SOP R002).

---

## Layer 3 — Services (4 files)

```ts
// BEFORE
import { ParseXLSX } from "../../../../lib/excel.js";
const rawRows = await ParseXLSX(buffer);

// AFTER
import { ParseCSV } from "../../../../lib/csv.js";
const rawRows = ParseCSV(buffer);  // sync — no await
```

`ParseCSV` and `ParseXLSX` both return `string[][]` — all downstream logic (header check, `colIdx`,
row iteration, Zod parse per row) is unchanged.

---

## Affected Files

| File | Change |
|------|--------|
| `src/lib/get.file.ts` | Add `MAX_FILE_BYTES`, CSV MIME check, size check |
| `src/modules/application/suppliers/import/import.controller.ts` | `GetUploadedFile(c)` — drop inline validation |
| `src/modules/application/suppliers/import/import.service.ts` | `ParseCSV` — drop `await` |
| `src/modules/application/suppliers/fragrance/import/import.controller.ts` | `GetUploadedFile(c)` — drop inline validation |
| `src/modules/application/suppliers/fragrance/import/import.service.ts` | `ParseCSV` — drop `await` |
| `src/modules/application/inventory/fg/import/import.controller.ts` | `GetUploadedFile(c)` + remove `logActivity` from preview |
| `src/modules/application/inventory/fg/import/import.service.ts` | `ParseCSV` — drop `await` |
| `src/modules/application/inventory/rm/import/import.controller.ts` | `GetUploadedFile(c)` — drop inline validation |
| `src/modules/application/inventory/rm/import/import.service.ts` | `ParseCSV` — drop `await` |

Total: **9 files**. No schema, no Prisma model, no worker, no route changes.

---

## Tests

Test files that buffer XLSX data or mock `ParseXLSX` need to be updated:

| Test file | Required update |
|-----------|-----------------|
| `src/test/inventory/rm/import/import.service.test.ts` | Feed CSV buffer instead of XLSX; mock `ParseCSV` if needed |
| `src/test/inventory/fg/import/import.*.test.ts` | Same |
| `src/test/suppliers/import/import.service.test.ts` | Same |
| `src/test/suppliers/fragrance/import/import.service.test.ts` | Same |

Existing coverage requirements unchanged (preview happy/invalid, execute lock 409, no cache 400,
status 404, upload >MAX_ROWS 413).

---

## Error Catalog (updated messages)

| HTTP | Trigger | Message |
|------|---------|---------|
| 400 | Wrong file type | `"Format file tidak valid. Hanya .csv yang diterima"` |
| 400 | No file uploaded | `"File CSV wajib dilampirkan"` |
| 400 | Non-multipart request | `"File CSV wajib dilampirkan"` |
| 413 | File > 10 MB | `"Ukuran file melebihi batas 10 MB"` |
| 413 | Rows > MAX_ROWS | unchanged per module |

---

## SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema 4-pair + Iron Law (R005) | Yes | No schema changes — all existing exports remain compliant |
| Mutation handler logActivity (R002) | Yes | executeHandler in all 4 modules already calls logActivity ✓; FG previewHandler logActivity removed (not a DB mutation) |
| ≥2 mutations → $transaction (R003) | Yes | Worker chunked $transaction unchanged ✓ |
| Single mutation try/catch (R007) | N/A | Import pipeline bulk — not applicable |
| ApiResponse not c.json (R004) | Yes | All controllers use sendSuccess ✓ |
| Route default export (R006) | Yes | All import.route.ts already default-export ✓ |
| DB isolation — only service touches prisma (D1) | Yes | Controllers do not touch prisma ✓ |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | No structural change; GetUploadedFile is lib — no module import ✓ |
| Index design (backend-database) | N/A | No model changes |
| Raw SQL safety (backend-service §B) | Yes | Prisma.sql + Prisma.join unchanged ✓ |
| HTTP status codes (backend-controller-routes) | Yes | 201/202/200/4xx unchanged ✓ |
| Type safety — no any (backend-type-safety) | Yes | ParseCSV returns string[][] explicit; GetUploadedFile returns Buffer ✓ |
| Testing — unit + integration (backend-testing) | Yes | 4 test files updated to CSV buffers |
| Import pipeline (backend-import-pipeline) | Yes | Lock/queue/worker/chunk pattern unchanged ✓ |
| Export CSV (backend-export-csv) | N/A | Export not touched |
