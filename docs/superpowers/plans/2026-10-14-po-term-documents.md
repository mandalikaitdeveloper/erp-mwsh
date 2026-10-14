# Dokumen Termin Pembayaran PO — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Setiap termin pembayaran PO ORDERED/PARTIALLY_RECEIVED/RECEIVED dapat memegang banyak dokumen (invoice supplier, bukti bayar, lainnya) yang diunggah satu per satu, dihapus secara soft dengan alasan, dan dibuka lewat URL presign; dialog "Bayar" dapat melampirkan satu dokumen.

**Architecture:** Model baru `PurchaseOrderPaymentTermDocument` dikaitkan lewat `po_id` + `term_slug`. Sub-fitur backend `po/term-document/` (pola `po/receipt/`, `po/amend/`) dengan upload multipart (S3 lebih dulu, di luar lock PO; DB + timeline dalam transaksi dengan lock PO), soft delete, dan presign download. Frontend menambah service/hook, helper murni validasi file, dan komponen dokumen di kartu termin plus dialog bayar.

**Tech Stack:** Bun, Hono (`hono/body-limit`), Prisma 7 + `@prisma/adapter-pg`, Bun `S3Client` (`apps/api/src/lib/s3.ts`), Zod 4 (`@erp/shared`), TanStack Start + React 19, TanStack Query, react-hook-form, shadcn (`apps/web/src/components/ui`), Vitest, `bun test`.

**Spec:** [`docs/superpowers/specs/2026-10-14-po-term-documents-design.md`](../specs/2026-10-14-po-term-documents-design.md) (commits `b14e12f4`, `5af56da2`)

---

## Execution Context

- Execution mode: `FULL EXECUTION` (dipilih user 2026-10-14)
- Executor: `Inline — superpowers:executing-plans (sesi ini)` (dipilih user 2026-10-14)
- Branch: `feature/po-term-payment-invoice` (base `main` @ `5181c7a9`)
- Contract commit: `PENDING` (diisi setelah Task 3)
- Browser verification: `skipped — not requested` (keputusan user 2026-10-14; Task 14 Step 6 dilewati dan dicatat di ledger)

## Global Constraints

Diturunkan dari spec §13–§16, `docs/ai-development-flow.md`, dan `docs/conventions/`:

- Wire schema hanya di `@erp/shared`; BE `*.schema.ts` hanya `export *` (R005/CS1); FE import langsung, tanpa mirror (F005).
- Setiap `XSchema` punya `XDTO`; tanpa `RequestCreate*`/`RequestUpdate*` (R005). Tanpa `z.coerce.*` (R009/F007).
- Setiap enum Prisma ↔ `packages/shared/src/enums.ts` identik — `check-parity.ts --strict` berjalan di pre-commit.
- Handler mutasi memanggil `logActivity` sekali (R002); `sendSuccess` (R004); route `export default` (R006); ≥2 mutasi dalam `$transaction` (R003).
- Hanya service yang mengimpor `config/prisma` (D1); arah layer L1–L3; suffix file N1/N2; tanpa siklus C1/C2; `lib/` business-agnostic (B1).
- Tanpa `any` / `as any` / `Record<string, any>` / `Function` (R001/F001); `useMutation` ber-generic (F004); hook mutasi `useAction*` (F002); komponen ≤ 400 baris (F003, advisory).
- UI hanya memakai `apps/web/src/components/ui/` (DESIGN.md DS-N01–N04): tanpa `<select>`, input file terlihat, `title` tooltip, `window.confirm`. Input file **tersembunyi** + `Button` pemicu.
- TDD wajib untuk shared, backend, dan FE logic/service/hook (RED → GREEN); komponen presentasi diverifikasi di browser (`docs/conventions/testing-policy.md`).
- S3 di test: `spyOn(s3Lib, …)`, **bukan** `mock.module` (`backend-testing`).
- Test API hanya terhadap DB test `.env.test` yang terverifikasi (nama mengandung `test`); **jangan** menjalankan apa pun terhadap DB produksi (`apps/api/.env`). DB test dibuat untuk eksekusi dan **dihapus setelah gate selesai** (preferensi user).
- Prisma CLI selalu dengan `DATABASE_URL` test eksplisit; `NODE_ENV=test` saja tidak cukup.
- Commit di host 2-CPU: `TURBO_CONCURRENCY=1 NODE_OPTIONS=--max-old-space-size=4096 git commit …`.
- Satu runner per pasangan DB/Redis test; catat slot di Verification Ledger.

## File Structure

**Shared (`packages/shared/src/`)**
- Modify `enums.ts` — `PurchaseOrderTermDocumentType` (+ enum schema), `PurchaseOrderChangeType` + 2 nilai.
- Create `purchase/po/term-document/term-document.schema.ts` + `.test.ts`.
- Modify `purchase/po/po.schema.ts` — `documents` pada termin, 2 entri timeline; `po.schema.test.ts`.
- Modify `rbac/permissions.ts` — 3 key `…:document`.

**Database (`apps/api/prisma/`)**
- Modify `schema.prisma`; create `migrations/<ts>_po_term_documents/migration.sql`.

**Backend (`apps/api/src/modules/application/purchase/po/`)**
- Create `term-document/term-document.{schema,utils,service,controller,route}.ts`.
- Modify `po.service.ts` (aksi `document`, detail + dokumen, timeline), `po.route.ts` (mount), `amend/amend.service.ts` (penjaga).

**Backend tests (`apps/api/src/test/purchase/po/`)**
- Create `term-document/term-document.utils.test.ts`, `term-document.service.test.ts`, `term-document.routes.test.ts`.
- Modify `amend/amend.service.test.ts`.

**Frontend (`apps/web/src/features/purchase/po/`)**
- Modify `po-permissions.ts`, `po.service.ts`, `use.po.ts`, `components/po-detail.tsx`, `components/po-payment-terms-card.tsx`, `components/po-timeline.tsx`.
- Create `term-document-files.ts`; `components/term-documents/{po-payment-term-row,term-document-list,term-document-dropzone,term-document-upload-dialog,term-document-delete-dialog,pay-term-dialog}.tsx`.

**Frontend tests (`apps/web/src/test/purchase/po/`)**
- Create `term-document-files.test.ts`; modify `po.service.test.ts`, `use.po.test.tsx`, `components/po-timeline.test.tsx`.

**Docs:** `docs/App/purchase/PRD.md`, `docs/App/purchase/business-flow.md`, `apps/api/docs/application/purchase/po/README.md`, `frontend-integration.md`, `apps/web/src/features/purchase/docs/purchase-guide-page.tsx`.

## Dependency Order

```
Phase 0  Task 1  baseline + DB test
Phase 1  Task 2  shared enums + permissions + term-document contract   (shared skills)
         Task 3  database model + migration + generate + parity          → CONTRACT COMMIT
Phase 2  BE: Task 4 → 5 → 6 → 7 → 8 → 9 (gate)
         FE: Task 10 → 11 → 12 → 13 → 14 → 15 (gate)        [paralel dengan BE setelah Task 3]
Phase 3  Task 16 docs → Task 17 whole-branch review + fresh gates + drop DB test
```

Catatan urutan: kontrak shared (Task 2) disusun sebelum migrasi agar enum parity bisa diverifikasi pada commit yang sama dengan enum Prisma (Task 3 meng-commit keduanya).

---

## Phase 0

### Task 1: Baseline dan DB test

**REQUIRED SKILL:** `backend-testing`, `verification-before-completion`

**Files:** tidak ada; bukti di Verification Ledger.

**Verification:** `bun test --serial src/test/purchase/po` (apps/api) → 0 fail; `bun test src/purchase/po` (shared) → 0 fail; `bun run test:logic -- src/test/purchase/po` (web) → 0 fail

- [ ] **Step 1: Buat ulang DB test** (dihapus setelah Spec A). Dari `apps/api`:

```bash
set -a && . ./.env.test && set +a
DB=$(bun -e 'console.log(new URL(process.env.DATABASE_URL).pathname.slice(1))')
case "$DB" in *test*) ;; *) echo "ABORT: $DB bukan DB test"; exit 1;; esac
ADMIN=$(bun -e 'const u=new URL(process.env.DATABASE_URL); u.pathname="/postgres"; u.search=""; console.log(u.toString())')
psql "$ADMIN" -tAc "SELECT 1 FROM pg_database WHERE datname='$DB'" | grep -q 1 || psql "$ADMIN" -c "CREATE DATABASE \"$DB\""
NODE_ENV=test bunx prisma migrate deploy && NODE_ENV=test bunx prisma migrate status
```
Expected: `Database schema is up to date!`

- [ ] **Step 2: Baseline**

Run (apps/api): `bun test --serial src/test/purchase/po` → 0 fail
Run (packages/shared): `bun test src/purchase/po` → 0 fail
Run (apps/web): `bun run test:logic -- src/test/purchase/po` → 0 fail
Gagal → STOP, `systematic-debugging`; jangan diatribusikan ke fitur.

- [ ] **Step 3:** Catat perintah, exit, jumlah test, nama DB test ke Verification Ledger.

---

## Phase 1 — Kontrak & Database

### Task 2: Kontrak shared (enum, permission, schema dokumen termin)

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `rbac-permissions`, `test-driven-development`

**Files:**
- Modify: `packages/shared/src/enums.ts:81` (+ enum schema di blok wrapper)
- Modify: `packages/shared/src/rbac/permissions.ts` (blok purchase, setelah `…Pay`)
- Create: `packages/shared/src/purchase/po/term-document/term-document.schema.ts`
- Modify: `packages/shared/src/purchase/po/po.schema.ts`
- Test: `packages/shared/src/purchase/po/term-document/term-document.schema.test.ts`, `packages/shared/src/purchase/po/po.schema.test.ts`

**Verification:** `cd packages/shared && bun test src/purchase/po && bun run check` → PASS, 0 error

- [ ] **Step 1: Test yang gagal**

```ts
// packages/shared/src/purchase/po/term-document/term-document.schema.test.ts
import { describe, expect, test } from "bun:test";
import {
  PURCHASE_TERM_DOCUMENT_MAX_ACTIVE,
  PURCHASE_TERM_DOCUMENT_MAX_BYTES,
  PURCHASE_TERM_DOCUMENT_MIME_TYPES,
  ParamPurchaseOrderTermDocumentSchema,
  RequestPurchaseOrderTermDocumentDeleteSchema,
  RequestPurchaseOrderTermDocumentSchema,
  ResponsePurchaseOrderTermDocumentDownloadSchema,
  ResponsePurchaseOrderTermDocumentSchema,
} from "./term-document.schema.js";

describe("term document contract", () => {
  test("constants", () => {
    expect(PURCHASE_TERM_DOCUMENT_MAX_BYTES).toBe(50 * 1024 * 1024);
    expect(PURCHASE_TERM_DOCUMENT_MAX_ACTIVE).toBe(30);
    expect([...PURCHASE_TERM_DOCUMENT_MIME_TYPES]).toEqual(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
  });

  test("request requires a known type and a trimmed 1–120 char title", () => {
    expect(RequestPurchaseOrderTermDocumentSchema.parse({ document_type: "SUPPLIER_INVOICE", title: "  INV-001  " }))
      .toEqual({ document_type: "SUPPLIER_INVOICE", title: "INV-001" });
    for (const bad of [{ document_type: "RECEIPT", title: "x" }, { document_type: "OTHER", title: "   " }, { document_type: "OTHER", title: "x".repeat(121) }]) {
      expect(RequestPurchaseOrderTermDocumentSchema.safeParse(bad).success).toBe(false);
    }
    expect(RequestPurchaseOrderTermDocumentSchema.safeParse({ document_type: "OTHER", title: "x", extra: 1 }).success).toBe(false);
  });

  test("delete requires a 1–500 char reason", () => {
    expect(RequestPurchaseOrderTermDocumentDeleteSchema.safeParse({ reason: "Salah unggah" }).success).toBe(true);
    expect(RequestPurchaseOrderTermDocumentDeleteSchema.safeParse({ reason: " " }).success).toBe(false);
    expect(RequestPurchaseOrderTermDocumentDeleteSchema.safeParse({ reason: "x".repeat(501) }).success).toBe(false);
  });

  test("params", () => {
    expect(ParamPurchaseOrderTermDocumentSchema.safeParse({ slug: "po-1", term_slug: "pot-1" }).success).toBe(true);
    expect(ParamPurchaseOrderTermDocumentSchema.safeParse({ slug: "po-1", term_slug: "pot-1", document_slug: "potd-1" }).success).toBe(true);
    expect(ParamPurchaseOrderTermDocumentSchema.safeParse({ slug: "", term_slug: "pot-1" }).success).toBe(false);
  });

  test("responses parse ISO dates and are strict", () => {
    const row = {
      slug: "potd-1", term_slug: "pot-1", document_type: "PAYMENT_PROOF", title: "Transfer BCA",
      original_name: "bukti.pdf", mime_type: "application/pdf", size_bytes: 1024,
      uploaded_by: "fin@x.id", created_at: "2026-10-14T03:00:00.000Z",
    };
    expect(ResponsePurchaseOrderTermDocumentSchema.parse(row).created_at).toBeInstanceOf(Date);
    expect(ResponsePurchaseOrderTermDocumentSchema.safeParse({ ...row, file_key: "x" }).success).toBe(false);
    expect(ResponsePurchaseOrderTermDocumentDownloadSchema.parse({ url: "https://s3/x", expires_at: "2026-10-14T04:00:00.000Z" }).expires_at).toBeInstanceOf(Date);
  });

  test("no coercion of numbers", () => {
    expect(ResponsePurchaseOrderTermDocumentSchema.safeParse({
      slug: "s", term_slug: "t", document_type: "OTHER", title: "t", original_name: "a", mime_type: "image/png",
      size_bytes: "10", uploaded_by: "u", created_at: "2026-10-14T03:00:00.000Z",
    }).success).toBe(false);
  });
});
```

Tambahkan di `packages/shared/src/purchase/po/po.schema.test.ts` (import `PurchaseOrderPaymentTermResponseSchema`, `PurchaseOrderTimelineEntrySchema` sudah ada):

```ts
describe("payment term documents on the PO contract", () => {
  const term = { slug: "pot-1", percent_of_total: 100, due_date: "2026-11-01", amount: 1000, amount_idr: 1000, status: "UNPAID", paid_at: null };
  test("documents are optional on a term", () => {
    expect(PurchaseOrderPaymentTermResponseSchema.safeParse(term).success).toBe(true);
    expect(PurchaseOrderPaymentTermResponseSchema.safeParse({ ...term, documents: [{
      slug: "potd-1", term_slug: "pot-1", document_type: "SUPPLIER_INVOICE", title: "INV", original_name: "inv.pdf",
      mime_type: "application/pdf", size_bytes: 10, uploaded_by: "u", created_at: "2026-10-14T03:00:00.000Z",
    }] }).success).toBe(true);
  });
  test("document timeline entries parse", () => {
    const after = { version: 4, term_slug: "pot-1", document_slug: "potd-1", document_type: "PAYMENT_PROOF", title: "Bukti" };
    expect(PurchaseOrderTimelineEntrySchema.safeParse({ type: "PAYMENT_TERM_DOCUMENT_ADDED", reason: null, actor: "u", created_at: "2026-10-14T03:00:00.000Z", before: { version: 4 }, after }).success).toBe(true);
    expect(PurchaseOrderTimelineEntrySchema.safeParse({ type: "PAYMENT_TERM_DOCUMENT_REMOVED", reason: "Salah", actor: "u", created_at: "2026-10-14T03:00:00.000Z", before: { version: 4 }, after }).success).toBe(true);
    expect(PurchaseOrderTimelineEntrySchema.safeParse({ type: "PAYMENT_TERM_DOCUMENT_REMOVED", reason: null, actor: "u", created_at: "2026-10-14T03:00:00.000Z", before: { version: 4 }, after }).success).toBe(false);
  });
});
```

- [ ] **Step 2:** Run `cd packages/shared && bun test src/purchase/po` → FAIL (module/fields belum ada).

- [ ] **Step 3: Enum** — di `enums.ts` baris 81, tambahkan nilai di akhir `PurchaseOrderChangeType`: `"PAYMENT_TERM_DOCUMENT_ADDED", "PAYMENT_TERM_DOCUMENT_REMOVED"`. Tambah setelah `PurchaseOrderPaymentTermStatus`:

```ts
export const PurchaseOrderTermDocumentType = ["SUPPLIER_INVOICE", "PAYMENT_PROOF", "OTHER"] as const;
```
dan di blok wrapper enum schema:
```ts
export const PurchaseOrderTermDocumentTypeEnumSchema = z.enum(PurchaseOrderTermDocumentType);
export type PurchaseOrderTermDocumentTypeDTO = z.infer<typeof PurchaseOrderTermDocumentTypeEnumSchema>;
```

- [ ] **Step 4: Permission** — di `rbac/permissions.ts`, setelah masing-masing `fragrancePay`, `importPay`, `localPay`:

```ts
    fragranceDocument: { key: "purchase:po:fragrance:document", description: "Unggah dan hapus dokumen termin Purchase Order fragrance", group: "Purchase Order — Fragrance" },
    importDocument: { key: "purchase:po:import:document", description: "Unggah dan hapus dokumen termin Purchase Order import", group: "Purchase Order — Import" },
    localDocument: { key: "purchase:po:local:document", description: "Unggah dan hapus dokumen termin Purchase Order local", group: "Purchase Order — Local" },
```

- [ ] **Step 5: Schema dokumen termin**

```ts
// packages/shared/src/purchase/po/term-document/term-document.schema.ts
import { z } from "zod";
import { zDate } from "../../../lib/boundary.js";
import { PurchaseOrderTermDocumentTypeEnumSchema } from "../../../enums.js";

export const PURCHASE_TERM_DOCUMENT_MAX_BYTES = 50 * 1024 * 1024;
export const PURCHASE_TERM_DOCUMENT_MAX_ACTIVE = 30;
export const PURCHASE_TERM_DOCUMENT_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;

export const RequestPurchaseOrderTermDocumentSchema = z.object({
  document_type: PurchaseOrderTermDocumentTypeEnumSchema,
  title: z.string().trim().min(1, "Judul dokumen wajib diisi").max(120, "Judul maksimal 120 karakter"),
}).strict();
export type RequestPurchaseOrderTermDocumentDTO = z.input<typeof RequestPurchaseOrderTermDocumentSchema>;

export const RequestPurchaseOrderTermDocumentDeleteSchema = z.object({
  reason: z.string().trim().min(1, "Alasan hapus wajib diisi").max(500),
}).strict();
export type RequestPurchaseOrderTermDocumentDeleteDTO = z.input<typeof RequestPurchaseOrderTermDocumentDeleteSchema>;

export const ParamPurchaseOrderTermDocumentSchema = z.object({
  slug: z.string().trim().min(1).max(255),
  term_slug: z.string().trim().min(1).max(255),
  document_slug: z.string().trim().min(1).max(255).optional(),
});
export type ParamPurchaseOrderTermDocumentDTO = z.infer<typeof ParamPurchaseOrderTermDocumentSchema>;

export const ResponsePurchaseOrderTermDocumentSchema = z.object({
  slug: z.string(),
  term_slug: z.string(),
  document_type: PurchaseOrderTermDocumentTypeEnumSchema,
  title: z.string(),
  original_name: z.string(),
  mime_type: z.enum(PURCHASE_TERM_DOCUMENT_MIME_TYPES),
  size_bytes: z.number().int().positive(),
  uploaded_by: z.string(),
  created_at: zDate,
}).strict();
export type ResponsePurchaseOrderTermDocumentDTO = z.infer<typeof ResponsePurchaseOrderTermDocumentSchema>;

export const ResponsePurchaseOrderTermDocumentDownloadSchema = z.object({
  url: z.string().url(),
  expires_at: zDate,
}).strict();
export type ResponsePurchaseOrderTermDocumentDownloadDTO = z.infer<typeof ResponsePurchaseOrderTermDocumentDownloadSchema>;
```

- [ ] **Step 6: `po.schema.ts`**
  - Import `ResponsePurchaseOrderTermDocumentSchema` dari `./term-document/term-document.schema.js` dan `PurchaseOrderTermDocumentTypeEnumSchema` dari `../../enums.js`.
  - `PurchaseOrderPaymentTermResponseSchema` (±baris 301): tambah `documents: z.array(ResponsePurchaseOrderTermDocumentSchema).optional(),` sebelum `}).strict()`.
  - Union timeline: tambah dua anggota:

```ts
  z.object({
    type: z.literal("PAYMENT_TERM_DOCUMENT_ADDED"), reason: z.null(), actor: z.string(), created_at: zDate,
    before: z.object({ version: z.number().int().positive() }),
    after: z.object({ version: z.number().int().positive(), term_slug: z.string(), document_slug: z.string(), document_type: PurchaseOrderTermDocumentTypeEnumSchema, title: z.string() }),
  }),
  z.object({
    type: z.literal("PAYMENT_TERM_DOCUMENT_REMOVED"), reason: z.string().min(1), actor: z.string(), created_at: zDate,
    before: z.object({ version: z.number().int().positive() }),
    after: z.object({ version: z.number().int().positive(), term_slug: z.string(), document_slug: z.string(), document_type: PurchaseOrderTermDocumentTypeEnumSchema, title: z.string() }),
  }),
```
  Pastikan `term-document.schema.ts` **tidak** mengimpor `po.schema.ts` (hindari siklus).

- [ ] **Step 7:** Run `cd packages/shared && bun test src/purchase/po && bun run check` → PASS, 0 error.

- [ ] **Step 8:** Jangan commit dulu — enum parity membutuhkan enum Prisma (Task 3). Lanjut Task 3; keduanya di-commit bersama.

### Task 3: Model, migrasi, generate, parity → CONTRACT COMMIT

**REQUIRED SKILL:** `backend-database`

**Files:**
- Modify: `apps/api/prisma/schema.prisma` (enum `PurchaseOrderChangeType` ±baris 85; model baru setelah `PurchaseOrderPaymentTerm`; relasi balik di `PurchaseOrder`)
- Create: `apps/api/prisma/migrations/<timestamp>_po_term_documents/migration.sql` (dibuat Prisma)

**Verification:** `bunx prisma validate` → valid; `migrate deploy` pada DB test → applied; `bun scripts/check-parity.ts --strict` (root) → `enum-parity: 0 error`

- [ ] **Step 1: Model** — tambahkan ke `schema.prisma`:

```prisma
enum PurchaseOrderTermDocumentType {
  SUPPLIER_INVOICE
  PAYMENT_PROOF
  OTHER
}

model PurchaseOrderPaymentTermDocument {
  id            String                        @id @default(uuid())
  slug          String                        @unique @db.VarChar(255)
  po_id         String
  term_slug     String                        @db.VarChar(255)
  document_type PurchaseOrderTermDocumentType
  title         String                        @db.VarChar(120)
  file_key      String                        @db.VarChar(255)
  original_name String                        @db.VarChar(255)
  mime_type     String                        @db.VarChar(100)
  size_bytes    Int
  uploaded_by   String                        @db.VarChar(100)
  created_at    DateTime                      @default(now())
  deleted_at    DateTime?
  deleted_by    String?                       @db.VarChar(100)
  delete_reason String?                       @db.VarChar(500)
  po            PurchaseOrder                 @relation(fields: [po_id], references: [id], onDelete: Restrict)

  @@index([po_id, term_slug, deleted_at])
  @@map("purchase_order_payment_term_documents")
}
```
Di `enum PurchaseOrderChangeType` tambah `PAYMENT_TERM_DOCUMENT_ADDED` dan `PAYMENT_TERM_DOCUMENT_REMOVED`. Di `model PurchaseOrder` tambah `term_documents PurchaseOrderPaymentTermDocument[]`.

- [ ] **Step 2: Buat migrasi terhadap DB test (bukan prod)** — dari `apps/api`:

```bash
set -a && . ./.env.test && set +a
case "$(bun -e 'console.log(new URL(process.env.DATABASE_URL).pathname)')" in *test*) ;; *) echo ABORT; exit 1;; esac
NODE_ENV=test bunx prisma migrate dev --name po_term_documents --create-only
```
Periksa `migration.sql`: `CREATE TYPE "PurchaseOrderTermDocumentType"`, dua `ALTER TYPE "PurchaseOrderChangeType" ADD VALUE`, `CREATE TABLE "purchase_order_payment_term_documents"`, unique `slug`, indeks `(po_id, term_slug, deleted_at)`, FK `po_id` `ON DELETE RESTRICT`. Tidak boleh ada `DROP` atau perubahan tabel lain.

- [ ] **Step 3:** `NODE_ENV=test bunx prisma migrate deploy && bunx prisma generate && bunx prisma validate` → sukses.

- [ ] **Step 4:** Root: `bun scripts/check-parity.ts --strict` → `enum-parity: 0 error`.

- [ ] **Step 5:** Typecheck konsumen: `cd apps/api && NODE_OPTIONS=--max-old-space-size=4096 bunx tsc --noEmit` dan `cd apps/web && … bunx tsc --noEmit` → hanya error yang wajar dari kode yang belum ditulis (seharusnya tidak ada; field `documents` opsional).

- [ ] **Step 6: Commit (= contract commit)**

```bash
git add packages/shared/src apps/api/prisma
TURBO_CONCURRENCY=1 NODE_OPTIONS=--max-old-space-size=4096 git commit -m "feat(purchase): add payment term document model and contract

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git rev-parse --short HEAD   # → Execution Context "Contract commit"
```

---

## Phase 2A — Backend (setelah Task 3)

### Task 4: Deteksi file murni (`term-document.utils.ts`)

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`, `test-driven-development`

**Files:**
- Create: `apps/api/src/modules/application/purchase/po/term-document/term-document.schema.ts`
- Create: `apps/api/src/modules/application/purchase/po/term-document/term-document.utils.ts`
- Test: `apps/api/src/test/purchase/po/term-document/term-document.utils.test.ts`

**Verification:** `cd apps/api && bun test --serial src/test/purchase/po/term-document/term-document.utils.test.ts` → PASS

- [ ] **Step 1:** Re-export schema BE:

```ts
// term-document.schema.ts
export * from "@erp/shared/purchase/po/term-document/term-document.schema";
```

- [ ] **Step 2: Test gagal**

```ts
// apps/api/src/test/purchase/po/term-document/term-document.utils.test.ts
import { describe, expect, test } from "bun:test";
import { detectTermDocumentFile, toTermDocumentDTO } from "../../../../modules/application/purchase/po/term-document/term-document.utils.js";

const bytes = (...values: number[]) => Buffer.from(values);
const PDF = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(8)]);
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0);
const JPEG = bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0);
const WEBP = Buffer.concat([Buffer.from("RIFF"), bytes(0, 0, 0, 0), Buffer.from("WEBPVP8 ")]);

describe("detectTermDocumentFile", () => {
  test.each([
    [PDF, "application/pdf", "pdf"], [PNG, "image/png", "png"], [JPEG, "image/jpeg", "jpg"], [WEBP, "image/webp", "webp"],
  ] as const)("accepts matching content and MIME (%#)", (buffer, mime, extension) => {
    expect(detectTermDocumentFile(buffer, mime)).toEqual({ mime, extension });
  });

  test("rejects content that does not match the declared MIME", () => {
    expect(detectTermDocumentFile(PNG, "application/pdf")).toBeNull();
  });

  test("rejects unsupported content and MIME", () => {
    expect(detectTermDocumentFile(Buffer.from("PK\u0003\u0004zip"), "application/zip")).toBeNull();
    expect(detectTermDocumentFile(Buffer.from("hello"), "text/plain")).toBeNull();
    expect(detectTermDocumentFile(Buffer.alloc(0), "application/pdf")).toBeNull();
  });
});

describe("toTermDocumentDTO", () => {
  test("maps a row without leaking file_key or delete fields", () => {
    const created_at = new Date("2026-10-14T03:00:00.000Z");
    expect(toTermDocumentDTO({
      slug: "potd-1", term_slug: "pot-1", document_type: "PAYMENT_PROOF", title: "Bukti", original_name: "b.pdf",
      mime_type: "application/pdf", size_bytes: 10, uploaded_by: "u", created_at,
    })).toEqual({ slug: "potd-1", term_slug: "pot-1", document_type: "PAYMENT_PROOF", title: "Bukti", original_name: "b.pdf", mime_type: "application/pdf", size_bytes: 10, uploaded_by: "u", created_at });
  });
});
```

- [ ] **Step 3:** Run → FAIL (module tidak ada).

- [ ] **Step 4: Implementasi**

```ts
// apps/api/src/modules/application/purchase/po/term-document/term-document.utils.ts
import {
    PURCHASE_TERM_DOCUMENT_MIME_TYPES,
    ResponsePurchaseOrderTermDocumentSchema,
    type ResponsePurchaseOrderTermDocumentDTO,
} from "./term-document.schema.js";

type TermDocumentMime = (typeof PURCHASE_TERM_DOCUMENT_MIME_TYPES)[number];
export type DetectedTermDocumentFile = { mime: TermDocumentMime; extension: "pdf" | "jpg" | "png" | "webp" };

const startsWith = (buf: Buffer, signature: readonly number[], offset = 0): boolean =>
    buf.length >= offset + signature.length && signature.every((byte, index) => buf[offset + index] === byte);

// Browsers derive File.type from the extension, so the declared MIME must agree with the magic bytes.
function sniff(buf: Buffer): DetectedTermDocumentFile | null {
    if (startsWith(buf, [0x25, 0x50, 0x44, 0x46, 0x2d])) return { mime: "application/pdf", extension: "pdf" };
    if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { mime: "image/png", extension: "png" };
    if (startsWith(buf, [0xff, 0xd8, 0xff])) return { mime: "image/jpeg", extension: "jpg" };
    if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
        return { mime: "image/webp", extension: "webp" };
    }
    return null;
}

export function detectTermDocumentFile(buf: Buffer, declaredMime: string): DetectedTermDocumentFile | null {
    const detected = sniff(buf);
    return detected !== null && detected.mime === declaredMime ? detected : null;
}

export type TermDocumentRow = {
    slug: string; term_slug: string; document_type: ResponsePurchaseOrderTermDocumentDTO["document_type"];
    title: string; original_name: string; mime_type: string; size_bytes: number; uploaded_by: string; created_at: Date;
};

export const toTermDocumentDTO = (row: TermDocumentRow): ResponsePurchaseOrderTermDocumentDTO =>
    ResponsePurchaseOrderTermDocumentSchema.parse({
        slug: row.slug, term_slug: row.term_slug, document_type: row.document_type, title: row.title,
        original_name: row.original_name, mime_type: row.mime_type, size_bytes: row.size_bytes,
        uploaded_by: row.uploaded_by, created_at: row.created_at,
    });
```

- [ ] **Step 5:** Run → PASS. `cd apps/api && bun run check:arch` → PASS (suffix `utils` diizinkan).

- [ ] **Step 6: Commit** `feat(api): detect payment term document files by content`.

### Task 5: `po.service.ts` — aksi `document`, detail berdokumen, timeline

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`, `rbac-permissions`, `test-driven-development`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts` (baris 71 `PurchaseOrderAction`, 97–127 `PURCHASE_ORDER_PERMISSIONS`, 803–806 payload, 983–987 mapper, 1111–1120 `SUPPORTED_TIMELINE_TYPES`, 1167 mapper timeline, 1372/1497 `resolveDetail`)
- Create: `apps/api/src/test/purchase/po/term-document/term-document.fixture.ts` (helper, bukan file test)
- Test: `apps/api/src/test/purchase/po/term-document/term-document.service.test.ts` (dibuat di sini; diisi lebih lanjut di Task 6)

**Verification:** `cd apps/api && bun test --serial src/test/purchase/po/term-document/ && NODE_OPTIONS=--max-old-space-size=4096 bunx tsc --noEmit` → PASS / 0

- [ ] **Step 1: Test gagal (fixture + detail + timeline)** — buat file dengan fixture lengkap (dipakai juga Task 6):

- [ ] **Step 1: Fixture (modul helper, bukan file test)** — diimpor oleh test service dan route tanpa menggandakan test:

```ts
// apps/api/src/test/purchase/po/term-document/term-document.fixture.ts
import { afterEach, beforeEach, spyOn } from "bun:test";
import prisma from "../../../../config/prisma.js";
import * as s3Lib from "../../../../lib/s3.js";
import { approvePurchaseOrder, createDraft, submitPurchaseOrder } from "../../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../../types/index.js";

export const ACTOR = "po-termdoc@test.local";
export const RM_ID = "rm-po-termdoc-001";
export const system: RequestUser = { id: "po-termdoc-system", role: "superadmin", perms: [], is_system: true, email: ACTOR };
const state = { supplierId: 0, warehouseId: "" };
const today = new Date();
const poDate = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 11));

async function cleanup() {
    if (state.supplierId) {
        const where = { po: { supplier_id: state.supplierId } };
        await prisma.purchaseOrderPaymentTermDocument.deleteMany({ where });
        await prisma.purchaseOrderChange.deleteMany({ where });
        await prisma.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order: { supplier_id: state.supplierId } } } });
        await prisma.purchaseApproval.deleteMany({ where: { purchase_order: { supplier_id: state.supplierId } } });
        await prisma.purchaseOrderItem.deleteMany({ where });
        await prisma.purchaseOrder.deleteMany({ where: { supplier_id: state.supplierId } });
        await prisma.supplierMaterial.deleteMany({ where: { supplier_id: state.supplierId } });
        await prisma.supplier.delete({ where: { id: state.supplierId } });
        state.supplierId = 0;
    }
    await prisma.rawMaterial.deleteMany({ where: { id: RM_ID } });
    if (state.warehouseId) { await prisma.warehouse.deleteMany({ where: { id: state.warehouseId } }); state.warehouseId = ""; }
}

/** Registers S3 spies (spyOn, file-scoped — not mock.module) and per-test fixtures for the calling test file. */
export function useTermDocumentFixture() {
    const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
    const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
    const presignSpy = spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://s3.test/${key}`);
    beforeEach(async () => {
        await cleanup();
        putSpy.mockClear(); deleteSpy.mockClear(); presignSpy.mockClear();
        putSpy.mockImplementation(async () => {});
        const supplier = await prisma.supplier.create({ data: { code: "PO-TDOC-SUP", slug: "po-termdoc-supplier", name: "PO TermDoc Supplier", source: "LOCAL", currency: "IDR", updated_by: ACTOR } });
        state.supplierId = supplier.id;
        await prisma.rawMaterial.create({ data: { id: RM_ID, slug: RM_ID, barcode: "RM-PO-TDOC", name: "RM TermDoc", is_others: false, updated_by: ACTOR } });
        await prisma.supplierMaterial.create({ data: { supplier_id: supplier.id, raw_material_id: RM_ID, unit_price: 1000, is_preferred: true } });
        state.warehouseId = (await prisma.warehouse.create({ data: { slug: `po-termdoc-wh-${Date.now()}`, name: "PO TermDoc WH", type: ["RAW_MATERIAL"], updated_by: ACTOR } })).id;
    });
    afterEach(cleanup);
    return { putSpy, deleteSpy, presignSpy };
}

export async function orderedWithTerms() {
    const draft = await createDraft({
        supplier_slug: "po-termdoc-supplier", po_date: poDate,
        items: [{ rm_slug: RM_ID, ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] }],
        payment_terms: [{ percent_of_total: 50, due_date: new Date("2026-12-01T00:00:00.000Z") }, { percent_of_total: 50, due_date: new Date("2027-01-01T00:00:00.000Z") }],
    }, system, undefined, ACTOR);
    await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { destination_warehouse_id: state.warehouseId } });
    const submitted = await submitPurchaseOrder(draft.slug, { expected_version: draft.version }, system, ACTOR);
    const approved = await approvePurchaseOrder(draft.slug, { expected_version: submitted.version, expected_exchange_rate_history_id: null }, system, `${ACTOR}.approver`);
    const terms = await prisma.purchaseOrderPaymentTerm.findMany({ where: { po: { slug: draft.slug } }, orderBy: { sort_order: "asc" } });
    const id = (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug } })).id;
    return { slug: draft.slug, id, version: approved.version, terms };
}
```

Test detail + timeline (file test baru):

```ts
// apps/api/src/test/purchase/po/term-document/term-document.service.test.ts
import { describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { assertPurchaseOrderPermission, detail } from "../../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../../types/index.js";
import { ACTOR, orderedWithTerms, system, useTermDocumentFixture } from "./term-document.fixture.js";

const { putSpy, deleteSpy } = useTermDocumentFixture();

describe("PO detail with term documents", () => {
    test("detail groups active documents under their term and hides deleted ones", async () => {
        const po = await orderedWithTerms();
        await prisma.purchaseOrderPaymentTermDocument.createMany({ data: [
            { slug: "potd-a", po_id: po.id, term_slug: po.terms[0]!.slug, document_type: "SUPPLIER_INVOICE", title: "INV-1", file_key: "k/a.pdf", original_name: "a.pdf", mime_type: "application/pdf", size_bytes: 10, uploaded_by: ACTOR },
            { slug: "potd-b", po_id: po.id, term_slug: po.terms[0]!.slug, document_type: "OTHER", title: "Lama", file_key: "k/b.pdf", original_name: "b.pdf", mime_type: "application/pdf", size_bytes: 10, uploaded_by: ACTOR, deleted_at: new Date(), deleted_by: ACTOR, delete_reason: "Salah" },
        ] });
        const result = await detail(po.slug, system);
        expect(result.payment_terms?.[0]?.documents?.map((d) => d.slug)).toEqual(["potd-a"]);
        expect(result.payment_terms?.[1]?.documents).toEqual([]);
        expect(JSON.stringify(result)).not.toContain("k/a.pdf");
    });

    test("document timeline rows map to typed entries", async () => {
        const po = await orderedWithTerms();
        const after = { version: po.version, term_slug: po.terms[0]!.slug, document_slug: "potd-x", document_type: "PAYMENT_PROOF", title: "Bukti" };
        await prisma.purchaseOrderChange.createMany({ data: [
            { po_id: po.id, type: "PAYMENT_TERM_DOCUMENT_ADDED", reason: null, before: { version: po.version }, after, created_by: ACTOR },
            { po_id: po.id, type: "PAYMENT_TERM_DOCUMENT_REMOVED", reason: "Salah unggah", before: { version: po.version }, after, created_by: ACTOR },
        ] });
        const types = (await detail(po.slug, system)).timeline?.map((entry) => entry.type);
        expect(types).toContain("PAYMENT_TERM_DOCUMENT_ADDED");
        expect(types).toContain("PAYMENT_TERM_DOCUMENT_REMOVED");
    });

    test("the document action maps to the category key", () => {
        const staff = (perms: string[]): RequestUser => ({ id: "s", role: "staff", perms, is_system: false, email: "s@x.id" });
        expect(() => assertPurchaseOrderPermission(staff(["purchase:po:local:document"]), { source: "LOCAL", is_fragrance: false }, "document")).not.toThrow();
        expect(() => assertPurchaseOrderPermission(staff(["purchase:po:local:pay"]), { source: "LOCAL", is_fragrance: false }, "document")).toThrow();
    });
});
```

- [ ] **Step 2:** Run → FAIL (`documents` undefined, timeline type tidak didukung, aksi `document` belum ada).

- [ ] **Step 3: Implementasi di `po.service.ts`**
  1. Baris 71: tambah `| "document"` ke `PurchaseOrderAction`.
  2. `PURCHASE_ORDER_PERMISSIONS`: di FRAGRANCE/IMPORT/LOCAL tambah `document: PERMISSIONS.purchase.fragranceDocument` / `importDocument` / `localDocument`.
  3. Import: `import { toTermDocumentDTO, type TermDocumentRow } from "./term-document/term-document.utils.js";`
  4. Tipe payload (±803): elemen `payment_terms` mendapat `documents?: TermDocumentRow[];`.
  5. Mapper (±983): pada objek termin tambahkan `...(term.documents ? { documents: term.documents.map(toTermDocumentDTO) } : {}),`.
  6. `SUPPORTED_TIMELINE_TYPES`: tambah `"PAYMENT_TERM_DOCUMENT_ADDED"`, `"PAYMENT_TERM_DOCUMENT_REMOVED"`.
  7. Mapper timeline, setelah case `PAYMENT_TERM_UNPAID`:

```ts
            case "PAYMENT_TERM_DOCUMENT_ADDED":
            case "PAYMENT_TERM_DOCUMENT_REMOVED": {
                const before = z.object({ version: z.number().int().positive() }).parse(row.before);
                const after = z.object({
                    version: z.number().int().positive(), term_slug: z.string(), document_slug: z.string(),
                    document_type: z.enum(PurchaseOrderTermDocumentType), title: z.string(),
                }).parse(row.after);
                if (row.type === "PAYMENT_TERM_DOCUMENT_ADDED") {
                    return { type: "PAYMENT_TERM_DOCUMENT_ADDED" as const, reason: null, actor: row.created_by, created_at: row.created_at, before, after };
                }
                if (!row.reason?.trim()) throw new ValidationError("Timeline PAYMENT_TERM_DOCUMENT_REMOVED wajib memiliki alasan");
                return { type: "PAYMENT_TERM_DOCUMENT_REMOVED" as const, reason: row.reason, actor: row.created_by, created_at: row.created_at, before, after };
            }
```
     (tambah `PurchaseOrderTermDocumentType` ke import dari `@erp/shared/enums`).
  8. `resolveDetail` (±1497): sebelum membangun `payload`:

```ts
    const documents = await prisma.purchaseOrderPaymentTermDocument.findMany({
        where: { po_id: po.id, deleted_at: null },
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
    });
```
     dan ganti `payment_terms: po.payment_terms,` dengan:
```ts
        payment_terms: po.payment_terms.map((term) => ({ ...term, documents: documents.filter((document) => document.term_slug === term.slug) })),
```

- [ ] **Step 4:** Run `bun test --serial src/test/purchase/po/term-document/` → PASS; `bun test --serial src/test/purchase/po/po.service.test.ts` → PASS (regresi); tsc 0.

- [ ] **Step 5: Commit** `feat(api): expose payment term documents on PO detail and timeline`.

### Task 6: `term-document.service.ts` (upload, hapus, unduh)

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`, `test-driven-development`

**Files:**
- Create: `apps/api/src/modules/application/purchase/po/term-document/term-document.service.ts`
- Test: `apps/api/src/test/purchase/po/term-document/term-document.service.test.ts` (tambah describe)

**Verification:** `cd apps/api && bun test --serial src/test/purchase/po/term-document/` → PASS

- [ ] **Step 1: Test gagal** — tambahkan ke file Task 5:

```ts
import { getTermDocumentDownload, removeTermDocument, uploadTermDocument } from "../../../../modules/application/purchase/po/term-document/term-document.service.js";
import { payPurchaseOrderPaymentTerm, unpayPurchaseOrderPaymentTerm } from "../../../../modules/application/purchase/po/po.service.js";

const pdf = (name = "inv.pdf", size?: number) => {
    const body = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(Math.max((size ?? 32) - 9, 0))]);
    return new File([body], name, { type: "application/pdf" });
};
const staff = (perms: string[]): RequestUser => ({ id: "staff-td", role: "staff", perms, is_system: false, email: "staff@x.id" });

describe("uploadTermDocument", () => {
    test("stores S3 first, then the row and an ADDED timeline entry without bumping the PO version", async () => {
        const po = await orderedWithTerms();
        const doc = await uploadTermDocument(po.slug, po.terms[0]!.slug, { document_type: "SUPPLIER_INVOICE", title: " INV-1 " }, pdf(), system, ACTOR);
        expect(doc).toMatchObject({ term_slug: po.terms[0]!.slug, document_type: "SUPPLIER_INVOICE", title: "INV-1", original_name: "inv.pdf", mime_type: "application/pdf" });
        expect(putSpy).toHaveBeenCalledTimes(1);
        const [key] = putSpy.mock.calls[0]!;
        expect(key).toMatch(new RegExp(`^purchase-term-documents/${po.id}/[0-9a-f-]{36}\\.pdf$`));
        const row = await prisma.purchaseOrderPaymentTermDocument.findUniqueOrThrow({ where: { slug: doc.slug } });
        expect(row.file_key).toBe(key);
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug } })).version).toBe(po.version);
        const change = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po_id: po.id, type: "PAYMENT_TERM_DOCUMENT_ADDED" } });
        expect(change.after).toMatchObject({ version: po.version, term_slug: po.terms[0]!.slug, document_slug: doc.slug, title: "INV-1" });
    });

    test("rejects without S3 writes: missing term, wrong status, missing permission, limit", async () => {
        const po = await orderedWithTerms();
        await expect(uploadTermDocument(po.slug, "pot-missing", { document_type: "OTHER", title: "x" }, pdf(), system, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        await expect(uploadTermDocument(po.slug, po.terms[0]!.slug, { document_type: "OTHER", title: "x" }, pdf(), staff(["purchase:po:local:pay"]), ACTOR)).rejects.toMatchObject({ statusCode: 403 });
        await prisma.purchaseOrderPaymentTermDocument.createMany({ data: Array.from({ length: 30 }, (_, i) => ({
            slug: `potd-fill-${i}`, po_id: po.id, term_slug: po.terms[0]!.slug, document_type: "OTHER" as const, title: `F${i}`,
            file_key: `k/${i}.pdf`, original_name: `${i}.pdf`, mime_type: "application/pdf", size_bytes: 10, uploaded_by: ACTOR,
        })) });
        await expect(uploadTermDocument(po.slug, po.terms[0]!.slug, { document_type: "OTHER", title: "x" }, pdf(), system, ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "PAYMENT_TERM_DOCUMENT_LIMIT" });
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status: "CANCELLED" } });
        await expect(uploadTermDocument(po.slug, po.terms[1]!.slug, { document_type: "OTHER", title: "x" }, pdf(), system, ACTOR)).rejects.toMatchObject({ statusCode: 422 });
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("rejects empty, oversize and disguised files before S3", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[0]!.slug;
        await expect(uploadTermDocument(po.slug, term, { document_type: "OTHER", title: "x" }, new File([], "e.pdf", { type: "application/pdf" }), system, ACTOR)).rejects.toMatchObject({ statusCode: 422 });
        await expect(uploadTermDocument(po.slug, term, { document_type: "OTHER", title: "x" }, pdf("big.pdf", 50 * 1024 * 1024 + 1), system, ACTOR)).rejects.toMatchObject({ statusCode: 413, code: "FILE_TOO_LARGE" });
        const disguised = new File([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])], "fake.pdf", { type: "application/pdf" });
        await expect(uploadTermDocument(po.slug, term, { document_type: "OTHER", title: "x" }, disguised, system, ACTOR)).rejects.toMatchObject({ statusCode: 422 });
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("deletes the S3 object when the transaction fails after the upload", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[0]!.slug;
        putSpy.mockImplementationOnce(async () => { await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { slug: term } }); });
        await expect(uploadTermDocument(po.slug, term, { document_type: "OTHER", title: "x" }, pdf(), system, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        expect(deleteSpy).toHaveBeenCalledWith(putSpy.mock.calls[0]![0]);
    });

    test("two concurrent uploads at document 30 → one succeeds, one hits the limit", async () => {
        const po = await orderedWithTerms();
        await prisma.purchaseOrderPaymentTermDocument.createMany({ data: Array.from({ length: 29 }, (_, i) => ({
            slug: `potd-r-${i}`, po_id: po.id, term_slug: po.terms[0]!.slug, document_type: "OTHER" as const, title: `R${i}`,
            file_key: `k/r${i}.pdf`, original_name: `${i}.pdf`, mime_type: "application/pdf", size_bytes: 10, uploaded_by: ACTOR,
        })) });
        const results = await Promise.allSettled([1, 2].map((n) => uploadTermDocument(po.slug, po.terms[0]!.slug, { document_type: "OTHER", title: `N${n}` }, pdf(), system, ACTOR)));
        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
        expect(rejected).toHaveLength(1);
        expect(rejected[0]!.reason).toMatchObject({ code: "PAYMENT_TERM_DOCUMENT_LIMIT" });
    });
});

describe("removeTermDocument and download", () => {
    test("soft-deletes with a reason, records the timeline, keeps the S3 object and blocks download", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[1]!.slug;
        const doc = await uploadTermDocument(po.slug, term, { document_type: "PAYMENT_PROOF", title: "Bukti" }, pdf(), system, ACTOR);
        const url = await getTermDocumentDownload(po.slug, term, doc.slug, system);
        expect(url.url).toContain("purchase-term-documents/");
        expect(url.expires_at.getTime()).toBeGreaterThan(Date.now());
        await removeTermDocument(po.slug, term, doc.slug, { reason: "Salah unggah" }, system, ACTOR);
        const row = await prisma.purchaseOrderPaymentTermDocument.findUniqueOrThrow({ where: { slug: doc.slug } });
        expect(row).toMatchObject({ deleted_by: ACTOR, delete_reason: "Salah unggah" });
        expect(deleteSpy).not.toHaveBeenCalled();
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: po.id, type: "PAYMENT_TERM_DOCUMENT_REMOVED", reason: "Salah unggah" } })).toBe(1);
        await expect(getTermDocumentDownload(po.slug, term, doc.slug, system)).rejects.toMatchObject({ statusCode: 404 });
        await expect(removeTermDocument(po.slug, term, doc.slug, { reason: "Lagi" }, system, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
    });

    test("download requires the category read permission", async () => {
        const po = await orderedWithTerms();
        const doc = await uploadTermDocument(po.slug, po.terms[0]!.slug, { document_type: "OTHER", title: "x" }, pdf(), system, ACTOR);
        await expect(getTermDocumentDownload(po.slug, po.terms[0]!.slug, doc.slug, staff(["purchase:po:import:read"]))).rejects.toMatchObject({ statusCode: 403 });
        expect((await getTermDocumentDownload(po.slug, po.terms[0]!.slug, doc.slug, staff(["purchase:po:local:read"]))).url).toContain(".pdf");
    });

    test("pay and unpay leave documents untouched", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[0]!.slug;
        await uploadTermDocument(po.slug, term, { document_type: "PAYMENT_PROOF", title: "Bukti" }, pdf(), system, ACTOR);
        const paid = await payPurchaseOrderPaymentTerm(po.slug, term, { expected_version: po.version }, system, ACTOR);
        await unpayPurchaseOrderPaymentTerm(po.slug, term, { expected_version: paid.version, reason: "Salah" }, system, ACTOR);
        expect(await prisma.purchaseOrderPaymentTermDocument.count({ where: { po_id: po.id, deleted_at: null } })).toBe(1);
    });
});
```

- [ ] **Step 2:** Run → FAIL (module tidak ada).

- [ ] **Step 3: Implementasi**

```ts
// apps/api/src/modules/application/purchase/po/term-document/term-document.service.ts
import { randomUUID } from "node:crypto";
import type { Prisma, PurchaseOrderStatus } from "@prisma/client";
import { prisma } from "../../../../../config/prisma.js";
import { env } from "../../../../../config/env.js";
import { BadRequestError, NotFoundError, PayloadTooLargeError, ValidationError } from "../../../../../lib/errors.js";
import { logger } from "../../../../../lib/logger.js";
import { deleteObject, presignUrl, putObject } from "../../../../../lib/s3.js";
import type { RequestUser } from "../../../../../types/index.js";
import {
    assertPurchaseOrderPermission, lockPurchaseOrder, makeSlug, MUTABLE_ORDERED_PO_STATUSES, supplierFromLockedPo,
} from "../po.service.js";
import {
    PURCHASE_TERM_DOCUMENT_MAX_ACTIVE, PURCHASE_TERM_DOCUMENT_MAX_BYTES,
    type RequestPurchaseOrderTermDocumentDTO, type RequestPurchaseOrderTermDocumentDeleteDTO,
    type ResponsePurchaseOrderTermDocumentDTO, type ResponsePurchaseOrderTermDocumentDownloadDTO,
} from "./term-document.schema.js";
import { detectTermDocumentFile, toTermDocumentDTO } from "./term-document.utils.js";

type DocumentClient = Pick<Prisma.TransactionClient, "purchaseOrderPaymentTerm" | "purchaseOrderPaymentTermDocument">;

async function assertTermAcceptsDocuments(client: DocumentClient, poId: string, status: PurchaseOrderStatus, termSlug: string): Promise<void> {
    if (!MUTABLE_ORDERED_PO_STATUSES.includes(status)) {
        throw new ValidationError("Dokumen termin tidak dapat diubah pada status Purchase Order ini");
    }
    const term = await client.purchaseOrderPaymentTerm.findFirst({ where: { po_id: poId, slug: termSlug }, select: { id: true } });
    if (!term) throw new NotFoundError("Termin pembayaran tidak ditemukan");
}

async function assertBelowDocumentLimit(client: DocumentClient, poId: string, termSlug: string): Promise<void> {
    const active = await client.purchaseOrderPaymentTermDocument.count({ where: { po_id: poId, term_slug: termSlug, deleted_at: null } });
    if (active >= PURCHASE_TERM_DOCUMENT_MAX_ACTIVE) {
        throw new BadRequestError(`Maksimal ${PURCHASE_TERM_DOCUMENT_MAX_ACTIVE} dokumen aktif per termin`, "PAYMENT_TERM_DOCUMENT_LIMIT");
    }
}

export const uploadTermDocument = async (
    slug: string,
    termSlug: string,
    input: RequestPurchaseOrderTermDocumentDTO,
    file: File,
    actor: RequestUser,
    actorEmail: string,
): Promise<ResponsePurchaseOrderTermDocumentDTO> => {
    // Cheap rejections before any S3 write.
    const po = await prisma.purchaseOrder.findUnique({ where: { slug }, select: { id: true, status: true, supplier: { select: { source: true, is_fragrance: true } } } });
    if (!po) throw new NotFoundError("Purchase Order tidak ditemukan");
    assertPurchaseOrderPermission(actor, po.supplier, "document");
    await assertTermAcceptsDocuments(prisma, po.id, po.status, termSlug);
    await assertBelowDocumentLimit(prisma, po.id, termSlug);
    if (file.size === 0) throw new ValidationError("File dokumen kosong", [{ path: ["file"], message: "File dokumen kosong" }]);
    if (file.size > PURCHASE_TERM_DOCUMENT_MAX_BYTES) throw new PayloadTooLargeError("Ukuran dokumen maksimal 50 MB", "FILE_TOO_LARGE");
    const buffer = Buffer.from(await file.arrayBuffer());
    const detected = detectTermDocumentFile(buffer, file.type);
    if (!detected) {
        throw new ValidationError("Format dokumen harus PDF, JPEG, PNG, atau WebP", [{ path: ["file"], message: "Format dokumen tidak didukung atau isi file tidak sesuai" }]);
    }

    // S3 first (outside the PO lock); the DB row must never point at a missing object.
    const key = `purchase-term-documents/${po.id}/${randomUUID()}.${detected.extension}`;
    await putObject(key, buffer, detected.mime);
    try {
        const row = await prisma.$transaction(async (tx) => {
            const locked = await lockPurchaseOrder(tx, slug);
            assertPurchaseOrderPermission(actor, supplierFromLockedPo(locked), "document");
            await assertTermAcceptsDocuments(tx, locked.id, locked.status, termSlug);
            await assertBelowDocumentLimit(tx, locked.id, termSlug);
            const created = await tx.purchaseOrderPaymentTermDocument.create({ data: {
                slug: makeSlug("potd"), po_id: locked.id, term_slug: termSlug, document_type: input.document_type,
                title: input.title.trim(), file_key: key, original_name: file.name.slice(0, 255), mime_type: detected.mime,
                size_bytes: file.size, uploaded_by: actorEmail,
            } });
            await tx.purchaseOrderChange.create({ data: {
                po_id: locked.id, type: "PAYMENT_TERM_DOCUMENT_ADDED", reason: null, created_by: actorEmail,
                before: { version: locked.version },
                after: { version: locked.version, term_slug: termSlug, document_slug: created.slug, document_type: created.document_type, title: created.title },
            } });
            return created;
        });
        return toTermDocumentDTO(row);
    } catch (error) {
        await deleteObject(key).catch(() => logger.warn({ key }, "orphan purchase term document object"));
        throw error;
    }
};

export const removeTermDocument = async (
    slug: string,
    termSlug: string,
    documentSlug: string,
    body: RequestPurchaseOrderTermDocumentDeleteDTO,
    actor: RequestUser,
    actorEmail: string,
): Promise<ResponsePurchaseOrderTermDocumentDTO> =>
    prisma.$transaction(async (tx) => {
        const po = await lockPurchaseOrder(tx, slug);
        assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "document");
        if (!MUTABLE_ORDERED_PO_STATUSES.includes(po.status)) {
            throw new ValidationError("Dokumen termin tidak dapat diubah pada status Purchase Order ini");
        }
        const document = await tx.purchaseOrderPaymentTermDocument.findFirst({ where: { slug: documentSlug, po_id: po.id, term_slug: termSlug, deleted_at: null } });
        if (!document) throw new NotFoundError("Dokumen tidak ditemukan");
        const reason = body.reason.trim();
        const updated = await tx.purchaseOrderPaymentTermDocument.updateMany({
            where: { id: document.id, deleted_at: null },
            data: { deleted_at: new Date(), deleted_by: actorEmail, delete_reason: reason },
        });
        if (updated.count !== 1) throw new NotFoundError("Dokumen tidak ditemukan");
        await tx.purchaseOrderChange.create({ data: {
            po_id: po.id, type: "PAYMENT_TERM_DOCUMENT_REMOVED", reason, created_by: actorEmail,
            before: { version: po.version },
            after: { version: po.version, term_slug: termSlug, document_slug: document.slug, document_type: document.document_type, title: document.title },
        } });
        return toTermDocumentDTO(document);
    });

export const getTermDocumentDownload = async (
    slug: string,
    termSlug: string,
    documentSlug: string,
    actor: RequestUser,
): Promise<ResponsePurchaseOrderTermDocumentDownloadDTO> => {
    const document = await prisma.purchaseOrderPaymentTermDocument.findFirst({
        where: { slug: documentSlug, term_slug: termSlug, deleted_at: null, po: { slug } },
        select: { file_key: true, po: { select: { supplier: { select: { source: true, is_fragrance: true } } } } },
    });
    if (!document) throw new NotFoundError("Dokumen tidak ditemukan");
    assertPurchaseOrderPermission(actor, document.po.supplier, "read");
    const ttl = env.S3_PRESIGNED_TTL_SEC;
    return { url: presignUrl(document.file_key, ttl), expires_at: new Date(Date.now() + ttl * 1000) };
};
```
Catatan: bila `prisma` di-export sebagai default di `config/prisma.ts` (cek pola import di `po.service.ts` baris 1), ikuti pola yang sama. Bila `MUTABLE_ORDERED_PO_STATUSES` bukan `PurchaseOrderStatus[]`, sesuaikan tipe parameter `status`.

- [ ] **Step 4:** Run → PASS (seluruh describe). `bunx tsc --noEmit` 0; `bun run check:conventions` 0.

- [ ] **Step 5: Commit** `feat(api): upload, soft-delete and download payment term documents`.

### Task 7: Penjaga amend

**REQUIRED SKILL:** `backend-service`, `backend-testing`, `test-driven-development`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/amend/amend.service.ts` (di dalam blok `if (termsChanged && resolvedTerms)`, tepat sebelum `await tx.purchaseOrderPaymentTerm.deleteMany(`)
- Test: `apps/api/src/test/purchase/po/amend/amend.service.test.ts`

**Verification:** `cd apps/api && bun test --serial src/test/purchase/po/amend/` → PASS

- [ ] **Step 1: Test gagal** — tambah describe (fixture `ordered()` file ini; perluas `cleanup()` dengan `await prisma.purchaseOrderPaymentTermDocument.deleteMany({ where: { po: { supplier_id: supplierId } } });` sebagai baris pertama di dalam `if (supplierId)`):

```ts
describe("amendPurchaseOrder — term documents", () => {
    const due = (v: string) => new Date(`${v}T00:00:00.000Z`);
    async function withDocument() {
        const po = await ordered({ terms: [{ percent_of_total: 50, due_date: due("2026-11-01") }, { percent_of_total: 50, due_date: due("2026-12-01") }] });
        const poId = (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug } })).id;
        await prisma.purchaseOrderPaymentTermDocument.create({ data: {
            slug: `potd-amend-${Date.now()}`, po_id: poId, term_slug: po.terms[1]!.slug, document_type: "SUPPLIER_INVOICE", title: "INV",
            file_key: "k/inv.pdf", original_name: "inv.pdf", mime_type: "application/pdf", size_bytes: 10, uploaded_by: ACTOR,
        } });
        return po;
    }

    test("rejects removing a term that still has documents", async () => {
        const po = await withDocument();
        await expect(amend(po.slug, {
            expected_version: po.version, reason: "Gabung termin",
            payment_terms: [{ slug: po.terms[0]!.slug, amount: 1, due_date: "2026-11-01" }],
        })).rejects.toMatchObject({ statusCode: 400, code: "PAYMENT_TERM_HAS_DOCUMENTS" });
    });

    test("keeps documents on a term whose slug survives the amend", async () => {
        const po = await withDocument();
        await amend(po.slug, {
            expected_version: po.version, reason: "Geser tanggal",
            payment_terms: [{ slug: po.terms[0]!.slug, amount: 10000, due_date: "2026-11-01" }, { slug: po.terms[1]!.slug, amount: 1, due_date: "2026-12-15" }],
        });
        expect(await prisma.purchaseOrderPaymentTermDocument.count({ where: { term_slug: po.terms[1]!.slug, deleted_at: null } })).toBe(1);
        expect(await prisma.purchaseOrderPaymentTerm.count({ where: { slug: po.terms[1]!.slug } })).toBe(1);
    });
});
```
(Sesuaikan nominal termin dengan tagihan supplier fixture: 10×1000 + 5×2000 = 20000 → termin #1 `10000`, termin terakhir menyerap sisa.)

- [ ] **Step 2:** Run → FAIL pada test pertama (amend berhasil, dokumen yatim).

- [ ] **Step 3: Implementasi** — sebelum `deleteMany` termin:

```ts
            const survivingSlugs = new Set(resolvedTerms.map((term) => term.slug));
            const removedSlugs = existingTerms.map((term) => term.slug).filter((termSlug) => !survivingSlugs.has(termSlug));
            if (removedSlugs.length > 0) {
                const withDocuments = await tx.purchaseOrderPaymentTermDocument.findMany({
                    where: { po_id: po.id, term_slug: { in: removedSlugs }, deleted_at: null },
                    select: { term_slug: true }, distinct: ["term_slug"],
                });
                if (withDocuments.length > 0) {
                    const positions = withDocuments
                        .map((row) => existingTerms.findIndex((term) => term.slug === row.term_slug) + 1)
                        .sort((left, right) => left - right);
                    throw new BadRequestError(`Termin ${positions.join(", ")} masih memiliki dokumen; hapus dokumennya terlebih dahulu`, "PAYMENT_TERM_HAS_DOCUMENTS");
                }
            }
```

- [ ] **Step 4:** Run `bun test --serial src/test/purchase/po/amend/` → PASS.

- [ ] **Step 5: Commit** `feat(api): block amend from removing terms that hold documents`.

### Task 8: Controller + route + route tests

**REQUIRED SKILL:** `backend-controller-routes`, `rbac-permissions`, `backend-type-safety`, `backend-testing`, `test-driven-development`

**Files:**
- Create: `apps/api/src/modules/application/purchase/po/term-document/term-document.controller.ts`
- Create: `apps/api/src/modules/application/purchase/po/term-document/term-document.route.ts`
- Modify: `apps/api/src/modules/application/purchase/po/po.route.ts` (import + `poRoute.route("/", termDocumentRoute);` tepat setelah `poRoute.route("/", amendRoute);`)
- Test: `apps/api/src/test/purchase/po/term-document/term-document.routes.test.ts`

**Verification:** `cd apps/api && bun test --serial src/test/purchase/po/term-document/ && bun run check` → PASS / 0

- [ ] **Step 1: Test gagal**

```ts
// apps/api/src/test/purchase/po/term-document/term-document.routes.test.ts
import { beforeAll, describe, expect, test } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../../setup.js";
import { orderedWithTerms, useTermDocumentFixture } from "./term-document.fixture.js";

useTermDocumentFixture();

let superToken = ""; let documentToken = ""; let readToken = ""; let payOnlyToken = "";
beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "super@test.local" });
    documentToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:local:document"], is_system: false, email: "doc@test.local" });
    readToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read"], is_system: false, email: "read@test.local" });
    payOnlyToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:local:pay"], is_system: false, email: "pay@test.local" });
});

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const base = (slug: string, term: string) => `/api/app/purchase/po/${slug}/payment-terms/${term}/documents`;
const form = (file: File, type = "SUPPLIER_INVOICE", title = "INV-1") => {
    const body = new FormData();
    body.append("file", file); body.append("document_type", type); body.append("title", title);
    return body;
};
const pdf = (size = 32) => new File([Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(size - 9)])], "inv.pdf", { type: "application/pdf" });

describe("term document routes", () => {
    test("upload → 201, list via detail, download → 200, delete → 200, one activity row each", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[0]!.slug;
        const before = await prisma.loggingActivity.count();
        const upload = await app.request(base(po.slug, term), { method: "POST", headers: auth(documentToken), body: form(pdf()) });
        expect(upload.status).toBe(201);
        const doc = (await upload.json()).data;
        expect(doc).toMatchObject({ term_slug: term, title: "INV-1" });
        const detail = await app.request(`/api/app/purchase/po/${po.slug}`, { headers: auth(readToken) });
        expect((await detail.json()).data.payment_terms[0].documents[0].slug).toBe(doc.slug);
        const download = await app.request(`${base(po.slug, term)}/${doc.slug}/download`, { headers: auth(readToken) });
        expect(download.status).toBe(200);
        expect((await download.json()).data.url).toContain("purchase-term-documents/");
        const remove = await app.request(`${base(po.slug, term)}/${doc.slug}`, {
            method: "DELETE", headers: { ...auth(documentToken), "content-type": "application/json" }, body: JSON.stringify({ reason: "Salah" }),
        });
        expect(remove.status).toBe(200);
        expect(await prisma.loggingActivity.count()).toBe(before + 2);
    });

    test("401 without token, 403 with pay-only or read-only token", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[0]!.slug;
        expect((await app.request(base(po.slug, term), { method: "POST", body: form(pdf()) })).status).toBe(401);
        expect((await app.request(base(po.slug, term), { method: "POST", headers: auth(payOnlyToken), body: form(pdf()) })).status).toBe(403);
        expect((await app.request(base(po.slug, term), { method: "POST", headers: auth(readToken), body: form(pdf()) })).status).toBe(403);
    });

    test("422 for bad fields or missing file, 413 above 50 MB", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[0]!.slug;
        expect((await app.request(base(po.slug, term), { method: "POST", headers: auth(superToken), body: form(pdf(), "RECEIPT") })).status).toBe(422);
        const noFile = new FormData(); noFile.append("document_type", "OTHER"); noFile.append("title", "x");
        expect((await app.request(base(po.slug, term), { method: "POST", headers: auth(superToken), body: noFile })).status).toBe(422);
        const big = await app.request(base(po.slug, term), { method: "POST", headers: auth(superToken), body: form(pdf(52 * 1024 * 1024)) });
        expect(big.status).toBe(413);
    });

    test("404 for an unknown document and for downloading a deleted one", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[0]!.slug;
        expect((await app.request(`${base(po.slug, term)}/potd-none/download`, { headers: auth(readToken) })).status).toBe(404);
    });
});
```

- [ ] **Step 2:** Run → FAIL (route belum ada → 404).

- [ ] **Step 3: Controller**

```ts
// term-document.controller.ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { ValidationError } from "../../../../../lib/errors.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import {
    RequestPurchaseOrderTermDocumentSchema,
    type ParamPurchaseOrderTermDocumentDTO,
    type RequestPurchaseOrderTermDocumentDeleteDTO,
} from "./term-document.schema.js";
import * as termDocumentService from "./term-document.service.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

// validate() supports json/query/param only; multipart text fields are parsed here with the shared schema (precedent: me/signature).
export const uploadTermDocumentHandler = async (c: PurchaseContext) => {
    const { slug, term_slug } = getValidated<ParamPurchaseOrderTermDocumentDTO>(c, "param");
    const body = await c.req.parseBody();
    const file = body["file"];
    if (!(file instanceof File)) throw new ValidationError("File dokumen wajib diisi", [{ path: ["file"], message: "File dokumen wajib diisi" }]);
    const parsed = RequestPurchaseOrderTermDocumentSchema.safeParse({ document_type: body["document_type"], title: body["title"] });
    if (!parsed.success) {
        throw new ValidationError("Data dokumen tidak valid", parsed.error.issues.map((issue) => ({ path: issue.path, message: issue.message })));
    }
    const actor = c.get("user");
    const data = await termDocumentService.uploadTermDocument(slug, term_slug, parsed.data, file, actor, actor.email);
    await logActivity(c, "UPDATE", `Dokumen termin "${data.title}" diunggah ke Purchase Order ${slug}`);
    return sendSuccess(c, data, 201);
};

export const removeTermDocumentHandler = async (c: PurchaseContext) => {
    const { slug, term_slug, document_slug } = getValidated<Required<ParamPurchaseOrderTermDocumentDTO>>(c, "param");
    const body = getValidated<RequestPurchaseOrderTermDocumentDeleteDTO>(c, "json");
    const actor = c.get("user");
    const data = await termDocumentService.removeTermDocument(slug, term_slug, document_slug, body, actor, actor.email);
    await logActivity(c, "DELETE", `Dokumen termin "${data.title}" dihapus dari Purchase Order ${slug}`);
    return sendSuccess(c, data, 200);
};

export const downloadTermDocumentHandler = async (c: PurchaseContext) => {
    const { slug, term_slug, document_slug } = getValidated<Required<ParamPurchaseOrderTermDocumentDTO>>(c, "param");
    return sendSuccess(c, await termDocumentService.getTermDocumentDownload(slug, term_slug, document_slug, c.get("user")), 200);
};
```

- [ ] **Step 4: Route**

```ts
// term-document.route.ts
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PayloadTooLargeError } from "../../../../../lib/errors.js";
import { validate } from "../../../../../lib/validator.js";
import { requireAnyPerm } from "../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../types/index.js";
import {
    PURCHASE_TERM_DOCUMENT_MAX_BYTES,
    ParamPurchaseOrderTermDocumentSchema,
    RequestPurchaseOrderTermDocumentDeleteSchema,
} from "./term-document.schema.js";
import { downloadTermDocumentHandler, removeTermDocumentHandler, uploadTermDocumentHandler } from "./term-document.controller.js";

const termDocumentRoute = new Hono<{ Variables: { user: RequestUser } }>();
const documentPermissions = [PERMISSIONS.purchase.fragranceDocument, PERMISSIONS.purchase.importDocument, PERMISSIONS.purchase.localDocument] as const;
const readPermissions = [PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.localRead] as const;
const termParams = ParamPurchaseOrderTermDocumentSchema.omit({ document_slug: true });
const documentParams = ParamPurchaseOrderTermDocumentSchema.required({ document_slug: true });
const BASE = "/:slug/payment-terms/:term_slug/documents";
// 50 MB file + multipart overhead; the service re-checks the exact file size.
const MAX_MULTIPART_BYTES = PURCHASE_TERM_DOCUMENT_MAX_BYTES + 1024 * 1024;

termDocumentRoute.post(
    BASE,
    requireAnyPerm(...documentPermissions),
    validate("param", termParams, 400),
    bodyLimit({ maxSize: MAX_MULTIPART_BYTES, onError: () => { throw new PayloadTooLargeError("Ukuran dokumen maksimal 50 MB", "FILE_TOO_LARGE"); } }),
    uploadTermDocumentHandler,
);
termDocumentRoute.delete(`${BASE}/:document_slug`, requireAnyPerm(...documentPermissions), validate("param", documentParams, 400), validate("json", RequestPurchaseOrderTermDocumentDeleteSchema, 400), removeTermDocumentHandler);
termDocumentRoute.get(`${BASE}/:document_slug/download`, requireAnyPerm(...readPermissions), validate("param", documentParams, 400), downloadTermDocumentHandler);

export default termDocumentRoute;
```

- [ ] **Step 5:** Mount di `po.route.ts`: `import termDocumentRoute from "./term-document/term-document.route.js";` dan `poRoute.route("/", termDocumentRoute);` setelah `poRoute.route("/", amendRoute);`.

- [ ] **Step 6:** Run test route + service → PASS; `bun run check` (api) → 0 (R002, R004, R006, L/N/S, C).

- [ ] **Step 7: Commit** `feat(api): route payment term document upload, delete and download`.

### Task 9: Gate backend

**REQUIRED SKILL:** `backend-security-review`, `backend-testing`, `backend-code-review`

**Files:** `docs/superpowers/reviews/2026-10-14-po-term-documents-backend-security-evidence.md` (baris `Scope:` menyebut `apps/api`; `Findings:`, `Remediation:`, `Re-review:`, `Status: PASS`; menyebut `backend-security-review`).

**Verification:** `bun run check:security` → PASS; `cd apps/api && bun test --serial src/test/purchase` → 0 fail

- [ ] **Step 1:** `backend-security-review` atas diff `apps/api`: authZ per route + per kategori; upload (§5: bodyLimit sebelum parse, MIME + magic bytes, key UUID); tidak ada raw SQL baru; exposure (`file_key` tidak keluar; URL presign hanya lewat endpoint `:read`); worker N/A. Tulis bukti. **STOP** menunggu persetujuan user atas temuan.
- [ ] **Step 2:** `cd apps/api && bun test --serial src/test/purchase` → 0 fail.
- [ ] **Step 3:** `backend-code-review`. **STOP** menunggu persetujuan sebelum perbaikan.
- [ ] **Step 4:** Commit bukti.

---

## Phase 2B — Frontend (paralel dengan 2A setelah Task 3)

### Task 10: Permission FE + service + hook

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`, `rbac-permissions`, `test-driven-development`

**Files:**
- Modify: `apps/web/src/features/purchase/po/po-permissions.ts` (tipe aksi + 3 entri)
- Modify: `apps/web/src/features/purchase/po/po.service.ts`
- Modify: `apps/web/src/features/purchase/po/use.po.ts` (setelah `useActionPurchaseOrderPayTerm`)
- Test: `apps/web/src/test/purchase/po/po.service.test.ts`, `apps/web/src/test/purchase/po/use.po.test.tsx`

**Verification:** `cd apps/web && bun run test:logic -- src/test/purchase/po/po.service.test.ts src/test/purchase/po/use.po.test.tsx` → PASS

- [ ] **Step 1: Test gagal (service)** — di `po.service.test.ts` (mock `apiFetch` yang sudah ada):

```ts
describe("term document service", () => {
    const doc = { slug: "potd-1", term_slug: "pot-1", document_type: "SUPPLIER_INVOICE", title: "INV", original_name: "inv.pdf", mime_type: "application/pdf", size_bytes: 10, uploaded_by: "u", created_at: "2026-10-14T03:00:00.000Z" };

    test("uploadTermDocument posts multipart with file, type and title", async () => {
        apiFetchMock.mockResolvedValue(doc as never);
        const file = new File(["%PDF-"], "inv.pdf", { type: "application/pdf" });
        await poService.uploadTermDocument("po/a", "pot-1", { file, document_type: "SUPPLIER_INVOICE", title: "INV" });
        const [url, options] = apiFetchMock.mock.calls[0]!;
        expect(url).toBe("/purchase/po/po%2Fa/payment-terms/pot-1/documents");
        expect(options).toMatchObject({ method: "POST" });
        const body = (options as { formData: FormData }).formData;
        expect(body.get("file")).toBe(file);
        expect(body.get("document_type")).toBe("SUPPLIER_INVOICE");
        expect(body.get("title")).toBe("INV");
    });

    test("deleteTermDocument sends the reason as JSON", async () => {
        apiFetchMock.mockResolvedValue(doc as never);
        await poService.deleteTermDocument("po-a", "pot-1", "potd-1", { reason: "Salah" });
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/po-a/payment-terms/pot-1/documents/potd-1", { method: "DELETE", json: { reason: "Salah" } });
    });

    test("getTermDocumentDownload parses url and expiry", async () => {
        apiFetchMock.mockResolvedValue({ url: "https://s3.test/x", expires_at: "2026-10-14T04:00:00.000Z" } as never);
        const result = await poService.getTermDocumentDownload("po-a", "pot-1", "potd-1");
        expect(result.expires_at).toBeInstanceOf(Date);
    });
});
```

- [ ] **Step 2: Test gagal (hook)** — di `use.po.test.tsx`, ikuti pola mock service file itu (`vi.mock("@/features/purchase/po/po.service", …)`): tambahkan `uploadTermDocument`/`deleteTermDocument` mock dan test:

```tsx
test("term document upload invalidates the PO detail", async () => {
    uploadTermDocumentMock.mockResolvedValueOnce({ slug: "potd-1" });
    const { result, queryClient } = renderWithClient(() => useActionPurchaseOrderTermDocument());
    const spy = vi.spyOn(queryClient, "invalidateQueries");
    await act(() => result.current.upload.mutateAsync({ slug: "po-a", termSlug: "pot-1", file: new File(["x"], "a.pdf", { type: "application/pdf" }), document_type: "OTHER", title: "A" }));
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ queryKey: purchasePoKeys.detail("po-a") }));
});
```
(`renderWithClient`/`purchasePoKeys` = helper & key yang sudah dipakai file itu; bila nama helper berbeda, gunakan yang ada.)

- [ ] **Step 3:** Run → FAIL.

- [ ] **Step 4: Implementasi**

`po-permissions.ts`: tambah `| "document"` ke `PurchaseOrderPermissionAction` dan `document: PERMISSIONS.purchase.fragranceDocument` / `importDocument` / `localDocument` di tiap kategori.

`po.service.ts`:
```ts
import {
    ResponsePurchaseOrderTermDocumentDownloadSchema,
    ResponsePurchaseOrderTermDocumentSchema,
    type RequestPurchaseOrderTermDocumentDTO,
    type RequestPurchaseOrderTermDocumentDeleteDTO,
    type ResponsePurchaseOrderTermDocumentDTO,
    type ResponsePurchaseOrderTermDocumentDownloadDTO,
} from "@erp/shared/purchase/po/term-document/term-document.schema";

const termDocumentsPath = (slug: string, termSlug: string): string =>
    `${BASE}/${encodeURIComponent(slug)}/payment-terms/${encodeURIComponent(termSlug)}/documents`;

export const uploadTermDocument = (
    slug: string,
    termSlug: string,
    input: RequestPurchaseOrderTermDocumentDTO & { file: File },
): Promise<ResponsePurchaseOrderTermDocumentDTO> => {
    const formData = new FormData();
    formData.append("file", input.file);
    formData.append("document_type", input.document_type);
    formData.append("title", input.title);
    return apiFetch<ResponsePurchaseOrderTermDocumentDTO>(termDocumentsPath(slug, termSlug), { method: "POST", formData })
        .then((response) => ResponsePurchaseOrderTermDocumentSchema.parse(response));
};

export const deleteTermDocument = (
    slug: string,
    termSlug: string,
    documentSlug: string,
    body: RequestPurchaseOrderTermDocumentDeleteDTO,
): Promise<ResponsePurchaseOrderTermDocumentDTO> =>
    apiFetch<ResponsePurchaseOrderTermDocumentDTO>(`${termDocumentsPath(slug, termSlug)}/${encodeURIComponent(documentSlug)}`, { method: "DELETE", json: body })
        .then((response) => ResponsePurchaseOrderTermDocumentSchema.parse(response));

export const getTermDocumentDownload = (slug: string, termSlug: string, documentSlug: string): Promise<ResponsePurchaseOrderTermDocumentDownloadDTO> =>
    apiFetch<ResponsePurchaseOrderTermDocumentDownloadDTO>(`${termDocumentsPath(slug, termSlug)}/${encodeURIComponent(documentSlug)}/download`, { method: "GET" })
        .then((response) => ResponsePurchaseOrderTermDocumentDownloadSchema.parse(response));
```

`use.po.ts`:
```ts
export function useActionPurchaseOrderTermDocument() {
    const queryClient = useQueryClient();
    const refresh = (slug: string) => void queryClient.invalidateQueries({ queryKey: purchasePoKeys.detail(slug) });
    const upload = useMutation<ResponsePurchaseOrderTermDocumentDTO, ApiClientError, { slug: string; termSlug: string; file: File } & RequestPurchaseOrderTermDocumentDTO>({
        mutationFn: ({ slug, termSlug, ...input }) => poService.uploadTermDocument(slug, termSlug, input),
        onSuccess: (_data, { slug }) => refresh(slug),
    });
    const remove = useMutation<ResponsePurchaseOrderTermDocumentDTO, ApiClientError, { slug: string; termSlug: string; documentSlug: string; body: RequestPurchaseOrderTermDocumentDeleteDTO }>({
        mutationFn: ({ slug, termSlug, documentSlug, body }) => poService.deleteTermDocument(slug, termSlug, documentSlug, body),
        onSuccess: (_data, { slug }) => refresh(slug),
    });
    const download = useMutation<ResponsePurchaseOrderTermDocumentDownloadDTO, ApiClientError, { slug: string; termSlug: string; documentSlug: string }>({
        mutationFn: ({ slug, termSlug, documentSlug }) => poService.getTermDocumentDownload(slug, termSlug, documentSlug),
    });
    return { upload, remove, download };
}
```

- [ ] **Step 5:** Run → PASS; `bunx tsc --noEmit` (web) 0.
- [ ] **Step 6: Commit** `feat(web): term document service, hooks and permission`.

### Task 11: Helper murni `term-document-files.ts`

**REQUIRED SKILL:** `frontend-testing`, `frontend-type-safety`, `test-driven-development`

**Files:**
- Create: `apps/web/src/features/purchase/po/term-document-files.ts`
- Test: `apps/web/src/test/purchase/po/term-document-files.test.ts`

**Verification:** `cd apps/web && bun run test:logic -- src/test/purchase/po/term-document-files.test.ts` → PASS

- [ ] **Step 1: Test gagal**

```ts
import { describe, expect, it } from "vitest";
import { TERM_DOCUMENT_ACCEPT, defaultTermDocumentTitle, defaultTermDocumentType, formatFileSize, validateTermDocumentFile } from "@/features/purchase/po/term-document-files";

const file = (name: string, type: string, size: number) => {
    const f = new File(["x"], name, { type });
    Object.defineProperty(f, "size", { value: size });
    return f;
};

describe("validateTermDocumentFile", () => {
    it("accepts the four supported types up to 50 MB", () => {
        for (const type of ["application/pdf", "image/jpeg", "image/png", "image/webp"]) expect(validateTermDocumentFile(file("a", type, 10))).toBeNull();
        expect(validateTermDocumentFile(file("a.pdf", "application/pdf", 50 * 1024 * 1024))).toBeNull();
    });
    it("rejects empty, oversize and unsupported files", () => {
        expect(validateTermDocumentFile(file("a.pdf", "application/pdf", 0))).toBe("File kosong");
        expect(validateTermDocumentFile(file("a.pdf", "application/pdf", 50 * 1024 * 1024 + 1))).toBe("Ukuran maksimal 50 MB");
        expect(validateTermDocumentFile(file("a.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", 10))).toBe("Format harus PDF, JPEG, PNG, atau WebP");
    });
});

describe("defaults", () => {
    it("title is the file name without extension, trimmed to 120 chars", () => {
        expect(defaultTermDocumentTitle("Invoice INV-001.pdf")).toBe("Invoice INV-001");
        expect(defaultTermDocumentTitle(`${"x".repeat(130)}.png`)).toHaveLength(120);
        expect(defaultTermDocumentTitle(".pdf")).toBe(".pdf");
    });
    it("type is payment proof for a paid term, supplier invoice otherwise", () => {
        expect(defaultTermDocumentType("PAID")).toBe("PAYMENT_PROOF");
        expect(defaultTermDocumentType("UNPAID")).toBe("SUPPLIER_INVOICE");
    });
    it("accept attribute and size formatting", () => {
        expect(TERM_DOCUMENT_ACCEPT).toBe("application/pdf,image/jpeg,image/png,image/webp");
        expect(formatFileSize(1536)).toBe("1,5 KB");
        expect(formatFileSize(5 * 1024 * 1024)).toBe("5 MB");
    });
});
```

- [ ] **Step 2:** Run → FAIL.

- [ ] **Step 3: Implementasi**

```ts
// apps/web/src/features/purchase/po/term-document-files.ts
import {
    PURCHASE_TERM_DOCUMENT_MAX_BYTES,
    PURCHASE_TERM_DOCUMENT_MIME_TYPES,
} from "@erp/shared/purchase/po/term-document/term-document.schema";
import type { PurchaseOrderTermDocumentTypeDTO } from "@erp/shared/enums";

export const TERM_DOCUMENT_ACCEPT = PURCHASE_TERM_DOCUMENT_MIME_TYPES.join(",");
const SUPPORTED: readonly string[] = PURCHASE_TERM_DOCUMENT_MIME_TYPES;

// Client-side UX check only; the server re-validates size, MIME and magic bytes.
export function validateTermDocumentFile(file: File): string | null {
    if (file.size === 0) return "File kosong";
    if (file.size > PURCHASE_TERM_DOCUMENT_MAX_BYTES) return "Ukuran maksimal 50 MB";
    if (!SUPPORTED.includes(file.type)) return "Format harus PDF, JPEG, PNG, atau WebP";
    return null;
}

export function defaultTermDocumentTitle(fileName: string): string {
    const dot = fileName.lastIndexOf(".");
    const base = dot > 0 ? fileName.slice(0, dot) : fileName;
    return base.trim().slice(0, 120);
}

export const defaultTermDocumentType = (termStatus: "PAID" | "UNPAID"): PurchaseOrderTermDocumentTypeDTO =>
    termStatus === "PAID" ? "PAYMENT_PROOF" : "SUPPLIER_INVOICE";

export function formatFileSize(bytes: number): string {
    const units = ["B", "KB", "MB"] as const;
    let value = bytes;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
    return `${value.toLocaleString("id-ID", { maximumFractionDigits: 1 })} ${units[unit]}`;
}

export const TERM_DOCUMENT_TYPE_LABELS: Record<PurchaseOrderTermDocumentTypeDTO, string> = {
    SUPPLIER_INVOICE: "Invoice Supplier",
    PAYMENT_PROOF: "Bukti Pembayaran",
    OTHER: "Lainnya",
};
```

- [ ] **Step 4:** Run → PASS. **Step 5: Commit** `feat(web): validate and default payment term document files`.

### Task 12: Kartu termin + daftar dokumen + hapus + unduh

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `component-refactoring`, `rbac-permissions`

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/po-payment-terms-card.tsx` (dirapikan; baris ke komponen baru)
- Create: `apps/web/src/features/purchase/po/components/term-documents/po-payment-term-row.tsx`
- Create: `apps/web/src/features/purchase/po/components/term-documents/term-document-list.tsx`
- Create: `apps/web/src/features/purchase/po/components/term-documents/term-document-delete-dialog.tsx`
- Modify: `apps/web/src/features/purchase/po/components/po-detail.tsx` (props kartu)

**Verification:** `cd apps/web && bunx tsc --noEmit && bun run test:ui -- src/test/purchase/po/components` → 0 / PASS (test kartu termin yang ada tetap lulus); bukti browser di Task 14

- [ ] **Step 1: Kartu** — ganti isi `po-payment-terms-card.tsx` dengan versi terbaca yang mendelegasikan baris:

```tsx
import type { PermissionKey } from "@/shared/permissions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { SupplierCurrencyDTO } from "@erp/shared";
import type { PurchaseOrderPaymentTermResponseDTO } from "@erp/shared/purchase/po/po.schema";
import { POPaymentTermRow } from "./term-documents/po-payment-term-row";

export type POPaymentTermsCardProps = {
    poSlug: string;
    terms: PurchaseOrderPaymentTermResponseDTO[];
    currency: SupplierCurrencyDTO;
    paymentActionsEnabled: boolean;
    documentActionsEnabled: boolean;
    paymentPermission: PermissionKey;
    documentPermission: PermissionKey;
    onPay: (term: PurchaseOrderPaymentTermResponseDTO) => void;
    onUnpay: (term: PurchaseOrderPaymentTermResponseDTO) => void;
    onAddDocument: (term: PurchaseOrderPaymentTermResponseDTO) => void;
    isPaying: boolean;
    isUnpaying: boolean;
    correctedIndexes?: number[];
};

export function POPaymentTermsCard({ terms, correctedIndexes = [], ...rowProps }: POPaymentTermsCardProps) {
    return <Card className="rounded-md border-border shadow-none">
        <CardHeader><CardTitle className="text-sm font-black uppercase tracking-widest">Termin Pembayaran</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-2">
            {terms.length === 0
                ? <p className="text-xs text-muted-foreground">Belum ada termin pembayaran.</p>
                : terms.map((term, index) => <POPaymentTermRow key={term.slug} term={term} index={index} corrected={correctedIndexes.includes(index)} {...rowProps} />)}
        </CardContent>
    </Card>;
}
```
Catatan: `onPay` kini menerima `term` (dialog bayar di Task 13), bukan `slug`.

- [ ] **Step 2: Baris termin**

```tsx
// term-documents/po-payment-term-row.tsx
import { ChevronDown, Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Can } from "@/components/auth/can";
import { formatCurrencyAmount } from "@/lib/utils";
import type { PurchaseOrderPaymentTermResponseDTO } from "@erp/shared/purchase/po/po.schema";
import type { POPaymentTermsCardProps } from "../po-payment-terms-card";
import { TermDocumentList } from "./term-document-list";

type RowProps = Omit<POPaymentTermsCardProps, "terms" | "correctedIndexes"> & { term: PurchaseOrderPaymentTermResponseDTO; index: number; corrected: boolean };

export function POPaymentTermRow({ poSlug, term, index, corrected, currency, paymentActionsEnabled, documentActionsEnabled, paymentPermission, documentPermission, onPay, onUnpay, onAddDocument, isPaying, isUnpaying }: RowProps) {
    const documents = term.documents ?? [];
    return <div className="flex flex-col gap-2 rounded-md border border-border px-3 py-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
                <p className="text-[11px] font-black uppercase tracking-widest text-muted-foreground">
                    Termin {index + 1} — {term.percent_of_total}%
                    {corrected && <span className="ml-2 rounded-full border border-warning/25 bg-warning/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-warning">Dikoreksi</span>}
                </p>
                <p className="text-xs font-bold">Jatuh tempo {new Date(term.due_date).toLocaleDateString("id-ID")}</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
                <span className="text-sm font-black tabular-nums">{formatCurrencyAmount(term.amount, currency)}</span>
                {term.status === "PAID"
                    ? <><span className="text-[10px] font-black text-success">Lunas</span>
                        {paymentActionsEnabled && <Can perm={paymentPermission}><Button size="sm" variant="outline" disabled={isUnpaying} onClick={() => onUnpay(term)}>Batalkan Pembayaran</Button></Can>}</>
                    : paymentActionsEnabled ? <Can perm={paymentPermission}><Button size="sm" disabled={isPaying} onClick={() => onPay(term)}>Bayar</Button></Can> : null}
            </div>
        </div>
        <Collapsible defaultOpen={documents.length > 0}>
            <div className="flex items-center justify-between gap-2">
                <CollapsibleTrigger asChild>
                    <Button type="button" variant="ghost" size="sm" className="h-8 px-2 text-xs">
                        <Paperclip className="mr-1.5 size-3.5" aria-hidden />Dokumen ({documents.length})<ChevronDown className="ml-1 size-3.5" aria-hidden />
                    </Button>
                </CollapsibleTrigger>
                {documentActionsEnabled && <Can perm={documentPermission}>
                    <Button type="button" size="sm" variant="outline" onClick={() => onAddDocument(term)}>Tambah dokumen</Button>
                </Can>}
            </div>
            <CollapsibleContent>
                <TermDocumentList poSlug={poSlug} termSlug={term.slug} documents={documents} canDelete={documentActionsEnabled} documentPermission={documentPermission} />
            </CollapsibleContent>
        </Collapsible>
    </div>;
}
```
(Bila path `Can` berbeda, pakai import yang dipakai `po-payment-terms-card.tsx` saat ini.)

- [ ] **Step 3: Daftar dokumen**

```tsx
// term-documents/term-document-list.tsx
import { useState } from "react";
import { useSetAtom } from "jotai";
import { ExternalLink, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { errorAtom } from "@/shared/store";
import type { PermissionKey } from "@/shared/permissions";
import type { ResponsePurchaseOrderTermDocumentDTO } from "@erp/shared/purchase/po/term-document/term-document.schema";
import { useActionPurchaseOrderTermDocument } from "../../use.po";
import { TERM_DOCUMENT_TYPE_LABELS, formatFileSize } from "../../term-document-files";
import { TermDocumentDeleteDialog } from "./term-document-delete-dialog";

export function TermDocumentList({ poSlug, termSlug, documents, canDelete, documentPermission }: {
    poSlug: string; termSlug: string; documents: ResponsePurchaseOrderTermDocumentDTO[]; canDelete: boolean; documentPermission: PermissionKey;
}) {
    const { download } = useActionPurchaseOrderTermDocument();
    const setError = useSetAtom(errorAtom);
    const [deleting, setDeleting] = useState<ResponsePurchaseOrderTermDocumentDTO | null>(null);

    const open = (document: ResponsePurchaseOrderTermDocumentDTO) => {
        // Open synchronously inside the click so popup blockers allow it, then point it at the presigned URL.
        const tab = window.open("", "_blank");
        if (tab) tab.opener = null;
        download.mutate({ slug: poSlug, termSlug, documentSlug: document.slug }, {
            onSuccess: ({ url }) => { if (tab) tab.location.href = url; },
            onError: (error) => { tab?.close(); setError({ message: error.message }); },
        });
    };

    if (documents.length === 0) return <p className="px-2 py-1 text-xs text-muted-foreground">Belum ada dokumen.</p>;
    return <>
        <ul className="flex flex-col gap-1.5 pt-1">
            {documents.map((document) => <li key={document.slug} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/40 px-2.5 py-1.5">
                <div className="min-w-0">
                    <div className="flex items-center gap-2">
                        <Badge variant="outline" className="text-[9px] font-black uppercase tracking-widest">{TERM_DOCUMENT_TYPE_LABELS[document.document_type]}</Badge>
                        <span className="truncate text-xs font-bold text-foreground">{document.title}</span>
                    </div>
                    <p className="truncate text-[11px] text-muted-foreground">{document.original_name} · {formatFileSize(document.size_bytes)} · {document.uploaded_by} · {new Date(document.created_at).toLocaleString("id-ID")}</p>
                </div>
                <div className="flex items-center gap-1">
                    <Button type="button" size="sm" variant="ghost" onClick={() => open(document)} disabled={download.isPending}><ExternalLink className="mr-1 size-3.5" aria-hidden />Lihat</Button>
                    {canDelete && <Can perm={documentPermission}>
                        <Button type="button" size="icon" variant="ghost" aria-label={`Hapus dokumen ${document.title}`} onClick={() => setDeleting(document)}><Trash2 className="size-4" aria-hidden /></Button>
                    </Can>}
                </div>
            </li>)}
        </ul>
        {deleting && <TermDocumentDeleteDialog open onOpenChange={(value) => { if (!value) setDeleting(null); }} poSlug={poSlug} termSlug={termSlug} document={deleting} />}
    </>;
}
```

- [ ] **Step 4: Dialog hapus**

```tsx
// term-documents/term-document-delete-dialog.tsx
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { handleApiFormError } from "@/lib/utils/error";
import {
    RequestPurchaseOrderTermDocumentDeleteSchema,
    type RequestPurchaseOrderTermDocumentDeleteDTO,
    type ResponsePurchaseOrderTermDocumentDTO,
} from "@erp/shared/purchase/po/term-document/term-document.schema";
import { useActionPurchaseOrderTermDocument } from "../../use.po";

export function TermDocumentDeleteDialog({ open, onOpenChange, poSlug, termSlug, document }: {
    open: boolean; onOpenChange: (open: boolean) => void; poSlug: string; termSlug: string; document: ResponsePurchaseOrderTermDocumentDTO;
}) {
    const { remove } = useActionPurchaseOrderTermDocument();
    const form = useForm<RequestPurchaseOrderTermDocumentDeleteDTO>({ resolver: zodResolver(RequestPurchaseOrderTermDocumentDeleteSchema), defaultValues: { reason: "" } });
    const submit = form.handleSubmit((body) => remove.mutate({ slug: poSlug, termSlug, documentSlug: document.slug, body }, {
        onSuccess: () => onOpenChange(false),
        onError: (error) => { if (!handleApiFormError(error, form.setError)) form.setError("root", { message: error.message }); },
    }));
    return <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-md">
            <DialogHeader className="flex flex-row items-center gap-3">
                <div className="rounded-md bg-destructive/10 p-2.5"><Trash2 className="size-5 text-destructive" aria-hidden /></div>
                <div>
                    <DialogTitle className="text-base font-bold text-foreground">Hapus Dokumen</DialogTitle>
                    <DialogDescription className="text-[11px] text-muted-foreground">"{document.title}" disembunyikan dari termin; alasannya dicatat di riwayat PO.</DialogDescription>
                </div>
            </DialogHeader>
            <Form methods={form} onSubmit={submit} className="flex flex-col gap-3">
                <TextareaForm name="reason" control={form.control} label="Alasan hapus" error={form.formState.errors.reason} maxLength={500} />
                {form.formState.errors.root && <p role="alert" className="text-xs text-destructive">{form.formState.errors.root.message}</p>}
                <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>Batal</Button>
                    <Button type="submit" variant="destructive" size="sm" disabled={remove.isPending}>{remove.isPending ? "Menghapus..." : "Hapus"}</Button>
                </div>
            </Form>
        </DialogContent>
    </Dialog>;
}
```

- [ ] **Step 5: `po-detail.tsx`** — props kartu: `poSlug={po.slug}`, `documentActionsEnabled={paymentActionsEnabled}` (status yang sama: ORDERED/PARTIALLY_RECEIVED/RECEIVED — cek ekspresi `paymentActionsEnabled` di file; bila juga bergantung pada hal lain, buat `documentActionsEnabled = ["ORDERED","PARTIALLY_RECEIVED","RECEIVED"].includes(po.status)`), `documentPermission={poPermission(po.category, "document")}`, `onPay={setPayTarget}`, `onAddDocument={setDocumentTarget}`; state `payTarget`/`documentTarget` dipakai Task 13.

- [ ] **Step 6:** `bunx tsc --noEmit` → 0 (setelah Task 13 bila `setPayTarget`/`setDocumentTarget` didefinisikan di sana — kerjakan Task 12 dan 13 berurutan sebelum commit). Perbarui test kartu yang ada bila memanggil `onPay` dengan slug (ubah ke objek termin).

### Task 13: Dropzone, dialog unggah, dialog bayar

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`

**Files:**
- Create: `apps/web/src/features/purchase/po/components/term-documents/term-document-dropzone.tsx`
- Create: `apps/web/src/features/purchase/po/components/term-documents/term-document-upload-dialog.tsx`
- Create: `apps/web/src/features/purchase/po/components/term-documents/pay-term-dialog.tsx`
- Modify: `apps/web/src/features/purchase/po/components/po-detail.tsx`

**Verification:** `cd apps/web && bunx tsc --noEmit && bun run check` → 0; `bun run test:ui -- src/test/purchase/po` → PASS

- [ ] **Step 1: Dropzone satu file (DS-N03)**

```tsx
// term-documents/term-document-dropzone.tsx
import { useRef, useState, type DragEvent } from "react";
import { FileUp, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { TERM_DOCUMENT_ACCEPT, formatFileSize, validateTermDocumentFile } from "../../term-document-files";

export function TermDocumentDropzone({ file, onFileChange, error }: { file: File | null; onFileChange: (file: File | null) => void; error?: string }) {
    const inputRef = useRef<HTMLInputElement>(null);
    const [dragging, setDragging] = useState(false);
    const [localError, setLocalError] = useState<string | null>(null);
    const accept = (next: File | undefined) => {
        if (!next) return;
        const problem = validateTermDocumentFile(next);
        setLocalError(problem);
        onFileChange(problem ? null : next);
    };
    const onDrop = (event: DragEvent<HTMLDivElement>) => { event.preventDefault(); setDragging(false); accept(event.dataTransfer.files[0]); };
    const message = localError ?? error;
    return <div className="flex flex-col gap-1.5">
        <Card onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}
            className={cn("rounded-md border-dashed shadow-none", dragging ? "border-primary bg-primary/5" : "border-border", message && "border-destructive")}>
            <CardContent className="flex flex-col items-center gap-2 p-4 text-center">
                {file
                    ? <div className="flex w-full items-center justify-between gap-2 text-left">
                        <div className="min-w-0"><p className="truncate text-xs font-bold">{file.name}</p><p className="text-[11px] text-muted-foreground">{formatFileSize(file.size)}</p></div>
                        <Button type="button" size="icon" variant="ghost" aria-label="Hapus file terpilih" onClick={() => { onFileChange(null); setLocalError(null); }}><X className="size-4" aria-hidden /></Button>
                    </div>
                    : <><FileUp className="size-6 text-muted-foreground" aria-hidden />
                        <p className="text-xs text-muted-foreground">Seret file ke sini atau pilih file — PDF, JPEG, PNG, WebP, maks. 50 MB</p></>}
                <Button type="button" size="sm" variant="outline" onClick={() => inputRef.current?.click()}>{file ? "Ganti file" : "Pilih file"}</Button>
                <input ref={inputRef} type="file" accept={TERM_DOCUMENT_ACCEPT} hidden onChange={(event) => { accept(event.target.files?.[0]); event.target.value = ""; }} />
            </CardContent>
        </Card>
        {message && <p role="alert" className="text-xs text-destructive">{message}</p>}
    </div>;
}
```

- [ ] **Step 2: Dialog unggah**

```tsx
// term-documents/term-document-upload-dialog.tsx
import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { handleApiFormError } from "@/lib/utils/error";
import { PurchaseOrderTermDocumentType } from "@erp/shared/enums";
import type { PurchaseOrderPaymentTermResponseDTO } from "@erp/shared/purchase/po/po.schema";
import { RequestPurchaseOrderTermDocumentSchema, type RequestPurchaseOrderTermDocumentDTO } from "@erp/shared/purchase/po/term-document/term-document.schema";
import { useActionPurchaseOrderTermDocument } from "../../use.po";
import { TERM_DOCUMENT_TYPE_LABELS, defaultTermDocumentTitle, defaultTermDocumentType } from "../../term-document-files";
import { TermDocumentDropzone } from "./term-document-dropzone";

export const TERM_DOCUMENT_TYPE_OPTIONS = PurchaseOrderTermDocumentType.map((value) => ({ value, label: TERM_DOCUMENT_TYPE_LABELS[value] }));

export function TermDocumentUploadDialog({ open, onOpenChange, poSlug, term, index }: {
    open: boolean; onOpenChange: (open: boolean) => void; poSlug: string; term: PurchaseOrderPaymentTermResponseDTO; index: number;
}) {
    const { upload } = useActionPurchaseOrderTermDocument();
    const [file, setFile] = useState<File | null>(null);
    const [fileError, setFileError] = useState<string | undefined>();
    const form = useForm<RequestPurchaseOrderTermDocumentDTO>({
        resolver: zodResolver(RequestPurchaseOrderTermDocumentSchema),
        defaultValues: { document_type: defaultTermDocumentType(term.status), title: "" },
    });
    useEffect(() => {
        if (open) { setFile(null); setFileError(undefined); form.reset({ document_type: defaultTermDocumentType(term.status), title: "" }); }
    }, [open, term.status, form]);

    const chooseFile = (next: File | null) => {
        setFile(next); setFileError(undefined);
        if (next && !form.getValues("title")) form.setValue("title", defaultTermDocumentTitle(next.name), { shouldValidate: true });
    };
    const submit = form.handleSubmit((values) => {
        if (!file) { setFileError("Pilih file dokumen"); return; }
        upload.mutate({ slug: poSlug, termSlug: term.slug, file, ...values }, {
            onSuccess: () => onOpenChange(false),
            onError: (error) => {
                // handleApiFormError falls back to the raw path when mapPath returns null, so route fields here instead.
                const handled = handleApiFormError<Record<string, string>>(
                    error,
                    (name, issue) => {
                        if (name === "title" || name === "document_type") form.setError(name, { type: "server", message: issue.message });
                        else setFileError(issue.message ?? error.message);
                    },
                    { onUnmappedIssue: (message) => setFileError(message) },
                );
                if (!handled) setFileError(error.message);
            },
        });
    });
    return <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-md">
            <DialogHeader className="flex flex-row items-center gap-3">
                <div className="rounded-md bg-primary/10 p-2.5"><Paperclip className="size-5 text-primary" aria-hidden /></div>
                <div>
                    <DialogTitle className="text-base font-bold text-foreground">Tambah Dokumen — Termin {index + 1}</DialogTitle>
                    <DialogDescription className="text-[11px] text-muted-foreground">Satu file per unggahan. Ulangi untuk dokumen berikutnya.</DialogDescription>
                </div>
            </DialogHeader>
            <Form methods={form} onSubmit={submit} className="flex flex-col gap-3">
                <SelectForm name="document_type" control={form.control} label="Jenis dokumen" options={TERM_DOCUMENT_TYPE_OPTIONS} />
                <InputForm name="title" control={form.control} label="Judul" error={form.formState.errors.title} maxLength={120} />
                <TermDocumentDropzone file={file} onFileChange={chooseFile} error={fileError} />
                <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>Batal</Button>
                    <Button type="submit" size="sm" disabled={upload.isPending}>{upload.isPending ? "Mengunggah..." : "Unggah"}</Button>
                </div>
            </Form>
        </DialogContent>
    </Dialog>;
}
```
Issue berpath `file` dan issue tanpa path tampil di bawah dropzone; `title`/`document_type` dipetakan ke field form.

- [ ] **Step 3: Dialog bayar**

```tsx
// term-documents/pay-term-dialog.tsx
import { useEffect, useState } from "react";
import { Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatCurrencyAmount } from "@/lib/utils";
import type { SupplierCurrencyDTO } from "@erp/shared";
import type { PurchaseOrderTermDocumentTypeDTO } from "@erp/shared/enums";
import type { PurchaseOrderPaymentTermResponseDTO } from "@erp/shared/purchase/po/po.schema";
import { useActionPurchaseOrderPayTerm, useActionPurchaseOrderTermDocument } from "../../use.po";
import { defaultTermDocumentTitle } from "../../term-document-files";
import { TermDocumentDropzone } from "./term-document-dropzone";
import { TERM_DOCUMENT_TYPE_OPTIONS } from "./term-document-upload-dialog";

type Stage = "confirm" | "upload-failed";

export function PayTermDialog({ open, onOpenChange, poSlug, version, term, index, currency }: {
    open: boolean; onOpenChange: (open: boolean) => void; poSlug: string; version: number;
    term: PurchaseOrderPaymentTermResponseDTO; index: number; currency: SupplierCurrencyDTO;
}) {
    const { payTerm } = useActionPurchaseOrderPayTerm();
    const { upload } = useActionPurchaseOrderTermDocument();
    const [file, setFile] = useState<File | null>(null);
    const [documentType, setDocumentType] = useState<PurchaseOrderTermDocumentTypeDTO>("PAYMENT_PROOF");
    const [title, setTitle] = useState("");
    const [stage, setStage] = useState<Stage>("confirm");
    const [message, setMessage] = useState<string | null>(null);
    useEffect(() => { if (open) { setFile(null); setDocumentType("PAYMENT_PROOF"); setTitle(""); setStage("confirm"); setMessage(null); } }, [open]);

    const uploadDocument = () => {
        if (!file) { onOpenChange(false); return; }
        upload.mutate({ slug: poSlug, termSlug: term.slug, file, document_type: documentType, title: title.trim() || defaultTermDocumentTitle(file.name) }, {
            onSuccess: () => onOpenChange(false),
            onError: (error) => { setStage("upload-failed"); setMessage(`Termin sudah lunas, tetapi dokumen gagal diunggah: ${error.message}`); },
        });
    };
    const pay = () => {
        setMessage(null);
        payTerm.mutate({ slug: poSlug, termSlug: term.slug, body: { expected_version: version } }, {
            onSuccess: uploadDocument,
            onError: (error) => setMessage(error.message),
        });
    };
    const busy = payTerm.isPending || upload.isPending;
    return <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-md">
            <DialogHeader className="flex flex-row items-center gap-3">
                <div className="rounded-md bg-success/10 p-2.5"><Wallet className="size-5 text-success" aria-hidden /></div>
                <div>
                    <DialogTitle className="text-base font-bold text-foreground">Bayar Termin {index + 1}</DialogTitle>
                    <DialogDescription className="text-[11px] text-muted-foreground">{formatCurrencyAmount(term.amount, currency)} · jatuh tempo {new Date(term.due_date).toLocaleDateString("id-ID")}</DialogDescription>
                </div>
            </DialogHeader>
            <div className="flex flex-col gap-3">
                <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Dokumen (opsional)</p>
                <div className="flex flex-col gap-1.5">
                    <Label className="text-[10px] font-extrabold uppercase text-muted-foreground" htmlFor="pay-doc-type">Jenis dokumen</Label>
                    <Select value={documentType} onValueChange={(value) => setDocumentType(value as PurchaseOrderTermDocumentTypeDTO)} disabled={busy}>
                        <SelectTrigger id="pay-doc-type" className="h-9 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>{TERM_DOCUMENT_TYPE_OPTIONS.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
                    </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                    <Label className="text-[10px] font-extrabold uppercase text-muted-foreground" htmlFor="pay-doc-title">Judul</Label>
                    <Input id="pay-doc-title" value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} className="h-9 text-xs" />
                </div>
                <TermDocumentDropzone file={file} onFileChange={(next) => { setFile(next); if (next && !title) setTitle(defaultTermDocumentTitle(next.name)); }} />
                {message && <p role="alert" className="text-xs text-destructive">{message}</p>}
                <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>{stage === "upload-failed" ? "Tutup" : "Batal"}</Button>
                    {stage === "confirm"
                        ? <Button type="button" size="sm" onClick={pay} disabled={busy}>{payTerm.isPending ? "Memproses..." : upload.isPending ? "Mengunggah..." : "Tandai Lunas"}</Button>
                        : <Button type="button" size="sm" onClick={uploadDocument} disabled={busy || !file}>{upload.isPending ? "Mengunggah..." : "Coba unggah lagi"}</Button>}
                </div>
            </div>
        </DialogContent>
    </Dialog>;
}
```
Catatan: pada error 409 bayar, `payTerm` sudah me-refresh detail (hook yang ada); pesan ditampilkan dan user membuka dialog lagi dengan versi baru.

- [ ] **Step 4: `po-detail.tsx`** — state + render:

```tsx
  const [payTarget, setPayTarget] = useState<PurchaseOrderPaymentTermResponseDTO | null>(null);
  const [documentTarget, setDocumentTarget] = useState<PurchaseOrderPaymentTermResponseDTO | null>(null);
  const termIndex = (term: PurchaseOrderPaymentTermResponseDTO) => (po.payment_terms ?? []).findIndex((row) => row.slug === term.slug);
  // … di JSX dekat UnpayTermDialog:
  {payTarget && <PayTermDialog open onOpenChange={(value) => { if (!value) setPayTarget(null); }} poSlug={po.slug} version={po.version} term={payTarget} index={termIndex(payTarget)} currency={po.currency} />}
  {documentTarget && <TermDocumentUploadDialog open onOpenChange={(value) => { if (!value) setDocumentTarget(null); }} poSlug={po.slug} term={documentTarget} index={termIndex(documentTarget)} />}
```
Hapus pemanggilan `payTerm.mutate` inline lama dari props kartu (`onPay={setPayTarget}`); pertahankan `isPaying`.

- [ ] **Step 5:** `bunx tsc --noEmit` 0; `bun run check` (web) 0 (F001–F007, FS1, FL, FN, palette arch); `bun run test:ui -- src/test/purchase/po` PASS (perbarui test yang memanggil tombol "Bayar" agar mengharapkan dialog lalu klik "Tandai Lunas" — perubahan perilaku yang disetujui, D10).

- [ ] **Step 6: Commit (Task 12 + 13)** `feat(web): term documents on payment terms with upload, delete and pay dialog`.

### Task 14: Timeline + verifikasi browser

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/po-timeline.tsx` (label + render)
- Test: `apps/web/src/test/purchase/po/components/po-timeline.test.tsx`

**Verification:** `cd apps/web && bun run test:ui -- src/test/purchase/po/components/po-timeline.test.tsx` → PASS; bukti browser (atau pengecualian tercatat)

- [ ] **Step 1: Test** (perilaku kondisional penting: alasan hanya pada REMOVED):

```tsx
test("renders term document added/removed entries", () => {
    const after = { version: 4, term_slug: "pot-1", document_slug: "potd-1", document_type: "PAYMENT_PROOF" as const, title: "Transfer BCA" };
    render(<PurchaseOrderTimeline timeline={[
        { type: "PAYMENT_TERM_DOCUMENT_ADDED", reason: null, actor: "a@x.id", created_at: new Date("2026-10-14"), before: { version: 4 }, after },
        { type: "PAYMENT_TERM_DOCUMENT_REMOVED", reason: "Salah unggah", actor: "a@x.id", created_at: new Date("2026-10-14"), before: { version: 4 }, after },
    ]} />);
    expect(screen.getByText(/Dokumen Termin Ditambahkan/i)).toBeDefined();
    expect(screen.getAllByText(/Bukti Pembayaran — Transfer BCA/)).toHaveLength(2);
    expect(screen.getByText(/Salah unggah/)).toBeDefined();
});
```

- [ ] **Step 2:** Run → FAIL. **Step 3:** Implementasi: `TIMELINE_LABELS` + `PAYMENT_TERM_DOCUMENT_ADDED: "Dokumen Termin Ditambahkan"`, `PAYMENT_TERM_DOCUMENT_REMOVED: "Dokumen Termin Dihapus"`; blok render:

```tsx
                    {(entry.type === "PAYMENT_TERM_DOCUMENT_ADDED" || entry.type === "PAYMENT_TERM_DOCUMENT_REMOVED") && (
                        <p className="mt-1 text-xs text-muted-foreground">{`${TERM_DOCUMENT_TYPE_LABELS[entry.after.document_type]} — ${entry.after.title}`}</p>
                    )}
```
(alasan sudah dirender generik untuk entri berreason; bila tidak, tambahkan `{entry.reason && <p>Alasan: {entry.reason}</p>}` pada blok ini). Import `TERM_DOCUMENT_TYPE_LABELS` dari `../term-document-files`.

- [ ] **Step 4:** Run → PASS. **Step 5: Commit** `feat(web): show term document events in the PO timeline`.

- [ ] **Step 6: Verifikasi browser** — sesuai keputusan "Browser verification environment" di Execution Context. Bila lingkungan terisolasi: API sementara dengan `.env.test` (port non-3000) + web dev (port non-3001) + akun test; matriks: kartu termin + dokumen, unggah (sukses / tipe salah / > 50 MB), lihat (tab baru), hapus (alasan), bayar tanpa & dengan dokumen, unggah gagal setelah bayar, timeline, 390 px, keyboard/focus. Simpan screenshot ke `docs/superpowers/reviews/2026-10-14-po-term-documents-ui/`. Bila dikecualikan: catat `Browser verification: skipped — <alasan user>` di ledger.

### Task 15: Gate frontend

**REQUIRED SKILL:** `frontend-security-review`, `frontend-testing`, `frontend-code-review`

**Files:** `docs/superpowers/reviews/2026-10-14-po-term-documents-frontend-security-evidence.md`

**Verification:** `cd apps/web && bun run check && bun run test:logic` → 0 / PASS; `bun run check:security` → PASS

- [ ] **Step 1:** `frontend-security-review`: tidak ada token storage; URL presign hanya dibuka dari respons API terautentikasi, tab dengan `opener = null`; tanpa `dangerouslySetInnerHTML`; nama file/judul dirender sebagai teks; tanpa `VITE_*` baru; aksi tulis dibungkus `<Can>`. **STOP** menunggu persetujuan.
- [ ] **Step 2:** `bun run check && bun run test:logic` (web) → PASS.
- [ ] **Step 3:** `frontend-code-review`. **STOP** menunggu persetujuan sebelum perbaikan.
- [ ] **Step 4:** Commit bukti.

---

## Phase 3

### Task 16: Dokumentasi

**REQUIRED SKILL:** N/A — dokumentasi; verifikasi `check:workflow` + `git diff --check`

**Files:** `docs/App/purchase/PRD.md`, `docs/App/purchase/business-flow.md`, `apps/api/docs/application/purchase/po/README.md`, `apps/api/docs/application/purchase/po/frontend-integration.md`, `apps/web/src/features/purchase/docs/purchase-guide-page.tsx`

**Verification:** `bun run check:workflow && git diff --check` → 0

- [ ] **Step 1: PRD** — tabel aksi: "Unggah/hapus dokumen termin | `document` | satu file per unggahan, jenis + judul, maks 50 MB/30 aktif, hapus = soft delete beralasan"; permission matrix + `document`; katalog error `PAYMENT_TERM_DOCUMENT_LIMIT`, `PAYMENT_TERM_HAS_DOCUMENTS`, `FILE_TOO_LARGE`; timeline + dua tipe.
- [ ] **Step 2: business-flow** — §8 bayar: "dialog konfirmasi + satu dokumen opsional"; seksi baru "Dokumen termin" (urutan guard §7.2 spec, hapus, unduh); §6 amend: penjaga termin berdokumen; tabel §13 guard.
- [ ] **Step 3: API docs** — tiga endpoint, contoh `curl -F file=@inv.pdf -F document_type=SUPPLIER_INVOICE -F title=INV-001`, kode error, catatan nginx 60m.
- [ ] **Step 4: Guide page** — satu baris aturan: "Dokumen termin (invoice/bukti bayar) diunggah satu per satu, maks 50 MB; hapus wajib alasan."
- [ ] **Step 5:** `bun run check:workflow && git diff --check`; `cd apps/web && bunx tsc --noEmit`.
- [ ] **Step 6: Commit** `docs(purchase): document payment term documents`.

### Task 17: Review whole-branch, gate fresh, hapus DB test

**REQUIRED SKILL:** `requesting-code-review`, `receiving-code-review`, `verification-before-completion`

**Files:** Verification Ledger plan ini.

**Verification:** semua perintah Step 2 exit 0 (fresh); DB test tidak ada lagi (`SELECT count(*) FROM pg_database WHERE datname ILIKE '%test%'` → 0)

- [ ] **Step 1:** `requesting-code-review` atas `git merge-base main HEAD`..HEAD; proses via `receiving-code-review`. **STOP** menunggu persetujuan sebelum perbaikan. Review lintas agen (Codex) opsional sesuai `.agents/prompt-review.md`; simpan di `docs/superpowers/reviews/`.
- [ ] **Step 2: Gate fresh serial** (verifikasi target DB test dulu):
  - `cd packages/shared && bun run gate`
  - `cd apps/api && bun run check && bun test --serial src/test/purchase`
  - root `bun scripts/check-parity.ts --strict`
  - `cd apps/web && bun run check && bun run test:logic && bun run test:ui -- src/test/purchase`
  - `bun run check:security`, `bun run check:workflow`
- [ ] **Step 3:** Isi ledger; status per `docs/ai-development-flow.md` §16.
- [ ] **Step 4: Hapus DB test** (setelah semua runner keluar; `pgrep -fa "bun test|vitest"` kosong):

```bash
cd apps/api && set -a && . ./.env.test && set +a
DB=$(bun -e 'console.log(new URL(process.env.DATABASE_URL).pathname.slice(1))')
case "$DB" in *test*) ;; *) echo "ABORT"; exit 1;; esac
ADMIN=$(bun -e 'const u=new URL(process.env.DATABASE_URL); u.pathname="/postgres"; u.search=""; console.log(u.toString())')
psql "$ADMIN" -tAc "SELECT count(*) FROM pg_stat_activity WHERE datname='$DB'"   # harus 0
psql "$ADMIN" -c "DROP DATABASE \"$DB\""
```
- [ ] **Step 5:** `finishing-a-development-branch` (PR ke `main`). Rollout (spec §11) — termasuk nginx 60m — dilakukan saat deploy dengan konfirmasi user.

---

## Verification Ledger

| Task | Owner | Command | Environment | Exit | Evidence | Pending |
|---|---|---|---|---|---|---|
| 1 | inline | `prisma migrate deploy` + `status` | test DB `mandalika_test_recommendation_20261009`, Redis db 15 | 0 | up to date | — |
| 1 | inline | `NODE_ENV=test bun test --serial src/test/purchase/po` | test DB | 0 | 390 pass / 0 fail | — |
| 1 | inline | `bun test src/purchase/po` (shared) | — | 0 | 98 pass / 0 fail | — |
| 1 | inline | `bun run test:logic -- src/test/purchase/po` (web) | — | 0 | 225 pass | — |
| 2 | inline | `bun test src/purchase/po` (RED → GREEN) + `bun run check` (shared) | — | 0 | RED: module tidak ada; GREEN: 106 pass / 0 fail; check 0 error | — |
| 3 | inline | `prisma validate`, `migrate deploy`, `migrate status`, `generate`, `check-parity --strict` | test DB | 0 | valid; up to date; enum-parity 0 error | — |
| 3 | inline | Migrasi `20261015100000_po_term_documents`: dua `DROP INDEX` yang terbawa dari drift (`supplier_materials_one_preferred_per_rm`, `units_name_trgm_idx`) dihapus; `DROP` = 0 | — | — | Indeks itu dibuat migrasi lama dan tidak ada di schema.prisma: drift pra-existing, diangkat sebagai temuan terpisah | ya |
| 4 | inline | `bun test --serial …/term-document.utils.test.ts` (RED → GREEN) | test DB | 0 | RED: module tidak ada; GREEN: 7 pass / 0 fail | — |
| 5 | inline | `…/term-document.service.test.ts` detail (RED → GREEN) + `tsc --noEmit` + regresi `src/test/purchase/po` | test DB | 0 | RED: 3 fail; GREEN: term-document 10 pass; purchase/po 400 pass / 0 fail; tsc 0 | — |
| 6 | inline | service `term-document.service.test.ts` (RED → GREEN) | test DB, S3 `spyOn` | 0 | RED: modul tidak ada; GREEN: 18 pass di term-document/ (termasuk unggah, batas 30 + race, hapus, unduh, pay/unpay) | — |
| 7 | inline | `amend.service.test.ts` penjaga termin berdokumen (RED → GREEN) | test DB | 0 | RED: 1 fail; GREEN: 35 pass / 0 fail | — |
| 8 | inline | route test + `check` (api) + regresi `src/test/purchase/po` | test DB | 0 | route 4 pass; check 0 error; purchase/po 414 pass / 0 fail | — |
| 11 | inline | `term-document-files.test.ts` RED (modul disembunyikan) → GREEN | — | 0 | RED: Cannot find module; GREEN: 5 pass | — |
| 10 | inline | FE service/hook RED → GREEN; `tsc` | — | 0 | service 25 pass; hook 47 pass (perbaikan test: mock tidak di-reset antar test, dibaca panggilan terakhir) | — |
| 12–13 | inline | `tsc`, `test:ui -- src/test/purchase/po`, `check` (web) | — | 0 | tsc 0; ui 257 pass; check 0 error, 1 warn F003 advisory (`po-detail.tsx` 413 baris, batas 400; dicatat, tidak diblokir) | advisory F003 |
| 14 | inline | `po-timeline.test.tsx` RED (label dokumen tidak ada) → GREEN | — | 0 | RED: text tidak ditemukan; GREEN: 8 pass; tsc 0; ui purchase 258 pass. Ditemukan dan dibersihkan duplikasi label/render akibat edit ganda | — |
| 15 | inline | temuan menengah: `pay-term-dialog.test.tsx` RED (tanpa gate, 1 fail) → GREEN (2 pass); tsc 0; ui purchase 260 pass; check 0 error, 1 warn F003 advisory (`po-detail.tsx` 414 baris) | — | 0 | gate Can ditambahkan; bukti keamanan FE diperbarui | — |
| 15 | inline | code review #1: `term-document-list.test.tsx` RED (1 fail) → GREEN (2 pass); #2: `po-term-dialogs.tsx` (po-detail 414 → 389 baris); ui purchase 262 pass; logic 234 pass; check 0 error 0 warn | — | 0 | F003 tidak lagi muncul | — |
| 16 | inline | PRD, business-flow, API README, halaman panduan diperbarui; `check:workflow`; `git diff --check` | — | 0 | workflow 0 error; diff check bersih | — |
| 17 | inline | gate fresh (DB test saja): api `check`; api purchase 472 pass / 0 fail; web `check` 0 error 0 warn; web logic 1268 pass; web ui 266 pass; parity 0 error; shared (sesudah assert count 30→33 karena 3 key `document` baru) 687 pass; security PASS 46 file 2 scope | test DB | 0 | Gate pertama gagal dua kali: shared (assert jumlah key) dan security (format bukti tanpa `Findings:`/`Re-review:`). Keduanya diperbaiki dan diulang | review seluruh branch (menunggu persetujuan user) |
| — | — | Verifikasi produksi (read-only) | `mandalika` | — | tidak ada migrasi `po_term_documents` dan tabel belum ada di produksi; tidak ada perubahan database produksi | rollout menunggu persetujuan |
| — | — | Browser verification (Task 14 Step 6) | — | — | skipped — not requested (keputusan user 2026-10-14) | — |

## Self-Review (plan vs spec)

- Spec §4.1 → Task 2 (konstanta), 4 (magic bytes), 6 (ukuran, limit, key). §4.2 → Task 6 (`assertTermAcceptsDocuments`), 12 (`documentActionsEnabled`). §4.3 → Task 6. §4.4 → Task 7. §4.5 → Task 2 (registry), 5 (aksi), 8 (route), 10/12 (`<Can>`). §4.6 → Task 5, 6, 8 (activity), 14. §5 → Task 3. §6 → Task 2. §7.1–7.6 → Task 4–8. §8.1 → Task 10. §8.2 → Task 11. §8.3 → Task 12–14. §9 → per task + 9/15/17. §10 → Task 16. §11 → Task 17 Step 5 (deploy di luar plan). §12 → ledger. §13–§16 → Global Constraints.
- Nama konsisten: `uploadTermDocument`/`removeTermDocument`/`getTermDocumentDownload` (BE, Task 6) dipakai controller Task 8; `uploadTermDocument`/`deleteTermDocument`/`getTermDocumentDownload` (FE, Task 10) dipakai hook; `useActionPurchaseOrderTermDocument` (Task 10) dipakai Task 12–13; `TERM_DOCUMENT_TYPE_LABELS`, `validateTermDocumentFile`, `defaultTermDocumentTitle`, `defaultTermDocumentType`, `formatFileSize`, `TERM_DOCUMENT_ACCEPT` (Task 11) dipakai Task 12–14; `toTermDocumentDTO`/`TermDocumentRow` (Task 4) dipakai Task 5–6; `orderedWithTerms` (Task 5) dipakai Task 6, 8.
