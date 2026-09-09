# Purchase PO Draft Backend Refactor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Merapikan kontrak shared dan backend Purchase PO Draft, mengonsolidasikan candidate flow, memperketat guard finansial/payment, serta mengganti endpoint Open lama dengan tombstone 404 tanpa mengubah database atau frontend.

**Architecture:** `@erp/shared` tetap menjadi sumber tunggal kontrak wire; backend hanya me-re-export schema canonical, route menurunkan schema operasi secara lokal, controller tetap tipis, dan hanya service yang menyentuh Prisma. Commit shared menjadi fork point contract-first; backend kemudian berjalan sendiri, sedangkan penghapusan consumer frontend dan shim kompatibilitas shared menjadi fase integrasi frontend terpisah agar setiap commit pada plan backend ini tetap lolos gate monorepo.

**Tech Stack:** Bun 1.3, TypeScript 6, Zod 4, Hono 4, Prisma 7, PostgreSQL, Bun Test, Turborepo, Lefthook.

---

## Sumber Kebenaran dan Kondisi Awal

- Spec disetujui: `docs/superpowers/specs/2026-09-07-purchase-po-draft-backend-refactor-design.md`.
- Aturan bisnis: `docs/purchase/PRD.md` dan `docs/purchase/business-flow.md`.
- SOP backend: `docs/conventions/sop-design-rules.md`.
- Branch wajib: `feature/purchase-module-remediation`.
- Sebelum Task 1, jalankan `git status --short`; expected: tidak ada output.
- Tidak ada task `schema.prisma`, migration, seed, atau `prisma generate`: model, predicate, join, dan index tidak berubah.
- Semua command package memakai Bun. Jalankan command dari root kecuali command mencantumkan `--cwd`.

## Global Constraints

### Batas scope dan contract-first

1. Scope executable plan ini hanya `packages/shared`, `apps/api`, dan dokumentasi purchase. Jangan mengubah file apa pun di `apps/web`, route frontend, service/query/hook/component frontend, redirect, atau list UI.
2. Task 1 adalah commit kontrak shared dan harus selesai lebih dahulu. Setelah commit itu, backend Tasks 2–10 dapat berjalan mengikuti dependency file yang dinyatakan; fork frontend ada secara konseptual tetapi **bukan bagian plan ini**.
3. API list PO tetap generik: `GET /api/app/purchase/po?category=...&status=DRAFT`. Jangan menambah `/po/draft` atau endpoint Open pengganti.
4. Tidak ada perubahan database dan tidak ada migration task. Jika implementasi terlihat membutuhkan kolom/index/constraint baru, hentikan task dan eskalasi ke coordinator karena itu perubahan spec.
5. Gunakan `git add <path...>` secara eksplisit; dilarang `git add .`. Setiap commit harus conventional dan harus meninggalkan workspace buildable untuk package terdampak.

### Backend-only phase boundary — pengecualian kompatibilitas wajib

Audit source menunjukkan frontend aktif masih mengimpor:

- `@erp/shared/purchase/po/open-lines.schema` pada `apps/web/src/features/purchase/po/po.service.ts:19–23`, `po.queries.ts:8–11`, `use.po.ts:12`, `components/index.tsx:25–29`, `components/open-route.tsx:2–5`, dan komponen Open lain;
- `@erp/shared/purchase/po/open-by-rm.schema` pada `po.service.ts:14–17`, `po.queries.ts:7`, `use.po.ts:11`, serta test forecast frontend;
- path candidate lama `candidates.schema`, `candidates/bucket.schema`, `candidates/action.schema`, dan `suppliers.schema` pada `apps/web/src/features/purchase/po/candidates/**`.

Karena `@erp/shared` adalah dependency `apps/web` dan gate root/Turbo membangun dependency graph, menghapus file-file itu dalam plan backend-only akan membuat branch rusak. Oleh karena itu:

- Task 1 membuat `packages/shared/src/purchase/po/candidates/candidates.schema.ts` sebagai canonical source. Path lama yang masih diimpor frontend (`candidates.schema`, `candidates/bucket.schema`, `candidates/action.schema`, `suppliers.schema`) menjadi **shim re-export tanpa schema mirror** selama fase backend.
- Tiga category barrel shared `candidates/fragrance.schema.ts`, `general-local.schema.ts`, dan `general-import.schema.ts` tidak dipakai frontend; ketiganya dihapus pada Task 1 setelah backend consumer diarahkan melalui shim canonical yang masih tersedia.
- `open-lines.schema.ts`, `open-by-rm.schema.ts`, dan test shared Open tetap ada sementara sebagai kontrak kompatibilitas frontend; backend tidak boleh lagi mengimpor atau melayani implementasi Open.
- Penghapusan fisik shim candidate, `suppliers.schema.ts`, serta schema/test shared Open adalah **integration gate tertunda** yang dimiliki plan frontend terpisah dan harus dilakukan atomik bersama penghapusan consumer frontend.
- Target akhir spec tetap penghapusan penuh. Fase backend ini tidak boleh mengklaim target shared deletion sudah selesai.
- Jangan menambah deprecation wrapper runtime, endpoint compatibility, schema copy, atau placeholder. Shim hanya satu baris `export * from ...` menuju canonical candidate schema.

### SOP gate kritis

| Rule | Constraint implementasi plan |
|---|---|
| R005 / CS1 | Semua base wire schema hanya di `packages/shared`; `apps/api/**.schema.ts` hanya re-export canonical shared schema. Setiap exported `XSchema` memiliki `XDTO`. |
| R005 Iron Law | Tidak ada exported create/update/Draft derivative. Route memakai `.pick()`, `.required()`, `.extend()`, atau `.superRefine()` lokal. Tidak ada `DraftItemInput`, `PurchaseOrderDraftInput`, `DraftInput`, `DraftDTO`, atau alias turunan setara. |
| R009/F007 | Tidak ada `z.coerce.*`. JSON memakai tipe strict; query/param memakai `zQueryNumber`/boundary helper; date memakai `zDate`. |
| D1 | Hanya service mengimpor `config/prisma`; schema, controller, dan route tidak boleh menyentuh Prisma client. |
| R003 | Semua operasi dengan dua atau lebih mutation DB berada dalam satu `$transaction`; guard wajib lulus sebelum write pertama. |
| R007 | Single `update`/`delete`/`upsert` memetakan P2025/P2002 melalui helper project, atau memiliki justifikasi invariant dekat operasi yang terkunci. |
| Raw SQL | Hanya tagged `Prisma.sql`, parameterized interpolation, explicit row type, identifier whitelist, batched query; tidak ada `$queryRawUnsafe`, loop-`await`, atau N+1. |
| R002 | Setiap POST/PUT/PATCH/DELETE handler memanggil `await logActivity(...)` setelah service sukses dan sebelum `sendSuccess`; GET/tombstone tidak dilog. |
| R004 | Success memakai named `sendSuccess`; tidak ada raw `c.json` atau manual 500. Tombstone memakai `c.notFound()`. |
| R006 | `po.route.ts`, `candidates.route.ts`, dan receipt route default-export Hono instance. |
| Route validation | Setiap body/query/param aktif divalidasi sebelum handler. Specific route dan tombstone didaftarkan sebelum dynamic `/:slug`. |
| RBAC | Setiap route aktif memiliki gate eksplisit. Coarse route gate bukan otorisasi final: service menurunkan kategori dari supplier terkunci lalu mengecek exact permission. `is_system` hanya bypass melalui helper resmi. Fixture 403 harus `is_system: false`. |
| HTTP | Validation 400; auth 401/403; not-found/tombstone 404; stale/advisory conflict 409; business guard 422; create/add 201; read/update/delete 200. |
| R001/R008 | Tidak ada `any`, `as any`, `Record<string, any>`, bare `Function`, lazy `unknown`, atau double assertion di module. Exported return type konkret; tx adalah `Prisma.TransactionClient`; raw rows typed. |
| Layering | Arah route → controller → service → schema; tidak ada repository, cycle, import `src/modules` dari `src/lib`, atau cross-feature service import. Candidate sebagai sub-feature hanya memanggil public PO service boundary; PO core tidak mengimpor candidate. |
| Pagination | List PO tetap `PaginatedResponse<ResponsePurchaseOrderDTO, QueryPurchaseOrderDTO>` dan memakai `GetPagination`; tidak membuat list response schema baru. |
| Money | Semua math finansial memakai `Prisma.Decimal`, ROUND_HALF_UP pada agregasi, dan limit `90_000_000_000_000.00` untuk total currency maupun IDR. |
| Testing | TDD red→green; Bun Test dengan real PostgreSQL/Redis, fixture prefix unik, `TEST_SUPERADMIN_ID`/`TEST_STAFF_ID`, `app.request()`, dan status HTTP eksplisit. Jangan mock Prisma. |
| Import/export/sheet | N/A: tidak ada upload, BullMQ import, CSV export, atau Google Sheets sync pada scope ini. |

## Peta File dan Klasifikasi Test

### Shared

- Create canonical: `packages/shared/src/purchase/po/candidates/candidates.schema.ts` dan `.test.ts`.
- Modify: `packages/shared/src/purchase/po/po.schema.ts`, `.test.ts`, `packages/shared/src/purchase/receipt/receipt.schema.ts`.
- Convert to compatibility re-export: `packages/shared/src/purchase/po/candidates.schema.ts`, `candidates/bucket.schema.ts`, `candidates/action.schema.ts`, dan `suppliers.schema.ts`.
- Delete category barrels: `packages/shared/src/purchase/po/candidates/fragrance.schema.ts`, `general-local.schema.ts`, `general-import.schema.ts`.
- Delete now: `packages/shared/src/purchase/po/po.helpers.ts`; old candidate test fragments setelah isinya digabung.
- Retain until frontend integration: shared `open-lines*`, `open-by-rm*`, dan candidate compatibility shim files.

### Backend

- Modify: `po.schema.ts`, `po.service.ts`, `po.controller.ts`, `po.route.ts`.
- Create consolidated: `candidates/candidates.schema.ts`, `.service.ts`, `.controller.ts`, `.route.ts`.
- Delete after merge: category candidate folders, `candidates.bucket.service.ts`, dan `candidate-draft.service.ts`. Pertahankan `suppliers/suppliers.service.ts` sebagai owner reusable untuk supplier comparison.
- Delete Open implementation: seluruh `open-lines/` dan `open-by-rm/`.

### Tests

- KEEP: `purchase-database-hardening.test.ts`, `po.database.test.ts`, receipt/reversal suites, publish/amend/cancel coverage yang tidak berubah.
- EDIT: `po.schema.test.ts`, `po.service.test.ts`, `po.charges.test.ts`, `po.payment-terms.test.ts`, `po.routes.test.ts`, serta candidate service/route tests yang dikonsolidasikan.
- DELETE backend: Open service tests dan old category/supplier candidate test files setelah coverage dipindah.
- RETAIN shared sementara: Open schema tests karena contract compatibility frontend masih hidup.
- ADD/CONSOLIDATE: percent precision, 90T boundary+rollback, paid-Draft snapshot rollback, pay-Draft no mutation, candidate concurrency/RBAC, tombstone 404, generic list, receipt/forecast protected regression.

## Urutan Eksekusi

`Task 1 → Task 2 → (Task 3, Task 4, Task 5 dapat dikerjakan berurutan karena menyentuh po.service.ts) → Task 6 → Task 7 → Task 8 → Task 9 → Task 10 → Task 11 → Task 12`.

Task 3–6 secara domain independen tetapi **jangan diparalelkan** karena semuanya mengubah `po.service.ts`/test fixture yang sama. Task dokumentasi dapat disiapkan setelah behavior final tetapi commit sesudah test behavior agar referensi sesuai source akhir.

### TASK 1: Relokasi helper PO dan konsolidasi kontrak candidate secara kompatibel
**REQUIRED SKILL:** `backend-schema-dto`, `backend-type-safety`, `backend-testing`

**Files:**
- Create: `packages/shared/src/purchase/po/candidates/candidates.schema.ts`
- Create: `packages/shared/src/purchase/po/candidates/candidates.schema.test.ts`
- Modify: `packages/shared/src/purchase/po/po.schema.ts:1–184`
- Modify: `packages/shared/src/purchase/po/po.schema.test.ts`
- Modify: `packages/shared/src/purchase/receipt/receipt.schema.ts:1–8`
- Modify as re-export shim: `packages/shared/src/purchase/po/candidates.schema.ts`
- Modify as re-export shim: `packages/shared/src/purchase/po/candidates/bucket.schema.ts`
- Modify as re-export shim: `packages/shared/src/purchase/po/candidates/action.schema.ts`
- Modify as re-export shim: `packages/shared/src/purchase/po/suppliers.schema.ts`
- Delete: `packages/shared/src/purchase/po/po.helpers.ts`
- Delete: `packages/shared/src/purchase/po/candidates/fragrance.schema.ts`
- Delete: `packages/shared/src/purchase/po/candidates/general-local.schema.ts`
- Delete: `packages/shared/src/purchase/po/candidates/general-import.schema.ts`
- Delete after test merge: `packages/shared/src/purchase/po/candidates.schema.test.ts`, `packages/shared/src/purchase/po/candidates/action.schema.test.ts`, `packages/shared/src/purchase/po/candidates/bucket.schema.test.ts`, `packages/shared/src/purchase/po/suppliers.schema.test.ts`

- [ ] **Step 1: Tambahkan failing contract tests di dua canonical test files**

Tambahkan ke `po.schema.test.ts` assertion presisi yang membedakan bug lama:

```ts
import { PurchaseOrderChargeInputSchema, PurchaseOrderPaymentTermInputSchema } from "./po.schema.js";

test.each([0.01, 33.33, 100])("public PO percentage consumers menerima %p", (value) => {
  expect(PurchaseOrderChargeInputSchema.safeParse({
    label: "Diskon", charge_type: "PERCENT", percent_value: value,
  }).success).toBe(true);
  expect(PurchaseOrderPaymentTermInputSchema.safeParse({
    percent_of_total: value, due_date: "2026-09-30T00:00:00.000Z",
  }).success).toBe(true);
});

test.each([0.001, 33.333, 99.999])("public PO percentage consumers menolak %p", (value) => {
  expect(PurchaseOrderChargeInputSchema.safeParse({
    label: "Diskon", charge_type: "PERCENT", percent_value: value,
  }).success).toBe(false);
  expect(PurchaseOrderPaymentTermInputSchema.safeParse({
    percent_of_total: value, due_date: "2026-09-30T00:00:00.000Z",
  }).success).toBe(false);
});
```

Buat canonical candidate test yang mengimpor hanya `./candidates.schema.js` dan memindahkan seluruh assertion query, bucket, supplier comparison, param, dan discriminated request dari empat test lama. Tambahkan assertion inti:

```ts
import {
  ParamPurchaseRmCandidateSchema,
  QueryPurchaseRmCandidateSchema,
  RequestPurchaseRmCandidateDraftActionSchema,
  ResponsePurchaseRmCandidateBucketSchema,
  ResponsePurchaseRmSupplierCompareSchema,
} from "./candidates.schema.js";

test("candidate contract tersedia dari satu canonical module", () => {
  expect(QueryPurchaseRmCandidateSchema.parse({ month: "9", year: "2026" })).toEqual({ month: 9, year: 2026 });
  expect(ParamPurchaseRmCandidateSchema.parse({ rm_slug: "rm-a" })).toEqual({ rm_slug: "rm-a" });
  expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({
    rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG",
    month: 9, year: 2026, approved_qty: 10,
    supplier_slug: "sup-a", supplier_name: "Supplier A", source: "LOCAL",
  }).success).toBe(true);
  expect(ResponsePurchaseRmSupplierCompareSchema.safeParse({
    rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG", suppliers: [],
  }).success).toBe(true);
});

test("candidate add-to-draft tetap discriminated oleh currency", () => {
  expect(RequestPurchaseRmCandidateDraftActionSchema.safeParse({
    supplier_slug: "sup-a", qty: 1, unit_price: 10, currency: "USD",
  }).success).toBe(false);
  expect(RequestPurchaseRmCandidateDraftActionSchema.safeParse({
    supplier_slug: "sup-a", qty: 1, unit_price: 10, currency: "IDR",
    exchange_rate: 1,
  }).success).toBe(false);
});
```

- [ ] **Step 2: Jalankan test untuk membuktikan RED**

Run:

```bash
bun test packages/shared/src/purchase/po/po.schema.test.ts packages/shared/src/purchase/po/candidates/candidates.schema.test.ts
```

Expected: FAIL karena precision implementation publik yang mengonsumsi persen masih menerima nilai tiga desimal dan canonical `candidates/candidates.schema.ts` belum ada.

- [ ] **Step 3: Pindahkan helper numerik ke PO schema dengan precision fix**

Di `po.schema.ts`, hapus import `./po.helpers.js` dan definisikan helper private sebelum consumer:

```ts
const hasPrecision = (scale: number) => (value: number): boolean =>
  Math.abs(value * scale - Math.round(value * scale)) < 1e-8;

export const PurchaseQuantitySchema = z.number().finite().min(0.01).max(1_000_000_000)
  .refine(hasPrecision(100), "Maksimal 2 angka desimal");
export const PurchaseExchangeRateSchema = z.number().finite().min(0.000001).max(1_000_000)
  .refine(hasPrecision(1_000_000), "Maksimal 6 angka desimal");
const PurchasePercentSchema = z.number().finite().min(0.01).max(100)
  .refine(hasPrecision(100), "Maksimal 2 angka desimal");
```

`PurchasePercentSchema` tetap private; hanya `PurchaseOrderChargeInputSchema` dan `PurchaseOrderPaymentTermInputSchema` yang menjadi public consumers melalui field schema masing-masing. `PurchaseQuantitySchema` dan `PurchaseExchangeRateSchema` boleh tetap diekspor karena dipakai oleh receipt/candidate contract lintas file. Jangan mengekspor `PurchasePercentSchema` atau membuat public percent helper baru.

Ubah receipt import menjadi:

```ts
import { PurchaseQuantitySchema } from "../po/po.schema.js";
```

- [ ] **Step 4: Buat canonical candidate schema tanpa named derivative Draft**

Gabungkan field dari source lama. Gunakan nama param canonical berikut dan satu alias kompatibilitas hanya untuk nama wire pair yang telah digunakan route:

```ts
export const ParamPurchaseRmCandidateSchema = z.object({
  rm_slug: z.string().trim().min(1).max(255),
});
export type ParamPurchaseRmCandidateDTO = z.infer<typeof ParamPurchaseRmCandidateSchema>;

export const ParamPurchaseRmSupplierCompareSchema = ParamPurchaseRmCandidateSchema;
export type ParamPurchaseRmSupplierCompareDTO = ParamPurchaseRmCandidateDTO;
```

Pertahankan export contract aktual untuk `QueryPurchaseRmCandidate*`, `ResponsePurchaseRmCandidate*`, `ResponsePurchaseRmCandidateBucket*`, `ResponsePurchaseRmSupplierCompare*`, dan `RequestPurchaseRmCandidateDraftAction*`; gunakan `z.input` hanya pada request JSON dan `z.infer` untuk lainnya. Import `PurchaseExchangeRateSchema`/`PurchaseQuantitySchema` dari `../po.schema.js`; jangan menduplikasi angka precision.

- [ ] **Step 5: Ganti path lama menjadi shim dan hapus fragmen test/helper lama**

Isi setiap shim candidate/supplier lama dengan satu baris relatif yang benar, contoh:

```ts
export * from "./candidates/candidates.schema.js";
```

Untuk shim `bucket.schema.ts` dan `action.schema.ts` di subfolder `candidates/`, gunakan:

```ts
export * from "./candidates.schema.js";
```

Shim ini sengaja menjaga frontend compile; tidak boleh berisi `z.object`, type alias baru, atau logic. Hapus tiga category barrel shared (tidak ada frontend consumer), `po.helpers.ts`, dan test fragmen setelah semua assertion berada di dua canonical test files.

- [ ] **Step 6: Jalankan test dan gate shared untuk membuktikan GREEN**

Run:

```bash
bun test packages/shared/src/purchase/po/po.schema.test.ts packages/shared/src/purchase/po/candidates/candidates.schema.test.ts && bun run --cwd packages/shared gate
```

Expected: PASS; shared typecheck dan seluruh shared tests 0 failure. Frontend tetap dapat resolve path lama melalui shim.

- [ ] **Step 7: Commit kontrak fork point**

```bash
git add packages/shared/src/purchase/po packages/shared/src/purchase/receipt/receipt.schema.ts
git commit -m "refactor(purchase): consolidate PO candidate contracts"
```

### TASK 2: Canonicalisasi re-export backend dan hapus category schema barrel backend
**REQUIRED SKILL:** `backend-schema-dto`, `backend-type-safety`, `backend-testing`

**Files:**
- Create: `apps/api/src/modules/application/purchase/po/candidates/candidates.schema.ts`
- Modify: `apps/api/src/modules/application/purchase/po/po.schema.ts`
- Modify imports: seluruh backend candidate service/controller/route sementara sebelum merge
- Delete: `apps/api/src/modules/application/purchase/po/candidates/fragrance/fragrance.schema.ts`
- Delete: `apps/api/src/modules/application/purchase/po/candidates/general-local/general-local.schema.ts`
- Delete: `apps/api/src/modules/application/purchase/po/candidates/general-import/general-import.schema.ts`
- Keep: `apps/api/src/modules/application/purchase/po/suppliers/suppliers.schema.ts` sebagai re-export boundary reusable supplier comparison selama frontend compatibility path masih dibutuhkan
- Test: `apps/api/src/test/arch/purchase-po-contract-boundary.test.ts`

- [ ] **Step 1: Tulis failing architecture test untuk canonical boundary**

Test membaca source files dengan `Bun.file` dan memastikan backend memakai tiga boundary schema yang sesuai tanggung jawab: PO, candidate, dan reusable supplier comparison:

```ts
test("purchase PO backend memakai canonical shared schema tanpa category barrels", async () => {
  const candidate = await Bun.file("src/modules/application/purchase/po/candidates/candidates.schema.ts").text();
  expect(candidate.trim()).toBe('export * from "@erp/shared/purchase/po/candidates/candidates.schema";');
  expect((await Bun.file("src/modules/application/purchase/po/suppliers/suppliers.schema.ts").text()).trim())
    .toBe('export * from "@erp/shared/purchase/po/suppliers.schema";');
  for (const path of [
    "src/modules/application/purchase/po/candidates/fragrance/fragrance.schema.ts",
    "src/modules/application/purchase/po/candidates/general-local/general-local.schema.ts",
    "src/modules/application/purchase/po/candidates/general-import/general-import.schema.ts",
  ]) expect(await Bun.file(path).exists()).toBe(false);
});
```

- [ ] **Step 2: Jalankan RED**

Run:

```bash
ARCH_ONLY=1 bun test --cwd apps/api src/test/arch/purchase-po-contract-boundary.test.ts
```

Expected: FAIL karena canonical backend candidate schema belum ada dan barrel kategori masih ada.

- [ ] **Step 3: Buat re-export canonical dan ubah semua import backend ke sana**

`candidates/candidates.schema.ts` hanya berisi:

```ts
export * from "@erp/shared/purchase/po/candidates/candidates.schema";
```

Pastikan `po.schema.ts` tetap hanya:

```ts
export * from "@erp/shared/purchase/po/po.schema";
```

Semua candidate backend sementara mengimpor query/param/request/response dari `../candidates.schema.js` atau `./candidates.schema.js` sesuai lokasi; supplier comparison tetap mengimpor schema dari `../suppliers/suppliers.schema.js`, dan category barrel backend dihapus.

- [ ] **Step 4: Jalankan GREEN dan typecheck API**

Run:

```bash
ARCH_ONLY=1 bun test --cwd apps/api src/test/arch/purchase-po-contract-boundary.test.ts && bun run --cwd apps/api typecheck
```

Expected: PASS dan tidak ada unresolved import.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/purchase/po apps/api/src/test/arch/purchase-po-contract-boundary.test.ts
git commit -m "refactor(purchase): canonicalize PO schema boundaries"
```

### TASK 3: Hapus manual Draft types dan normalkan signature actorEmail
**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts:980–1015,1538,1670,1920–2030,2333–2376,2589–2785`
- Modify: `apps/api/src/modules/application/purchase/po/po.controller.ts:1–109`
- Modify: `apps/api/src/modules/application/purchase/po/candidates/candidate-draft.service.ts:1–147` (sementara; akan digabung Task 7)
- Test: `apps/api/src/test/arch/purchase-po-contract-boundary.test.ts`

- [ ] **Step 1: Tambahkan failing static assertions**

Tambahkan test yang memindai source production PO:

```ts
test("PO Draft consumer memakai z.output inline dan tidak mengekspor derivative type", async () => {
  const service = await Bun.file("src/modules/application/purchase/po/po.service.ts").text();
  const controller = await Bun.file("src/modules/application/purchase/po/po.controller.ts").text();
  expect(service).not.toMatch(/DraftItemInput|PurchaseOrderDraftInput|DraftInput|DraftDTO/);
  expect(controller).not.toMatch(/from ["']\.\/po\.service\.js["'];/);
  expect(service).toContain('z.output<typeof RequestPurchaseOrderSchema>');
});
```

- [ ] **Step 2: Jalankan RED**

Run: `ARCH_ONLY=1 bun test --cwd apps/api src/test/arch/purchase-po-contract-boundary.test.ts`

Expected: FAIL karena `DraftItemInput` dan `PurchaseOrderDraftInput` masih ada serta controller mengimpor type service.

- [ ] **Step 3: Ganti signature service dengan derivasi inline**

Import type namespace Zod dan schema value:

```ts
import { z } from "zod";
import { RequestPurchaseOrderSchema, ResponsePurchaseOrderSchema, type ResponsePurchaseOrderDTO } from "./po.schema.js";
```

Pola signature create/replace harus inline, bukan alias:

```ts
body: Required<Pick<z.output<typeof RequestPurchaseOrderSchema>, "supplier_slug" | "po_date" | "items">>
  & Pick<z.output<typeof RequestPurchaseOrderSchema>, "expected_delivery_date" | "exchange_rate" | "exchange_rate_date" | "notes" | "charges" | "payment_terms">,
actor: RequestUser,
actorEmail: string,
```

Replace menambahkan `"expected_version"` ke `Required<Pick<...>>`. Untuk create/replace yang menerima assertion candidate, letakkan callback bertipe function/`undefined` sebelum `actorEmail` agar `actorEmail` tetap parameter terakhir. Financials memakai:

```ts
body: Required<Pick<z.output<typeof RequestPurchaseOrderSchema>, "expected_version">>
  & Pick<z.output<typeof RequestPurchaseOrderSchema>, "charges" | "payment_terms">,
```

Cancel juga memakai inline `Required<Pick<...>>` dan hapus exported `CancelInput`. Semua mutating signature menjaga `actorEmail` sebagai parameter terakhir; panggilan controller harus mengikuti urutan `(body, actor, actorEmail)` atau `(body, actor, candidateAssertion, actorEmail)` secara konsisten.

- [ ] **Step 4: Parse payload candidate sebelum public PO boundary**

Di candidate draft flow, bentuk object lalu parse dengan consumer schema sebelum `createDraft`/`replaceDraft`:

```ts
const createBody = RequestPurchaseOrderSchema.pick({
  supplier_slug: true, po_date: true, expected_delivery_date: true,
  exchange_rate: true, exchange_rate_date: true, notes: true,
  items: true, charges: true, payment_terms: true,
}).required({ supplier_slug: true, po_date: true, items: true }).parse({
  supplier_slug: body.supplier_slug,
  po_date: new Date(),
  exchange_rate: body.currency === "IDR" ? undefined : body.exchange_rate,
  exchange_rate_date: body.currency === "IDR" ? undefined : body.exchange_rate_date,
  items: [{
    rm_slug: rmSlug,
    ordered_qty: body.qty,
    manual_qty: body.qty,
    unit_price: body.unit_price,
    allocations: [],
  }],
});
```

Untuk variable `items`, gunakan annotation langsung:

```ts
const items: NonNullable<z.output<typeof RequestPurchaseOrderSchema>["items"]> = currentItems.map((item) => ({
  item_slug: item.slug,
  rm_slug: item.rm.slug,
  ordered_qty: item.ordered_qty + (item.rm.slug === rmSlug ? body.qty : 0),
  manual_qty: item.manual_qty + (item.rm.slug === rmSlug ? body.qty : 0),
  unit_price: item.unit_price,
  expected_delivery_date: item.expected_delivery_date,
  notes: item.notes,
  override_reason: item.override_reason,
  allocations: item.allocations.map((allocation) => ({
    work_order_id: allocation.work_order_id,
    allocated_qty: allocation.allocated_qty,
  })),
}));
```

Jangan membuat alias named Draft replacement.

- [ ] **Step 5: Ubah controller menjadi schema-only dependency**

Controller mengimpor `z`, schema value, dan DTO base dari `po.schema.ts`; setiap `getValidated` memakai output schema operasi secara inline. Pola create:

```ts
const body = getValidated<
  Required<Pick<z.output<typeof RequestPurchaseOrderSchema>, "supplier_slug" | "po_date" | "items">>
  & Pick<z.output<typeof RequestPurchaseOrderSchema>, "expected_delivery_date" | "exchange_rate" | "exchange_rate_date" | "notes" | "charges" | "payment_terms">
>(c, "json");
```

Pertahankan controller tipis dan semua `logActivity` yang sudah ada.

- [ ] **Step 6: Jalankan GREEN**

Run:

```bash
ARCH_ONLY=1 bun test --cwd apps/api src/test/arch/purchase-po-contract-boundary.test.ts && bun run --cwd apps/api typecheck
```

Expected: PASS; tidak ada named Draft derivative atau controller import type dari service.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/modules/application/purchase/po/po.controller.ts apps/api/src/modules/application/purchase/po/candidates/candidate-draft.service.ts apps/api/src/test/arch/purchase-po-contract-boundary.test.ts
git commit -m "refactor(purchase): derive PO draft types from schema"
```

### TASK 4: Lindungi legacy PAID Draft pada replace, financials, candidate merge, dan delete
**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-security-review`, `rbac-permissions`, `backend-testing`

**Files:**
- Modify: `apps/api/src/test/purchase/po/po.service.test.ts:300–1610`
- Modify: `apps/api/src/test/purchase/po/candidates/buckets.routes.test.ts:53–235`
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts:updateDraftFinancials,replaceDraft,deleteDraft`

- [ ] **Step 1: Tambahkan fixture snapshot helper dan failing tests**

Buat helper test lokal yang membaca PO, items, allocations, charges, terms, version, dan changes dengan order stabil. Tambahkan empat test:

```ts
const PAID_DRAFT_MESSAGE = "Termin PAID pada Purchase Order DRAFT harus diselesaikan sebelum draft diubah";

test.each(["replace", "financials", "delete"] as const)(
  "%s menolak legacy PAID Draft tanpa perubahan apa pun",
  async (operation) => {
    const fixture = await seedLegacyPaidDraft(`${PREFIX}-${operation}`);
    const before = await snapshotPurchaseOrder(fixture.poId);
    await expect(runPaidDraftOperation(operation, fixture)).rejects.toThrow(PAID_DRAFT_MESSAGE);
    expect(await snapshotPurchaseOrder(fixture.poId)).toEqual(before);
  },
);
```

Di candidate route test, seed Draft bertanda PAID, POST add-to-draft, assert `422`, lalu compare snapshot identik.

- [ ] **Step 2: Jalankan RED**

Run:

```bash
bun test --cwd apps/api src/test/purchase/po/po.service.test.ts --test-name-pattern="legacy PAID Draft" && bun test --cwd apps/api src/test/purchase/po/candidates/buckets.routes.test.ts --test-name-pattern="PAID Draft"
```

Expected: FAIL karena flow sekarang menghapus/mengganti term PAID atau candidate merge meneruskan replace.

- [ ] **Step 3: Tambahkan satu private guard dan panggil sebelum write**

Implementasi minimum:

```ts
const assertDraftPaymentTermsMutable = async (
  tx: Prisma.TransactionClient,
  poId: string,
): Promise<void> => {
  const paid = await tx.purchaseOrderPaymentTerm.findFirst({
    where: { po_id: poId, status: "PAID" },
    select: { id: true },
  });
  if (paid) throw new ValidationError(
    "Termin PAID pada Purchase Order DRAFT harus diselesaikan sebelum draft diubah",
  );
};
```

Panggil setelah urutan `lock PO+supplier → exact permission → status DRAFT` dan **sebelum** version check/write pada replace, financials, delete. Candidate merge otomatis terlindungi karena melewati public `replaceDraft`; jangan menyalin guard ke candidate service.

- [ ] **Step 4: Jalankan GREEN dan regression terkait**

Run:

```bash
bun test --cwd apps/api src/test/purchase/po/po.service.test.ts src/test/purchase/po/candidates/buckets.routes.test.ts
```

Expected: PASS; snapshot seluruh children/version/timeline identik pada 422.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/test/purchase/po/po.service.test.ts apps/api/src/test/purchase/po/candidates/buckets.routes.test.ts
git commit -m "fix(purchase): protect paid terms on legacy drafts"
```

### TASK 5: Tegakkan batas finansial 90T dan rollback atomik
**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-security-review`, `backend-testing`

**Files:**
- Modify: `apps/api/src/test/purchase/po/po.charges.test.ts`
- Modify: `apps/api/src/test/purchase/po/po.service.test.ts`
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts:138,380–405,1006–1038,1920–2030,2589–2755`

- [ ] **Step 1: Tulis failing boundary dan rollback tests**

Tambahkan pure calculation assertions untuk currency total dan IDR total tepat batas/lampaui batas. Tambahkan service regression yang menyimpan snapshot sebelum update financials:

```ts
test("financial update di atas 90T rollback charges, terms, totals, dan version", async () => {
  const fixture = await seedDraftWithFinancials(`${PREFIX}-90T`);
  const before = await snapshotPurchaseOrder(fixture.poId);
  await expect(poService.updateDraftFinancials(
    fixture.slug,
    { expected_version: fixture.version, charges: [{ label: "Overflow", charge_type: "FIXED", fixed_amount: 90_000_000_000_000 }] },
    ACTOR,
    ACTOR.email,
  )).rejects.toThrow(/90\.000\.000\.000\.000/);
  expect(await snapshotPurchaseOrder(fixture.poId)).toEqual(before);
});
```

Tambahkan create dan replace case yang membuat `totalAmount` aman tetapi `totalAmountIdr` melampaui limit melalui exchange rate, serta case tepat `MAX_DOCUMENT_TOTAL` diterima.

- [ ] **Step 2: Jalankan RED**

Run:

```bash
bun test --cwd apps/api src/test/purchase/po/po.charges.test.ts src/test/purchase/po/po.service.test.ts --test-name-pattern="90T|90 triliun"
```

Expected: sedikitnya update financials FAIL karena `calculatePurchaseOrderTotals` pada jalur itu belum memanggil bound assertion secara konsisten, atau assertion rollback memperlihatkan write parsial.

- [ ] **Step 3: Sentralisasi assertion dua total sebelum mutation children**

Pertahankan constant:

```ts
export const MAX_DOCUMENT_TOTAL = new Prisma.Decimal("90000000000000.00");
```

Private assertion harus memeriksa keduanya:

```ts
const assertDocumentTotalLimit = (totals: Pick<PurchaseOrderTotals, "totalAmount" | "totalAmountIdr">): void => {
  if (totals.totalAmount.gt(MAX_DOCUMENT_TOTAL) || totals.totalAmountIdr.gt(MAX_DOCUMENT_TOTAL)) {
    throw new ValidationError("Total Purchase Order tidak boleh melebihi 90.000.000.000.000,00");
  }
};
```

Panggil setelah kalkulasi pada create, replace, dan financials, tetapi sebelum `deleteMany`, master price sync, atau write apa pun. Gunakan `Prisma.Decimal`; jangan mengubah ke number untuk comparison.

- [ ] **Step 4: Jalankan GREEN**

Run:

```bash
bun test --cwd apps/api src/test/purchase/po/po.charges.test.ts src/test/purchase/po/po.payment-terms.test.ts src/test/purchase/po/po.service.test.ts
```

Expected: PASS; exact boundary diterima, kedua jenis overflow 422, dan snapshot rollback identik.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/test/purchase/po/po.charges.test.ts apps/api/src/test/purchase/po/po.payment-terms.test.ts apps/api/src/test/purchase/po/po.service.test.ts
git commit -m "fix(purchase): enforce atomic PO total limits"
```

### TASK 6: Tolak pembayaran DRAFT sebelum version/term lookup
**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-security-review`, `rbac-permissions`, `backend-testing`

**Files:**
- Modify: `apps/api/src/test/purchase/po/po.service.test.ts` payment lifecycle section
- Modify: `apps/api/src/test/purchase/po/po.routes.test.ts` pay route section
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts:2333–2358`

- [ ] **Step 1: Tulis failing service test untuk urutan guard dan no-mutation**

Seed legacy DRAFT dengan term UNPAID, simpan snapshot term/payment status/version/timeline, lalu panggil pay dengan version salah dan term slug salah. Keduanya harus menghasilkan pesan Draft yang sama, membuktikan status guard mendahului version/term:

```ts
for (const [termSlug, version] of [["missing-term", 999], [fixture.termSlug, fixture.version]] as const) {
  await expect(poService.payPurchaseOrderPaymentTerm(
    fixture.slug, termSlug, { expected_version: version }, ACTOR, ACTOR.email,
  )).rejects.toThrow("Termin Purchase Order DRAFT tidak dapat dibayar");
}
expect(await snapshotPurchaseOrder(fixture.poId)).toEqual(before);
```

Tambahkan regression ORDERED: pay 200/service success dan already paid tetap 422 dengan code existing.

- [ ] **Step 2: Jalankan RED**

Run:

```bash
bun test --cwd apps/api src/test/purchase/po/po.service.test.ts --test-name-pattern="DRAFT tidak dapat dibayar|non-DRAFT payment"
```

Expected: FAIL karena current flow memeriksa version dan term lalu menulis payment pada DRAFT.

- [ ] **Step 3: Tambahkan status guard tepat setelah exact permission**

Urutan wajib:

```ts
const po = await lockPurchaseOrder(tx, slug);
assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "pay");
if (po.status === "DRAFT") {
  throw new ValidationError("Termin Purchase Order DRAFT tidak dapat dibayar");
}
if (po.version !== body.expected_version) {
  throw new ConflictError(
    "Purchase Order telah berubah; muat ulang data terbaru",
    "STALE_PURCHASE_ORDER_VERSION",
  );
}
const term = await lockPurchaseOrderPaymentTerm(tx, po.id, termSlug);
```

Jangan mengubah behavior ORDERED/PARTIALLY_RECEIVED/RECEIVED/CANCELLED, version increment, payment status, atau timeline.

- [ ] **Step 4: Jalankan GREEN service dan route payment tests**

Run:

```bash
bun test --cwd apps/api src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.routes.test.ts --test-name-pattern="payment|bayar|DRAFT"
```

Expected: PASS; DRAFT 422 tanpa mutation dan non-DRAFT tetap sukses.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/test/purchase/po/po.service.test.ts apps/api/src/test/purchase/po/po.routes.test.ts
git commit -m "fix(purchase): reject payment on draft orders"
```

### TASK 7: Gabungkan seluruh support candidate ke satu service
**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-security-review`, `rbac-permissions`, `backend-testing`

**Files:**
- Create: `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts`
- Consolidate tests: `apps/api/src/test/purchase/po/candidates/candidates.service.test.ts`
- Modify: `apps/api/src/test/purchase/po/candidates/buckets.routes.test.ts`
- Delete: `apps/api/src/modules/application/purchase/po/candidates/candidates.bucket.service.ts`
- Delete: `apps/api/src/modules/application/purchase/po/candidates/candidate-draft.service.ts`
- Keep: `apps/api/src/modules/application/purchase/po/suppliers/suppliers.service.ts` sebagai reusable supplier-comparison owner
- Keep: `apps/api/src/modules/application/purchase/po/suppliers/suppliers.schema.ts` sebagai backend re-export boundary
- Delete old category candidate service tests after merge; retain `apps/api/src/test/purchase/po/suppliers/suppliers.service.test.ts`

- [ ] **Step 1: Gabungkan existing candidate service tests ke target test file sebelum implementation**

Pindahkan assertions dari fragrance/local/import service tests dan bucket invariant ke `candidates.service.test.ts`. Jangan memindahkan supplier comparison service test: pertahankan `apps/api/src/test/purchase/po/suppliers/suppliers.service.test.ts` untuk reusable `listSuppliersForRmWithClient`, lalu tambahkan hanya assertion integration yang memastikan candidate scope memasok predicate yang benar. Ubah test memanggil API target:

```ts
await candidatesService.listCandidates("FRAGRANCE", { month: 9, year: 2026 });
await suppliersService.listSuppliersForRmWithClient(prisma, "rm-local", { is_fragrance: false, source: "LOCAL" });
await candidatesService.addToDraft("IMPORT", "rm-import", body, actor, actor.email);
```

Wajib mencakup:

- tiga bucket mutually exclusive dan complete;
- only APPROVED WO/current query period dan active RM/preferred supplier;
- comparison `unit_price ASC`, cap 500;
- cross-bucket/missing candidate 403 dengan pesan stabil;
- add create lalu merge menghasilkan satu Draft;
- dua parallel add supplier yang sama menghasilkan satu Draft dan tidak kehilangan quantity;
- existing charges/payment terms tetap dipertahankan;
- no exact category permission ditolak sebelum result bocor;
- system actor bypass tetap bekerja.

- [ ] **Step 2: Jalankan RED**

Run:

```bash
bun test --cwd apps/api src/test/purchase/po/candidates/candidates.service.test.ts
```

Expected: FAIL karena `candidates.service.ts` dan exports `listCandidates`/`addToDraft` belum ada; supplier comparison tetap berasal dari `suppliers.service.ts:listSuppliersForRmWithClient`.

- [ ] **Step 3: Implementasikan satu category mapping private**

Gunakan exhaustive switch yang menghasilkan exact permission dan Prisma predicate:

```ts
const scopeFor = (category: PurchaseOrderCategory, action: "read" | "write"): {
  permission: string;
  supplierWhere: Prisma.SupplierWhereInput;
} => {
  switch (category) {
    case "FRAGRANCE": return { permission: action === "read" ? PERMISSIONS.purchase.fragranceRead : PERMISSIONS.purchase.fragranceWrite, supplierWhere: { is_fragrance: true } };
    case "LOCAL": return { permission: action === "read" ? PERMISSIONS.purchase.localRead : PERMISSIONS.purchase.localWrite, supplierWhere: { is_fragrance: false, source: "LOCAL" } };
    case "IMPORT": return { permission: action === "read" ? PERMISSIONS.purchase.importRead : PERMISSIONS.purchase.importWrite, supplierWhere: { is_fragrance: false, source: "IMPORT" } };
  }
};
```

`listCandidates(category, query, actor)` memakai `scopeFor(category, "read")` untuk exact service authorization dan menggabungkan query bucket lama. Candidate comparison handler memanggil `suppliers/suppliers.service.ts:listSuppliersForRmWithClient` sebagai reusable owner dengan category predicate dari candidate orchestration; jangan membuat `listSuppliers` duplicate di `candidates.service.ts`. Jangan memakai loop-`await`.

- [ ] **Step 4: Implementasikan candidate add dengan advisory lock dan public PO boundary**

Pertahankan namespace lock dan timeout 30 detik. Signature actor dibuat konsisten:

```ts
export const addToDraft = async (
  category: PurchaseOrderCategory,
  rmSlug: string,
  body: RequestPurchaseRmCandidateDraftActionDTO,
  actor: RequestUser,
  actorEmail: string,
): Promise<ResponsePurchaseOrderDTO> =>
  withSupplierDraftLock(body.supplier_slug, async () => {
    const scope = scopeFor(category, "write");
    const draft = await prisma.purchaseOrder.findFirst({
      where: { status: "DRAFT", supplier: { slug: body.supplier_slug } },
      orderBy: [{ created_at: "desc" }, { id: "asc" }],
      select: { slug: true },
    });
    return draft
      ? poService.replaceDraft(draft.slug, buildReplacementBody(draft.slug, rmSlug, body), actor, actorEmail)
      : poService.createDraft(buildCreateBody(rmSlug, body), actor, actorEmail, async (tx) => {
          await assertCandidateSupplierScope(tx, rmSlug, body.supplier_slug, scope.supplierWhere);
        });
  });
```

Definisikan `assertCandidateSupplierScope(tx, rmSlug, supplierSlug, supplierWhere)` sebagai private helper bertipe `(tx: Prisma.TransactionClient, rmSlug: string, supplierSlug: string, supplierWhere: Prisma.SupplierWhereInput) => Promise<void>` yang mengunci/mengecek RM aktif dan relasi supplier aktif sesuai scope, lalu melempar `ForbiddenError` stabil bila tidak cocok. Definisikan `buildCreateBody(rmSlug, body)` dan `buildReplacementBody(draftSlug, rmSlug, body)` sebagai private functions yang mengembalikan object hasil `RequestPurchaseOrderSchema` consumer parse; replacement harus mempertahankan header, charges, payment terms, dan allocation existing seperti flow saat ini. Di bawah lock: assert exact scope selected supplier, cari Draft terbaru supplier, parse payload PO consumer, lalu panggil `poService.createDraft` atau `poService.replaceDraft`. Candidate service tidak boleh diimpor oleh core PO service.

- [ ] **Step 5: Hapus service candidate lama, pertahankan supplier service, dan jalankan GREEN**

Run:

```bash
bun test --cwd apps/api src/test/purchase/po/candidates/candidates.service.test.ts src/test/purchase/po/candidates/buckets.routes.test.ts && bun run --cwd apps/api typecheck
```

Expected: PASS; concurrency dan RBAC tetap preserved, tidak ada import `candidates.bucket.service.ts` atau `candidate-draft.service.ts`, dan `suppliers.service.ts` tetap menjadi owner supplier comparison.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/modules/application/purchase/po/candidates apps/api/src/modules/application/purchase/po/suppliers apps/api/src/test/purchase/po/candidates apps/api/src/test/purchase/po/suppliers
git commit -m "refactor(purchase): consolidate PO candidate service"
```

### TASK 8: Gabungkan candidate controller/routes dan pastikan validated output, RBAC, ordering, logging
**REQUIRED SKILL:** `backend-controller-routes`, `backend-type-safety`, `rbac-permissions`, `backend-testing`

**Files:**
- Create: `apps/api/src/modules/application/purchase/po/candidates/candidates.controller.ts`
- Create: `apps/api/src/modules/application/purchase/po/candidates/candidates.route.ts`
- Modify: `apps/api/src/modules/application/purchase/po/po.route.ts:1–118`
- Modify: `apps/api/src/test/purchase/po/candidates/buckets.routes.test.ts`
- Modify: `apps/api/src/test/purchase/po/po.routes.test.ts`
- Delete: category candidate controller/route files and empty folders

- [ ] **Step 1: Tulis failing route tests terhadap contract target**

Gunakan `app.request()` dan token dari `encryptAccess` dengan `TEST_SUPERADMIN_ID`/`TEST_STAFF_ID`. Untuk ketiga category path, assert:

```ts
expect((await request(path)).status).toBe(401); // tanpa token
expect((await request(path, tokenWithoutExactRead)).status).toBe(403);
expect((await request(path, systemToken)).status).toBe(200);
```

GET list dan supplier compare memakai exact category **read** sesuai approved endpoint matrix. Hanya POST add-to-draft memakai exact category **write** dan mengembalikan 201. Tambahkan malformed query/param/body = 400, cross-bucket = 403, dan spy/activity row hanya untuk POST sukses.

- [ ] **Step 2: Jalankan RED**

Run:

```bash
bun test --cwd apps/api src/test/purchase/po/candidates/buckets.routes.test.ts
```

Expected: FAIL karena file masih terpisah dan target consolidated route belum mounted; test juga memastikan GET read tetap berhasil untuk token read-only sementara POST write tetap digate write.

- [ ] **Step 3: Buat thin consolidated controller**

Gunakan handler factory private hanya bila mengurangi duplikasi tanpa menyembunyikan types. Semua handler membaca validated output:

```ts
const query = getValidated<QueryPurchaseRmCandidateDTO>(c, "query");
const { rm_slug } = getValidated<ParamPurchaseRmCandidateDTO>(c, "param");
const body = getValidated<RequestPurchaseRmCandidateDraftActionDTO>(c, "json");
const actor = c.get("user");
const data = await candidatesService.addToDraft(category, rm_slug, body, actor, actor.email);
await logActivity(c, "CREATE", `RM ${rm_slug} ditambahkan ke draft PO ${data.slug}`);
return sendSuccess(c, data, 201);
```

GET tidak log. Controller tidak mengimpor Prisma atau type service.

- [ ] **Step 4: Buat route tunggal dengan exact static paths**

Daftarkan sembilan route category eksplisit agar permission terlihat pada setiap route. Pola:

```ts
candidatesRoute.get("/fragrance", requirePerm(PERMISSIONS.purchase.fragranceRead), validate("query", QueryPurchaseRmCandidateSchema, 400), listFragranceHandler);
candidatesRoute.get("/fragrance/:rm_slug/suppliers", requirePerm(PERMISSIONS.purchase.fragranceRead), validate("param", ParamPurchaseRmCandidateSchema, 400), listFragranceSuppliersHandler);
candidatesRoute.post("/fragrance/:rm_slug/add-to-draft", requirePerm(PERMISSIONS.purchase.fragranceWrite), validate("param", ParamPurchaseRmCandidateSchema, 400), validate("json", RequestPurchaseRmCandidateDraftActionSchema, 400), addFragranceHandler);
```

Ulangi explicit untuk `/general/local` dan `/general/import`; default export `candidatesRoute`.

- [ ] **Step 5: Mount route sebelum dynamic PO routes dan hapus category files**

Di `po.route.ts`, ganti tiga mount dengan:

```ts
poRoute.route("/candidates", candidatesRoute);
```

Mount ini berada setelah receipt specific routes dan sebelum tombstone/dynamic `/:slug`. Hapus controller/route category lama.

- [ ] **Step 6: Jalankan GREEN**

Run:

```bash
bun test --cwd apps/api src/test/purchase/po/candidates/buckets.routes.test.ts src/test/purchase/po/po.routes.test.ts && bun run --cwd apps/api check
```

Expected: PASS; status 401/403/200/201 tepat, validation 400, dan convention/arch check green.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/modules/application/purchase/po apps/api/src/test/purchase/po/candidates apps/api/src/test/purchase/po/po.routes.test.ts
git commit -m "refactor(purchase): consolidate candidate HTTP layer"
```

### TASK 9: Hapus backend Open dan pasang tombstone 404 deterministik
**REQUIRED SKILL:** `backend-controller-routes`, `backend-type-safety`, `rbac-permissions`, `backend-security-review`, `backend-testing`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.route.ts:97–116`
- Modify: `apps/api/src/test/purchase/po/po.routes.test.ts`
- Delete: `apps/api/src/modules/application/purchase/po/open-lines/`
- Delete: `apps/api/src/modules/application/purchase/po/open-by-rm/`
- Delete: `apps/api/src/test/purchase/po/open-lines/`
- Delete: `apps/api/src/test/purchase/po/open-by-rm/`

- [ ] **Step 1: Ganti assertion Open payload dengan failing tombstone tests**

Hapus import shared Open dari backend route test dan assertion payload Open. Tambahkan:

```ts
for (const path of [
  "/api/app/purchase/po/open-lines",
  "/api/app/purchase/po/open/by-rm/rm-does-not-exist",
]) {
  test(`${path} selalu 404 sebelum dynamic PO route`, async () => {
    const noPerm = await app.request(path, { headers: auth(noPermissionToken) });
    const system = await app.request(path, { headers: auth(systemToken) });
    expect(noPerm.status).toBe(404);
    expect(system.status).toBe(404);
  });
}
```

Tambahkan static architecture assertion bahwa backend Open directories tidak ada.

- [ ] **Step 2: Jalankan RED**

Run:

```bash
bun test --cwd apps/api src/test/purchase/po/po.routes.test.ts --test-name-pattern="selalu 404"
```

Expected: FAIL; existing mounted Open routes memberi 401/403/200 atau lookup 404 yang bergantung service.

- [ ] **Step 3: Daftarkan tombstone sebelum dynamic route tanpa auth/RBAC lookup**

Hapus imports/mount Open dan tambahkan tepat setelah candidate mount/tombstone candidates:

```ts
poRoute.get("/candidates", (c) => c.notFound());
poRoute.get("/open-lines", (c) => c.notFound());
poRoute.get("/open/by-rm/:rm_slug", (c) => c.notFound());
```

Urutan lengkap wajib: `/supplier-options` → receipt routes → `/candidates/**` → tiga tombstone → POST `/` → `/:slug/<action>` → dynamic CRUD `/:slug`.

- [ ] **Step 4: Hapus implementation/test Open backend**

Hapus schema re-export, controller, service, route, serta dua service suites. Jangan menghapus shared Open schemas pada fase ini karena frontend masih mengimpornya.

- [ ] **Step 5: Jalankan GREEN dan bukti tidak ada mount/import backend**

Run:

```bash
bun test --cwd apps/api src/test/purchase/po/po.routes.test.ts && bun run --cwd apps/api typecheck && bun run --cwd apps/api check
```

Expected: PASS; dua URL Open selalu 404 bahkan token tanpa permission, tanpa service/DB lookup.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/modules/application/purchase/po/po.route.ts apps/api/src/modules/application/purchase/po/open-lines apps/api/src/modules/application/purchase/po/open-by-rm apps/api/src/test/purchase/po/po.routes.test.ts apps/api/src/test/purchase/po/open-lines apps/api/src/test/purchase/po/open-by-rm apps/api/src/test/arch/purchase-po-contract-boundary.test.ts
git commit -m "refactor(purchase): retire PO open endpoints"
```

### TASK 10: Kunci regression generic list, receipt, dan forecast setelah removal Open
**REQUIRED SKILL:** `backend-testing`, `backend-type-safety`, `rbac-permissions`

**Files:**
- Modify: `apps/api/src/test/purchase/po/po.routes.test.ts`
- Modify only if needed for existing protected assertion: `apps/api/src/test/purchase/po/po.service.test.ts`
- Verify unchanged: `apps/api/src/test/purchase/po/receipt/**`
- Verify unchanged: `apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts`, `rm-forecast.read.shared.test.ts`, `rm-forecast.work-order.service.test.ts`

- [ ] **Step 1: Tambahkan failing regression test generic PO list**

Seed DRAFT, ORDERED, dan category lain; request generic list:

```ts
const response = await app.request(
  "/api/app/purchase/po?category=FRAGRANCE&status=DRAFT&page=1&take=25",
  { headers: auth(fragranceReadToken) },
);
expect(response.status).toBe(200);
const body = await response.json();
expect(body.data.items.every((item: ResponsePurchaseOrderDTO) => item.category === "FRAGRANCE" && item.status === "DRAFT")).toBe(true);
expect(body.data.query).toMatchObject({ category: "FRAGRANCE", status: "DRAFT", page: 1, take: 25 });
```

Jangan gunakan `any`; parse response data dengan test-local Zod envelope atau concrete type guard sebelum property access.

- [ ] **Step 2: Jalankan targeted test untuk memastikan test benar-benar mengobservasi behavior**

Run:

```bash
bun test --cwd apps/api src/test/purchase/po/po.routes.test.ts --test-name-pattern="generic PO list"
```

Expected awal: FAIL jika fixture/current assertion belum memenuhi echo query/category+status; jika langsung PASS karena behavior sudah benar, rusakkan sementara expected status menjadi `ORDERED`, konfirmasi FAIL, lalu pulihkan assertion DRAFT sebelum melanjutkan (red-green test validation tanpa commit source rusak).

- [ ] **Step 3: Implementasi minimum hanya bila RED menunjukkan gap backend**

Jika list belum echo/filter benar, perbaiki `po.service.ts:list` memakai existing `GetPagination` dan `where` category/status. Jangan menambahkan Open mapping atau endpoint baru. Jika test telah PASS setelah red-validation, tidak ada app edit pada step ini.

- [ ] **Step 4: Jalankan PO, receipt, dan forecast protected regressions**

Run:

```bash
bun test --cwd apps/api src/test/purchase/po/po.routes.test.ts src/test/purchase/po/po.service.test.ts src/test/purchase/po/receipt src/test/forecast/rm/rm-forecast.routes.test.ts src/test/forecast/rm/rm-forecast.read.shared.test.ts src/test/forecast/rm/rm-forecast.work-order.service.test.ts
```

Expected: PASS. Receipt/reversal routes tetap mounted/protected; forecast read/WO flow tidak bergantung pada backend Open-by-RM yang dihapus.

- [ ] **Step 5: Commit hanya jika test/source berubah**

```bash
git add apps/api/src/test/purchase/po/po.routes.test.ts apps/api/src/test/purchase/po/po.service.test.ts apps/api/src/modules/application/purchase/po/po.service.ts
git commit -m "test(purchase): protect generic PO lifecycle regressions"
```

Jika hanya command verifikasi dan tidak ada diff, jangan membuat empty commit.

### TASK 11: Sinkronkan PRD dan business flow dengan endpoint backend yang dipertahankan

**Files:**
- Modify: `docs/purchase/PRD.md:187,205–221,279,314–317`
- Modify: `docs/purchase/business-flow.md:371–387`

- [ ] **Step 1: Koreksi referensi Open yang telah dipensiunkan**

Hapus klaim bahwa open-lines/open-by-RM masih merupakan API operasional backend. Nyatakan bahwa list kategori/status memakai GET PO generik dan URL lama `/open-lines` serta `/open/by-rm/:rm_slug` adalah tombstone 404 satu release kompatibilitas.

- [ ] **Step 2: Selaraskan permission candidate dengan contract disetujui**

Pertahankan dokumentasi candidate list/compare pada exact category `read`, dan dokumentasikan hanya add-to-draft dengan exact category `write`, konsisten dengan endpoint matrix spec dan route target. Jangan mengubah permission receipt/reversal atau detail/list PO.

- [ ] **Step 3: Catat phase boundary shared tanpa menyatakan target akhir selesai**

Tambahkan catatan singkat: backend Open telah retired, tetapi shared Open contract tetap sementara sampai frontend consumer dihapus atomik oleh plan frontend. Jangan mendokumentasikan shim sebagai API baru.

- [ ] **Step 4: Verifikasi referensi docs**

Run:

```bash
bun scripts/check-parity.ts --strict
```

Expected: PASS; tidak ada parity drift.

- [ ] **Step 5: Commit**

```bash
git add docs/purchase/PRD.md docs/purchase/business-flow.md
git commit -m "docs(purchase): align PO backend lifecycle references"
```

### TASK 12: Security review, backend review, independent review, dan verification gate
**REQUIRED SKILL:** `backend-security-review`, `backend-code-review`, `requesting-code-review`, `verification-before-completion`

**Files:**
- Review only: seluruh diff sejak commit sebelum Task 1
- Fix only when a finding is accepted: exact backend/shared/test/docs paths cited oleh finding

- [ ] **Step 1: Jalankan backend security review gate**

Audit setiap active route: explicit permission, validation, exact category authorization setelah lock, no write before guard, candidate 403 non-disclosure, tombstone no DB lookup, raw SQL tagged+typed, transaction atomicity, dan no sensitive data. Catat finding dengan `file:line`; Critical/Important harus diperbaiki dengan regression test red→green sebelum lanjut.

- [ ] **Step 2: Jalankan backend code review**

Review pending branch terhadap spec untuk layering, schema SSOT, no named Draft derivative, no service cross-import, no N+1/TOCTOU, P2025/P2002 handling, route ordering, statuses, logging, dan coverage. Untuk setiap code fix, gunakan skill layer yang sesuai dan commit terpisah:

```bash
git add <exact-files-from-finding>
git commit -m "fix(purchase): address backend review findings"
```

- [ ] **Step 3: Minta whole-branch independent review**

Ambil range:

```bash
PLAN_SHA=$(git log -1 --format=%H -- docs/superpowers/plans/2026-09-07-purchase-po-draft-backend-refactor.md)
BASE_SHA=$(git rev-parse "$PLAN_SHA^")
HEAD_SHA=$(git rev-parse HEAD)
git diff --stat "$BASE_SHA..$HEAD_SHA"
```

Dispatch reviewer dengan description “Purchase PO Draft backend/shared refactor, candidate consolidation, paid-Draft/90T/pay guards, Open tombstones” dan requirement file plan ini. Critical/Important harus diselesaikan; Minor dicatat bila tidak menghalangi contract.

- [ ] **Step 4: Jalankan full verification segar**

Run berurutan:

```bash
bun run --cwd packages/shared gate
bun run --cwd apps/api check
bun run --cwd apps/api typecheck
bun test --cwd apps/api src/test/purchase/po src/test/forecast/rm/rm-forecast.routes.test.ts src/test/forecast/rm/rm-forecast.read.shared.test.ts src/test/forecast/rm/rm-forecast.work-order.service.test.ts
bun run check
```

Expected: semua exit 0 dan 0 test failure. Root `bun run check` wajib membuktikan shim phase boundary menjaga monorepo compile tanpa frontend edits.

- [ ] **Step 5: Audit deletion/import dan status akhir**

Run:

```bash
git status --short
```

Expected: working tree clean; tidak ada whitespace error; commit atomic terlihat. Gunakan CodeGraph untuk memastikan tidak ada backend reference ke `open-lines`, `open-by-rm`, `candidates.bucket.service`, `candidate-draft.service`, category services, `PurchaseOrderDraftInput`, atau `DraftItemInput`. Reference frontend/shared compatibility yang disebut pada phase boundary masih diharapkan.

## SOP Compliance

| Rule (ID) | Applies? | Pemenuhan plan |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | Task 1 membuat canonical shared contract; Task 2 memastikan backend re-export only. Shim lama hanya re-export canonical, bukan mirror. Helper numeric PO tetap private dan tidak menjadi public export. |
| Schema 4-pair + Iron Law (R005) | yes | PO base pair dipertahankan; candidate pair aktual dikonsolidasikan; route derivative lokal; named Draft derivative dihapus dan dicek arch test. |
| Mutation handler `logActivity` (R002) | yes | Task 8 mempertahankan log setelah service sukses untuk candidate POST; Task 12 mengaudit semua mutation PO. Tombstone/GET tidak log. |
| ≥2 mutations → `$transaction` (R003) | yes | Task 4–7 mengunci paid-term, totals, payment, dan candidate orchestration dalam transaction existing; snapshot tests membuktikan rollback. |
| Single mutation try/catch (R007) | yes | Existing locked invariant comments dipertahankan; review gate memeriksa P2025/P2002 mapping bila operasi tidak dijamin lock. |
| `ApiResponse` not `c.json` (R004) | yes | Controller memakai `sendSuccess`; tombstone memakai `c.notFound()`. |
| Route default export (R006) | yes | PO, candidate, dan receipt route default export; Task 8/12 menguji convention. |
| DB-isolation — only service touches prisma (D1) | yes | Canonical schema/controller/route tanpa Prisma; hanya `po.service.ts`/`candidates.service.ts` melakukan DB access. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | Empat file canonical per feature; candidate → public PO service satu arah; tanpa repository/cycle/cross-feature service. |
| Index design (backend-database) | N/A | Tidak ada model, predicate, order, join, index, atau migration baru. |
| Raw SQL safety (backend-service §B) | yes | Candidate raw lock/query tetap tagged `Prisma.sql`, explicit rows, bounded and batched; Open raw queries dihapus. |
| HTTP status codes (backend-controller-routes) | yes | Tests mengunci 400/401/403/404/409/422/200/201; tidak ada async operation. |
| Type safety — no any, `Record<string, any>`, bare `Function` (R001) | yes | Inline `z.output`, concrete DTO/row/transaction types, no forced casts; arch/typecheck/review gates. |
| No `z.coerce.*` — strict contract + shared validated boundary helpers (R009/F007) | yes | Task 1 memakai strict JSON schemas, `zQueryNumber`, `zDate`; shared convention gate dijalankan. |
| Testing — unit + integration (backend-testing) | yes | TDD tiap behavior, real DB/Redis, service/race/route auth/status/snapshot coverage dan full focused suite. |
| Import pipeline (backend-import-pipeline) | N/A | Tidak ada upload, worker, queue, atau Redis import lock. |
| Export CSV (backend-export-csv) | N/A | Tidak ada endpoint/file export. |

## Integration Gate Tertunda — Bukan Task Executable Backend

Plan frontend terpisah harus menghapus seluruh consumer Open/UI/route frontend dan memindahkan import candidate frontend ke `@erp/shared/purchase/po/candidates/candidates.schema`. Dalam **satu commit integrasi yang tetap green**, fase itu kemudian menghapus:

- `packages/shared/src/purchase/po/open-lines.schema.ts` dan `.test.ts`;
- `packages/shared/src/purchase/po/open-by-rm.schema.ts` dan `.test.ts`;
- shim `packages/shared/src/purchase/po/candidates.schema.ts`;
- shim `packages/shared/src/purchase/po/candidates/{bucket,action,fragrance,general-local,general-import}.schema.ts`;
- shim `packages/shared/src/purchase/po/suppliers.schema.ts`.

Gate integrasi wajib menjalankan `bun run gate` dari root. Sampai gate itu dikerjakan, backend target runtime sudah tercapai, tetapi target penghapusan fisik shared Open/path lama belum boleh ditandai selesai.

## Self-Review Plan

- **Spec coverage:** helper relocation/pairs/private percent/precision, candidate+supplier consolidation, backend category re-export canonical, manual Draft type removal, actor ordering, authorization ordering, 90T+rollback, paid-Draft guard, pay DRAFT 422, candidate concurrency/RBAC, validated controller, route ordering/log, generic list, Open tombstone, receipt/forecast regression, docs consistency, review/security/verification seluruhnya memiliki task.
- **Gap disengaja dan terlihat:** physical deletion shared Open/candidate old paths ditunda karena 20 import frontend aktif dan root dependency gate; tidak ada frontend edit diselipkan. Target akhir dan exact deletion ownership dicatat pada Integration Gate. `suppliers.service.ts` sengaja tetap menjadi reusable owner, sesuai arsitektur approved.
- **Placeholder scan:** bersih; setiap perubahan behavior memiliki snippet, command, dan expected result. Conditional no-op hanya di Task 10 dan tidak membuat empty commit.
- **Type consistency:** canonical param adalah `ParamPurchaseRmCandidateSchema/DTO`; alias supplier compare hanya kompatibilitas wire. Candidate service target memakai `listCandidates` dan `addToDraft`; reusable `suppliers.service.ts` tetap memakai `listSuppliersForRmWithClient`; controller dan test memakai nama yang sama. PO consumer memakai inline `z.output<typeof RequestPurchaseOrderSchema>` tanpa named Draft replacement.
- **Intermediate commit safety:** Task 1 mempertahankan shim sebelum path canonical dipakai backend; backend deletion Open tidak menghapus shared contracts; setiap task menjalankan typecheck/check sebelum commit.
