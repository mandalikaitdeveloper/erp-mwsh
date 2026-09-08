# Purchase PO Frontend Refactor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Memindahkan enam halaman Purchase PO ke kontrak list dokumen canonical, menghapus seluruh consumer Open yang sudah ditombstone, mempertahankan Candidates Draft, merapikan form boundary, dan menutup compatibility window shared tanpa mengubah API/backend behavior atau database.

**Architecture:** Route kategori tetap tipis dan menormalisasi search melalui `QueryPurchaseOrderSchema` sebelum loader serta hook memakai satu `poQueries.list`. Feature PO memakai service `apiFetch` dengan parse response canonical, query factory tunggal, hooks five-way, dan satu document-list composition untuk Draft/lifecycle; cleanup shared dilakukan terakhir setelah semua import lama hilang. Backend hanya boleh mengalami penggantian import/re-export compatibility ke path canonical—tidak ada perubahan route, controller, service behavior, Prisma, permission, atau endpoint.

**Tech Stack:** Bun, TypeScript 6, React 19, TanStack Start/Router/Query, Zod 4, React Hook Form, Vitest 4, React Testing Library, jsdom, Tailwind CSS, shadcn UI, native HTML radio controls, `@erp/shared`.

---

## Sumber Kebenaran dan Temuan Audit

- Spec disetujui: `docs/superpowers/specs/2026-09-08-purchase-po-frontend-refactor-design.md`.
- Branch wajib: `feature/purchase-module-remediation`.
- Backend remediation telah selesai; endpoint Open tetap tombstone 404 dan **tidak** dibuat kembali.
- `QueryPurchaseOrderSchema` aktual memakai `status`, `category`, `supplier_slug`, `rm_slug`, `po_month`, `po_year`, `page`, `take`, `sort_by`, `sort_order`, `payment_status`.
- Nilai `sort_by` canonical aktual: `created_at | po_date | po_number | total_amount`; default route target: `po_date`.
- `PurchaseOrderCategory` frontend canonical diturunkan dari `ResponsePurchaseOrderDTO["category"]`: `FRAGRANCE | IMPORT | LOCAL`.
- Status route lifecycle hanya scalar `ORDERED | PARTIALLY_RECEIVED | RECEIVED | CANCELLED`; default `ORDERED`; `DRAFT` tidak valid sebagai lifecycle selection.
- `ResponsePurchaseOrderDTO` sudah memuat enam field CANCELLED yang dibutuhkan: `po_number`, `supplier`, `category`, `po_date`, `status`, `cancelled_at`.
- Candidate canonical berada di `@erp/shared/purchase/po/candidates/candidates.schema`; export aktual meliputi `QueryPurchaseRmCandidateSchema/DTO`, `ResponsePurchaseRmCandidateSchema/DTO`, `ResponsePurchaseRmCandidateBucketSchema/DTO`, `ResponsePurchaseRmSupplierCompareSchema/DTO`, dan `RequestPurchaseRmCandidateDraftActionSchema/DTO`.
- `po-editor.tsx` saat audit adalah 388 baris. Karena perubahan submit/form type diperkirakan menambah kode, Task 6 wajib mengekstrak mapper payload yang kohesif agar file akhir tetap ≤400; tidak ada broad decomposition.
- `planning-columns.test.tsx` sudah ada. Ia adalah **EDIT**, bukan ADD seperti asumsi awal spec audit.
- Tidak ada primitive radio existing yang perlu ditambah untuk scope ini. Task 4 memakai native `<fieldset>`, `<legend>`, dan `<input type="radio">`; browser menyediakan grouping, checked state, fokus, dan keyboard arrow tanpa package atau custom keyboard handler.
- Route ID aktual yang harus dipakai tanpa cast:
  - `/(application)/purchase/draft/fragrance/`
  - `/(application)/purchase/draft/import/`
  - `/(application)/purchase/draft/local/`
  - `/(application)/purchase/po/fragrance/`
  - `/(application)/purchase/po/import/`
  - `/(application)/purchase/po/local/`
  - detail `/(application)/purchase/po/$slug/`
  - edit `/(application)/purchase/po/$slug/edit`

## Global Constraints

1. **Dokumentasi ini bukan izin improvisasi scope.** Implementasikan hanya requirement spec; tidak ada visual companion, framework list baru, feature flag, endpoint pengganti Open, status-array, atau redesign receipt/payment/lifecycle.
2. **Backend API/DB tidak berubah.** Dilarang mengubah Prisma schema/migration/seed, endpoint, route tombstone, controller, service behavior, permission registry, request/response shape, atau business rule. Perubahan `apps/api` hanya re-export/import path canonical yang diperlukan untuk menghapus shared shim.
3. **Contract-first fork point.** Shared PO/candidate canonical sudah ada dan backend track selesai. Task frontend tidak menunggu pekerjaan backend baru. Cleanup shared Task 8 bergantung pada seluruh consumer frontend lama sudah hilang; task number bukan alasan membuat dependensi backend baru.
4. **Setiap commit hijau.** Jangan commit RED. Dalam setiap task: tulis test, saksikan FAIL yang tepat, implementasikan minimum, saksikan PASS, jalankan package check relevan, baru commit. Shared schema/shim tidak dihapus sebelum semua frontend/backend/test import dialihkan dalam task atomik yang sama.
5. **Canonical contract only.** PO import langsung dari `@erp/shared/purchase/po/po.schema`; candidate import langsung dari `@erp/shared/purchase/po/candidates/candidates.schema`; enum dari `@erp/shared`. Jangan membuat local wire mirror atau compatibility re-export baru.
6. **Field aktual, bukan invented API.** Gunakan `sort_by`/`sort_order`, bukan `sortBy`/`sortOrder`. Gunakan export schema/DTO yang tercantum di audit. Jangan menciptakan `PurchaseOrderLifecycleStatusDTO`, `RequestCancelDTO`, `RequestAmendDTO`, atau named derivative baru.
7. **Route-owned normalization.** Draft menimpa raw `category/status` sebelum parse. Lifecycle hanya membaca `status` jika scalar string allowlisted; nilai `DRAFT`, array, object, atau string asing menjadi `ORDERED`. Field lain tetap divalidasi ketat oleh `QueryPurchaseOrderSchema` dan boleh masuk route error boundary.
8. **No unsafe route typing.** Tidak ada `useSearch({ strict: false })`, `as QueryPurchaseOrderDTO`, `as any`, atau double cast. Route adapter menerima normalized `search` dari exact `Route.useSearch()` atau typed props dari route component.
9. **Query source tunggal.** Loader dan hook memanggil factory yang sama. Key tepat:
   - `["purchase-po", "list", normalizedQuery]`
   - `["purchase-po", "detail", slug]`
   - `["purchase-po", "supplier-options", query]`
   - `["purchase-po-candidates", "list", category, query]`
   - `["purchase-po-candidates", "suppliers", category, rmSlug]`
10. **Five-way hooks.** Pertahankan READ, `useFormPurchaseOrder`, `useActionPurchaseOrder`/pay action, `usePurchaseOrderTableState`, dan `usePurchaseOrderQuery`. Nullable detail/supplier memakai `skipToken`, bukan `enabled`.
11. **Transport boundary.** Semua service exported memiliki explicit return seperti `Promise<ResponsePurchaseOrderDTO>`. `apiFetch` tetap dipakai; response berdata diparse schema canonical; slug di-`encodeURIComponent`; error bubble sebagai `ApiClientError`; tidak ada per-service `try/catch` atau auth-client change.
12. **Mutation typing/error.** Semua `useMutation` eksplisit `<ResponseDTO, ApiClientError, Variables>`. `handleApiFormError` berada di component. Status 409 invalidasi dan fetch detail terbaru tanpa auto-resubmit/retry mutation.
13. **Form boundary.** Form menyimpan numeric edit fields sebagai string, termasuk empty/intermediate decimal. Submit melakukan konversi eksplisit, lalu `RequestPurchaseOrderSchema.parse(body)` sebelum service. Tidak ada `z.coerce`, `z.preprocess` numeric tersembunyi, local charge/term/cancel/amend wire mirror, atau named form output derivative.
14. **Accessibility/UI.** Gunakan native `<fieldset>` + `<legend className="sr-only">Status Purchase Order</legend>` + radio inputs dengan `name` sama, label terasosiasi, native keyboard behavior, focus ring, target minimal 44px, mobile horizontal overflow, dan semantic token saja. Jangan menambah package atau custom keyboard handler. Tidak ada named Tailwind palette/hex/theme baru.
15. **CANCELLED tepat enam field.** Selain link kembali, detail CANCELLED hanya nomor PO, supplier, kategori, tanggal PO, status, tanggal dibatalkan. Sembunyikan summary lain, lines, charges, terms, receipt, timeline, action, dialog, dan print. `cancelled_at: null` tampil `-`.
16. **Forecast tetap menghitung.** Hanya dialog/callback/interaktivitas Open PO yang hilang. Field `open_po_quantity`, teks “Open PO”, dan formula `Available Stock = Net Stock + Open PO Quantity` tetap ada.
17. **RBAC tidak berubah.** Enam leaf route memakai exact category read permission. Detail memakai any read; edit any write; component memakai exact category + status. `is_system` hanya lewat helper/atom resmi. FE adalah UX; backend tetap security boundary.
18. **Generated file.** Jangan edit `apps/web/src/routeTree.gen.ts` manual. Karena path route tidak berubah, file seharusnya tidak berubah; jika generator menyentuhnya, hanya terima output dari `bun run --cwd apps/web build` dan audit diff.
19. **Production type safety.** Tidak ada `any`, lazy final `unknown`, `Record<string, any>`, bare `Function`, unchecked deserialization cast, lint disable, atau inferred mutation generic. Test boleh memakai cast hanya untuk friction mock Vitest dan harus lokal.
20. **Komponen ≤400 baris (F003 advisory).** Task 6 melakukan extraction sempit karena `po-editor.tsx` 388 baris dan benar-benar terdampak. Jangan memecah komponen lain secara spekulatif.
21. **Review/gate wajib.** Security review → focused/full tests → frontend code review → independent whole-branch review → full verification. Tidak boleh push/PR sebagai bagian plan execution kecuali user meminta terpisah.
22. **Tidak ada package baru.** Manifest dependency dan lockfile tetap tidak berubah; radio lifecycle hanya memakai HTML native dan utility yang sudah tersedia.

## SOP Compliance — Frontend

| Rule (ID/status) | Applies? | Implementasi/gate plan |
|---|---|---|
| No explicit `any`, `as any`, `Record<string, any>`, bare `Function`, lint disable (F001, blocking) | Ya | Semua production signature memakai DTO/union konkret; architecture/typecheck gate; mock-test exception lokal saja. |
| `instanceof Function` (F001, manual) | Ya | Tidak digunakan; callable narrowing jika diperlukan memakai `typeof value === "function"`. |
| `unknown` hanya boundary sementara (F006, warning) | Ya—warning | Raw search hanya masuk helper normalization lalu Zod parse; catch dinarrow `ApiClientError`; exported return konkret. |
| Exported return tidak mengandung `unknown` (F006, warning) | Ya—warning | Service explicit DTO; helper route mengembalikan `QueryPurchaseOrderDTO`; hook state discriminated union konkret. |
| Mutation hook naming (F002, blocking) | Ya | Mutation tetap hanya pada `useFormPurchaseOrder`, `useActionPurchaseOrder`, `useActionPurchaseOrderPayTerm`, `useActionAddRmCandidateToPo`. |
| Component ≤400 lines (F003, advisory) | Ya—advisory | `po-editor.tsx` 388 saat audit; payload mapper diekstrak di Task 6 agar tidak melewati 400. Komponen lain tidak di-split tanpa kebutuhan. |
| Explicit `useMutation` generic (F004, blocking) | Ya | Setiap mutation mempertahankan/menambah `<ResponseDTO, ApiClientError, Variables>`; tests dan typecheck memverifikasi. |
| No local wire schema mirror/re-export (F005, blocking) | Ya | PO/candidate langsung canonical; local form schema hanya representation string/UX; compatibility shim shared dihapus Task 8. |
| Enum dari `@erp/shared` (F005) | Ya | Category diturunkan dari response DTO; status values memakai canonical literal subset yang `satisfies` tipe status response. |
| Form-only file naming (F005) | Ya | Existing `po.form.schema.ts` tetap; tidak dibuat generic local `po.schema.ts`. |
| No `z.coerce.*`; explicit form conversion (F007, blocking) | Ya | Numeric strings dipertahankan hingga mapper submit; shared request parse sesudah explicit `Number(value)`; F007/R009 gates dijalankan. |
| URL numeric/bool boundary canonical (F007) | Ya | `QueryPurchaseOrderSchema` memakai `zQueryNumber`; route tidak menulis transform numeric sendiri. |
| Response dates via `zDate` (F007) | Ya | `ResponsePurchaseOrderSchema`/candidate canonical memparse response service. |
| No cross-feature `.service.ts` import (FS1) | Ya | Forecast tidak mengimpor PO service; PO hook hanya mengimpor forecast query keys untuk invalidasi. |
| Layer direction (FL1–FL3) | Ya | shared/form → service → query factory → hooks → component → thin route; tidak ada lower-layer import component. |
| Leaf-prefix naming (FN1) | Ya | Existing `candidates.service.ts`, `candidates.queries.ts`, `use.candidates.ts`, receipt naming dipertahankan. |
| Palette/accessibility UI skill gate | Ya | Semantic tokens, native fieldset/radio yang accessible, target minimal 44px, visible checked/focus states, semantic RTL queries, dan palette arch test. |
| Security gate | Ya | Literal internal redirects, no token/env/auth changes, no HTML injection, exact category RBAC tetap. |

## File Map

### Create

- `apps/web/src/features/purchase/po/components/lifecycle-route.tsx` — normalization/helper lifecycle dan typed page adapter; menggantikan `open-route.tsx`.
- `apps/web/src/features/purchase/po/components/po-status-radio.tsx` — empat pilihan status lifecycle horizontal.
- `apps/web/src/features/purchase/po/components/form/po-form-payload.ts` — mapper form-string → canonical request DTO + shared parse; extraction sempit untuk menjaga editor ≤400.
- `apps/web/src/test/purchase/po/components/po-status-radio.test.tsx` — role/keyboard/label/status/page-reset/mobile contract.
- `apps/web/src/test/arch/purchase-po-contract-boundary.test.ts` — zero legacy frontend import/path/files.
- `packages/shared/src/test/purchase/po-compatibility-cleanup.test.ts` — physical absence shim/Open dan canonical importability.

### Modify — Frontend Data/Contract

- `apps/web/src/features/purchase/po/po.service.ts:1-140` — hapus Open transport; pertahankan canonical parse/returns; narrow amend/cancel body inline.
- `apps/web/src/features/purchase/po/po.queries.ts:1-62` — hapus Open keys/factories/types; satu list canonical.
- `apps/web/src/features/purchase/po/use.po.ts:1-348` — hapus Open reads/types, gabungkan READ via skipToken, discriminated Draft/lifecycle table state.
- `apps/web/src/features/purchase/po/candidates/candidates.service.ts:1-84` — canonical imports, hapus `listCandidates`, scoped category map, parse response.
- `apps/web/src/features/purchase/po/candidates/candidates.queries.ts:1-37` — satu `list(category, query)` + `suppliers`.
- `apps/web/src/features/purchase/po/candidates/use.candidates.ts:1-30` — canonical types, read/action responsibility, supplier skipToken.
- `apps/web/src/features/purchase/po/candidates/components/candidates-card.tsx`, `candidates-list.tsx`, dan `rm-supplier-compare-dialog.tsx` — canonical import paths dan generic candidate factory consumer; behavior Candidates Draft tetap.

### Modify — Routes/UI

- Enam route kategori di `apps/web/src/app/(application)/purchase/{draft,po}/{fragrance,import,local}/index.tsx` — exact permission, normalized search, loader/hook factory sama.
- `apps/web/src/app/(application)/purchase/draft/index.tsx` — first-readable Draft priority, fallback `/purchase/po`.
- `apps/web/src/app/(application)/purchase/po/create.tsx` — legacy create redirect dengan priority yang sama.
- `apps/web/src/app/(application)/purchase/po/index.tsx` — lifecycle first-readable priority, fallback `/`.
- `apps/web/src/features/purchase/po/po-permissions.ts:59-80` — rename `purchaseOrderOpenRoute` menjadi lifecycle route map; helper priority tetap FRAGRANCE→IMPORT→LOCAL.
- `apps/web/src/features/purchase/po/components/draft-route.tsx:1-15` — helper normalization + exact typed route adapter tanpa strict:false/cast.
- `apps/web/src/features/purchase/po/components/index.tsx:1-290` — generic document list kedua mode, status radio lifecycle, candidates Draft saja.
- `apps/web/src/features/purchase/po/components/po-filters.tsx:1-35` dan `po-filter-dialog.tsx` — filter table state baru; tidak ada copy “Open endpoint”.
- `apps/web/src/features/purchase/po/components/po-detail.tsx:1-359` — early CANCELLED compact view dan lifecycle return route.
- `apps/web/src/features/purchase/po/components/po-edit.tsx:1-53` — lifecycle return route status scalar.
- `apps/web/src/features/purchase/po/components/form/po.form.schema.ts:1-155` — form-only string representation, tanpa local wire mirrors/output type.
- `apps/web/src/features/purchase/po/components/form/po-editor.tsx:1-388`, `po-editor-defaults.ts`, `po-line-editor.tsx`, `po-charges-editor.tsx`, `po-subform-drawer.tsx`, `use-supplier-rm-submit-guard.ts` — typed string form + explicit mapper/shared parse/error.
- `apps/web/src/features/purchase/po/components/actions/amend-dialog.tsx:18-82` dan `cancel-dialog.tsx:20-179` — form representation only; build narrow inline request dan parse shared request sebelum mutation.
- `apps/web/src/features/forecast/rm/components/index.tsx:26-218`, `columns.tsx:16-221`, `planning-columns.tsx:11-195` — hapus Open dialog state/callback/button; quantity/formula tetap.

### Delete — Frontend

- `apps/web/src/features/purchase/po/components/open-route.tsx`
- `apps/web/src/features/purchase/po/components/po-open-lines-table.tsx`
- `apps/web/src/features/purchase/po/components/po-open-lines-card.tsx`
- `apps/web/src/features/purchase/po/components/po-open-lines-eta.ts`
- `apps/web/src/features/forecast/rm/components/open-po-dialog.tsx`
- `apps/web/src/test/purchase/po/components/po-open-lines.test.tsx`
- `apps/web/src/test/purchase/po/components/po-open-lines-eta.test.ts`
- `apps/web/src/test/forecast/rm/components/open-po-dialog.test.tsx`

### Delete — Shared (Task 8 saja)

- `packages/shared/src/purchase/po/open-lines.schema.ts`
- `packages/shared/src/purchase/po/open-lines.schema.test.ts`
- `packages/shared/src/purchase/po/open-by-rm.schema.ts`
- `packages/shared/src/purchase/po/open-by-rm.schema.test.ts`
- `packages/shared/src/purchase/po/candidates.schema.ts`
- `packages/shared/src/purchase/po/suppliers.schema.ts`
- `packages/shared/src/purchase/po/candidates/bucket.schema.ts`
- `packages/shared/src/purchase/po/candidates/action.schema.ts`
- `packages/shared/src/purchase/po/candidates/fragrance.schema.ts`
- `packages/shared/src/purchase/po/candidates/general-local.schema.ts`
- `packages/shared/src/purchase/po/candidates/general-import.schema.ts`

### Tests — KEEP/EDIT/ADD

- **KEEP behavior:** fixtures; seluruh receipt tests; `po-payment-terms`, `po-actions`, `po-charges-editor`, `po-print`; tiga candidate component tests. Canonical imports/fixture types boleh diedit.
- **EDIT:** `po.service.test.ts`, `po.queries.test.ts`, `use.po.test.tsx`, `routes.test.ts`, `rbac.test.tsx`, `components/index.test.tsx`, `po-list.test.tsx`, `po-filters.test.tsx`, `po-detail.test.tsx`, `po-edit.test.tsx`, `po-editor.test.tsx`, candidate service/routes/hooks tests, Forecast `index.test.tsx`, `columns.test.tsx`, dan existing `planning-columns.test.tsx`.
- **ADD:** status-radio test, frontend architecture boundary test, shared compatibility cleanup test.
- **DELETE:** tiga Open frontend tests dan dua Open shared schema tests sebagaimana file map.

## Dependency dan Urutan Eksekusi

```text
Task 1 candidate canonical migration ─┐
Task 2 PO data layer ─────────────────┼─> Task 3 routes ─> Task 4 list/radio ─> Task 5 detail
                                     │                         │
                                     │                         ├─> Task 6 form
                                     │                         └─> Task 7 Forecast/Open file deletion
                                     └───────────────────────────────────────> Task 8 shared cleanup
Task 8 ─> Task 9 regression matrix/gates ─> Task 10 security review ─> Task 11 code reviews ─> Task 12 full verification/docs decision
```

- Task 1 dan Task 2 menyentuh file berbeda dan dapat dikerjakan paralel bila worker berbeda; commit keduanya tetap harus hijau dengan shim shared masih tersedia.
- Task 3 harus setelah Task 2 karena route memerlukan factory/hook lifecycle baru.
- Task 4 setelah Task 3 agar exact typed route search dapat diteruskan ke component tanpa `strict:false`.
- Task 5, 6, dan 7 dapat paralel setelah Task 4 bila file tests tidak bertabrakan.
- Task 8 **harus terakhir di antara code migration**: jalankan zero-import scan sebelum delete, ubah import backend/test compatibility dalam commit sama, lalu gate shared+api+web.
- Task 9–12 sequential karena merupakan regression, security, review, dan completion gates.

### Task 1: Canonical Candidate Service, Factory, dan Hooks

**REQUIRED SKILL:** `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/purchase/po/candidates/candidates.service.ts:1-84`
- Modify: `apps/web/src/features/purchase/po/candidates/candidates.queries.ts:1-37`
- Modify: `apps/web/src/features/purchase/po/candidates/use.candidates.ts:1-30`
- Modify: `apps/web/src/features/purchase/po/candidates/components/candidates-card.tsx:1-54`
- Modify: `apps/web/src/features/purchase/po/candidates/components/candidates-list.tsx:1-109`
- Modify: `apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx`
- Test: `apps/web/src/test/purchase/po/candidates/candidates.service.test.ts`
- Test: `apps/web/src/test/purchase/po/candidates/use.candidates.test.tsx`
- Test: `apps/web/src/test/purchase/po/candidates/routes.test.ts`

- [ ] **Step 1: Tulis RED service untuk membuktikan generic endpoint hilang dan scoped endpoint parse canonical**

```ts
import * as service from "@/features/purchase/po/candidates/candidates.service";

expect("listCandidates" in service).toBe(false);
await service.listCandidateByCategory("LOCAL", { month: 9, year: 2026 });
expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/general/local", {
  searchParams: { month: 9, year: 2026 },
});
```

- [ ] **Step 2: Jalankan RED focused**

Run: `bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/purchase/po/candidates/candidates.service.test.ts`

Expected: FAIL karena `listCandidateByCategory` belum ada dan `listCandidates` masih diekspor.

- [ ] **Step 3: Implementasikan service minimum dengan canonical import dan mapper category private**

```ts
import {
  QueryPurchaseRmCandidateSchema,
  RequestPurchaseRmCandidateDraftActionSchema,
  ResponsePurchaseRmCandidateBucketSchema,
  ResponsePurchaseRmSupplierCompareSchema,
  type QueryPurchaseRmCandidateDTO,
  type RequestPurchaseRmCandidateDraftActionDTO,
  type ResponsePurchaseRmCandidateBucketDTO,
  type ResponsePurchaseRmSupplierCompareDTO,
} from "@erp/shared/purchase/po/candidates/candidates.schema";

const categoryPath = (category: PurchaseOrderCategory): string =>
  category === "FRAGRANCE" ? "fragrance" : `general/${category.toLowerCase()}`;

export const listCandidateByCategory = (
  category: PurchaseOrderCategory,
  query: QueryPurchaseRmCandidateDTO,
): Promise<ResponsePurchaseRmCandidateBucketDTO[]> => {
  const parsed = QueryPurchaseRmCandidateSchema.parse(query);
  return apiFetch<ResponsePurchaseRmCandidateBucketDTO[]>(`${BASE}/${categoryPath(category)}`, {
    searchParams: parsed,
  }).then((response) => ResponsePurchaseRmCandidateBucketSchema.array().parse(response));
};
```

Hapus `listCandidates`, tiga list function duplikat, dan seluruh import shim. Pertahankan `listCandidateSuppliers` serta `addCandidateToDraft`; raw `rmSlug` tetap encoded dan mutation body diparse `RequestPurchaseRmCandidateDraftActionSchema`.

- [ ] **Step 4: Tulis RED query factory/hook category tunggal dan supplier skipToken**

```ts
expect(candidatesKeys.list("IMPORT", query)).toEqual([
  "purchase-po-candidates", "list", "IMPORT", query,
]);
expect(candidatesQueries.list("LOCAL", query).queryKey).toEqual([
  "purchase-po-candidates", "list", "LOCAL", query,
]);
expect("fragrance" in candidatesQueries).toBe(false);
expect("generalLocal" in candidatesQueries).toBe(false);
expect("generalImport" in candidatesQueries).toBe(false);
```

Render supplier hook dalam `QueryClientProvider` dengan client `{ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }`; assert `rmSlug: null` tidak memanggil service bahkan setelah `refetch()`.

- [ ] **Step 5: Jalankan RED query/hook**

Run: `bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/purchase/po/candidates/use.candidates.test.tsx apps/web/src/test/purchase/po/candidates/routes.test.ts`

Expected: FAIL pada factory `list` yang belum ada dan consumer masih memilih tiga nama factory.

- [ ] **Step 6: Implementasikan factory/list hook dan migrasikan candidate components**

```ts
export const candidatesKeys = {
  all: ["purchase-po-candidates"] as const,
  list: (category: PurchaseOrderCategory, query: QueryPurchaseRmCandidateDTO) =>
    [...candidatesKeys.all, "list", category, query] as const,
  suppliers: (category: PurchaseOrderCategory, rmSlug: string) =>
    [...candidatesKeys.all, "suppliers", category, rmSlug] as const,
};

export const candidatesQueries = {
  list: (category: PurchaseOrderCategory, query: QueryPurchaseRmCandidateDTO) =>
    queryOptions({
      queryKey: candidatesKeys.list(category, query),
      queryFn: () => candidatesService.listCandidateByCategory(category, query),
    }),
  suppliers: (category: PurchaseOrderCategory, rmSlug: string) =>
    queryOptions({
      queryKey: candidatesKeys.suppliers(category, rmSlug),
      queryFn: () => candidatesService.listCandidateSuppliers(category, rmSlug),
    }),
};
```

`PurchaseOrderCandidatesCard` memakai `useQuery(candidatesQueries.list(category, period ?? {}))`. `RmCandidateRow` cukup `ResponsePurchaseRmCandidateBucketDTO`; jangan intersection shim lama.

- [ ] **Step 7: Jalankan GREEN candidate suite dan typecheck**

Run: `bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/purchase/po/candidates`

Expected: seluruh candidate tests PASS; tidak ada request generic `/purchase/po/candidates`.

Run: `bun run --cwd apps/web typecheck`

Expected: exit 0, tanpa unresolved compatibility import baru.

- [ ] **Step 8: Commit atomik Task 1**

```bash
git add apps/web/src/features/purchase/po/candidates apps/web/src/test/purchase/po/candidates
git commit -m "refactor(purchase): canonicalize PO candidate frontend"
```

### Task 2: Canonical PO Service, Query Factory, dan Five-Way Hooks

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/purchase/po/po.service.ts:1-140`
- Modify: `apps/web/src/features/purchase/po/po.queries.ts:1-62`
- Modify: `apps/web/src/features/purchase/po/use.po.ts:1-348`
- Test: `apps/web/src/test/purchase/po/po.service.test.ts`
- Test: `apps/web/src/test/purchase/po/po.queries.test.ts`
- Test: `apps/web/src/test/purchase/po/use.po.test.tsx`

- [ ] **Step 1: Tulis RED service untuk zero Open exports dan canonical list mapping**

```ts
expect("openByRm" in poService).toBe(false);
expect("listOpenLines" in poService).toBe(false);

await poService.list({
  category: "FRAGRANCE",
  status: "ORDERED",
  page: 1,
  take: 25,
  sort_by: "po_date",
  sort_order: "desc",
});
expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po", {
  searchParams: expect.objectContaining({
    category: "FRAGRANCE", status: "ORDERED", sort_by: "po_date", sort_order: "desc",
  }),
});
```

Tambahkan invalid response test agar `ResponsePurchaseOrderSchema.array().parse(response.items)` melempar, raw slug `%2F` encoded, dan `ApiClientError` identity bubble tanpa wrapping.

- [ ] **Step 2: Jalankan RED service**

Run: `bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/purchase/po/po.service.test.ts`

Expected: FAIL karena dua Open export masih ada.

- [ ] **Step 3: Hapus Open service dan sempitkan lifecycle signature inline**

```ts
export const amendPurchaseOrder = (
  slug: string,
  body: Required<Pick<RequestPurchaseOrderDTO, "expected_version" | "reason">> &
    Pick<RequestPurchaseOrderDTO, "expected_delivery_date" | "payment_terms">,
): Promise<ResponsePurchaseOrderDTO> =>
  apiFetch<ResponsePurchaseOrderDTO>(`${BASE}/${encodeURIComponent(slug)}/amend`, {
    method: "PATCH", json: body,
  }).then((response) => ResponsePurchaseOrderSchema.parse(response));

export const cancelPurchaseOrder = (
  slug: string,
  body: Required<Pick<RequestPurchaseOrderDTO, "expected_version" | "reason" | "cancellations">>,
): Promise<ResponsePurchaseOrderDTO> =>
  apiFetch<ResponsePurchaseOrderDTO>(`${BASE}/${encodeURIComponent(slug)}/cancel`, {
    method: "PATCH", json: body,
  }).then((response) => ResponsePurchaseOrderSchema.parse(response));
```

Hapus import Open dan `toOpenLineParams`; jangan ubah `toParams`, parse list/detail/supplier option, atau auth client.

- [ ] **Step 4: Tulis RED canonical keys/factory dan inactive detail skipToken**

```ts
expect(purchasePoKeys.list(query)).toEqual(["purchase-po", "list", query]);
expect(purchasePoKeys.detail("po-a")).toEqual(["purchase-po", "detail", "po-a"]);
expect("openLines" in purchasePoKeys).toBe(false);
expect("openByRm" in poQueries).toBe(false);
```

Hook test harus membuktikan list dan detail memakai `poQueries` factory, list/detail inactive tidak fetch, dan exposed refetch tidak memanggil inactive branch.

- [ ] **Step 5: Jalankan RED query/hooks**

Run: `bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/purchase/po/po.queries.test.ts apps/web/src/test/purchase/po/use.po.test.tsx`

Expected: FAIL pada Open keys yang masih ada dan table mode belum lifecycle.

- [ ] **Step 6: Implementasikan satu canonical read factory dan hook READ**

```ts
export const poQueries = {
  list: (query: QueryPurchaseOrderDTO) => queryOptions({
    queryKey: purchasePoKeys.list(query),
    queryFn: () => poService.list(query),
    placeholderData: keepPreviousData,
  }),
  detail: (slug: string) => queryOptions({
    queryKey: purchasePoKeys.detail(slug),
    queryFn: () => poService.detail(slug),
  }),
  supplierOptions: (query: QueryPurchaseOrderSupplierOptionDTO) => queryOptions({
    queryKey: purchasePoKeys.supplierOptions(query),
    queryFn: () => poService.listSupplierOptions(query),
  }),
};
```

`usePurchaseOrder(query?, slug?)` membuat list/detail options lalu memasang `skipToken` pada branch inactive. `usePurchaseOrderQuery(query)` flatten list dari hook READ; `usePurchaseOrderDetail(slug)` boleh tetap wrapper typed yang memakai detail factory + skipToken.

- [ ] **Step 7: Ubah table state menjadi discriminated Draft/lifecycle tanpa intersection Open**

```ts
type LifecycleStatus = Extract<
  QueryPurchaseOrderDTO["status"],
  "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED"
>;

export type PurchaseOrderTableState = PurchaseOrderTableStateBase & (
  | { mode: "draft"; queryParams: QueryPurchaseOrderDTO & { status: "DRAFT" } }
  | { mode: "lifecycle"; status: LifecycleStatus; setStatus: (status: LifecycleStatus) => void;
      queryParams: QueryPurchaseOrderDTO & { status: LifecycleStatus } }
);
```

Patch selalu reset `page: 1`, kecuali `setPage`. Draft query selalu status `DRAFT`; lifecycle query selalu scalar allowlisted. Jangan `Number()` ulang nilai query yang sudah diparse route; gunakan `searchValues.page ?? 1`.

- [ ] **Step 8: Pertahankan mutation invalidation/409 dengan generic eksplisit**

Pastikan `replace`, financial, order, amend, cancel, dan pay term menggunakan `ApiClientError`; 409 memanggil `invalidateQueries(detail)` lalu `fetchQuery(poQueries.detail(slug))`; tidak ada mutation retry atau resubmit.

- [ ] **Step 9: Jalankan GREEN data-layer suite**

Run: `bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/purchase/po/po.service.test.ts apps/web/src/test/purchase/po/po.queries.test.ts apps/web/src/test/purchase/po/use.po.test.tsx`

Expected: PASS; query keys hanya list/detail/supplier-options; hook table state hanya draft/lifecycle.

Run: `bun run --cwd apps/web typecheck`

Expected: exit 0.

- [ ] **Step 10: Commit atomik Task 2**

```bash
git add apps/web/src/features/purchase/po/po.service.ts apps/web/src/features/purchase/po/po.queries.ts apps/web/src/features/purchase/po/use.po.ts apps/web/src/test/purchase/po/po.service.test.ts apps/web/src/test/purchase/po/po.queries.test.ts apps/web/src/test/purchase/po/use.po.test.tsx
git commit -m "refactor(purchase): unify PO frontend data layer"
```

### Task 3: Enam Thin Routes, Search Normalization, dan Redirect Priority

**REQUIRED SKILL:** `frontend-query-hooks`, `frontend-type-safety`, `rbac-permissions`, `frontend-testing`

**Files:**
- Create: `apps/web/src/features/purchase/po/components/lifecycle-route.tsx`
- Modify: `apps/web/src/features/purchase/po/components/draft-route.tsx:1-15`
- Modify: six category route files listed in File Map
- Modify: `apps/web/src/app/(application)/purchase/draft/index.tsx:1-7`
- Modify: `apps/web/src/app/(application)/purchase/po/create.tsx:1-7`
- Modify: `apps/web/src/app/(application)/purchase/po/index.tsx:1-9`
- Modify: `apps/web/src/features/purchase/po/po-permissions.ts:59-80`
- Test: `apps/web/src/test/purchase/po/routes.test.ts`
- Test: `apps/web/src/test/purchase/po/rbac.test.tsx`

- [ ] **Step 1: Tulis RED normalization malicious search untuk enam routes**

```ts
expect(draftValidate({ category: ["FRAGRANCE"], status: { bad: true } })).toMatchObject({
  category: "LOCAL", status: "DRAFT", page: 1, take: 25,
  sort_by: "po_date", sort_order: "desc",
});

for (const invalidStatus of ["DRAFT", "UNKNOWN", ["RECEIVED"], { status: "RECEIVED" }]) {
  expect(lifecycleValidate({ category: "IMPORT", status: invalidStatus })).toMatchObject({
    category: "FRAGRANCE", status: "ORDERED",
  });
}
expect(lifecycleValidate({ status: "CANCELLED" })).toMatchObject({ status: "CANCELLED" });
expect(() => lifecycleValidate({ page: "0" })).toThrow();
```

- [ ] **Step 2: Tulis RED loader/factory equality dan redirect matrix**

Assert setiap loader memanggil `poQueries.list(deps.search)` dengan object hasil `validateSearch`, bukan Open factory. Assert `/purchase/draft` dan `/purchase/po/create`: FRAGRANCE→IMPORT→LOCAL berdasarkan **read** permission, fallback `/purchase/po`; `/purchase/po` fallback `/`.

- [ ] **Step 3: Jalankan RED route tests**

Run: `bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/purchase/po/routes.test.ts apps/web/src/test/purchase/po/rbac.test.tsx`

Expected: FAIL karena lifecycle routes masih Open dan legacy redirect belum permission-aware.

- [ ] **Step 4: Implementasikan normalization helpers tanpa cast**

```ts
const DEFAULT_QUERY = { page: 1, take: 25, sort_by: "po_date", sort_order: "desc" } as const;
const LIFECYCLE_STATUSES = ["ORDERED", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"] as const;
type LifecycleStatus = (typeof LIFECYCLE_STATUSES)[number];

const lifecycleStatus = (value: unknown): LifecycleStatus => {
  if (value === "ORDERED" || value === "PARTIALLY_RECEIVED" ||
      value === "RECEIVED" || value === "CANCELLED") return value;
  return "ORDERED";
};

export const normalizePurchaseOrderLifecycleSearch = (
  category: PurchaseOrderCategory,
  search: Record<string, unknown>,
): QueryPurchaseOrderDTO => QueryPurchaseOrderSchema.parse({
  ...DEFAULT_QUERY,
  ...search,
  category,
  status: lifecycleStatus(search.status),
});
```

Untuk Draft, spread raw search sebelum `{ category, status: "DRAFT" }`, sehingga malicious route-owned values selalu ditimpa. Helper exported return harus `QueryPurchaseOrderDTO`.

- [ ] **Step 5: Buat route adapters menerima typed search dari exact route**

```tsx
function FragranceLifecyclePage() {
  const search = Route.useSearch();
  return <PurchaseOrderLifecyclePage category="FRAGRANCE" search={search} />;
}
```

Adapter component menerima `search: QueryPurchaseOrderDTO`; navigation patch memanggil normalization helper. Jangan gunakan `useSearch({ strict:false })` di generic component dan jangan cast.

- [ ] **Step 6: Migrasikan tiga lifecycle loaders dan exact RBAC**

```tsx
export const Route = createFileRoute("/(application)/purchase/po/fragrance/")({
  validateSearch: (search) => normalizePurchaseOrderLifecycleSearch("FRAGRANCE", search),
  loaderDeps: ({ search }) => ({ search }),
  beforeLoad: ({ context }) => requirePermission(context.store, poPermission("FRAGRANCE", "read")),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(poQueries.list(deps.search)),
  component: FragranceLifecyclePage,
});
```

Ulangi eksplisit untuk IMPORT dan LOCAL dengan route ID/category/permission masing-masing. Draft routes mengikuti bentuk sama dengan helper Draft.

- [ ] **Step 7: Rename route map Open menjadi lifecycle dan perbaiki detail/edit consumer**

```ts
export const purchaseOrderLifecycleRoute: Record<PurchaseOrderCategory, string> = {
  FRAGRANCE: "/purchase/po/fragrance",
  IMPORT: "/purchase/po/import",
  LOCAL: "/purchase/po/local",
};
```

Jangan mempertahankan alias `purchaseOrderOpenRoute`.

- [ ] **Step 8: Implementasikan literal internal redirects**

Gunakan `firstReadablePurchaseOrderCategory(context.store)` dan map Draft/lifecycle. Tidak menerima destination query. Draft/create fallback `/purchase/po`; lifecycle index fallback `/`.

- [ ] **Step 9: Jalankan GREEN routes/RBAC dan generator check**

Run: `bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/purchase/po/routes.test.ts apps/web/src/test/purchase/po/rbac.test.tsx`

Expected: PASS untuk enam route, malicious normalization, loader equality, priority/fallback.

Run: `bun run --cwd apps/web build && git diff -- apps/web/src/routeTree.gen.ts`

Expected: build exit 0 dan route tree diff kosong karena route paths tidak berubah. Jika ada diff, audit sebagai generator output; jangan edit manual.

- [ ] **Step 10: Commit atomik Task 3**

```bash
git add apps/web/src/app/'(application)'/purchase apps/web/src/features/purchase/po/components/draft-route.tsx apps/web/src/features/purchase/po/components/lifecycle-route.tsx apps/web/src/features/purchase/po/po-permissions.ts apps/web/src/features/purchase/po/components/po-edit.tsx apps/web/src/test/purchase/po/routes.test.ts apps/web/src/test/purchase/po/rbac.test.tsx
git commit -m "refactor(purchase): normalize PO category routes"
```

### Task 4: Generic Document List dan Accessible Native Lifecycle Radios

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`

**Files:**
- Create: `apps/web/src/features/purchase/po/components/po-status-radio.tsx`
- Modify: `apps/web/src/features/purchase/po/components/index.tsx:1-290`
- Modify: `apps/web/src/features/purchase/po/components/po-filters.tsx:1-35`
- Modify: `apps/web/src/features/purchase/po/components/po-filter-dialog.tsx`
- Delete: `apps/web/src/features/purchase/po/components/po-open-lines-{table,card}.tsx`
- Delete: `apps/web/src/features/purchase/po/components/po-open-lines-eta.ts`
- Delete: `apps/web/src/features/purchase/po/components/open-route.tsx`
- Test: `apps/web/src/test/purchase/po/components/index.test.tsx`
- Test: `apps/web/src/test/purchase/po/components/po-list.test.tsx`
- Test: `apps/web/src/test/purchase/po/components/po-filters.test.tsx`
- Create test: `apps/web/src/test/purchase/po/components/po-status-radio.test.tsx`
- Delete tests: `po-open-lines.test.tsx`, `po-open-lines-eta.test.ts`

- [ ] **Step 1: Tulis RED status radio semantic/grouping/keyboard/page reset**

```tsx
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";

function StatusHarness() {
  const [status, setStatus] = useState<"ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED">("ORDERED");
  return <PurchaseOrderStatusRadio status={status} onStatusChange={setStatus} />;
}

render(<StatusHarness />);
expect(screen.getByText("Status Purchase Order")).toHaveClass("sr-only");
const ordered = screen.getByRole("radio", { name: "Ordered" });
const partial = screen.getByRole("radio", { name: "Sebagian Diterima" });
expect(ordered).toBeChecked();
expect(ordered).toHaveAttribute("name", "purchase-order-status");
expect(partial).toHaveAttribute("name", "purchase-order-status");
fireEvent.click(partial);
expect(partial).toBeChecked();
expect(ordered).not.toBeChecked();
```

Assert legend + empat radio bernama tanpa memaksakan `role="radiogroup"` buatan; native `fieldset`/`legend` sudah memberi pengelompokan semantik. Assert semua radio memakai `type="radio"` dan `name="purchase-order-status"`, tepat satu checked, setiap label `min-h-11` (44px), wrapper mobile `overflow-x-auto`, dan callback table-state menghasilkan patch `{ status, page: 1 }` melalui behavior navigation. Gunakan `fireEvent` yang sudah tersedia: jsdom tidak menjalankan seluruh default browser action Arrow-key secara andal; shared native `name` dan ketiadaan custom `onKeyDown` menjaga keyboard behavior milik browser.

- [ ] **Step 2: Jalankan RED radio/list**

Run: `bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/purchase/po/components/po-status-radio.test.tsx apps/web/src/test/purchase/po/components/index.test.tsx apps/web/src/test/purchase/po/components/po-list.test.tsx`

Expected: FAIL karena component radio belum ada dan lifecycle masih Open-line list.

- [ ] **Step 3: Implementasikan empat native radio dalam fieldset**

```tsx
import { cn } from "@/lib/utils";
import type { PurchaseOrderTableState } from "../use.po";

type LifecycleStatus = Extract<PurchaseOrderTableState, { mode: "lifecycle" }>["status"];
type Props = { status: LifecycleStatus; onStatusChange: (status: LifecycleStatus) => void };

const OPTIONS = [
  { value: "ORDERED", label: "Ordered", tone: "border-primary text-primary" },
  { value: "PARTIALLY_RECEIVED", label: "Sebagian Diterima", tone: "border-warning text-warning" },
  { value: "RECEIVED", label: "Diterima", tone: "border-success text-success" },
  { value: "CANCELLED", label: "Dibatalkan", tone: "border-destructive text-destructive" },
] as const;

export function PurchaseOrderStatusRadio({ status, onStatusChange }: Props) {
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">Status Purchase Order</legend>
      <div className="flex overflow-x-auto pb-1">
        <div className="flex min-w-max gap-2">
          {OPTIONS.map((option) => (
            <label key={option.value} className={cn(
              "flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border bg-card px-3 text-xs font-bold focus-within:ring-2 focus-within:ring-ring",
              status === option.value && option.tone,
            )}>
              <input
                type="radio"
                name="purchase-order-status"
                value={option.value}
                checked={status === option.value}
                onChange={() => onStatusChange(option.value)}
                className="size-4 accent-primary"
              />
              {option.label}
            </label>
          ))}
        </div>
      </div>
    </fieldset>
  );
}
```

`Props.status` dan `Props.onStatusChange` memakai lifecycle status union yang sama dengan table state. Radio berada horizontal di atas filter; wrapper `overflow-x-auto`, inner `min-w-max`, dan label `min-h-11` menjaga mobile touch target. Native input dengan `name` sama menyediakan ArrowLeft/ArrowRight, checked state, dan focus semantics; jangan menambah `onKeyDown`.

- [ ] **Step 4: Satukan Draft/lifecycle ke satu generic document composition**

```tsx
function PurchaseOrderDocumentList({ query, table }: {
  query: QueryPurchaseOrderDTO;
  table: PurchaseOrderTableState;
}) {
  const { data, meta, isLoading, isError, refetch } = usePurchaseOrderQuery(query);
  if (isLoading && data.length === 0) return <PurchaseOrderListSkeleton />;
  if (isError) return <PurchaseOrderListError onRetry={() => void refetch()} />;
  if (data.length === 0) return <PurchaseOrderEmptyState
    title={table.mode === "draft" ? "Belum ada draft" : `Belum ada Purchase Order berstatus ${statusLabel(table.status)}`}
  />;
  return (
    <>
      <div className="hidden lg:block">
        <PurchaseOrderListTable
          rows={data}
          total={meta?.total ?? 0}
          page={table.page}
          pageSize={table.take}
          onPageChange={table.setPage}
          onPageSizeChange={table.setTake}
        />
      </div>
      <div className="grid gap-3 lg:hidden">
        {data.map((po) => <PurchaseOrderListCard key={po.slug} po={po} />)}
      </div>
    </>
  );
}
```

Gunakan renderer ini untuk kedua mode; jangan menulis cabang renderer kedua.

Satu row/card = satu `ResponsePurchaseOrderDTO`. Draft tetap Candidates + Buat Draft; lifecycle tidak merender keduanya. Heading/subheading/filter tidak menyebut endpoint Open atau satu baris `(RM, PO)`.

- [ ] **Step 5: Hapus Open UI files/tests setelah imports nol**

Delete empat feature files dan dua Open UI tests yang tercantum. Jangan menghapus `open_po_quantity` Forecast pada task ini.

- [ ] **Step 6: Jalankan GREEN component suite, palette, typecheck**

Run: `bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/purchase/po/components/index.test.tsx apps/web/src/test/purchase/po/components/po-list.test.tsx apps/web/src/test/purchase/po/components/po-filters.test.tsx apps/web/src/test/purchase/po/components/po-status-radio.test.tsx`

Expected: PASS untuk Draft/lifecycle reuse, radio, mobile, loading/error/empty, pagination.

Run: `bun run --cwd apps/web check:arch && bun run --cwd apps/web typecheck`

Expected: exit 0; palette/accessibility architecture tests hijau.

- [ ] **Step 7: Commit atomik Task 4**

```bash
git add apps/web/src/features/purchase/po/components apps/web/src/test/purchase/po/components
git commit -m "refactor(purchase): reuse canonical PO document list"
```

### Task 5: Compact CANCELLED Detail dan Existing Lifecycle Preservation

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `rbac-permissions`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/po-detail.tsx:1-359`
- Modify: `apps/web/src/features/purchase/po/components/po-detail-page.tsx:1-30`
- Modify: `apps/web/src/features/purchase/po/components/po-edit.tsx:1-53`
- Test: `apps/web/src/test/purchase/po/components/po-detail.test.tsx`
- Test: `apps/web/src/test/purchase/po/components/po-actions.test.tsx`
- Test: `apps/web/src/test/purchase/po/components/po-edit.test.tsx`
- Test: `apps/web/src/test/purchase/po/rbac.test.tsx`

- [ ] **Step 1: Tulis RED CANCELLED tepat enam fields dan negative assertions**

```tsx
renderDetail({ ...poFixture, status: "CANCELLED", cancelled_at: null });
expect(screen.getByText("Nomor PO")).toBeVisible();
expect(screen.getByText("Supplier")).toBeVisible();
expect(screen.getByText("Kategori")).toBeVisible();
expect(screen.getByText("Tanggal PO")).toBeVisible();
expect(screen.getByText("Status")).toBeVisible();
expect(screen.getByText("Tanggal Dibatalkan")).toBeVisible();
expect(screen.queryByText("Baris PO")).toBeNull();
expect(screen.queryByText("Termin Pembayaran")).toBeNull();
expect(screen.queryByText("Receipt History")).toBeNull();
expect(screen.queryByText("Riwayat")).toBeNull();
expect(screen.queryByRole("button", { name: /Cetak PDF/i })).toBeNull();
```

Hitung field dengan container `aria-label="Ringkasan PO dibatalkan"` dan enam child term/value, bukan menghitung link kembali.

- [ ] **Step 2: Jalankan RED detail**

Run: `bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/purchase/po/components/po-detail.test.tsx apps/web/src/test/purchase/po/components/po-actions.test.tsx`

Expected: FAIL karena CANCELLED masih merender full detail/print/dialogs.

- [ ] **Step 3: Implementasikan early compact return**

```tsx
if (po.status === "CANCELLED") {
  return (
    <div className="flex flex-col gap-5">
      <BackToPurchaseOrderList po={po} />
      <Card className="rounded-md border-border shadow-none">
        <CardHeader><CardTitle>Purchase Order Dibatalkan</CardTitle></CardHeader>
        <CardContent>
          <dl aria-label="Ringkasan PO dibatalkan" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div><dt>Nomor PO</dt><dd>{po.po_number ?? "-"}</dd></div>
            <div><dt>Supplier</dt><dd>{po.supplier.name}</dd></div>
            <div><dt>Kategori</dt><dd>{po.category}</dd></div>
            <div><dt>Tanggal PO</dt><dd>{po.po_date.toLocaleDateString("id-ID")}</dd></div>
            <div><dt>Status</dt><dd><PurchaseOrderStatusBadge status={po.status} /></dd></div>
            <div><dt>Tanggal Dibatalkan</dt><dd>{po.cancelled_at?.toLocaleDateString("id-ID") ?? "-"}</dd></div>
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}
```

Enam value: `po.po_number ?? -`, `po.supplier.name`, label category, formatted `po.po_date`, badge `CANCELLED`, formatted `po.cancelled_at ?? -`. Semua hooks boleh tetap dipanggil sebelum branch untuk Rules of Hooks, tetapi semua action/dialog JSX berada setelah early return sehingga tidak mounted.

- [ ] **Step 4: Pertahankan status lain dan lifecycle back route**

Back route non-Draft memakai `purchaseOrderLifecycleRoute[category]` dengan `search={{ status: allowedStatusOrOrdered }}`. DRAFT memakai Draft route. RECEIVED/CANCELLED valid; status defensif selain allowlist default ORDERED. Existing normal detail sections/actions/print tetap.

- [ ] **Step 5: Jalankan GREEN detail/edit/RBAC**

Run: `bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/purchase/po/components/po-detail.test.tsx apps/web/src/test/purchase/po/components/po-actions.test.tsx apps/web/src/test/purchase/po/components/po-edit.test.tsx apps/web/src/test/purchase/po/rbac.test.tsx`

Expected: PASS; CANCELLED tepat enam fields/no operations; non-CANCELLED regression tetap hijau.

- [ ] **Step 6: Commit atomik Task 5**

```bash
git add apps/web/src/features/purchase/po/components/po-detail.tsx apps/web/src/features/purchase/po/components/po-detail-page.tsx apps/web/src/features/purchase/po/components/po-edit.tsx apps/web/src/test/purchase/po/components/po-detail.test.tsx apps/web/src/test/purchase/po/components/po-actions.test.tsx apps/web/src/test/purchase/po/components/po-edit.test.tsx apps/web/src/test/purchase/po/rbac.test.tsx
git commit -m "feat(purchase): compact cancelled PO detail"
```

### Task 6: Form-Only String Representation dan Canonical Payload Parse

**REQUIRED SKILL:** `frontend-schema-dto`, `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`, `component-refactoring`

**Files:**
- Create: `apps/web/src/features/purchase/po/components/form/po-form-payload.ts`
- Modify: `apps/web/src/features/purchase/po/components/form/po.form.schema.ts:1-155`
- Modify: `apps/web/src/features/purchase/po/components/form/po-editor.tsx:1-388`
- Modify: `apps/web/src/features/purchase/po/components/form/po-editor-defaults.ts`
- Modify: `apps/web/src/features/purchase/po/components/form/po-line-editor.tsx`
- Modify: `apps/web/src/features/purchase/po/components/form/po-charges-editor.tsx`
- Modify: `apps/web/src/features/purchase/po/components/form/po-subform-drawer.tsx`
- Modify: `apps/web/src/features/purchase/po/components/form/use-supplier-rm-submit-guard.ts`
- Modify: `apps/web/src/features/purchase/po/components/actions/amend-dialog.tsx:18-82`
- Modify: `apps/web/src/features/purchase/po/components/actions/cancel-dialog.tsx:20-179`
- Test: `apps/web/src/test/purchase/po/components/po-editor.test.tsx`
- Test: `apps/web/src/test/purchase/po/components/po-charges-editor.test.tsx`
- Test: `apps/web/src/test/purchase/po/components/po-payment-terms.test.tsx`

- [ ] **Step 1: Tulis RED form schema mempertahankan intermediate numeric strings**

```ts
expect(PurchaseOrderFormSchema.parse(formValues({
  items: [{ ...line, ordered_qty: "", unit_price: "12." }],
})).items[0]).toMatchObject({ ordered_qty: "", unit_price: "12." });
```

Test charge `percent_value: "10."`, fixed `""`, exchange rate string, allocation qty string, dan payment term percent string tetap string sebelum submit; tidak ada `PurchaseOrderFormOutput`, `PurchaseOrderChargesFormOutput`, atau `PurchaseOrderPaymentTermsFormOutput` export.

- [ ] **Step 2: Jalankan RED form**

Run: `bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/purchase/po/components/po-editor.test.tsx apps/web/src/test/purchase/po/components/po-charges-editor.test.tsx`

Expected: FAIL karena preprocess saat ini mengubah string ke number selama resolver.

- [ ] **Step 3: Ganti numeric preprocess dengan form-only string schema**

```ts
const numericText = z.string().trim();

export const PurchaseOrderFormSchema = z.object({
  supplier_slug: z.string().trim().min(1, "Supplier wajib dipilih"),
  po_date: z.string().min(1, "Tanggal PO wajib diisi"),
  expected_delivery_date: z.string().nullable().optional(),
  currency: z.enum(SupplierCurrency),
  exchange_rate: numericText.optional(),
  exchange_rate_date: z.string().nullable().optional(),
  notes: z.string().max(2_000).nullable().optional(),
  items: z.array(PurchaseOrderFormItemSchema).min(1).max(100),
  charges: z.array(PurchaseOrderFormChargeSchema).max(20).optional(),
  payment_terms: z.array(PurchaseOrderFormPaymentTermSchema).max(20).optional(),
});
export type PurchaseOrderFormValues = z.input<typeof PurchaseOrderFormSchema>;
```

Ini local form representation, bukan wire mirror: jangan mengekspor nama `Request/Response/Query/Param`; canonical enum diimpor dari `@erp/shared`. UX refinement boleh memastikan required string tidak kosong, tetapi tidak mengubah type.

- [ ] **Step 4: Tulis RED mapper explicit conversion/shared parse**

```ts
const payload = toPurchaseOrderRequest(validStringForm);
expect(payload.items?.[0]).toMatchObject({ ordered_qty: 12.5, unit_price: 1000 });
expect(() => toPurchaseOrderRequest(formValues({ items: [{ ...line, ordered_qty: "12." }] }))).toThrow();
expect(RequestPurchaseOrderSchema.parse(payload)).toEqual(payload);
```

- [ ] **Step 5: Implementasikan extracted mapper minimum**

```ts
import { z } from "zod";
import {
  RequestPurchaseOrderSchema,
  type RequestPurchaseOrderDTO,
} from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderFormValues } from "./po.form.schema";

const NumericSubmitTextSchema = z.string().trim().regex(
  /^(?:\d+(?:\.\d+)?|\.\d+)$/,
  "Masukkan angka valid",
);
const numeric = (value: string): number => Number(NumericSubmitTextSchema.parse(value));

export function toPurchaseOrderRequest(
  values: PurchaseOrderFormValues,
  expectedVersion?: number,
): RequestPurchaseOrderDTO {
  const body = {
    supplier_slug: values.supplier_slug,
    po_date: new Date(values.po_date),
    expected_delivery_date: values.expected_delivery_date ? new Date(values.expected_delivery_date) : null,
    currency: values.currency,
    exchange_rate: values.exchange_rate === undefined || values.exchange_rate === ""
      ? undefined : numeric(values.exchange_rate),
    exchange_rate_date: values.exchange_rate_date ? new Date(values.exchange_rate_date) : null,
    notes: values.notes ?? null,
    expected_version: expectedVersion,
    items: values.items.map((item) => {
      const allocations = item.allocations.map((allocation) => ({
        work_order_id: allocation.work_order_id,
        allocated_qty: numeric(allocation.allocated_qty),
      }));
      const allocatedQty = allocations.reduce((sum, allocation) => sum + allocation.allocated_qty, 0);
      const orderedQty = numeric(item.ordered_qty);
      return {
        item_slug: item.item_slug,
        rm_slug: item.rm_slug,
        ordered_qty: orderedQty,
        manual_qty: orderedQty - allocatedQty,
        unit_price: numeric(item.unit_price),
        expected_delivery_date: item.expected_delivery_date ? new Date(item.expected_delivery_date) : null,
        notes: item.notes ?? null,
        override_reason: item.override_reason?.trim() || null,
        sync_master_price: item.sync_master_price,
        allocations,
      };
    }),
    charges: values.charges?.map((charge) => charge.charge_type === "PERCENT"
      ? { label: charge.label, charge_type: "PERCENT" as const, percent_value: numeric(charge.percent_value ?? "") }
      : { label: charge.label, charge_type: "FIXED" as const, fixed_amount: numeric(charge.fixed_amount ?? "") }),
    payment_terms: values.payment_terms?.map(({ slug: _slug, ...term }) => ({
      percent_of_total: numeric(term.percent_of_total), due_date: new Date(term.due_date),
    })),
  };
  return RequestPurchaseOrderSchema.parse(body);
}
```

Form representation tetap menerima empty/intermediate decimal selama pengguna mengetik. Saat submit, `numeric` menerima decimal lengkap termasuk `.5`, tetapi menolak `""`, `"12."`, exponent, dan karakter nonangka sebelum konversi; canonical quantity/percent schemas kemudian memvalidasi range/precision. Helper yang sama wajib dipakai untuk exchange rate, item/allocation quantity, unit price, charge, dan payment-term percent. Shared parse tetap menjadi boundary final dan issue dipetakan ke form fields.

- [ ] **Step 6: Migrasikan editor/defaults/line/subforms ke string values**

Default response number menjadi `String(number)`; input `onChange` menyimpan `event.target.value`, bukan `Number(...) || 0`. Calculation display boleh memakai helper lokal `numeric` yang tidak menjadi wire payload. `po-editor.tsx` memanggil mapper; `useForm` hanya dua generic yang sama jika resolver tidak mentransform.

- [ ] **Step 7: Hapus local output derivative dan mirror charge/term**

Hapus `PurchaseOrderFormOutput`, `PurchaseOrderChargesFormOutput`, `PurchaseOrderPaymentTermsFormOutput`. Subform functions menerima `PurchaseOrderFormValues`, `PurchaseOrderChargesFormValues`, atau `PurchaseOrderPaymentTermsFormValues`, membangun object sempit, lalu parse dengan canonical shared schema/request sebelum `updateFinancials`.

- [ ] **Step 8: Narrow amend/cancel consumer body dan canonical parse**

Amend form hanya `reason`, date string, dan local editable terms; submit membentuk body yang memenuhi inline `Required<Pick<RequestPurchaseOrderDTO, "expected_version" | "reason">> & Pick<RequestPurchaseOrderDTO, "expected_delivery_date" | "payment_terms">`. Jangan mengekspor schema derivative—gunakan `RequestPurchaseOrderSchema.parse(body)` dan ambil fields yang dikirim. Cancel UI local schema boleh merepresentasikan unchecked zero rows, tetapi filtered positive payload harus masuk `RequestPurchaseOrderSchema.parse({ expected_version, reason, cancellations })` sebelum mutation. Tidak ada `RequestCancelDTO`/`RequestAmendDTO`.

- [ ] **Step 9: Verifikasi 400/422 dan 409 behavior**

Test `ApiClientError(400/422)` memanggil `handleApiFormError` dan field error terlihat dengan semantic query. Test 409 menampilkan `PoConflictNotice`, fetch latest detail, memperbarui version, dan tidak memanggil mutation kedua otomatis.

- [ ] **Step 10: Jalankan GREEN form suite dan line-count gate**

Run: `bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/purchase/po/components/po-editor.test.tsx apps/web/src/test/purchase/po/components/po-charges-editor.test.tsx apps/web/src/test/purchase/po/components/po-payment-terms.test.tsx`

Expected: PASS untuk typing intermediate, conversion, canonical parse, errors/conflict.

Run: `wc -l apps/web/src/features/purchase/po/components/form/po-editor.tsx && bun run --cwd apps/web typecheck`

Expected: editor ≤400 lines; typecheck exit 0. Jika masih >400, pindahkan hanya supplier-currency hook ke `use-supplier-currency-sync.ts`; jangan broad split.

- [ ] **Step 11: Commit atomik Task 6**

```bash
git add apps/web/src/features/purchase/po/components/form apps/web/src/features/purchase/po/components/actions/amend-dialog.tsx apps/web/src/features/purchase/po/components/actions/cancel-dialog.tsx apps/web/src/test/purchase/po/components/po-editor.test.tsx apps/web/src/test/purchase/po/components/po-charges-editor.test.tsx apps/web/src/test/purchase/po/components/po-payment-terms.test.tsx
git commit -m "refactor(purchase): enforce canonical PO form boundary"
```

### Task 7: Retire Forecast Open PO Dialog tanpa Menghapus Quantity/Formula

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/forecast/rm/components/index.tsx:26-218`
- Modify: `apps/web/src/features/forecast/rm/components/columns.tsx:16-221`
- Modify: `apps/web/src/features/forecast/rm/components/planning-columns.tsx:11-195`
- Delete: `apps/web/src/features/forecast/rm/components/open-po-dialog.tsx`
- Modify test: `apps/web/src/test/forecast/rm/components/planning-columns.test.tsx:1-112`
- Modify test: `apps/web/src/test/forecast/rm/components/columns.test.tsx`
- Modify test: `apps/web/src/test/forecast/rm/components/index.test.tsx`
- Delete test: `apps/web/src/test/forecast/rm/components/open-po-dialog.test.tsx`

- [ ] **Step 1: Ubah existing planning-columns test menjadi RED non-interactive invariant**

```tsx
render(<PlanningTable openPoQuantity={15} />);
expect(screen.getByLabelText("Open PO RM Open: 15")).toBeVisible();
expect(screen.queryByRole("button", { name: /Open PO/i })).toBeNull();
expect(screen.getByText("Available Stock = Net Stock + Open PO Quantity")).toBeInTheDocument();
```

Hapus props `canReadPurchasePo/onOpenPo` dari helper test; Query provider memakai `retry:false` bila masih diperlukan oleh nested component.

- [ ] **Step 2: Jalankan RED Forecast focused**

Run: `bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/forecast/rm/components/planning-columns.test.tsx apps/web/src/test/forecast/rm/components/columns.test.tsx apps/web/src/test/forecast/rm/components/index.test.tsx`

Expected: FAIL karena quantity positif masih button dan callback masih diperlukan.

- [ ] **Step 3: Hapus dialog state/callback/permission plumbing**

Di `index.tsx` hapus import `OpenPoDialog`, `openPoRow/setOpenPoRow`, `canReadPurchasePo`, `onOpenPo`, dan mounted dialog. Jangan hapus permission lain atau WorkOrder dialog.

Di `columns.tsx` hapus `onOpenPo/canReadPurchasePo` dari params dan panggilan `getPlanningColumns`.

- [ ] **Step 4: Render `open_po_quantity` selalu sebagai text**

```tsx
<span
  className="font-mono text-[10px] normal-case tabular-nums"
  aria-label={`Open PO ${row.original.rm_name}: ${formatQty(row.original.open_po_quantity)}`}
>
  {formatQty(row.original.open_po_quantity)}
</span>
```

Pertahankan header “Stok + Open PO”, available stock, dan `FormulaHint` persis `Available Stock = Net Stock + Open PO Quantity`.

- [ ] **Step 5: Delete dialog source/test dan jalankan GREEN**

Run: `bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/forecast/rm/components/planning-columns.test.tsx apps/web/src/test/forecast/rm/components/columns.test.tsx apps/web/src/test/forecast/rm/components/index.test.tsx`

Expected: PASS; positive/zero quantity text; tidak ada dialog/callback/button.

Run: `bun run --cwd apps/web typecheck`

Expected: exit 0.

- [ ] **Step 6: Commit atomik Task 7**

```bash
git add apps/web/src/features/forecast/rm/components apps/web/src/test/forecast/rm/components
git commit -m "refactor(forecast): retire PO detail dialog"
```

### Task 8: Atomic Shared Compatibility Cleanup dan Backend Import Boundary

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `frontend-type-safety`, `frontend-testing`

**Files:**
- Delete: seluruh 11 shared compatibility/Open files pada File Map
- Create: `packages/shared/src/test/purchase/po-compatibility-cleanup.test.ts`
- Modify: `packages/shared/src/forecast/rm/rm-forecast.schema.test.ts:13-16` dan assertion terkait Open aggregate jika ada
- Modify: `apps/api/src/modules/application/purchase/po/suppliers/suppliers.schema.ts:1`
- Modify: `apps/api/src/test/arch/purchase-po-contract-boundary.test.ts:4-28`
- Modify: `apps/api/src/test/purchase/po/candidates/buckets.routes.test.ts:7-8`
- Modify: remaining KEEP frontend tests/components only if scan reports compatibility imports
- Create: `apps/web/src/test/arch/purchase-po-contract-boundary.test.ts`

- [ ] **Step 1: Jalankan pre-delete zero-consumer scan**

Run:

```bash
rg -n 'purchase/po/(open-lines|open-by-rm|candidates\.schema|suppliers\.schema|candidates/(bucket|action|fragrance|general-local|general-import)\.schema)' apps/web apps/api packages/shared --glob '*.{ts,tsx}'
```

Expected: hanya shared files yang akan dihapus, `rm-forecast.schema.test.ts`, API suppliers re-export/test imports, dan architecture assertions yang akan diedit. Jika ada frontend production import, STOP dan migrasikan pada task pemilik sebelum delete.

- [ ] **Step 2: Tulis RED shared physical-absence/canonical-import test**

```ts
import { expect, test } from "bun:test";
import { QueryPurchaseOrderSchema } from "../../purchase/po/po.schema.ts";
import { QueryPurchaseRmCandidateSchema } from "../../purchase/po/candidates/candidates.schema.ts";

test("retired PO compatibility files are physically absent", async () => {
  for (const path of retiredPaths) expect(await Bun.file(path).exists()).toBe(false);
  expect(QueryPurchaseOrderSchema.parse({ status: "ORDERED" }).status).toBe("ORDERED");
  expect(QueryPurchaseRmCandidateSchema.parse({ month: "9", year: "2026" })).toEqual({ month: 9, year: 2026 });
});
```

`retiredPaths` berisi sebelas path exact relatif package shared. Jangan memakai glob di assertion agar file compatibility baru tidak lolos diam-diam.

- [ ] **Step 3: Tulis RED frontend architecture boundary test**

```ts
test("Purchase PO frontend has no retired Open or compatibility boundary", async () => {
  for (const path of retiredFrontendFiles) expect(await Bun.file(path).exists()).toBe(false);
  for (const source of purchaseAndForecastSources) {
    expect(source).not.toMatch(/open-lines|open\/by-rm|OpenPoDialog|purchaseOrderOpenRoute/);
    expect(source).not.toMatch(/purchase\/po\/(candidates\.schema|suppliers\.schema|candidates\/(bucket|action|fragrance|general-local|general-import)\.schema)/);
  }
});
```

Gunakan Bun file traversal/helper yang sudah ada di `src/test/arch`; test harus membaca production source, bukan daftar import hasil mock.

- [ ] **Step 4: Jalankan RED cleanup tests**

Run: `bun test packages/shared/src/test/purchase/po-compatibility-cleanup.test.ts`

Expected: FAIL karena shared files masih ada.

Run: `bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/arch/purchase-po-contract-boundary.test.ts`

Expected: FAIL bila file/import legacy masih ada.

- [ ] **Step 5: Alihkan backend import-only boundary ke canonical candidate schema**

`apps/api/src/modules/application/purchase/po/suppliers/suppliers.schema.ts` menjadi:

```ts
export * from "@erp/shared/purchase/po/candidates/candidates.schema";
```

`buckets.routes.test.ts` mengimpor kedua response schema dari canonical candidate path. Update architecture expected string. Jangan mengubah service/controller/route behavior.

- [ ] **Step 6: Lepaskan shared Forecast test dari Open-by-RM**

Hapus import `ResponsePurchaseOrderOpenByRmSchema/DTO` dan test yang hanya menguji schema Open aggregate. Pertahankan seluruh assertion `open_po_quantity` pada `ResponseForecastRmSchema`; field Forecast bukan compatibility shim.

- [ ] **Step 7: Delete sebelas shared files atomik**

Delete exact paths dari File Map. Jangan membuat barrel pengganti. Canonical `po.schema.ts`, `po.schema.test.ts`, `candidates/candidates.schema.ts`, dan `candidates/candidates.schema.test.ts` tetap.

- [ ] **Step 8: Jalankan post-delete zero-import scan**

Run command Step 1 lagi.

Expected: exit 1/no matches untuk import path compatibility/Open. Tombstone route string `/open-lines` dan `/open/by-rm` di backend route/test boleh muncul pada scan endpoint terpisah dan **harus tetap ada**; scan import path tidak boleh memaksa tombstone dihapus.

- [ ] **Step 9: Jalankan GREEN shared/frontend/API focused gates**

Run:

```bash
bun test packages/shared/src/purchase/po/po.schema.test.ts packages/shared/src/purchase/po/candidates/candidates.schema.test.ts packages/shared/src/test/purchase/po-compatibility-cleanup.test.ts packages/shared/src/forecast/rm/rm-forecast.schema.test.ts
bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/arch/purchase-po-contract-boundary.test.ts
bun test apps/api/src/test/arch/purchase-po-contract-boundary.test.ts apps/api/src/test/purchase/po/candidates/buckets.routes.test.ts
```

Expected: semua PASS; API behavior test tetap sama, hanya import canonical.

- [ ] **Step 10: Jalankan package gates sebelum commit shared deletion**

Run:

```bash
bun run --cwd packages/shared gate
bun run --cwd apps/web check
bun run --cwd apps/api check
```

Expected: ketiganya exit 0. Jangan commit bila salah satu unresolved import.

- [ ] **Step 11: Commit atomik Task 8**

```bash
git add packages/shared/src apps/web/src/test/arch/purchase-po-contract-boundary.test.ts apps/api/src/modules/application/purchase/po/suppliers/suppliers.schema.ts apps/api/src/test/arch/purchase-po-contract-boundary.test.ts apps/api/src/test/purchase/po/candidates/buckets.routes.test.ts
git commit -m "refactor(purchase): remove PO compatibility schemas"
```

### Task 9: Complete Regression Matrix dan Full Test Classification

**REQUIRED SKILL:** `frontend-testing`, `frontend-type-safety`

**Files:**
- Edit: seluruh test berstatus EDIT pada File Map
- Keep: seluruh test berstatus KEEP; hanya import/fixture canonical bila perlu
- Verify deleted: seluruh test berstatus DELETE
- Verify created: tiga test berstatus ADD

- [ ] **Step 1: Audit KEEP/EDIT/DELETE/ADD secara mekanis**

Run:

```bash
test ! -e apps/web/src/test/purchase/po/components/po-open-lines.test.tsx
```

Expected: exit 0.

- [ ] **Step 2: Pastikan semua RTL QueryClient memakai retry false**

```ts
const createTestQueryClient = () => new QueryClient({
  defaultOptions: {
    queries: { retry: false },
    mutations: { retry: false },
  },
});
```

Gunakan provider ini pada hook/component yang menyentuh Query. Jangan global fake timers kecuali debounce test; restore timer setiap test.

- [ ] **Step 3: Lengkapi route loader assertions**

Untuk keenam exact routes, panggil `validateSearch`, pakai hasil itu sebagai `deps.search`, panggil loader, dan assert `listQueryMock` menerima reference/value normalized yang sama. Test category/status malicious array/object dan invalid non-owned `page/take/sort_by` rejection.

- [ ] **Step 4: Lengkapi radio semantic/keyboard assertions**

Gunakan `userEvent.keyboard("{ArrowRight}")`, `getAllByRole("radio")`, accessible group/name, satu checked state, URL scalar, page reset, filter preservation, dan mobile class. Jangan assert internal state hook.

- [ ] **Step 5: Lengkapi detail/action/RBAC assertions**

Test exact category permissions untuk six leaves; create/edit/delete/order/amend/cancel/receipt/reverse/pay visibility sesuai status. DRAFT tidak menawarkan pay; CANCELLED tidak menawarkan action/dialog/print. Backend permission behavior tidak dimock sebagai security proof—hanya UI UX.

- [ ] **Step 6: Lengkapi form/error/conflict assertions**

Test numeric intermediate strings, explicit conversion, canonical parse failure blocks service, 400/422 field mapping, 409 fetch latest detail, no automatic resubmit. Test memakai `ApiClientError`, bukan legacy `ResponseError`.

- [ ] **Step 7: Lengkapi Forecast no-dialog assertions**

`planning-columns.test.tsx`, `columns.test.tsx`, dan `index.test.tsx` membuktikan field/text/formula tetap, tidak ada button/callback/dialog. Jangan menghapus unrelated `open_po_quantity` fixtures.

- [ ] **Step 8: Jalankan focused Purchase/Forecast/shared suites**

Run:

```bash
bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/purchase/po
bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/forecast/rm/components/planning-columns.test.tsx apps/web/src/test/forecast/rm/components/columns.test.tsx apps/web/src/test/forecast/rm/components/index.test.tsx
bun test packages/shared/src/purchase/po/po.schema.test.ts packages/shared/src/purchase/po/candidates/candidates.schema.test.ts packages/shared/src/test/purchase/po-compatibility-cleanup.test.ts
```

Expected: semua suites PASS, zero unhandled rejection/warning.

- [ ] **Step 9: Commit test-only deltas bila Task 1–8 belum menyertakan semua matrix**

```bash
git add apps/web/src/test packages/shared/src/test packages/shared/src/forecast/rm/rm-forecast.schema.test.ts
git commit -m "test(purchase): cover PO frontend remediation"
```

Jika tidak ada diff test tersisa karena sudah committed bersama implementation task, jangan membuat empty commit.

### Task 10: Frontend Security Review Gate

**REQUIRED SKILL:** `frontend-security-review`, `rbac-permissions`, `frontend-type-safety`

**Files:**
- Review only: seluruh changed production files
- Modify only if finding: file pemilik finding + focused test; gunakan commit fix terpisah

- [ ] **Step 1: Audit route authorization**

Pastikan six category routes exact read; detail any-read; edit any-write; action controls exact category+status; sidebar six leaf `perm:` tetap. Konfirmasi backend tombstone/canonical endpoint masih memiliki existing auth boundary; jangan mengubah backend.

- [ ] **Step 2: Audit redirects**

Pastikan tiga landing redirect hanya memilih literal route map internal. Tidak ada `next`, query destination, `window.location`, protocol-relative, atau user-controlled href.

- [ ] **Step 3: Audit credentials/env/XSS**

Run:

```bash
rg -n 'localStorage|sessionStorage|dangerouslySetInnerHTML|VITE_' apps/web/src/features/purchase/po apps/web/src/features/forecast/rm/components apps/web/src/app/'(application)'/purchase
```

Expected: no new credential storage, raw HTML, atau env. Existing non-sensitive matches harus dijelaskan; finding blocking harus diperbaiki.

- [ ] **Step 4: Audit auth error contract**

Pastikan feature code tidak refresh token sendiri; `apiFetch` tetap satu boundary; mutation retry tidak diaktifkan; 401/403/429 behavior global tidak diubah.

- [ ] **Step 5: Jika ada finding, tulis RED, fix minimum, GREEN, commit**

```bash
git status --short
git diff --check
```

Expected: stage hanya exact file finding dan regression test yang terlihat pada status, lalu commit `fix(purchase): address frontend security review`; tidak ada commit bila review bersih.

### Task 11: Frontend Code Review dan Independent Whole-Branch Review

**REQUIRED SKILL:** `frontend-code-review`, `requesting-code-review`

**Files:**
- Review: diff dari `c42d0aa` (approved frontend spec commit) sampai HEAD
- Modify only for verified findings with tests

- [ ] **Step 1: Jalankan pending-change frontend review checklist**

Audit thin routes, direct canonical imports, no Open dead code, explicit service returns/parses, query factory reuse, skipToken, mutation generic, hydration, semantic palette, accessibility, line count, dan tidak ada marker pekerjaan tertunda/dead imports.

- [ ] **Step 2: Audit urutan dan type consistency plan-vs-code**

Pastikan status union sama di route/table/radio/back-link; `sort_by` konsisten; candidate key memakai `list`; response parse memakai schema aktual; tidak ada export invented; setiap commit pada log hijau sesuai urutan prasyarat.

- [ ] **Step 3: Minta independent review dengan range exact**

Run:

```bash
BASE_SHA=c42d0aa
HEAD_SHA=$(git rev-parse HEAD)
git diff --stat "$BASE_SHA..$HEAD_SHA"
git diff "$BASE_SHA..$HEAD_SHA" -- apps/web packages/shared apps/api/src/modules/application/purchase/po/suppliers apps/api/src/test docs
```

Berikan reviewer spec path, plan path, base/head SHA, non-goal backend API/DB, dan minta finding Critical/Important/Minor dengan file:line.

- [ ] **Step 4: Verifikasi setiap finding sebelum menerima**

Critical/Important: reproduksi dengan test/command, lalu fix TDD dan commit conventional. Finding keliru ditolak dengan bukti source/test; jangan blind-apply.

- [ ] **Step 5: Commit review fixes bila ada**

```bash
git status --short
git diff --check
```

Expected: stage hanya exact reviewed fix + test yang terlihat pada status, lalu commit `fix(purchase): address PO frontend review`; skip bila tidak ada diff.

### Task 12: Full Verification, Documentation Decision, dan Handoff

**REQUIRED SKILL:** `verification-before-completion`, `frontend-testing`

**Files:**
- Verify: all changed files
- Modify docs only if actual behavior/reference changed: `docs/purchase/PRD.md`, `docs/purchase/business-flow.md`

- [ ] **Step 1: Fresh zero-legacy scans**

Run:

```bash
rg -n 'purchase/po/(open-lines|open-by-rm|candidates\.schema|suppliers\.schema|candidates/(bucket|action|fragrance|general-local|general-import)\.schema)' apps/web apps/api packages/shared --glob '*.{ts,tsx}'
rg -n 'OpenPoDialog|openPoRow|onOpenPo|purchaseOrderOpenRoute|usePurchaseOrderOpenLinesQuery|usePurchaseOpenByRm|listOpenLines|openByRm' apps/web/src --glob '*.{ts,tsx}'
rg -n 'useSearch\(\{\s*strict:\s*false|as any|z\.coerce' apps/web/src/features/purchase/po apps/web/src/app/'(application)'/purchase --glob '*.{ts,tsx}'
```

Expected: no frontend/shared compatibility matches; tombstone route strings hanya boleh berada di backend route/tests; no strict:false/as-any/coerce in production scope.

- [ ] **Step 2: Fresh shared gate**

Run: `bun run --cwd packages/shared gate`

Expected: conventions, typecheck, dan Bun tests PASS; zero failures.

- [ ] **Step 3: Fresh frontend focused + full gate**

Run:

```bash
bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/purchase/po
bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/forecast/rm/components/planning-columns.test.tsx apps/web/src/test/forecast/rm/components/columns.test.tsx apps/web/src/test/forecast/rm/components/index.test.tsx
bun run --cwd apps/web typecheck
bun run --cwd apps/web test
bun run --cwd apps/web check
bun run --cwd apps/web gate
```

Expected: setiap command exit 0; Vitest reports zero failed tests; architecture/typecheck/conventions hijau.

- [ ] **Step 4: Fresh API regression gate untuk import-only change**

Run:

```bash
bun test apps/api/src/test/arch/purchase-po-contract-boundary.test.ts apps/api/src/test/purchase/po/candidates/buckets.routes.test.ts apps/api/src/test/purchase/po/po.routes.test.ts
bun run --cwd apps/api check
```

Expected: PASS; tombstone 404 tests tetap hijau; tidak ada behavior/API/DB diff.

- [ ] **Step 5: Fresh monorepo affected check**

Run: `bun run check`

Expected: Turbo affected checks exit 0.

- [ ] **Step 6: Audit route tree dan component line count**

Run:

```bash
git diff c42d0aa..HEAD -- apps/web/src/routeTree.gen.ts
wc -l apps/web/src/features/purchase/po/components/form/po-editor.tsx apps/web/src/features/purchase/po/components/index.tsx apps/web/src/features/purchase/po/components/po-detail.tsx
```

Expected: route tree kosong atau generator-only audited diff; setiap component file ≤400.

- [ ] **Step 7: Putuskan docs update berdasarkan diff nyata**

Jika PRD/business-flow masih menyebut Open frontend/dialog sebagai behavior aktif, edit referensi menjadi canonical lifecycle list/no dialog, jalankan docs link/check yang tersedia, lalu commit:

```bash
git add docs/purchase/PRD.md docs/purchase/business-flow.md
git commit -m "docs(purchase): align PO frontend workflow"
```

Jika docs sudah sesuai, catat “docs update tidak diperlukan” pada handoff dan jangan membuat commit.

- [ ] **Step 8: Inspect final status/diff/log**

Run:

```bash
git status --short
git diff --check
git log --oneline -15
git diff --stat c42d0aa..HEAD
```

Expected: working tree bersih, `git diff --check` exit 0, commits atomic conventional, hanya intended scope.

- [ ] **Step 9: Handoff tanpa push/PR**

Laporkan task/commit, commands dengan pass counts, security/code/independent review outcomes, zero-legacy scan, docs decision, dan caveat aktual. Jangan push atau membuat PR tanpa permintaan user.

## Self-Review Plan terhadap Spec

| Pemeriksaan | Hasil |
|---|---|
| Canonical candidate imports/service cleanup | Task 1: hapus generic list, canonical schema, scoped endpoint, narrow body, parse response. |
| Satu PO list/key + no Open factories | Task 2: exact canonical keys, one list, five-way hooks, skipToken. |
| Enam routes + malicious normalization | Task 3: exact IDs, Draft forced, lifecycle scalar/default, loader same factory, no strict:false/cast. |
| Redirect priority/fallback | Task 3: Draft/create FRAGRANCE→IMPORT→LOCAL fallback `/purchase/po`; lifecycle fallback `/`. |
| Generic list + accessible radio/mobile | Task 4: document list reuse, native fieldset/legend/radio, semantic grouping, 44px target, native keyboard, dan page reset. |
| Draft Candidates retained | Task 1 + 4: candidate category factory dan hanya mounted Draft. |
| CANCELLED six fields/no operations | Task 5: exact positive/negative RTL assertions dan early return. |
| Existing detail lifecycle preserved | Task 5 regression tests untuk non-CANCELLED/actions/edit/back route. |
| Form no wire mirrors/numeric string/shared parse | Task 6: form-only strings, extracted mapper, explicit conversion, canonical parse, no coerce/output derivative. |
| ApiClientError/400/422/409 | Task 2 + 6: explicit mutation type, component mapping, conflict refresh/no resubmit. |
| Remove PO Open UI/Forecast dialog | Task 4 + 7: source/test deletion, no callback/button, quantity/formula retained. |
| Atomic shared cleanup | Task 8: pre/post scan, backend import-only migration, shared/API/web gates in same commit. |
| Backend API/DB unchanged | Global Constraints + Task 8/12 regression: only supplier schema re-export/test import. Tombstones remain. |
| KEEP/EDIT/DELETE/ADD precise | File Map + Task 9. Corrected existing `planning-columns.test.tsx` to EDIT. |
| Query provider retry false/semantic RTL | Task 1/4/9. |
| Architecture no legacy imports | Task 8 creates FE/shared architecture tests and exact physical absence assertions. |
| Security/frontend/independent review | Tasks 10–11. |
| Full verification/docs | Task 12. |
| Component size | Audit 388 lines; Task 6 mandatory narrow extraction and line-count gate. |
| SOP advisory statuses | Global Constraints and SOP table explicitly preserve F003/F006 advisory/warning status. |
| Placeholder scan | Lulus: tidak ada penanda pekerjaan tertunda; setiap code-writing step menunjuk exact code atau exact current line range yang dipertahankan. |
| Type consistency | Lulus: `sort_by`/`sort_order`, canonical schema exports, actual route IDs, status/category unions, and current service names audited from source. |
| Dependency consistency | Lulus: FE migrations precede shared delete; backend import-only update is in same atomic cleanup commit; no broken intermediate reference. |
