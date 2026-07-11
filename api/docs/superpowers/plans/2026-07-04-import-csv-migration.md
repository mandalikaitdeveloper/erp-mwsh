# Import Pipeline CSV Migration — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Migrate all 4 import modules from XLSX → CSV by hardening `GetUploadedFile` and replacing `ParseXLSX` with `ParseCSV` across controllers, services, and tests.

**Architecture:** Centralize file validation (MIME + size) in `lib/get.file.ts`; each import controller calls `GetUploadedFile(c)` instead of inline validation; each import service calls `ParseCSV(buffer)` (sync) instead of `await ParseXLSX(buffer)` (async). No pipeline logic changes.

**Tech Stack:** Bun, Hono, Prisma v6, BullMQ, `csv-parse/sync` (already installed), `bun test` + `spyOn` from `bun:test`

## Global Constraints

- `bun test` only — never vitest/jest
- `spyOn` from `bun:test` — never `vi.spyOn`
- `ParseCSV` is sync — no `await`
- `GetUploadedFile` is the ONLY place that validates MIME type and file size
- No pipeline logic changes: supplier-by-CODE, getOrCreate unit/category, bulk upsert, worker, lock — all untouched
- `sendSuccess` not `c.json`; `requirePerm` on every route
- Spec: `docs/superpowers/specs/2026-07-04-import-csv-migration-design.md`

---

## File Map

| File | Action | Summary |
|------|--------|---------|
| `src/lib/get.file.ts` | **Modify** | Add `MAX_FILE_BYTES`, CSV MIME check, size guard |
| `src/modules/application/suppliers/import/import.controller.ts` | **Modify** | Drop inline XLSX validation → `GetUploadedFile(c)` |
| `src/modules/application/suppliers/import/import.service.ts` | **Modify** | `ParseXLSX` → `ParseCSV` (remove `await`) |
| `src/test/suppliers/import/import.service.test.ts` | **Modify** | Mock `csv.ParseCSV` (sync) instead of `excel.ParseXLSX` |
| `src/modules/application/suppliers/fragrance/import/import.controller.ts` | **Modify** | Drop inline XLSX validation → `GetUploadedFile(c)` |
| `src/modules/application/suppliers/fragrance/import/import.service.ts` | **Modify** | `ParseXLSX` → `ParseCSV` (remove `await`) |
| `src/test/suppliers/fragrance/import/import.service.test.ts` | **Modify** | Mock `csv.ParseCSV` (sync) instead of `excel.ParseXLSX` |
| `src/modules/application/inventory/fg/import/import.controller.ts` | **Modify** | `GetUploadedFile(c)` + remove `logActivity` from `previewHandler` |
| `src/modules/application/inventory/fg/import/import.service.ts` | **Modify** | `ParseXLSX` → `ParseCSV` (remove `await`) |
| `src/test/inventory/fg/import/import.service.test.ts` | **Modify** | Mock `csv.ParseCSV` (sync); fix `vi.spyOn` → `spyOn` from `bun:test` |
| `src/modules/application/inventory/rm/import/import.controller.ts` | **Modify** | Drop inline XLSX validation → `GetUploadedFile(c)` |
| `src/modules/application/inventory/rm/import/import.service.ts` | **Modify** | `ParseXLSX` → `ParseCSV` (remove `await`) |
| `src/test/inventory/rm/import/import.service.test.ts` | **Modify** | Mock `csv.ParseCSV` (sync) instead of `excel.ParseXLSX` |

---

## Task 1: Harden `lib/get.file.ts`

**Files:**
- Modify: `src/lib/get.file.ts`

**Interfaces:**
- Produces: `GetUploadedFile(c: Context): Promise<Buffer>` + `MAX_FILE_BYTES: number` (used by all 4 controllers in Tasks 2–5)

- [ ] **Step 1: Read current file**

  ```bash
  cat src/lib/get.file.ts
  ```

- [ ] **Step 2: Replace full file content**

  ```ts
  // src/lib/get.file.ts
  import type { Context } from "hono";
  import { BadRequestError } from "./errors.js";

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

- [ ] **Step 3: Type-check**

  ```bash
  cd api && rtk tsc --noEmit
  ```

  Expected: no new errors on `src/lib/get.file.ts`

- [ ] **Step 4: Commit**

  ```bash
  rtk git add src/lib/get.file.ts
  rtk git commit -m "feat(lib): harden GetUploadedFile — CSV MIME + 10MB size guard"
  ```

---

## Task 2: Migrate `suppliers/import` to CSV

**Files:**
- Modify: `src/modules/application/suppliers/import/import.controller.ts`
- Modify: `src/modules/application/suppliers/import/import.service.ts`
- Modify: `src/test/suppliers/import/import.service.test.ts`

**Interfaces:**
- Consumes: `GetUploadedFile(c)` from Task 1
- Produces: unchanged — `preview(buffer)` still takes `Buffer`

- [ ] **Step 1: Update controller**

  Replace the entire `previewHandler` function and remove unused consts. Full new controller:

  ```ts
  // src/modules/application/suppliers/import/import.controller.ts
  import type { Context } from "hono";
  import { sendSuccess } from "../../../../lib/api.response.js";
  import { getValidated } from "../../../../lib/validator.js";
  import { logActivity } from "../../../../lib/activity-logger.js";
  import { GetUploadedFile } from "../../../../lib/get.file.js";
  import * as importService from "./import.service.js";
  import type { RequestSupplierImportDTO, ParamSupplierImportDTO } from "./import.schema.js";

  export const previewHandler = async (c: Context) => {
      const buffer = await GetUploadedFile(c);
      const data = await importService.preview(buffer);
      return sendSuccess(c, data, 201);
  };

  export const getPreviewHandler = async (c: Context) => {
      const { import_id } = getValidated<ParamSupplierImportDTO>(c, "param");
      const data = await importService.getPreview(import_id);
      return sendSuccess(c, data, 200);
  };

  export const executeHandler = async (c: Context) => {
      const { import_id, mode } = getValidated<RequestSupplierImportDTO>(c, "json");
      const data = await importService.execute(import_id, mode ?? "update");
      await logActivity(c, "CREATE", `Enqueued supplier import ${import_id} mode=${mode ?? "update"}`);
      return sendSuccess(c, data, 202);
  };

  export const getStatusHandler = async (c: Context) => {
      const { import_id } = getValidated<ParamSupplierImportDTO>(c, "param");
      const data = await importService.getStatus(import_id);
      return sendSuccess(c, data, 200);
  };
  ```

- [ ] **Step 2: Update service — swap parser**

  In `src/modules/application/suppliers/import/import.service.ts`:

  Replace:
  ```ts
  import { ParseXLSX } from "../../../../lib/excel.js";
  ```
  With:
  ```ts
  import { ParseCSV } from "../../../../lib/csv.js";
  ```

  Replace (line ~28):
  ```ts
  const rawRows = await ParseXLSX(buffer);
  ```
  With:
  ```ts
  const rawRows = ParseCSV(buffer);
  ```

- [ ] **Step 3: Update test — swap mock from async XLSX to sync CSV**

  In `src/test/suppliers/import/import.service.test.ts`:

  Replace:
  ```ts
  import * as excel from "../../../lib/excel.js";
  ```
  With:
  ```ts
  import * as csv from "../../../lib/csv.js";
  ```

  Replace all `spyOn(excel, "ParseXLSX").mockRestore()` with:
  ```ts
  spyOn(csv, "ParseCSV").mockRestore();
  ```

  Replace all `spyOn(excel, "ParseXLSX").mockResolvedValueOnce(mockRows)` with:
  ```ts
  spyOn(csv, "ParseCSV").mockReturnValueOnce(mockRows);
  ```

  Note: `ParseCSV` is **sync** → `mockReturnValueOnce` (not `mockResolvedValueOnce`).

- [ ] **Step 4: Run tests**

  ```bash
  cd api && bun test src/test/suppliers/import/import.service.test.ts
  ```

  Expected: all tests pass

- [ ] **Step 5: Type-check**

  ```bash
  rtk tsc --noEmit
  ```

- [ ] **Step 6: Commit**

  ```bash
  rtk git add src/modules/application/suppliers/import/import.controller.ts src/modules/application/suppliers/import/import.service.ts src/test/suppliers/import/import.service.test.ts
  rtk git commit -m "feat(suppliers/import): migrate XLSX → CSV pipeline"
  ```

---

## Task 3: Migrate `suppliers/fragrance/import` to CSV

**Files:**
- Modify: `src/modules/application/suppliers/fragrance/import/import.controller.ts`
- Modify: `src/modules/application/suppliers/fragrance/import/import.service.ts`
- Modify: `src/test/suppliers/fragrance/import/import.service.test.ts`

**Interfaces:**
- Consumes: `GetUploadedFile(c)` from Task 1
- Produces: unchanged

- [ ] **Step 1: Update controller**

  Full new controller (note: `../../../../../lib/` — one level deeper than suppliers/import):

  ```ts
  // src/modules/application/suppliers/fragrance/import/import.controller.ts
  import type { Context } from "hono";
  import { sendSuccess } from "../../../../../lib/api.response.js";
  import { getValidated } from "../../../../../lib/validator.js";
  import { logActivity } from "../../../../../lib/activity-logger.js";
  import { GetUploadedFile } from "../../../../../lib/get.file.js";
  import * as importService from "./import.service.js";
  import type { RequestSupplierImportDTO, ParamSupplierImportDTO } from "./import.schema.js";

  export const previewHandler = async (c: Context) => {
      const buffer = await GetUploadedFile(c);
      const data = await importService.preview(buffer);
      return sendSuccess(c, data, 201);
  };

  export const getPreviewHandler = async (c: Context) => {
      const { import_id } = getValidated<ParamSupplierImportDTO>(c, "param");
      const data = await importService.getPreview(import_id);
      return sendSuccess(c, data, 200);
  };

  export const executeHandler = async (c: Context) => {
      const { import_id, mode } = getValidated<RequestSupplierImportDTO>(c, "json");
      const data = await importService.execute(import_id, mode ?? "update");
      await logActivity(c, "CREATE", `Enqueued supplier fragrance import ${import_id} mode=${mode ?? "update"}`);
      return sendSuccess(c, data, 202);
  };

  export const getStatusHandler = async (c: Context) => {
      const { import_id } = getValidated<ParamSupplierImportDTO>(c, "param");
      const data = await importService.getStatus(import_id);
      return sendSuccess(c, data, 200);
  };
  ```

- [ ] **Step 2: Update service — swap parser**

  In `src/modules/application/suppliers/fragrance/import/import.service.ts`:

  Replace:
  ```ts
  import { ParseXLSX } from "../../../../../lib/excel.js";
  ```
  With:
  ```ts
  import { ParseCSV } from "../../../../../lib/csv.js";
  ```

  Replace:
  ```ts
  const rawRows = await ParseXLSX(buffer);
  ```
  With:
  ```ts
  const rawRows = ParseCSV(buffer);
  ```

- [ ] **Step 3: Update test — swap mock**

  In `src/test/suppliers/fragrance/import/import.service.test.ts`:

  Replace:
  ```ts
  import * as excel from "../../../../lib/excel.js";
  ```
  With:
  ```ts
  import * as csv from "../../../../lib/csv.js";
  ```

  Replace all `spyOn(excel, "ParseXLSX").mockRestore()` with:
  ```ts
  spyOn(csv, "ParseCSV").mockRestore();
  ```

  Replace all `spyOn(excel, "ParseXLSX").mockResolvedValueOnce(mockRows)` with:
  ```ts
  spyOn(csv, "ParseCSV").mockReturnValueOnce(mockRows);
  ```

- [ ] **Step 4: Run tests**

  ```bash
  cd api && bun test src/test/suppliers/fragrance/import/import.service.test.ts
  ```

  Expected: all tests pass

- [ ] **Step 5: Type-check**

  ```bash
  rtk tsc --noEmit
  ```

- [ ] **Step 6: Commit**

  ```bash
  rtk git add src/modules/application/suppliers/fragrance/import/import.controller.ts src/modules/application/suppliers/fragrance/import/import.service.ts src/test/suppliers/fragrance/import/import.service.test.ts
  rtk git commit -m "feat(suppliers/fragrance/import): migrate XLSX → CSV pipeline"
  ```

---

## Task 4: Migrate `inventory/fg/import` to CSV + fix two pre-existing bugs

**Files:**
- Modify: `src/modules/application/inventory/fg/import/import.controller.ts`
- Modify: `src/modules/application/inventory/fg/import/import.service.ts`
- Modify: `src/test/inventory/fg/import/import.service.test.ts`

**Pre-existing bugs fixed in this task:**
1. `previewHandler` calls `logActivity` — preview creates Redis cache only, not a DB mutation. SOP R002 requires logActivity on DB mutations only. Remove it.
2. FG test uses `vi.spyOn` (vitest API) instead of `spyOn` from `bun:test`. Fix all occurrences.

**Interfaces:**
- Consumes: `GetUploadedFile(c)` from Task 1
- Produces: unchanged

- [ ] **Step 1: Update controller — GetUploadedFile + remove logActivity from preview**

  ```ts
  // src/modules/application/inventory/fg/import/import.controller.ts
  import type { Context } from "hono";
  import { sendSuccess } from "../../../../../lib/api.response.js";
  import { getValidated } from "../../../../../lib/validator.js";
  import { logActivity } from "../../../../../lib/activity-logger.js";
  import { GetUploadedFile } from "../../../../../lib/get.file.js";
  import * as importService from "./import.service.js";
  import type { RequestFGImportDTO, ParamFGImportDTO } from "./import.schema.js";

  export const previewHandler = async (c: Context) => {
      const buffer = await GetUploadedFile(c);
      const data = await importService.preview(buffer);
      return sendSuccess(c, data, 201);
  };

  export const getPreviewHandler = async (c: Context) => {
      const { import_id } = getValidated<ParamFGImportDTO>(c, "param");
      const data = await importService.getPreview(import_id);
      return sendSuccess(c, data, 200);
  };

  export const executeHandler = async (c: Context) => {
      const { import_id, mode } = getValidated<RequestFGImportDTO>(c, "json");
      const data = await importService.execute(import_id, mode ?? "update");
      await logActivity(c, "CREATE", `Enqueued FG import ${import_id} in mode ${mode ?? "update"}`);
      return sendSuccess(c, data, 202);
  };

  export const getStatusHandler = async (c: Context) => {
      const { import_id } = getValidated<ParamFGImportDTO>(c, "param");
      const data = await importService.getStatus(import_id);
      return sendSuccess(c, data, 200);
  };
  ```

- [ ] **Step 2: Update service — swap parser**

  In `src/modules/application/inventory/fg/import/import.service.ts`:

  Replace:
  ```ts
  import { ParseXLSX } from "../../../../../lib/excel.js";
  ```
  With:
  ```ts
  import { ParseCSV } from "../../../../../lib/csv.js";
  ```

  Replace:
  ```ts
  const rawRows = await ParseXLSX(buffer);
  ```
  With:
  ```ts
  const rawRows = ParseCSV(buffer);
  ```

- [ ] **Step 3: Update test — swap mock + fix vi.spyOn → spyOn**

  In `src/test/inventory/fg/import/import.service.test.ts`:

  At the top, add `spyOn` import from `bun:test` (check if already imported; add if not):
  ```ts
  import { describe, expect, test, beforeEach, spyOn } from "bun:test";
  ```

  Replace:
  ```ts
  import * as excel from "../../../../lib/excel.js";
  ```
  With:
  ```ts
  import * as csv from "../../../../lib/csv.js";
  ```

  Replace all `vi.spyOn(excel, "ParseXLSX").mockResolvedValueOnce(mockRows)` with:
  ```ts
  spyOn(csv, "ParseCSV").mockReturnValueOnce(mockRows);
  ```

  Replace all `vi.spyOn(excel, "ParseXLSX").mockRestore()` (in `beforeEach`) with:
  ```ts
  spyOn(csv, "ParseCSV").mockRestore();
  ```

  Replace all other `vi.spyOn(...)` with `spyOn(...)` (remove the `vi.` prefix throughout the file).

  Remove any `import { vi } from "vitest"` or `import * as vitest` lines if present.

- [ ] **Step 4: Run tests**

  ```bash
  cd api && bun test src/test/inventory/fg/import/import.service.test.ts
  ```

  Expected: all tests pass

- [ ] **Step 5: Type-check**

  ```bash
  rtk tsc --noEmit
  ```

- [ ] **Step 6: Commit**

  ```bash
  rtk git add src/modules/application/inventory/fg/import/import.controller.ts src/modules/application/inventory/fg/import/import.service.ts src/test/inventory/fg/import/import.service.test.ts
  rtk git commit -m "feat(inventory/fg/import): migrate XLSX → CSV; fix logActivity on preview; fix vi.spyOn"
  ```

---

## Task 5: Migrate `inventory/rm/import` to CSV

**Files:**
- Modify: `src/modules/application/inventory/rm/import/import.controller.ts`
- Modify: `src/modules/application/inventory/rm/import/import.service.ts`
- Modify: `src/test/inventory/rm/import/import.service.test.ts`

**Interfaces:**
- Consumes: `GetUploadedFile(c)` from Task 1
- Produces: unchanged — all RM import logic (supplier-by-CODE, getOrCreate unit/category, bulk upsert, worker) stays exactly the same

- [ ] **Step 1: Update controller**

  ```ts
  // src/modules/application/inventory/rm/import/import.controller.ts
  import type { Context } from "hono";
  import { sendSuccess } from "../../../../../lib/api.response.js";
  import { getValidated } from "../../../../../lib/validator.js";
  import { logActivity } from "../../../../../lib/activity-logger.js";
  import { GetUploadedFile } from "../../../../../lib/get.file.js";
  import * as importService from "./import.service.js";
  import type { RequestExecuteRMImportDTO, ParamRMImportDTO } from "./import.schema.js";

  export const previewHandler = async (c: Context) => {
      const buffer = await GetUploadedFile(c);
      const data = await importService.preview(buffer);
      return sendSuccess(c, data, 201);
  };

  export const getPreviewHandler = async (c: Context) => {
      const { import_id } = getValidated<ParamRMImportDTO>(c, "param");
      const data = await importService.getPreview(import_id);
      return sendSuccess(c, data, 200);
  };

  export const executeHandler = async (c: Context) => {
      const { import_id, mode } = getValidated<RequestExecuteRMImportDTO>(c, "json");
      const data = await importService.execute(import_id, mode ?? "update");
      await logActivity(c, "CREATE", `Enqueued RM import ${import_id} in mode ${mode ?? "update"}`);
      return sendSuccess(c, data, 202);
  };

  export const getStatusHandler = async (c: Context) => {
      const { import_id } = getValidated<ParamRMImportDTO>(c, "param");
      const data = await importService.getStatus(import_id);
      return sendSuccess(c, data, 200);
  };
  ```

- [ ] **Step 2: Update service — swap parser**

  In `src/modules/application/inventory/rm/import/import.service.ts`:

  Replace:
  ```ts
  import { ParseXLSX } from "../../../../../lib/excel.js";
  ```
  With:
  ```ts
  import { ParseCSV } from "../../../../../lib/csv.js";
  ```

  Replace:
  ```ts
  const rawRows = await ParseXLSX(buffer);
  ```
  With:
  ```ts
  const rawRows = ParseCSV(buffer);
  ```

- [ ] **Step 3: Update test — swap mock**

  In `src/test/inventory/rm/import/import.service.test.ts`:

  Replace:
  ```ts
  import * as excel from "../../../../lib/excel.js";
  ```
  With:
  ```ts
  import * as csv from "../../../../lib/csv.js";
  ```

  Replace all `spyOn(excel, "ParseXLSX").mockRestore()` with:
  ```ts
  spyOn(csv, "ParseCSV").mockRestore();
  ```

  Replace all `spyOn(excel, "ParseXLSX").mockResolvedValueOnce(mockRows)` with:
  ```ts
  spyOn(csv, "ParseCSV").mockReturnValueOnce(mockRows);
  ```

- [ ] **Step 4: Run tests**

  ```bash
  cd api && bun test src/test/inventory/rm/import/import.service.test.ts
  ```

  Expected: all tests pass

- [ ] **Step 5: Run full test suite to confirm no regressions**

  ```bash
  cd api && bun test
  ```

  Expected: all existing tests pass

- [ ] **Step 6: Final type-check**

  ```bash
  rtk tsc --noEmit
  ```

  Expected: clean (0 errors)

- [ ] **Step 7: Commit**

  ```bash
  rtk git add src/modules/application/inventory/rm/import/import.controller.ts src/modules/application/inventory/rm/import/import.service.ts src/test/inventory/rm/import/import.service.test.ts
  rtk git commit -m "feat(inventory/rm/import): migrate XLSX → CSV pipeline"
  ```

---

## Post-Plan Self-Review

### Spec Coverage Check

| Spec section | Covered by |
|---|---|
| `lib/get.file.ts` — MAX_FILE_BYTES, CSV MIME, size check | Task 1 |
| `suppliers/import` controller + service + test | Task 2 |
| `suppliers/fragrance/import` controller + service + test | Task 3 |
| `inventory/fg/import` controller + service + test + remove logActivity from preview | Task 4 |
| `inventory/rm/import` controller + service + test | Task 5 |
| Error messages (format invalid, file missing, size exceeded) | Task 1 — in `GetUploadedFile` |
| No schema / route / worker changes | Confirmed — none of those files appear in file map |

### Type Consistency Check

- `GetUploadedFile(c: Context): Promise<Buffer>` — defined Task 1, consumed identically in Tasks 2–5 ✓
- `ParseCSV(buffer: Buffer): string[][]` — sync, no `await` in all 4 services ✓
- `spyOn(csv, "ParseCSV").mockReturnValueOnce(mockRows)` — consistent naming across all 4 tests ✓

### Placeholder Scan

No TBD, TODO, or vague steps found.
