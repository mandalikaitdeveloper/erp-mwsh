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
- Category frontend memakai `PurchaseOrderCategoryDTO` dan values `PurchaseOrderCategory` dari `@erp/shared`: `FRAGRANCE | IMPORT | LOCAL`; tidak ada alias category response-derived/local.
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
  - legacy candidate `/(application)/purchase/candidates/fragrance/`
  - legacy candidate `/(application)/purchase/candidates/general-import/`
  - legacy candidate `/(application)/purchase/candidates/general-local/`
- Enam route kategori tidak mendefinisikan pending/error boundary. Router hanya mewariskan `defaultErrorComponent` (`RouteError`) dengan copy generik dan tidak memiliki `defaultPendingComponent`; target perlu satu pair pending/error PO yang direuse enam route.
- `firstReadablePurchaseOrderCategory` saat ini client-only (`if (isServer) return null`). Target helper harus pure terhadap resolved auth snapshot agar dapat dipakai konsisten oleh route client dan diuji di environment server tanpa membaca singleton store.

## Global Constraints

1. **Dokumentasi ini bukan izin improvisasi scope.** Implementasikan hanya requirement spec; tidak ada visual companion, framework list baru, feature flag, endpoint pengganti Open, status-array, atau redesign receipt/payment/lifecycle.
2. **Backend behavior/API/service/route/DB tidak berubah.** Dilarang mengubah Prisma schema/migration/seed, endpoint, route tombstone, controller, service behavior, permission registry, request/response shape, atau business rule. Perubahan `apps/api` hanya import/re-export schema dan test import/expected architecture string yang diperlukan untuk menghapus shared shim.
3. **Contract-first fork point.** Shared PO/candidate canonical sudah ada dan backend track selesai. Task frontend tidak menunggu pekerjaan backend baru. Cleanup shared Task 9 bergantung pada Task 8 yang menghapus seluruh sisa boundary Open frontend; task number bukan alasan membuat dependensi backend baru.
4. **Setiap commit hijau.** Jangan commit RED. Task 2 benar-benar additive: `poQueries.openLines/openByRm`, Open service/hooks, `mode: "open"` overload/branch/types, dan empat `PurchasePo*Data` alias tetap utuh. Lifecycle route/list dan Forecast dimigrasikan sebelum Task 8 menghapus boundary Open frontend; Task 9 menghapus shared schema/shim terakhir. Dalam setiap task: RED yang spesifik, implementasi minimum, GREEN, package check, baru commit. Tidak boleh ada route/component yang merujuk export yang sudah dihapus pada commit antara.
5. **Canonical contract only.** PO import langsung dari `@erp/shared/purchase/po/po.schema`; candidate import langsung dari `@erp/shared/purchase/po/candidates/candidates.schema`; category memakai `PurchaseOrderCategoryDTO`/`PurchaseOrderCategory` dari `@erp/shared`. Jangan membuat local wire mirror, response-derived category alias, atau compatibility re-export baru. `SupplierCurrency` hanya diimpor bila values-nya benar-benar dipakai.
6. **Field aktual, bukan invented API.** Gunakan `sort_by`/`sort_order`, bukan `sortBy`/`sortOrder`. Gunakan export schema/DTO yang tercantum di audit. Jangan menciptakan `PurchaseOrderLifecycleStatusDTO`, `RequestCancelDTO`, `RequestAmendDTO`, atau named derivative baru.
7. **Route-owned normalization.** Draft menimpa raw `category/status` sebelum parse. Lifecycle hanya membaca `status` jika scalar string allowlisted; nilai `DRAFT`, array, object, atau string asing menjadi `ORDERED`. Field lain tetap divalidasi ketat oleh `QueryPurchaseOrderSchema` dan boleh masuk route error boundary.
8. **No unsafe route typing.** Tidak ada `useSearch({ strict: false })`, `as QueryPurchaseOrderDTO`, `as any`, atau double cast. Route adapter menerima normalized `search` dari exact `Route.useSearch()` atau typed props dari route component.
9. **Query source tunggal.** Loader dan hook memanggil factory yang sama. Key tepat:
   - `["purchase-po", "list", normalizedQuery]`
   - `["purchase-po", "detail", slug]`
   - `["purchase-po", "supplier-options", query]`
   - `["purchase-po-candidates", "list", category, query]`
   - `["purchase-po-candidates", "suppliers", category, rmSlug]`
10. **Read hooks terpisah.** `usePurchaseOrder` tetap list-only dan `usePurchaseOrderDetail` tetap detail-only; keduanya memakai `poQueries`, dan detail nullable memakai `skipToken`. Jangan membuat dual-query combined hook tanpa consumer. Pertahankan write/action/table-state/query-wrapper split; supplier nullable juga memakai `skipToken`.
11. **Transport boundary.** Semua service exported memiliki explicit return seperti `Promise<ResponsePurchaseOrderDTO>`. `apiFetch` tetap dipakai; response berdata diparse schema canonical; slug di-`encodeURIComponent`; error bubble sebagai `ApiClientError`; tidak ada per-service `try/catch` atau auth-client change.
12. **Mutation typing/error.** Semua `useMutation` eksplisit `<ResponseDTO, ApiClientError, Variables>`. `handleApiFormError` berada di component. Status 409 invalidasi dan fetch detail terbaru tanpa auto-resubmit/retry mutation.
13. **Form boundary.** Root diturunkan dengan `RequestPurchaseOrderSchema.extend`, item dari `RequestPurchaseOrderSchema.shape.items.unwrap().element.extend`, dan term dari `PurchaseOrderPaymentTermInputSchema.extend`. Charge memakai legal Zod 4 shared-shape composition `z.object({ ...PurchaseOrderChargeInputSchema.shape, ...representationOverrides }).superRefine(formChargeInvariant)`; field unchanged tetap canonical dan hanya representasi angka dioverride. Tidak ada full local wire mirror, `z.coerce`, `z.preprocess`, atau unknown transform. Submit melakukan full-root `PurchaseOrderSubmitFormSchema.safeParse`, memetakan issue nested lewat mapper path khusus PO yang memvalidasi grammar root/item/allocation/charge/term exact sebelum satu narrowing `Path<PurchaseOrderFormValues>`, berhenti tanpa service call bila invalid, mengonversi eksplisit, lalu final `RequestPurchaseOrderSchema.parse(body)`.
14. **Accessibility/UI.** Gunakan native `<fieldset>` + `<legend className="sr-only">Status Purchase Order</legend>` + radio inputs dengan `name` sama, label terasosiasi, native keyboard behavior, focus ring, target minimal 44px, mobile horizontal overflow, dan semantic token saja. Jangan memakai shadcn/Radix radio, menambah package, atau membuat custom keyboard handler. Test memakai role/name/checked/text dan `fireEvent`, bukan class Tailwind atau algoritme Arrow-key browser.
15. **CANCELLED tepat enam field.** Selain link kembali, detail CANCELLED hanya nomor PO, supplier, kategori, tanggal PO, status, tanggal dibatalkan. Sembunyikan summary lain, lines, charges, terms, receipt, timeline, action, dialog, dan print. `cancelled_at: null` tampil `-`.
16. **Forecast tetap menghitung.** Hanya dialog/callback/interaktivitas Open PO yang hilang. Field `open_po_quantity`, teks “Open PO”, dan formula `Available Stock = Net Stock + Open PO Quantity` tetap ada.
17. **RBAC tidak berubah.** Enam leaf route memakai exact category read permission. Detail memakai any read; edit any write; component memakai exact category + status. `is_system` hanya lewat helper/atom resmi. FE adalah UX; backend tetap security boundary.
18. **Generated file.** Jangan edit `apps/web/src/routeTree.gen.ts` manual. Karena path route tidak berubah, file seharusnya tidak berubah; jika generator menyentuhnya, hanya terima output dari `bun run --cwd apps/web build` dan audit diff.
19. **Production type safety.** Tidak ada `any`, lazy final `unknown`, `Record<string, any>`, bare `Function`, unchecked deserialization cast, lint disable, atau inferred mutation generic. Test boleh memakai cast hanya untuk friction mock Vitest dan harus lokal.
20. **Komponen ≤400 baris (F003 advisory).** Task 6 melakukan extraction sempit karena `po-editor.tsx` 388 baris dan benar-benar terdampak. Jangan memecah komponen lain secara spekulatif.
21. **Review/gate wajib.** Security review → focused/full tests → frontend code review → independent whole-branch review → full verification. Tidak boleh push/PR sebagai bagian plan execution kecuali user meminta terpisah.
22. **Tidak ada package baru.** Manifest dependency dan lockfile tetap tidak berubah; radio lifecycle hanya memakai HTML native dan utility yang sudah tersedia.
23. **Atomic cleanup sempit dan terpisah.** Task 8 menggabungkan FE Open deletion dengan semua import frontend yang bergantung padanya. Task 9, setelah Task 8 hijau, menggabungkan shared file deletion dengan import/re-export backend/test yang bergantung padanya. Commit migrasi FE sebelumnya boleh terpisah selama shim Open masih tersedia.
24. **Zero-import, bukan zero-string.** Scan statement import/export production dengan exclusion tests/fixtures/generated; tombstone endpoint dan test backend boleh tetap menyebut Open. Test physical absence memakai `import.meta.dir`/URL file-relative, tidak bergantung cwd.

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
| No local wire schema mirror/re-export (F005, blocking) | Ya | Root/item/term memakai legal shared `.extend`; charge menyebarkan canonical `.shape` ke form composition dan override hanya numeric representation, lalu menambah form-only invariant. Compatibility shim shared dihapus Task 9. |
| Enum dari `@erp/shared` (F005) | Ya | Category memakai canonical `PurchaseOrderCategoryDTO`/values; status subset typed canonical. `SupplierCurrency` hanya diimpor bila values dipakai. |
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

- `apps/web/src/features/purchase/po/components/lifecycle-route.tsx` — normalization/helper lifecycle dan typed page adapter; menggantikan `open-route.tsx` setelah route migration.
- `apps/web/src/features/purchase/po/components/po-route-boundary.tsx` — shared PO pending/error UI dan initial-loader retry untuk enam route.
- `apps/web/src/features/purchase/po/components/po-status-radio.tsx` — empat pilihan status lifecycle horizontal.
- `apps/web/src/features/purchase/po/components/form/po-form-payload.ts` — mapper form-string → canonical request DTO + shared parse; extraction sempit untuk menjaga editor ≤400.
- `apps/web/src/test/purchase/po/components/po-status-radio.test.tsx` — role/name/checked/label/status/page-reset behavior; tidak menguji class/arrow algorithm.
- `apps/web/src/test/purchase/po/routes.server.test.ts` — Node-environment auth-snapshot redirect priority/fallback dan tiga legacy candidate redirects.
- `apps/web/src/test/arch/purchase-po-contract-boundary.test.ts` — zero legacy frontend import/path/files.
- `packages/shared/src/test/purchase/po-compatibility-cleanup.test.ts` — physical absence shim/Open dan canonical importability.

### Modify — Frontend Data/Contract

- `apps/web/src/features/purchase/po/po.service.ts:1-140` — tahap awal mempertahankan Open transport sambil memastikan canonical parse/returns; Open dihapus setelah semua consumer migrasi.
- `apps/web/src/features/purchase/po/po.queries.ts:1-62` — tambah/rapikan factory canonical sambil mempertahankan Open sementara; akhirnya hapus Open dan empat alias `PurchasePo*Data`.
- `apps/web/src/features/purchase/po/use.po.ts:1-348` — tambah table state Draft/lifecycle sambil mempertahankan Open hook sementara; akhirnya hapus Open reads/types; list/detail tetap hook terpisah.
- `apps/web/src/features/purchase/po/candidates/candidates.service.ts:1-84` — canonical imports, hapus `listCandidates`, scoped category map, parse response.
- `apps/web/src/features/purchase/po/candidates/candidates.queries.ts:1-37` — satu `list(category, query)` + `suppliers`.
- `apps/web/src/features/purchase/po/candidates/use.candidates.ts:1-30` — canonical types, read/action responsibility, supplier skipToken.
- `apps/web/src/features/purchase/po/candidates/components/candidates-card.tsx`, `candidates-list.tsx`, dan `rm-supplier-compare-dialog.tsx` — canonical import paths dan generic candidate factory consumer; behavior Candidates Draft tetap.

### Modify — Routes/UI

- Enam route kategori di `apps/web/src/app/(application)/purchase/{draft,po}/{fragrance,import,local}/index.tsx` — exact permission, normalized search, loader/hook factory sama.
- `apps/web/src/app/(application)/purchase/draft/index.tsx` — first-readable Draft priority, fallback `/purchase/po`.
- `apps/web/src/app/(application)/purchase/po/create.tsx` — legacy create redirect dengan priority yang sama.
- `apps/web/src/app/(application)/purchase/po/index.tsx` — lifecycle first-readable priority, fallback `/`.
- Tiga route legacy `apps/web/src/app/(application)/purchase/candidates/{fragrance,general-import,general-local}/index.tsx` — preserve literal redirect ke Draft target.
- `apps/web/src/features/purchase/po/po-permissions.ts:59-80` — tambah lifecycle route map; setelah `open-route.tsx` dihapus Task 4, pertahankan temporary alias `purchaseOrderOpenRoute` hanya untuk `po-detail.tsx` sampai detail bermigrasi Task 5, lalu hapus alias Task 8; helper priority tetap FRAGRANCE→IMPORT→LOCAL.
- `apps/web/src/features/purchase/po/components/po-detail.tsx` dan `po-edit.tsx` — migrasikan consumer route map ke `purchaseOrderLifecycleRoute` sebelum alias compatibility dihapus.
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

- `apps/web/src/features/purchase/po/components/open-route.tsx` — Task 4
- `apps/web/src/features/purchase/po/components/po-open-lines-table.tsx` — Task 4
- `apps/web/src/features/purchase/po/components/po-open-lines-card.tsx` — Task 4
- `apps/web/src/features/purchase/po/components/po-open-lines-eta.ts` — Task 4
- `apps/web/src/features/forecast/rm/components/open-po-dialog.tsx`
- `apps/web/src/test/purchase/po/components/po-open-lines.test.tsx`
- `apps/web/src/test/purchase/po/components/po-open-lines-eta.test.ts`
- `apps/web/src/test/forecast/rm/components/open-po-dialog.test.tsx`

### Delete — Shared (Task 9 saja)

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
- **ADD:** status-radio test, server-environment route test, frontend architecture boundary test, shared compatibility cleanup test.
- **DELETE:** tiga Open frontend tests dan dua Open shared schema tests sebagaimana file map.

## Dependency dan Urutan Eksekusi

```text
Task 1 candidate canonical migration ───────────────────────────────────────────────┐
Task 2 additive PO lifecycle capability ─> Task 3 route migration ─> Task 4 list/UI + delete open-route ─┼─> Task 8 remove Open exports
Task 5 detail preservation ─────────────────────────────────────────────────────────┤
Task 6 form boundary (independent file track) ──────────────────────────────────────┤
Task 7 Forecast migration ──────────────────────────────────────────────────────────┘
Task 8 remove Open exports ─> Task 9 shared cleanup ─> Task 10 regression matrix ─> Task 11 security ─> Task 12 reviews ─> Task 13 verification
```

- Task 1 (candidate) dan Task 6 (form) adalah track file-disjoint dan boleh paralel dengan Task 2–4; keduanya tetap satu logical plan, bukan plan terpisah.
- Task 2 bersifat additive: generic lifecycle capability ditambah sementara seluruh factory/service/hook/type/Open UI dan `mode: "open"` overload/branch lama tetap tersedia, sehingga commit hijau.
- Task 3 menunggu Task 2; Task 4 menunggu Task 3. Tidak ada route/component yang mengimpor export yang dihapus pada tahap ini.
- Task 5 menunggu Task 3 karena memakai route map lifecycle, tetapi file-disjoint dari Task 4/6. Task 7 Forecast file-disjoint dan dapat berjalan paralel dengan Task 3–6.
- Task 8 menunggu **semua** consumer Open: Task 3, 4, 5, dan 7 selesai; baru service/query/hooks, Open table-state mode/types, empat aliases, dan temporary `purchaseOrderOpenRoute` alias dihapus bersama seluruh dependent import dalam commit hijau.
- Task 9 adalah shared deletion terakhir: scan import/export production, ubah import-only backend/test dalam commit yang sama, lalu gate shared+api+web. Tombstone strings/tests tetap.
- Task 10–13 sequential karena merupakan regression, security, review, dan completion gates.

### Task 1: Canonical Candidate Service, Factory, dan Hooks

**REQUIRED SKILL:** `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`, `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`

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
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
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

const categoryPath = (category: PurchaseOrderCategoryDTO): string =>
  category === "FRAGRANCE" ? "fragrance" : `general/${category.toLowerCase()}`;

export const listCandidateByCategory = (
  category: PurchaseOrderCategoryDTO,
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
import type { PurchaseOrderCategoryDTO } from "@erp/shared";

export const candidatesKeys = {
  all: ["purchase-po-candidates"] as const,
  list: (category: PurchaseOrderCategoryDTO, query: QueryPurchaseRmCandidateDTO) =>
    [...candidatesKeys.all, "list", category, query] as const,
  suppliers: (category: PurchaseOrderCategoryDTO, rmSlug: string) =>
    [...candidatesKeys.all, "suppliers", category, rmSlug] as const,
};

export const candidatesQueries = {
  list: (category: PurchaseOrderCategoryDTO, query: QueryPurchaseRmCandidateDTO) =>
    queryOptions({
      queryKey: candidatesKeys.list(category, query),
      queryFn: () => candidatesService.listCandidateByCategory(category, query),
    }),
  suppliers: (category: PurchaseOrderCategoryDTO, rmSlug: string) =>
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
git add apps/web/src/features/purchase/po/candidates/candidates.service.ts apps/web/src/features/purchase/po/candidates/candidates.queries.ts apps/web/src/features/purchase/po/candidates/use.candidates.ts apps/web/src/features/purchase/po/candidates/components/candidates-card.tsx apps/web/src/features/purchase/po/candidates/components/candidates-list.tsx apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx apps/web/src/test/purchase/po/candidates/candidates.service.test.ts apps/web/src/test/purchase/po/candidates/use.candidates.test.tsx apps/web/src/test/purchase/po/candidates/routes.test.ts
git commit -m "refactor(purchase): canonicalize PO candidate frontend"
```

### Task 2: Additive Canonical PO Lifecycle Capability (Open Tetap Tersedia)

**REQUIRED SKILL:** `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/purchase/po/po.service.ts:1-140`
- Modify: `apps/web/src/features/purchase/po/po.queries.ts:1-62`
- Modify: `apps/web/src/features/purchase/po/use.po.ts:1-348`
- Modify: amend/cancel mutation variable bodies in `apps/web/src/features/purchase/po/use.po.ts:303-324` in the same commit as service signatures
- Test: `apps/web/src/test/purchase/po/po.service.test.ts`
- Test: `apps/web/src/test/purchase/po/po.queries.test.ts`
- Test: `apps/web/src/test/purchase/po/use.po.test.tsx`

- [ ] **Step 1: Kunci characterization test canonical list tanpa menuntut Open hilang**

```ts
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

- [ ] **Step 2: Jalankan characterization service**

Run: `bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/purchase/po/po.service.test.ts`

Expected: PASS karena canonical list sudah ada; test ini mengunci mapping/parse/encoding sebelum perubahan additive lain. Open exports dan existing Open tests tetap hijau.

- [ ] **Step 3: Pertahankan Open service sementara dan sempitkan lifecycle signature inline**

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

Narrow hook variables in the same commit—no named derivative:

```ts
const amend = useMutation<
  ResponsePurchaseOrderDTO,
  ApiClientError,
  { slug: string; body: Required<Pick<RequestPurchaseOrderDTO, "expected_version" | "reason">> &
      Pick<RequestPurchaseOrderDTO, "expected_delivery_date" | "payment_terms"> }
>({
  mutationFn: ({ slug, body }) => poService.amendPurchaseOrder(slug, body),
  onSuccess: () => void invalidate(),
  onError: (error, { slug }) => {
    if (error.status === 409) void refreshAfterConflict(slug).catch(() => undefined);
  },
});

const cancel = useMutation<
  ResponsePurchaseOrderDTO,
  ApiClientError,
  { slug: string; body: Required<Pick<RequestPurchaseOrderDTO, "expected_version" | "reason" | "cancellations">> }
>({
  mutationFn: ({ slug, body }) => poService.cancelPurchaseOrder(slug, body),
  onSuccess: () => void invalidate(),
  onError: (error, { slug }) => {
    if (error.status === 409) void refreshAfterConflict(slug).catch(() => undefined);
  },
});
```

Update `use.po.test.tsx` compile/runtime fixtures to pass only these exact fields; add source/type assertion that neither hook variable uses broad `RequestPurchaseOrderDTO` and no `RequestAmendDTO`/`RequestCancelDTO` is exported. Stage `po.service.ts`, `use.po.ts`, `po.service.test.ts`, dan `use.po.test.tsx` bersama file Task 2 lain di Step 10.

Jangan hapus import Open, `openByRm`, `listOpenLines`, atau `toOpenLineParams` pada task ini karena route/Forecast lama masih menggunakannya. Jangan ubah `toParams`, parse list/detail/supplier option, atau auth client.

- [ ] **Step 4: Tulis RED canonical keys/factory dan detail-only skipToken**

```ts
expect(purchasePoKeys.list(query)).toEqual(["purchase-po", "list", query]);
expect(purchasePoKeys.detail("po-a")).toEqual(["purchase-po", "detail", "po-a"]);
expect(poQueries.openLines(openQuery).queryKey).toEqual(["purchase-po", "open-lines", openQuery]);
expect(poQueries.openByRm("rm-a").queryKey).toEqual(["purchase-po", "open-by-rm", "rm-a"]);
```

`purchasePoKeys` pada commit ini juga tetap menyimpan exact existing members:

```ts
openByRm: (rmSlug: string) => [...purchasePoKeys.all, "open-by-rm", rmSlug] as const,
openLines: (query: QueryPurchaseOrderOpenLinesDTO) =>
  [...purchasePoKeys.all, "open-lines", query] as const,
```

Hook test harus membuktikan `usePurchaseOrder(query)` memakai `poQueries.list` dan `usePurchaseOrderDetail(slug)` memakai `poQueries.detail`; `slug: null` tidak fetch bahkan setelah `refetch()`. Existing tests untuk `usePurchaseOrderOpenLinesQuery`, `usePurchaseOpenByRm`, dan table state `mode: "open"` tetap PASS. Jangan membuat hook dual-query list+detail.

- [ ] **Step 5: Jalankan RED query/hooks**

Run: `bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/purchase/po/po.queries.test.ts apps/web/src/test/purchase/po/use.po.test.tsx`

Expected: FAIL hanya pada lifecycle table-state overload/branch yang belum ada; canonical list/detail dan existing Open factory/hook/mode tests tetap PASS.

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
  // Compatibility members remain until Task 8; current routes/Forecast still compile.
  openByRm: (rmSlug: string) => queryOptions({
    queryKey: purchasePoKeys.openByRm(rmSlug),
    queryFn: () => poService.openByRm(rmSlug),
  }),
  openLines: (query: QueryPurchaseOrderOpenLinesDTO) => queryOptions({
    queryKey: purchasePoKeys.openLines(query),
    queryFn: () => poService.listOpenLines(query),
    placeholderData: keepPreviousData,
  }),
};
```

Snippet adalah full target object untuk commit Task 2: jangan menghapus `purchasePoKeys.openLines/openByRm`, DTO imports, service Open functions, hooks Open, atau empat alias data. `usePurchaseOrder(query)` tetap list-only dan memakai `poQueries.list`. `usePurchaseOrderQuery(query)` flatten list dari hook tersebut. `usePurchaseOrderDetail(slug)` tetap detail-only, memakai `poQueries.detail` + `skipToken` untuk nullable slug. Tidak ada combined refetch.

- [ ] **Step 7: Tambahkan lifecycle branch tanpa mengganti existing Open branch**

```ts
type LifecycleStatus = Extract<
  QueryPurchaseOrderDTO["status"],
  "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED"
>;

export type PurchaseOrderTableState = PurchaseOrderTableStateBase & (
  | { mode: "open"; queryParams: QueryPurchaseOrderOpenLinesDTO }
  | { mode: "draft"; queryParams: QueryPurchaseOrderDTO & { status: "DRAFT" } }
  | { mode: "lifecycle"; status: LifecycleStatus; setStatus: (status: LifecycleStatus) => void;
      queryParams: QueryPurchaseOrderDTO & { status: LifecycleStatus } }
);

type PurchaseOrderTableStateParams =
  | { mode: "open"; searchValues: QueryPurchaseOrderOpenLinesDTO;
      onPatch: (next: Partial<QueryPurchaseOrderOpenLinesDTO>) => void }
  | { mode: "draft"; searchValues: Partial<QueryPurchaseOrderDTO>;
      onPatch: (next: Partial<QueryPurchaseOrderDTO>) => void }
  | { mode: "lifecycle"; searchValues: QueryPurchaseOrderDTO & { status: LifecycleStatus };
      onPatch: (next: Partial<QueryPurchaseOrderDTO>) => void };

export function usePurchaseOrderTableState(
  params: Extract<PurchaseOrderTableStateParams, { mode: "open" }>,
): Extract<PurchaseOrderTableState, { mode: "open" }>;
export function usePurchaseOrderTableState(
  params: Extract<PurchaseOrderTableStateParams, { mode: "draft" }>,
): Extract<PurchaseOrderTableState, { mode: "draft" }>;
export function usePurchaseOrderTableState(
  params: Extract<PurchaseOrderTableStateParams, { mode: "lifecycle" }>,
): Extract<PurchaseOrderTableState, { mode: "lifecycle" }>;
```

Implementasi tetap memiliki early branch `if (params.mode === "open") { return existingOpenState; }` verbatim, termasuk `QueryPurchaseOrderOpenLinesDTO` dan `PurchaseOrderTablePatch` intersection; tambahkan lifecycle branch setelahnya. Patch selalu reset `page: 1`, kecuali `setPage`. Draft query selalu status `DRAFT`; lifecycle query selalu scalar allowlisted. Jangan `Number()` ulang nilai query yang sudah diparse route; gunakan `searchValues.page ?? 1`. Removal Open mode/intersection hanya Task 8.

- [ ] **Step 8: Pertahankan mutation invalidation/409 dengan generic eksplisit**

Pastikan `replace`, financial, order, amend, cancel, dan pay term menggunakan `ApiClientError`; 409 memanggil `invalidateQueries(detail)` lalu `fetchQuery(poQueries.detail(slug))`; tidak ada mutation retry atau resubmit.

- [ ] **Step 9: Jalankan GREEN data-layer suite**

Run: `bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/purchase/po/po.service.test.ts apps/web/src/test/purchase/po/po.queries.test.ts apps/web/src/test/purchase/po/use.po.test.tsx`

Expected: PASS; canonical list/detail/supplier-options dan existing Open factories sama-sama tersedia sementara; table state mendukung `open | draft | lifecycle`; Open hooks/types dan empat aliases tetap ada tanpa memutus consumer lama.

Run: `bun run --cwd apps/web typecheck`

Expected: exit 0.

- [ ] **Step 10: Commit atomik Task 2**

```bash
git add apps/web/src/features/purchase/po/po.service.ts apps/web/src/features/purchase/po/po.queries.ts apps/web/src/features/purchase/po/use.po.ts apps/web/src/test/purchase/po/po.service.test.ts apps/web/src/test/purchase/po/po.queries.test.ts apps/web/src/test/purchase/po/use.po.test.tsx
git commit -m "refactor(purchase): add canonical PO lifecycle data"
```

### Task 3: Enam Thin Routes, Search Normalization, dan Redirect Priority

**REQUIRED SKILL:** `frontend-query-hooks`, `frontend-ui-design`, `frontend-type-safety`, `rbac-permissions`, `frontend-testing`

**Files:**
- Create: `apps/web/src/features/purchase/po/components/lifecycle-route.tsx`
- Create: `apps/web/src/features/purchase/po/components/po-route-boundary.tsx`
- Modify: `apps/web/src/features/purchase/po/components/draft-route.tsx:1-15`
- Modify: six category route files listed in File Map
- Modify: `apps/web/src/app/(application)/purchase/draft/index.tsx:1-7`
- Modify: `apps/web/src/app/(application)/purchase/po/create.tsx:1-7`
- Modify: `apps/web/src/app/(application)/purchase/po/index.tsx:1-9`
- Modify: `apps/web/src/features/purchase/po/po-permissions.ts:59-80`
- Test: `apps/web/src/test/purchase/po/routes.test.ts`
- Test: `apps/web/src/test/purchase/po/rbac.test.tsx`
- Create test: `apps/web/src/test/purchase/po/routes.server.test.ts`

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

- [ ] **Step 2: Tulis RED loader/boundary equality dan redirect matrix**

Assert setiap loader memanggil `poQueries.list(deps.search)` dengan object hasil `validateSearch`, bukan Open factory, dan keenam route memakai `PurchaseOrderRoutePending`/`PurchaseOrderRouteError` yang sama. Untuk initial loader rejection dan `validateSearch` rejection, tombol `Coba lagi` harus mereset prefix `purchasePoKeys.all` lalu memanggil `router.invalidate()`; boundary tidak menerima/membaca normalized query yang mungkin tidak terbentuk. Assert `/purchase/draft` dan `/purchase/po/create`: FRAGRANCE→IMPORT→LOCAL berdasarkan **read** permission, fallback `/purchase/po`; `/purchase/po` fallback `/`.

Tambahkan `routes.server.test.ts` dengan `// @vitest-environment node`: panggil pure `firstReadablePurchaseOrderCategory({ permissions, isSuperAdmin })`, assert prioritas/fallback, dan assert ketiga route candidate legacy tetap redirect literal ke Draft category masing-masing. Test ini tidak mengakses `window`, Jotai singleton, atau jsdom.

- [ ] **Step 3: Jalankan RED route tests**

Run: `bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/purchase/po/routes.test.ts apps/web/src/test/purchase/po/routes.server.test.ts apps/web/src/test/purchase/po/rbac.test.tsx`

Expected: FAIL karena tiga lifecycle category routes masih memakai Open factory, sedangkan hanya landing `/purchase/draft` dan `/purchase/po/create` yang belum permission-aware. Tiga legacy candidate redirects tetap literal dan tidak menjadi permission-aware.

- [ ] **Step 4: Implementasikan normalization helpers tanpa cast**

```ts
import type { PurchaseOrderCategoryDTO } from "@erp/shared";

const DEFAULT_QUERY = { page: 1, take: 25, sort_by: "po_date", sort_order: "desc" } as const;
const LIFECYCLE_STATUSES = ["ORDERED", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"] as const;
type LifecycleStatus = (typeof LIFECYCLE_STATUSES)[number];

const lifecycleStatus = (value: unknown): LifecycleStatus => {
  if (value === "ORDERED" || value === "PARTIALLY_RECEIVED" ||
      value === "RECEIVED" || value === "CANCELLED") return value;
  return "ORDERED";
};

export const normalizePurchaseOrderLifecycleSearch = (
  category: PurchaseOrderCategoryDTO,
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
  pendingComponent: PurchaseOrderRoutePending,
  errorComponent: PurchaseOrderRouteError,
  component: FragranceLifecyclePage,
});
```

Ulangi eksplisit untuk IMPORT dan LOCAL dengan route ID/category/permission masing-masing. Tiga Draft routes mengikuti bentuk sama dengan helper Draft dan memasang dua boundary component yang sama.

- [ ] **Step 7: Rename route map Open menjadi lifecycle dan perbaiki detail/edit consumer**

```ts
export const purchaseOrderLifecycleRoute: Record<PurchaseOrderCategoryDTO, string> = {
  FRAGRANCE: "/purchase/po/fragrance",
  IMPORT: "/purchase/po/import",
  LOCAL: "/purchase/po/local",
};

// Temporary compatibility for po-detail.tsx; remove after Task 5 migration, in Task 8.
export const purchaseOrderOpenRoute = purchaseOrderLifecycleRoute;
```

Dalam Task 3, migrasikan landing `purchase/po/index.tsx` dan `po-edit.tsx` ke `purchaseOrderLifecycleRoute`. `open-route.tsx` masih memakai alias hingga dihapus Task 4; sesudah itu `po-detail.tsx` tetap menjadi satu-satunya consumer sampai dimigrasikan Task 5. Alias baru dihapus Task 8 setelah semua consumer nol, sehingga setiap commit compile. Jangan hapus alias pada Task 3/4/5.

- [ ] **Step 8: Implementasikan auth snapshot pure, literal redirects, dan shared route boundaries**

Ubah helper menjadi pure dan environment-agnostic:

```ts
import { PurchaseOrderCategory, type PurchaseOrderCategoryDTO } from "@erp/shared";

type PurchaseOrderAuthSnapshot = {
  permissions: readonly string[];
  isSuperAdmin: boolean;
};

export function firstReadablePurchaseOrderCategory(
  auth: PurchaseOrderAuthSnapshot,
): PurchaseOrderCategoryDTO | null {
  if (auth.isSuperAdmin) return PurchaseOrderCategory[0];
  return PurchaseOrderCategory.find((category) =>
    auth.permissions.includes(poPermission(category, "read"))) ?? null;
}
```

Route caller mengambil snapshot dari `context.store` **setelah** parent `/(application)` menyelesaikan `/me` dan mengisi `currentUserAtom`; parent tetap `ssr:false`, jadi tidak ada server singleton mutation. Helper menerima snapshot resolved dan tetap dapat dijalankan server/test. Tidak menerima destination query. Draft/create fallback `/purchase/po`; lifecycle index fallback `/`. Pertahankan tiga legacy candidate route dan target literalnya.

Implementasi shared boundary tidak menerima normalized search yang mungkin gagal divalidasi:

```tsx
import { useQueryClient } from "@tanstack/react-query";
import { type ErrorComponentProps, useRouter } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { purchasePoKeys } from "../po.queries";

export function PurchaseOrderRoutePending() {
  return <div role="status">Memuat daftar Purchase Order...</div>;
}

export function PurchaseOrderRouteError(_props: ErrorComponentProps) {
  const queryClient = useQueryClient();
  const router = useRouter();
  return (
    <div role="alert">
      <p>Gagal memuat daftar PO</p>
      <p>Silakan coba lagi. Jika masalah berlanjut, hubungi administrator.</p>
      <Button
        type="button"
        onClick={() => void (async () => {
          await queryClient.resetQueries({ queryKey: purchasePoKeys.all });
          await router.invalidate();
        })()}
      >
        Coba lagi
      </Button>
    </div>
  );
}
```

Parameter `_props: ErrorComponentProps` menjaga signature standard dan sengaja tidak dibaca. Jangan merender raw `error.message`; copy selalu statis agar detail loader/validation/backend tidak bocor. TanStack Router mendokumentasikan `router.invalidate()` sebagai retry yang menjalankan ulang validation/loader sekaligus mereset error boundary; jangan hanya memanggil `reset()`. Reset prefix list aman tanpa search tervalidasi. Pasang component yang sama langsung pada enam route. Test initial loader rejection dan `validateSearch` rejection, klik `Coba lagi`, assert prefix reset + `router.invalidate`, dan pastikan tidak ada `strict:false`/cast maupun pembacaan typed search/raw error dari boundary.

- [ ] **Step 9: Jalankan GREEN routes/RBAC dan generator check**

Run: `bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/purchase/po/routes.test.ts apps/web/src/test/purchase/po/routes.server.test.ts apps/web/src/test/purchase/po/rbac.test.tsx`

Expected: PASS untuk enam route, malicious normalization, loader equality, priority/fallback.

Run: `bun run --cwd apps/web build && git diff -- apps/web/src/routeTree.gen.ts`

Expected: build exit 0 dan route tree diff kosong karena route paths tidak berubah. Jika ada diff, audit sebagai generator output; jangan edit manual.

- [ ] **Step 10: Commit atomik Task 3**

```bash
git add "apps/web/src/app/(application)/purchase/draft/index.tsx" "apps/web/src/app/(application)/purchase/draft/fragrance/index.tsx" "apps/web/src/app/(application)/purchase/draft/import/index.tsx" "apps/web/src/app/(application)/purchase/draft/local/index.tsx" "apps/web/src/app/(application)/purchase/po/index.tsx" "apps/web/src/app/(application)/purchase/po/create.tsx" "apps/web/src/app/(application)/purchase/po/fragrance/index.tsx" "apps/web/src/app/(application)/purchase/po/import/index.tsx" "apps/web/src/app/(application)/purchase/po/local/index.tsx" "apps/web/src/app/(application)/purchase/candidates/fragrance/index.tsx" "apps/web/src/app/(application)/purchase/candidates/general-import/index.tsx" "apps/web/src/app/(application)/purchase/candidates/general-local/index.tsx" apps/web/src/features/purchase/po/components/draft-route.tsx apps/web/src/features/purchase/po/components/lifecycle-route.tsx apps/web/src/features/purchase/po/components/po-route-boundary.tsx apps/web/src/features/purchase/po/po-permissions.ts apps/web/src/features/purchase/po/components/po-edit.tsx apps/web/src/test/purchase/po/routes.test.ts apps/web/src/test/purchase/po/routes.server.test.ts apps/web/src/test/purchase/po/rbac.test.tsx
git commit -m "refactor(purchase): normalize PO category routes"
```

### Task 4: Generic Document List dan Accessible Native Lifecycle Radios

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`

**Files:**
- Create: `apps/web/src/features/purchase/po/components/po-status-radio.tsx`
- Modify: `apps/web/src/features/purchase/po/components/index.tsx:1-290`
- Modify: `apps/web/src/features/purchase/po/components/po-filters.tsx:1-35`
- Modify: `apps/web/src/features/purchase/po/components/po-filter-dialog.tsx`
- Delete: `apps/web/src/features/purchase/po/components/open-route.tsx`
- Delete: `apps/web/src/features/purchase/po/components/po-open-lines-table.tsx`
- Delete: `apps/web/src/features/purchase/po/components/po-open-lines-card.tsx`
- Delete: `apps/web/src/features/purchase/po/components/po-open-lines-eta.ts`
- Test: `apps/web/src/test/purchase/po/components/index.test.tsx`
- Test: `apps/web/src/test/purchase/po/components/po-list.test.tsx`
- Test: `apps/web/src/test/purchase/po/components/po-filters.test.tsx`
- Create test: `apps/web/src/test/purchase/po/components/po-status-radio.test.tsx`
- Delete tests: `apps/web/src/test/purchase/po/components/po-open-lines.test.tsx`, `apps/web/src/test/purchase/po/components/po-open-lines-eta.test.ts`

- [ ] **Step 1: Tulis RED status radio semantic/grouping/page reset**

```tsx
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";

function StatusHarness() {
  const [status, setStatus] = useState<"ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED">("ORDERED");
  return <PurchaseOrderStatusRadio status={status} onStatusChange={setStatus} />;
}

render(<StatusHarness />);
expect(screen.getByText("Status Purchase Order")).toBeInTheDocument();
const ordered = screen.getByRole("radio", { name: "Ordered" });
const partial = screen.getByRole("radio", { name: "Sebagian Diterima" });
expect(ordered).toBeChecked();
expect(ordered).toHaveAttribute("name", "purchase-order-status");
expect(partial).toHaveAttribute("name", "purchase-order-status");
fireEvent.click(partial);
expect(partial).toBeChecked();
expect(ordered).not.toBeChecked();
```

Assert legend + empat radio bernama tanpa memaksakan `role="radiogroup"` buatan; native `fieldset`/`legend` sudah memberi pengelompokan semantik. Assert semua radio memakai `type="radio"` dan `name="purchase-order-status"`, tepat satu checked, dan callback table-state menghasilkan URL `{ status, page: 1 }` melalui behavior navigation. Gunakan `fireEvent`. Jangan assert class Tailwind dan jangan menguji algoritme Arrow-key browser di jsdom; role/name/checked dan label association menjadi kontrak accessibility.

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

- [ ] **Step 5: Hapus retired Open route/list UI setelah lifecycle routes telah migrasi**

Task 3 sudah memindahkan ketiga lifecycle route dari `open-route.tsx` ke `lifecycle-route.tsx`; Task 4 sudah memindahkan generic list dari Open table/card/ETA. Scan production imports, lalu delete empat source files tersebut dan dua dedicated Open UI tests dalam commit Task 4. Pertahankan `poQueries.openLines/openByRm`, service/hook Open, `mode: "open"` table-state compatibility, Open DTO/type aliases, dan temporary route-map alias sampai Task 8 karena Forecast/detail tracks belum seluruhnya selesai. Jangan menghapus `open_po_quantity` Forecast.

- [ ] **Step 6: Jalankan GREEN component suite, palette, typecheck**

Run: `bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/purchase/po/components/index.test.tsx apps/web/src/test/purchase/po/components/po-list.test.tsx apps/web/src/test/purchase/po/components/po-filters.test.tsx apps/web/src/test/purchase/po/components/po-status-radio.test.tsx`

Expected: PASS untuk Draft/lifecycle reuse, radio, mobile, loading/error/empty, pagination.

Run: `bun run --cwd apps/web check:arch && bun run --cwd apps/web typecheck`

Expected: exit 0; palette/accessibility architecture tests hijau.

- [ ] **Step 7: Commit atomik Task 4**

```bash
git add apps/web/src/features/purchase/po/components/po-status-radio.tsx apps/web/src/features/purchase/po/components/index.tsx apps/web/src/features/purchase/po/components/po-filters.tsx apps/web/src/features/purchase/po/components/po-filter-dialog.tsx apps/web/src/features/purchase/po/components/open-route.tsx apps/web/src/features/purchase/po/components/po-open-lines-table.tsx apps/web/src/features/purchase/po/components/po-open-lines-card.tsx apps/web/src/features/purchase/po/components/po-open-lines-eta.ts apps/web/src/test/purchase/po/components/index.test.tsx apps/web/src/test/purchase/po/components/po-list.test.tsx apps/web/src/test/purchase/po/components/po-filters.test.tsx apps/web/src/test/purchase/po/components/po-status-radio.test.tsx apps/web/src/test/purchase/po/components/po-open-lines.test.tsx apps/web/src/test/purchase/po/components/po-open-lines-eta.test.ts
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
- Create: `apps/web/src/features/purchase/po/components/form/po-form-path.ts` — PO-root allowlist + sole RHF Path narrowing
- Modify: `apps/web/src/features/purchase/po/components/form/po.form.schema.ts:1-155`
- Modify: `apps/web/src/features/purchase/po/components/form/po-editor.tsx:1-388`
- Modify: `apps/web/src/features/purchase/po/components/form/po-editor-defaults.ts`
- Modify: `apps/web/src/features/purchase/po/components/form/po-line-editor.tsx`
- Modify: `apps/web/src/features/purchase/po/components/form/po-charges-editor.tsx`
- Modify: `apps/web/src/features/purchase/po/components/form/po-subform-drawer.tsx`
- Modify: `apps/web/src/features/purchase/po/components/form/use-supplier-rm-submit-guard.ts`
- Modify: `apps/web/src/lib/utils/error.ts` — optional validated `mapPath` callback; no generic runtime-path claim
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

Test import/construction schema tidak melempar pada Zod 4. Test charge `percent_value: "10."`, inactive fixed `""`, exchange rate string, allocation qty string, dan payment term percent string tetap string sebelum submit; tidak ada `PurchaseOrderFormOutput`, `PurchaseOrderChargesFormOutput`, atau `PurchaseOrderPaymentTermsFormOutput` export.

- [ ] **Step 2: Jalankan RED form**

Run: `bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/purchase/po/components/po-editor.test.tsx apps/web/src/test/purchase/po/components/po-charges-editor.test.tsx`

Expected: FAIL karena preprocess saat ini mengubah string ke number selama resolver.

- [ ] **Step 3: Derive form schema dari shared dan override hanya representasi input**

```ts
import {
  PurchaseOrderChargeInputSchema,
  PurchaseOrderPaymentTermInputSchema,
  RequestPurchaseOrderSchema,
} from "@erp/shared/purchase/po/po.schema";

const numericText = z.string().trim();
const completeNumericText = /^(?:\d+(?:\.\d+)?|\.\d+)$/;
const SharedItemSchema = RequestPurchaseOrderSchema.shape.items.unwrap().element;
const optionalNumericText = z.string().trim().optional();

export const PurchaseOrderFormItemSchema = SharedItemSchema.extend({
  ordered_qty: numericText,
  manual_qty: numericText,
  unit_price: numericText,
  expected_delivery_date: z.string().nullable().optional(),
  allocations: SharedItemSchema.shape.allocations.element.extend({ allocated_qty: numericText }).array().max(100),
});
export const PurchaseOrderFormChargeSchema = z.object({
  ...PurchaseOrderChargeInputSchema.shape,
  percent_value: optionalNumericText,
  fixed_amount: optionalNumericText,
});
const formChargeInvariant = (
  charge: z.infer<typeof PurchaseOrderFormChargeSchema>,
  ctx: z.RefinementCtx,
): void => {
  const active = charge.charge_type === "PERCENT" ? "percent_value" : "fixed_amount";
  const inactive = charge.charge_type === "PERCENT" ? "fixed_amount" : "percent_value";
  const activeValue = charge[active];
  if (!activeValue || !completeNumericText.test(activeValue)) {
    ctx.addIssue({ code: "custom", path: [active], message: "Masukkan angka valid" });
  }
  if ((charge[inactive] ?? "") !== "") {
    ctx.addIssue({ code: "custom", path: [inactive], message: "Field biaya tidak aktif harus kosong" });
  }
};
export const PurchaseOrderSubmitChargeSchema = z.object({
  ...PurchaseOrderChargeInputSchema.shape,
  percent_value: optionalNumericText,
  fixed_amount: optionalNumericText,
}).superRefine(formChargeInvariant);
export const PurchaseOrderFormPaymentTermSchema = PurchaseOrderPaymentTermInputSchema.extend({
  percent_of_total: numericText,
  due_date: z.string().min(1, "Tanggal jatuh tempo wajib diisi"),
});
export const PurchaseOrderFormSchema = RequestPurchaseOrderSchema.extend({
  po_date: z.string().min(1, "Tanggal PO wajib diisi"),
  expected_delivery_date: z.string().nullable().optional(),
  exchange_rate: numericText.optional(),
  exchange_rate_date: z.string().nullable().optional(),
  items: PurchaseOrderFormItemSchema.array().min(1).max(100),
  charges: PurchaseOrderFormChargeSchema.array().max(20).optional(),
  payment_terms: PurchaseOrderFormPaymentTermSchema.array().max(20).optional(),
});
export type PurchaseOrderFormValues = z.input<typeof PurchaseOrderFormSchema>;

export const PurchaseOrderSubmitFormSchema = PurchaseOrderFormSchema.extend({
  charges: PurchaseOrderSubmitChargeSchema.array().max(20).optional(),
}).superRefine((values, ctx) => {
  const check = (value: string, path: PropertyKey[]): void => {
    if (!completeNumericText.test(value)) ctx.addIssue({ code: "custom", path, message: "Masukkan angka valid" });
  };
  values.items.forEach((item, itemIndex) => {
    check(item.ordered_qty, ["items", itemIndex, "ordered_qty"]);
    check(item.manual_qty, ["items", itemIndex, "manual_qty"]);
    check(item.unit_price, ["items", itemIndex, "unit_price"]);
    item.allocations.forEach((allocation, allocationIndex) =>
      check(allocation.allocated_qty, ["items", itemIndex, "allocations", allocationIndex, "allocated_qty"]));
  });
  // Charge active/inactive validation runs in PurchaseOrderSubmitChargeSchema.
  values.payment_terms?.forEach((term, index) =>
    check(term.percent_of_total, ["payment_terms", index, "percent_of_total"]));
  if (values.exchange_rate !== undefined) check(values.exchange_rate, ["exchange_rate"]);
});
```

Ini local form representation, bukan wire mirror: root/item/term berasal dari shared `.extend()`. Kedua charge schema dibangun dari spread `PurchaseOrderChargeInputSchema.shape`, sehingga `label`/`charge_type` tetap canonical dan hanya `percent_value`/`fixed_amount` menjadi form text. `PurchaseOrderFormChargeSchema` membiarkan intermediate input; `PurchaseOrderSubmitChargeSchema` menambahkan `formChargeInvariant` saat full submit. Tidak ada `z.preprocess`, coerce, atau unknown transform. Jangan mengimpor `SupplierCurrency` kecuali array nilainya benar-benar dipakai.

Tambahkan construction/refinement tests: module import tidak melempar; PERCENT dengan `percent_value: "10"` + inactive `fixed_amount: ""` valid; FIXED dengan `fixed_amount: "1000"` + inactive `percent_value: ""` valid; PERCENT dengan inactive `fixed_amount: "1"` gagal pada `charges.0.fixed_amount`; FIXED dengan inactive `percent_value: "1"` gagal pada `charges.0.percent_value`. Final mapper menghapus inactive field dan `RequestPurchaseOrderSchema.parse` menegakkan invariant numeric wire.

- [ ] **Step 4: Tulis RED mapper explicit conversion/shared parse**

```ts
const payload = toPurchaseOrderRequest(PurchaseOrderSubmitFormSchema.parse(validStringForm));
expect(payload.items?.[0]).toMatchObject({ ordered_qty: 12.5, unit_price: 1000 });
expect(RequestPurchaseOrderSchema.parse(payload)).toEqual(payload);
```

Tambahkan component submit test untuk input invalid nested `items.0.allocations.1.allocated_qty = "12."`: `fireEvent.submit`, assert pesan error melalui label/text, assert service mutation **tidak dipanggil**, dan assert tidak ada unhandled `ZodError`. Tambahkan nested API error test (`items.0.allocations.1.allocated_qty`) yang membuktikan `handleApiFormError` menulis error pada field RHF yang sama.

- [ ] **Step 5: Implementasikan extracted mapper minimum**

```ts
import {
  RequestPurchaseOrderSchema,
  type RequestPurchaseOrderDTO,
} from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderFormValues } from "./po.form.schema";

const numeric = (value: string): number => Number(value);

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

Form representation tetap menerima empty/intermediate decimal selama pengguna mengetik. Tambahkan helper khusus PO di `components/form/po-form-path.ts`; jangan membuat validator generic palsu di shared utility:

```ts
import type { Path } from "react-hook-form";
import type { PurchaseOrderFormValues } from "./po.form.schema";

const INDEX = /^(0|[1-9]\d*)$/;

const scalarRoot = (field: string): boolean =>
  field === "supplier_slug" || field === "po_date" || field === "expected_delivery_date" ||
  field === "currency" || field === "exchange_rate" || field === "exchange_rate_date" ||
  field === "notes" || field === "expected_version" || field === "reason";
const itemField = (field: string): boolean =>
  field === "item_slug" || field === "rm_slug" || field === "ordered_qty" ||
  field === "manual_qty" || field === "unit_price" || field === "expected_delivery_date" ||
  field === "notes" || field === "override_reason" || field === "sync_master_price" ||
  field === "allocations";
const allocationField = (field: string): boolean =>
  field === "work_order_id" || field === "allocated_qty";
const cancellationField = (field: string): boolean =>
  field === "item_slug" || field === "cancel_qty" || field === "manual_cancel_qty" ||
  field === "allocation_cancellations";
const cancellationAllocationField = (field: string): boolean =>
  field === "work_order_id" || field === "cancel_qty";
const chargeField = (field: string): boolean =>
  field === "label" || field === "charge_type" ||
  field === "percent_value" || field === "fixed_amount";
const termField = (field: string): boolean =>
  field === "slug" || field === "percent_of_total" || field === "due_date";

export function purchaseOrderFormPath(
  path: string | readonly (string | number)[],
): Path<PurchaseOrderFormValues> | null {
  const segments = (typeof path === "string" ? path.split(".") : path).map(String);
  const [root, first, second, third, fourth, ...extra] = segments;
  if (!root || extra.length > 0) return null;
  const valid =
    (segments.length === 1 && (scalarRoot(root) || root === "items" || root === "cancellations" || root === "charges" || root === "payment_terms")) ||
    (root === "items" && INDEX.test(first ?? "") && segments.length === 3 && itemField(second ?? "")) ||
    (root === "items" && INDEX.test(first ?? "") && second === "allocations" &&
      INDEX.test(third ?? "") && segments.length === 5 && allocationField(fourth ?? "")) ||
    (root === "cancellations" && INDEX.test(first ?? "") && segments.length === 3 && cancellationField(second ?? "")) ||
    (root === "cancellations" && INDEX.test(first ?? "") && second === "allocation_cancellations" &&
      INDEX.test(third ?? "") && segments.length === 5 && cancellationAllocationField(fourth ?? "")) ||
    (root === "charges" && INDEX.test(first ?? "") && segments.length === 3 && chargeField(second ?? "")) ||
    (root === "payment_terms" && INDEX.test(first ?? "") && segments.length === 3 && termField(second ?? ""));
  if (!valid) return null;
  // reason: the complete PO form path grammar is runtime-allowlisted above;
  // RHF Path has no runtime constructor. This is the sole narrowing point.
  return segments.join(".") as Path<PurchaseOrderFormValues>;
}
```

Extend options `handleApiFormError<T>` secara backward-compatible dengan `mapPath?: (path: string | Array<string | number>) => Path<T> | null`; PO caller memberi `purchaseOrderFormPath`, sedangkan behavior default existing tetap untuk consumer lain. Submit handler memakai mapper yang sama untuk local/final Zod issues sebelum `form.setError`. Tests menerima scalar root `supplier_slug`, aggregate root `items`, `items.0.ordered_qty`, `items.0.allocations.1.allocated_qty`, `cancellations.0.cancel_qty`, `cancellations.0.allocation_cancellations.1.cancel_qty`, `charges.0.fixed_amount`, `charges.0.percent_value`, dan `payment_terms.1.percent_of_total`; menolak `items.foo.bar`, `items.0.unknown`, `items.0.allocations.foo.allocated_qty`, `items.0.allocations.1.unknown`, `cancellations.0.unknown`, `charges.0.unknown`, `payment_terms.0.unknown`, `supplier_slug.arbitrary`, negative index, dan trailing extra segment. Local Zod dan API detail tests menjalankan daftar yang sama. Handler memanggil `PurchaseOrderSubmitFormSchema.safeParse(values)` atas seluruh root; bila gagal, map issue dan return sebelum mapper/service. Final `RequestPurchaseOrderSchema.parse(body)` tetap di `try/catch`; issue dipetakan dan service tidak dipanggil.

- [ ] **Step 6: Migrasikan editor/defaults/line/subforms ke string values**

Default response number menjadi `String(number)`; input `onChange` menyimpan `event.target.value`, bukan `Number(...) || 0`. Calculation display boleh memakai helper lokal `numeric` yang tidak menjadi wire payload. `po-editor.tsx` memanggil mapper; `useForm` hanya dua generic yang sama jika resolver tidak mentransform.

- [ ] **Step 7: Hapus local output derivative dan mirror charge/term**

Hapus `PurchaseOrderFormOutput`, `PurchaseOrderChargesFormOutput`, `PurchaseOrderPaymentTermsFormOutput`. Subform functions menerima `PurchaseOrderFormValues`, `PurchaseOrderChargesFormValues`, atau `PurchaseOrderPaymentTermsFormValues`, membangun object sempit, lalu parse dengan canonical shared schema/request sebelum `updateFinancials`.

- [ ] **Step 8: Narrow amend/cancel consumer body dan canonical parse**

Amend form hanya `reason`, date string, dan local editable terms; submit membentuk body yang memenuhi inline `Required<Pick<RequestPurchaseOrderDTO, "expected_version" | "reason">> & Pick<RequestPurchaseOrderDTO, "expected_delivery_date" | "payment_terms">`. Jangan mengekspor schema derivative—gunakan `RequestPurchaseOrderSchema.parse(body)` dan ambil fields yang dikirim. Cancel UI local schema boleh merepresentasikan unchecked zero rows, tetapi filtered positive payload harus masuk `RequestPurchaseOrderSchema.parse({ expected_version, reason, cancellations })` sebelum mutation. Tidak ada `RequestCancelDTO`/`RequestAmendDTO`.

- [ ] **Step 9: Verifikasi nested local/API errors, 400/422, dan 409 behavior**

Test local nested invalid path dan `ApiClientError(400/422)` dengan path `items.0.allocations.1.allocated_qty` memanggil mapping RHF dan field error terlihat dengan semantic query; local invalid dan final shared-parse invalid membuktikan service tidak dipanggil serta tidak ada unhandled rejection. Test 409 menampilkan `PoConflictNotice`, fetch latest detail, memperbarui version, dan tidak memanggil mutation kedua otomatis.

- [ ] **Step 10: Jalankan GREEN form suite dan line-count gate**

Run: `bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/purchase/po/components/po-editor.test.tsx apps/web/src/test/purchase/po/components/po-charges-editor.test.tsx apps/web/src/test/purchase/po/components/po-payment-terms.test.tsx`

Expected: PASS untuk typing intermediate, conversion, canonical parse, errors/conflict.

Run: `wc -l apps/web/src/features/purchase/po/components/form/po-editor.tsx && bun run --cwd apps/web typecheck`

Expected: editor ≤400 lines; typecheck exit 0. Jika masih >400, pindahkan hanya supplier-currency hook ke `use-supplier-currency-sync.ts`; jangan broad split.

- [ ] **Step 11: Commit atomik Task 6**

```bash
git add apps/web/src/features/purchase/po/components/form/po-form-payload.ts apps/web/src/features/purchase/po/components/form/po-form-path.ts apps/web/src/features/purchase/po/components/form/po.form.schema.ts apps/web/src/features/purchase/po/components/form/po-editor.tsx apps/web/src/features/purchase/po/components/form/po-editor-defaults.ts apps/web/src/features/purchase/po/components/form/po-line-editor.tsx apps/web/src/features/purchase/po/components/form/po-charges-editor.tsx apps/web/src/features/purchase/po/components/form/po-payment-terms-editor.tsx apps/web/src/features/purchase/po/components/form/po-subform-drawer.tsx apps/web/src/features/purchase/po/components/form/use-supplier-rm-submit-guard.ts apps/web/src/features/purchase/po/components/actions/amend-dialog.tsx apps/web/src/features/purchase/po/components/actions/cancel-dialog.tsx apps/web/src/lib/utils/error.ts apps/web/src/test/purchase/po/components/po-editor.test.tsx apps/web/src/test/purchase/po/components/po-charges-editor.test.tsx apps/web/src/test/purchase/po/components/po-payment-terms.test.tsx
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
git add apps/web/src/features/forecast/rm/components/index.tsx apps/web/src/features/forecast/rm/components/columns.tsx apps/web/src/features/forecast/rm/components/planning-columns.tsx apps/web/src/features/forecast/rm/components/open-po-dialog.tsx apps/web/src/test/forecast/rm/components/planning-columns.test.tsx apps/web/src/test/forecast/rm/components/columns.test.tsx apps/web/src/test/forecast/rm/components/index.test.tsx apps/web/src/test/forecast/rm/components/open-po-dialog.test.tsx
git commit -m "refactor(forecast): retire PO detail dialog"
```

### Task 8: Remove Remaining Open Data Exports, Hooks, Modes, dan Aliases

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/purchase/po/po.service.ts`
- Modify: `apps/web/src/features/purchase/po/po.queries.ts`
- Modify: `apps/web/src/features/purchase/po/use.po.ts`
- Modify: `apps/web/src/features/purchase/po/po-permissions.ts` — hapus temporary route-map alias setelah `open-route.tsx` hilang
- Modify tests: `apps/web/src/test/purchase/po/po.service.test.ts`, `apps/web/src/test/purchase/po/po.queries.test.ts`, `apps/web/src/test/purchase/po/use.po.test.tsx`

- [ ] **Step 1: Tulis RED absence assertions setelah consumer route/list/Forecast telah migrasi**

```ts
expect("openByRm" in poService).toBe(false);
expect("listOpenLines" in poService).toBe(false);
expect("openByRm" in poQueries).toBe(false);
expect("openLines" in poQueries).toBe(false);
const queryModuleSource = await Bun.file(
  new URL("../../../features/purchase/po/po.queries.ts", import.meta.url),
).text();
for (const alias of [
  "PurchasePoListData",
  "PurchasePoDetailData",
  "PurchasePoOpenByRmData",
  "PurchasePoOpenLinesData",
]) expect(queryModuleSource).not.toContain(`export type ${alias}`);
expect(usePoSource).not.toMatch(/mode:\s*["']open["']|PurchaseOrderListMode|QueryPurchaseOrderOpenLinesDTO/);
expect(permissionSource).not.toContain("purchaseOrderOpenRoute");
```

Test source alias diperlukan karena type exports tidak ada saat runtime. Pastikan test lifecycle/detail/Forecast dari Task 3, 4, 5, dan 7 sudah hijau sebelum RED ini ditulis.

- [ ] **Step 2: Jalankan RED Open-removal focused**

Run: `bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/purchase/po/po.service.test.ts apps/web/src/test/purchase/po/po.queries.test.ts apps/web/src/test/purchase/po/use.po.test.tsx`

Expected: FAIL karena Open exports dan empat alias data masih ada; lifecycle/Forecast consumer tests tetap PASS.

- [ ] **Step 3: Hapus seluruh remaining Open dependencies dalam satu commit unit**

Hapus service `openByRm`/`listOpenLines`, query keys/factories Open, hooks `usePurchaseOrderOpenLinesQuery`/`usePurchaseOpenByRm`, Open DTO imports, `PurchaseOrderListMode`/mode-overload/branch/intersection Open, keempat alias `PurchasePoListData`/`PurchasePoDetailData`/`PurchasePoOpenByRmData`/`PurchasePoOpenLinesData`, dan temporary alias `purchaseOrderOpenRoute`. Open route/table/card/ETA source serta dedicated tests sudah dihapus Task 4. Pada titik ini landing/po-edit sudah memakai lifecycle map dari Task 3 dan po-detail dari Task 5; scan semua production import yang bergantung pada data-layer symbols sebelum delete. Bila ada match lain, migrasikan dalam commit yang sama. Jangan mengubah Forecast `open_po_quantity` atau backend tombstone.

- [ ] **Step 4: Jalankan GREEN Open-removal dan frontend check**

Run:

```bash
bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/purchase/po apps/web/src/test/forecast/rm/components
bun run --cwd apps/web typecheck
bun run --cwd apps/web check
```

Expected: exit 0; tidak ada route/component reference ke export/file Open yang telah dihapus.

- [ ] **Step 5: Commit atomic remaining Open removal**

```bash
git add apps/web/src/features/purchase/po/po.service.ts apps/web/src/features/purchase/po/po.queries.ts apps/web/src/features/purchase/po/use.po.ts apps/web/src/features/purchase/po/po-permissions.ts apps/web/src/test/purchase/po/po.service.test.ts apps/web/src/test/purchase/po/po.queries.test.ts apps/web/src/test/purchase/po/use.po.test.tsx
git commit -m "refactor(purchase): remove retired PO Open frontend"
```

### Task 9: Atomic Shared Compatibility Cleanup dan Backend Import Boundary

**REQUIRED SKILL:** `backend-schema-dto`, `backend-type-safety`, `backend-testing`, `frontend-schema-dto`, `frontend-type-safety`, `frontend-testing`

**Files:**
- Delete: seluruh 11 shared compatibility/Open files pada File Map
- Create: `packages/shared/src/test/purchase/po-compatibility-cleanup.test.ts`
- Modify: `packages/shared/src/forecast/rm/rm-forecast.schema.test.ts:13-16` dan assertion terkait Open aggregate jika ada
- Modify: `apps/api/src/modules/application/purchase/po/suppliers/suppliers.schema.ts:1`
- Modify: `apps/api/src/test/arch/purchase-po-contract-boundary.test.ts:4-28`
- Modify: `apps/api/src/test/purchase/po/candidates/buckets.routes.test.ts:7-8`
- Modify: remaining KEEP frontend tests/components only if scan reports compatibility imports
- Create: `apps/web/src/test/arch/purchase-po-contract-boundary.test.ts`

- [ ] **Step 1: Jalankan pre-migration scan dengan satu known backend re-export**

Run:

```bash
rg -n '^\s*(import|export).*purchase/po/(open-lines|open-by-rm|candidates\.schema|suppliers\.schema|candidates/(bucket|action|fragrance|general-local|general-import)\.schema)' apps/web/src apps/api/src packages/shared/src --glob '*.{ts,tsx}' --glob '!**/*.{test,spec}.{ts,tsx}' --glob '!**/test/**' --glob '!**/fixtures/**' --glob '!**/*.gen.ts' --glob '!packages/shared/src/purchase/po/open-*.schema.ts' --glob '!packages/shared/src/purchase/po/candidates.schema.ts' --glob '!packages/shared/src/purchase/po/suppliers.schema.ts' --glob '!packages/shared/src/purchase/po/candidates/{bucket,action,fragrance,general-local,general-import}.schema.ts'
```

Expected: tepat satu match yang dikenal, `apps/api/src/modules/application/purchase/po/suppliers/suppliers.schema.ts:1`, yang me-re-export `@erp/shared/purchase/po/suppliers.schema`. Tests, fixtures, generated source, dan shared compatibility files yang akan dihapus sengaja dikecualikan. Match production lain berarti STOP dan migrasikan consumer pemilik sebelum delete.

- [ ] **Step 2: Tulis RED shared physical-absence/canonical-import test**

```ts
import { expect, test } from "bun:test";
import { resolve } from "node:path";
import { QueryPurchaseOrderSchema } from "../../purchase/po/po.schema.ts";
import { QueryPurchaseRmCandidateSchema } from "../../purchase/po/candidates/candidates.schema.ts";

test("retired PO compatibility files are physically absent", async () => {
  for (const path of retiredPaths) {
    expect(await Bun.file(resolve(import.meta.dir, "../../purchase/po", path)).exists()).toBe(false);
  }
  expect(QueryPurchaseOrderSchema.parse({ status: "ORDERED" }).status).toBe("ORDERED");
  expect(QueryPurchaseRmCandidateSchema.parse({ month: "9", year: "2026" })).toEqual({ month: 9, year: 2026 });
});
```

`retiredPaths` berisi sebelas path exact relatif `packages/shared/src/purchase/po`; resolusi memakai `import.meta.dir`, bukan cwd. Jangan memakai glob di assertion agar file compatibility baru tidak lolos diam-diam.

- [ ] **Step 3: Tulis RED frontend architecture boundary test**

```ts
test("Purchase PO frontend has no retired Open or compatibility boundary", async () => {
  for (const path of retiredFrontendFiles) {
    expect(await Bun.file(new URL(path, import.meta.url)).exists()).toBe(false);
  }
  for (const source of purchaseAndForecastSources) {
    expect(source).not.toMatch(/open-lines|open\/by-rm|OpenPoDialog|purchaseOrderOpenRoute/);
    expect(source).not.toMatch(/purchase\/po\/(candidates\.schema|suppliers\.schema|candidates\/(bucket|action|fragrance|general-local|general-import)\.schema)/);
  }
  expect(usePoSource).not.toMatch(/mode:\s*["']open["']|PurchaseOrderListMode|QueryPurchaseOrderOpenLinesDTO/);
  expect(querySource).not.toMatch(/PurchasePo(List|Detail|OpenByRm|OpenLines)Data/);
  expect(permissionSource).toContain('import type { PurchaseOrderCategoryDTO } from "@erp/shared"');
  expect(permissionSource).not.toMatch(/export type PurchaseOrderCategory\b|ResponsePurchaseOrderDTO\["category"\]/);
  expect(candidateSources).toContain('import type { PurchaseOrderCategoryDTO } from "@erp/shared"');
});
```

Gunakan Bun file traversal/helper yang sudah ada di `src/test/arch`; semua path berakar pada `import.meta.dir`/`import.meta.url`, bukan process cwd. Test membaca production source dan memeriksa import/export legacy, physical frontend files, canonical category imports, serta ketiadaan local/response-derived category alias dan empat dead data aliases. Jangan melarang globally semua string Open karena field Forecast dan backend tombstone valid.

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

`buckets.routes.test.ts` mengimpor kedua response schema dari canonical candidate path. Update architecture expected string. Jangan mengubah service/controller/route behavior. Setelah perubahan ini, jalankan command Step 1 lagi dan expect exit 1/no production legacy import/export match sebelum shared files dihapus.

- [ ] **Step 6: Lepaskan shared Forecast test dari Open-by-RM**

Hapus import `ResponsePurchaseOrderOpenByRmSchema/DTO` dan test yang hanya menguji schema Open aggregate. Pertahankan seluruh assertion `open_po_quantity` pada `ResponseForecastRmSchema`; field Forecast bukan compatibility shim.

- [ ] **Step 7: Delete sebelas shared files atomik**

Delete exact paths dari File Map. Jangan membuat barrel pengganti. Canonical `po.schema.ts`, `po.schema.test.ts`, `candidates/candidates.schema.ts`, dan `candidates/candidates.schema.test.ts` tetap.

- [ ] **Step 8: Jalankan post-delete zero-import scan**

Run command Step 1 lagi.

Expected: exit 1/no matches untuk import/export production compatibility/Open. Tombstone route string `/open-lines` dan `/open/by-rm`, architecture literals, dan 404 tests boleh muncul pada scan string terpisah dan **harus tetap ada**; scan import path tidak boleh memaksa tombstone dihapus.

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

- [ ] **Step 11: Commit atomik Task 9**

```bash
git add packages/shared/src/purchase/po/open-lines.schema.ts packages/shared/src/purchase/po/open-lines.schema.test.ts packages/shared/src/purchase/po/open-by-rm.schema.ts packages/shared/src/purchase/po/open-by-rm.schema.test.ts packages/shared/src/purchase/po/candidates.schema.ts packages/shared/src/purchase/po/suppliers.schema.ts packages/shared/src/purchase/po/candidates/bucket.schema.ts packages/shared/src/purchase/po/candidates/action.schema.ts packages/shared/src/purchase/po/candidates/fragrance.schema.ts packages/shared/src/purchase/po/candidates/general-local.schema.ts packages/shared/src/purchase/po/candidates/general-import.schema.ts packages/shared/src/test/purchase/po-compatibility-cleanup.test.ts packages/shared/src/forecast/rm/rm-forecast.schema.test.ts apps/web/src/test/arch/purchase-po-contract-boundary.test.ts apps/api/src/modules/application/purchase/po/suppliers/suppliers.schema.ts apps/api/src/test/arch/purchase-po-contract-boundary.test.ts apps/api/src/test/purchase/po/candidates/buckets.routes.test.ts
git commit -m "refactor(purchase): remove PO compatibility schemas"
```

### Task 10: Complete Regression Matrix dan Full Test Classification

**REQUIRED SKILL:** `frontend-testing`, `frontend-type-safety`

**Files:**
- Edit: seluruh test berstatus EDIT pada File Map
- Keep: seluruh test berstatus KEEP; hanya import/fixture canonical bila perlu
- Verify deleted: seluruh test berstatus DELETE
- Verify created: empat test berstatus ADD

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

- [ ] **Step 4: Lengkapi radio semantic assertions**

Gunakan `fireEvent.click`, `getAllByRole("radio")`, accessible legend/name, satu checked state, URL scalar, page reset, dan filter preservation. Jangan menguji browser Arrow-key algorithm, assert class Tailwind, atau assert internal state hook.

- [ ] **Step 5: Lengkapi detail/action/RBAC assertions**

Test exact category permissions untuk six leaves; create/edit/delete/order/amend/cancel/receipt/reverse/pay visibility sesuai status. DRAFT tidak menawarkan pay; CANCELLED tidak menawarkan action/dialog/print. Backend permission behavior tidak dimock sebagai security proof—hanya UI UX.

- [ ] **Step 6: Lengkapi form/error/conflict assertions**

Test numeric intermediate strings, full-form `safeParse`, invalid nested `items.0.allocations.1.allocated_qty` menampilkan RHF field error dan memblokir service tanpa unhandled `ZodError`, explicit conversion, final canonical parse, nested API field-error mapping, 400/422 field mapping, 409 fetch latest detail, dan no automatic resubmit. Test memakai `ApiClientError`, bukan legacy `ResponseError`.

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

- [ ] **Step 9: Commit test-only deltas bila Task 1–9 belum menyertakan semua matrix**

```bash
git add apps/web/src/test/purchase/po/po.service.test.ts apps/web/src/test/purchase/po/po.queries.test.ts apps/web/src/test/purchase/po/use.po.test.tsx apps/web/src/test/purchase/po/routes.test.ts apps/web/src/test/purchase/po/routes.server.test.ts apps/web/src/test/purchase/po/rbac.test.tsx apps/web/src/test/purchase/po/components/index.test.tsx apps/web/src/test/purchase/po/components/po-list.test.tsx apps/web/src/test/purchase/po/components/po-filters.test.tsx apps/web/src/test/purchase/po/components/po-status-radio.test.tsx apps/web/src/test/purchase/po/components/po-detail.test.tsx apps/web/src/test/purchase/po/components/po-actions.test.tsx apps/web/src/test/purchase/po/components/po-edit.test.tsx apps/web/src/test/purchase/po/components/po-editor.test.tsx apps/web/src/test/purchase/po/components/po-charges-editor.test.tsx apps/web/src/test/purchase/po/components/po-payment-terms.test.tsx apps/web/src/test/purchase/po/candidates/candidates.service.test.ts apps/web/src/test/purchase/po/candidates/use.candidates.test.tsx apps/web/src/test/purchase/po/candidates/routes.test.ts apps/web/src/test/forecast/rm/components/planning-columns.test.tsx apps/web/src/test/forecast/rm/components/columns.test.tsx apps/web/src/test/forecast/rm/components/index.test.tsx apps/web/src/test/arch/purchase-po-contract-boundary.test.ts packages/shared/src/test/purchase/po-compatibility-cleanup.test.ts packages/shared/src/forecast/rm/rm-forecast.schema.test.ts
git commit -m "test(purchase): cover PO frontend remediation"
```

Jika tidak ada diff test tersisa karena sudah committed bersama implementation task, jangan membuat empty commit.

### Task 11: Frontend Security Review Gate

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

### Task 12: Frontend Code Review dan Independent Whole-Branch Review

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

### Task 13: Full Verification, Documentation Decision, dan Handoff

**REQUIRED SKILL:** `verification-before-completion`, `frontend-testing`

**Files:**
- Verify: all changed files
- Modify docs only if actual behavior/reference changed: `docs/purchase/PRD.md`, `docs/purchase/business-flow.md`

- [ ] **Step 1: Fresh zero-legacy scans**

Run:

```bash
rg -n '^\s*(import|export).*purchase/po/(open-lines|open-by-rm|candidates\.schema|suppliers\.schema|candidates/(bucket|action|fragrance|general-local|general-import)\.schema)' apps/web/src apps/api/src packages/shared/src --glob '*.{ts,tsx}' --glob '!**/*.{test,spec}.{ts,tsx}' --glob '!**/test/**' --glob '!**/fixtures/**' --glob '!**/*.gen.ts'
rg -n 'OpenPoDialog|openPoRow|onOpenPo|purchaseOrderOpenRoute|usePurchaseOrderOpenLinesQuery|usePurchaseOpenByRm|listOpenLines|openByRm|PurchaseOrderListMode|PurchasePo(List|Detail|OpenByRm|OpenLines)Data' apps/web/src --glob '*.{ts,tsx}' --glob '!**/*.{test,spec}.{ts,tsx}' --glob '!**/test/**' --glob '!**/fixtures/**' --glob '!**/*.gen.ts'
rg -n 'useSearch\(\{\s*strict:\s*false|as any|z\.coerce' apps/web/src/features/purchase/po apps/web/src/app/'(application)'/purchase --glob '*.{ts,tsx}'
```

Expected: no production compatibility imports/exports and no production frontend Open symbol matches; test/spec/fixture/generated/architecture negative literals are excluded and permitted; canonical category import remains, local/response-derived category aliases and dead `PurchasePo*Data` aliases are absent; backend tombstones remain; no strict:false/as-any/coerce in production scope.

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
| Satu PO list/key + no Open factories | Task 2 menambah canonical list/detail hooks terpisah; Task 8 menghapus Open factories setelah semua consumer migrasi. |
| Enam routes + malicious normalization | Task 3: exact IDs, Draft forced, lifecycle scalar/default, loader same factory, no strict:false/cast. |
| Redirect priority/fallback | Task 3: Draft/create FRAGRANCE→IMPORT→LOCAL fallback `/purchase/po`; lifecycle fallback `/`. |
| Generic list + accessible radio/mobile | Task 4: document list reuse, native fieldset/legend/radio, semantic grouping/checked state, 44px target, dan page reset; tidak mengetes algoritme arrow browser. |
| Draft Candidates retained | Task 1 + 4: candidate category factory dan hanya mounted Draft. |
| CANCELLED six fields/no operations | Task 5: exact positive/negative RTL assertions dan early return. |
| Existing detail lifecycle preserved | Task 5 regression tests untuk non-CANCELLED/actions/edit/back route. |
| Form no wire mirrors/numeric string/shared parse | Task 6: shared-derived root/item/charge/term, full submit safeParse, nested errors, extracted mapper, explicit conversion, final canonical parse, no coerce/output derivative. |
| ApiClientError/400/422/409 | Task 2 + 6: explicit mutation type, component mapping, conflict refresh/no resubmit. |
| Remove PO Open UI/Forecast dialog | Task 4 migrates list dan deletes Open route/table/card/ETA source/tests; Task 7 removes Forecast dialog; Task 8 deletes remaining Open data symbols. Quantity/formula retained. |
| Atomic shared cleanup | Task 9: pre/post production import scan, backend import-only migration, shared/API/web gates in same commit. |
| Backend API/DB unchanged | Global Constraints + Task 9/13 regression: only supplier schema re-export/test import. Tombstones remain. |
| KEEP/EDIT/DELETE/ADD precise | File Map + Task 10. Corrected existing `planning-columns.test.tsx` to EDIT. |
| Query provider retry false/semantic RTL | Tasks 1, 3, 4, 6, dan 10. |
| Architecture no legacy imports | Task 9 creates FE/shared architecture tests with production-import exclusions and file-relative physical-absence assertions. |
| Security/frontend/independent review | Tasks 11–12. |
| Full verification/docs | Task 13. |
| Component size | Audit 388 lines; Task 6 mandatory narrow extraction and line-count gate. |
| SOP advisory statuses | Global Constraints and SOP table explicitly preserve F003/F006 advisory/warning status. |
| Placeholder scan | Lulus: tidak ada penanda pekerjaan tertunda; setiap code-writing step menunjuk exact code atau exact current line range yang dipertahankan. |
| Type consistency | Lulus: `sort_by`/`sort_order`, canonical schema exports, actual route IDs, status/category unions, and current service names audited from source. |
| Dependency consistency | Lulus: FE migrations precede shared delete; backend import-only update is in same atomic cleanup commit; no broken intermediate reference. |
