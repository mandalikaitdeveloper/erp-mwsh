# Split PO RM Candidates Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Memecah daftar RM kandidat order menjadi tiga bucket terpisah (fragrance, general local, general import), menambahkan scoped fragrance compare/add, dan mempertahankan endpoint serta kartu gabungan lama.

**Architecture:** Bucket ditentukan dari preferred supplier tiap RM (`SupplierMaterial.is_preferred = true` → `Supplier.is_fragrance` + `Supplier.source`) lewat filter Prisma nested — nol migrasi database. Scoped fragrance compare/add melakukan pemeriksaan data-level dan memakai draft capability `FRAGRANCE_ONLY`; create/replace umum menurunkan `GENERAL_ONLY`/`BOTH` dari permission caller. Frontend memakai sub-menu sidebar + halaman terpisah dengan satu komponen list bersama.

**Tech Stack:** Bun, Hono, Prisma + PostgreSQL, Zod (`@erp/shared`), TanStack Start + TanStack Query + React 19, Tailwind + shadcn/ui, `bun test` (BE + shared), Vitest + React Testing Library (FE).

---

## Konteks Sumber

- **Spec:** `docs/superpowers/specs/2026-08-29-po-candidates-split-design.md`
- **Spec pendahulu:** `docs/superpowers/specs/2026-08-14-purchase-po-rm-candidates-design.md`
- **Branch:** `feature/po-fragrance-split`

## Global Constraints

- Shared schema commit adalah satu-satunya fork point. Setelah itu BE dan FE berjalan paralel; nomor task bukan dependency lintas-track.
- Contract final memiliki **lima endpoint baru**: tiga bucket list (200), scoped fragrance compare (200), dan scoped fragrance add-to-draft (201). Endpoint candidates/compare legacy dan create/replace PO tetap hidup.
- Permission matrix final:

  | Flow/capability | Required permissions | Data scope |
  |---|---|---|
  | General bucket read | `purchase:candidates:general:read` | General local + import |
  | Fragrance bucket/compare | `purchase:candidates:fragrance:read` | Fragrance only |
  | Scoped fragrance add | `purchase:candidates:fragrance:read` + `purchase:candidates:fragrance:create` | `FRAGRANCE_ONLY`; **no `purchase:po:read` or `purchase:po:create` required** |
  | General create/replace | `purchase:po:create` | `GENERAL_ONLY` unless caller also has fragrance bundle |
  | Caller with both bundles | General bundle + fragrance read/create | `BOTH` |
  | Legacy combined list/compare | `purchase:po:read` | Existing combined flow |

- Draft authorization is enforced after deterministic transactional locks: sorted RM rows `FOR UPDATE`, sorted SupplierMaterial rows `(raw_material_id,id) FOR UPDATE`, then sorted Supplier rows `id FOR UPDATE`; replace covers old + requested RM sets. Never authorize solely from the request or UI.
- Since `d940cd3`, scoped fragrance add is serialized per `supplier_slug` by `pg_advisory_xact_lock` owned through dedicated `advisoryLockPrisma`. Its dedicated pool is capped at 5 connections per API process and the outer lock transaction times out after 30 seconds; delegated PO create/replace transactions stay on the main pool. Same-supplier additions serialize, different suppliers may proceed in parallel up to that ceiling. No table lock is used.
- Scope/classification denials return generic 403 only: `Purchase Order draft write is not permitted` or `Fragrance candidate access is not permitted`; do not reveal RM/supplier existence or classification.
- Backend gates: shared-only wire schemas/re-export, strict JSON and shared URL boundary helpers (no `z.coerce.*`), service-only Prisma, tagged typed raw SQL, transaction for cross-table writes, thin controllers, `sendSuccess`, explicit 200/201, activity log for scoped add, default-export routes, no `any`/unsafe casts, real-DB service + route/race tests.
- Frontend gates: direct `@erp/shared` imports (no mirror), explicit DTO return/mutation types, `useAction*` mutation naming, query key invalidation under `candidatesKeys.all`, no cross-feature service import, layer direction, accessible controls, and advisory ≤400-line components.
- Security: route permission and service data-scope checks are both mandatory; scoped fragrance endpoints must not require or leak legacy `poRead`; no secrets in docs/Postman.
- Deployment role assignment and manual smoke are operational evidence and remain unchecked unless actually performed.

### Backend SOP Compliance

| Rule (ID) | Applies? | Plan gate/evidence |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | Tasks 2/4–6 and scoped action contract use shared schemas; BE schema modules only re-export. |
| Schema 4-pair + Iron Law (R005) | yes | Named base contracts retained; PO route bodies derive with `.pick()`/`.required()`, no create/update schema exports. |
| Mutation handler logActivity (R002) | yes | Scoped add controller logs CREATE; PO create/replace logging remains. |
| ≥2 mutations → $transaction (R003) | yes | PO draft mutations transactional; scope/lock protocol documented above. |
| Single mutation try/catch (R007) | N/A | No standalone single DB mutation is introduced. |
| ApiResponse not c.json (R004) | yes | Controllers use `sendSuccess`; add is 201. |
| Route default export (R006) | yes | Every bucket/scoped route default-exports Hono. |
| DB-isolation — only service touches prisma (D1) | yes | Tasks 3–8 keep Prisma in services/tests only. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | Canonical modules and route→controller→service direction; no repository/cross-feature service. |
| Index design (backend-database) | N/A | No DB shape change; existing indexed relations are used. |
| Raw SQL safety (backend-service §B) | yes | Lock SQL is tagged/typed, uses `Prisma.join`, deterministic order, and transaction client. |
| HTTP status codes (backend-controller-routes) | yes | Reads 200, scoped add 201, validation 400, scope/permission 403. |
| Type safety (R001) | yes | Concrete DTOs, typed raw rows, `Prisma.TransactionClient`; no `any`/double assertions. |
| No z.coerce.* (R009/F007) | yes | Strict JSON schemas and `zQueryNumber` URL helper only. |
| Testing — unit + integration | yes | Bucket partition, 200/403, capability matrix, generic 403, lock/race, scoped add/compare and 201 tests required. |
| Import pipeline | N/A | No import pipeline. |
| Export CSV | N/A | No export endpoint. |

### Frontend SOP Compliance

| Rule (ID) | Applies? | Plan gate/evidence |
|---|---|---|
| Type safety (F001) | yes | Concrete shared DTOs/PermissionKey; no `any` or unsafe escape hatch. |
| Return type `unknown` (F006) | yes | Services/actions return candidate, compare, or PO DTOs. |
| Mutation-hook naming (F002) | yes | Scoped add uses `useAction*`. |
| Component ≤400 lines (F003, advisory) | yes | Shared list/dialog split remains below ceiling. |
| useMutation explicit generic (F004) | yes | Scoped add action has response/error/request generics. |
| No schema mirror (F005, BLOCKING) | yes | Tasks import contracts directly from `@erp/shared`. |
| No z.coerce.* (F007, BLOCKING) | yes | Form boundary conversion precedes strict action parse. |
| No cross-feature .service.ts import (FS1) | yes | Candidate feature owns candidate transport. |
| Layer direction (FL1-FL3) | yes | schema → service → queries → hooks → components/routes. |
| Leaf-prefix naming (FN1) | yes | Existing leaf-local candidate names are retained. |

## File Structure

### Fase 1 — Gate (`packages/shared`)

| File | Status | Tanggung jawab |
|---|---|---|
| `packages/shared/src/rbac/permissions.ts` | ubah | +3 leaf di grup `purchase`: `candidatesGeneralRead`, `candidatesFragranceRead`, `candidatesFragranceCreate` |
| `packages/shared/src/rbac/permissions.test.ts` | ubah | Assert ketiga leaf baru terpetakan ke key yang benar dan terdaftar di registry |
| `packages/shared/src/purchase/po/candidates/bucket.schema.ts` | baru | Re-export query schema base + `ResponsePurchaseRmCandidateBucketSchema` (base `.extend()` dengan `supplier_slug`/`supplier_name`/`source`) |
| `packages/shared/src/purchase/po/candidates/bucket.schema.test.ts` | baru | Test parse query + parse response bucket, dan penolakan `source` di luar enum |

### Fase 2 — Backend (`apps/api`)

| File | Status | Tanggung jawab |
|---|---|---|
| `apps/api/src/modules/application/purchase/po/candidates/candidates.bucket.service.ts` | baru | DB service D1-consistent `listCandidatesForSupplierWhere(query, supplierWhere)` — periode + exclusion PO aktif + preferred-supplier join + mapping |
| `apps/api/src/modules/application/purchase/po/candidates/fragrance/fragrance.schema.ts` | baru | Re-export shared bucket schema |
| `apps/api/src/modules/application/purchase/po/candidates/fragrance/fragrance.service.ts` | baru | Bucket list + locked scoped compare/add; delegated draft write memakai `FRAGRANCE_ONLY` |
| `apps/api/src/modules/application/purchase/po/candidates/fragrance/fragrance.controller.ts` | baru | List/compare 200; scoped add + activity log 201 |
| `apps/api/src/modules/application/purchase/po/candidates/fragrance/fragrance.route.ts` | baru | Bucket + scoped compare (read) + scoped add (read+create) |
| `apps/api/src/modules/application/purchase/po/candidates/general-local/general-local.{schema,service,controller,route}.ts` | baru | Idem, predikat `{ is_fragrance: false, source: "LOCAL" }`, perm `purchase:candidates:general:read` |
| `apps/api/src/modules/application/purchase/po/candidates/general-import/general-import.{schema,service,controller,route}.ts` | baru | Idem, predikat `{ is_fragrance: false, source: "IMPORT" }`, perm `purchase:candidates:general:read` |
| `apps/api/src/modules/application/purchase/po/po.route.ts` | ubah | Mount 3 sub-route di `/candidates/fragrance`, `/candidates/general/local`, `/candidates/general/import` |
| `apps/api/src/test/purchase/po/candidates/fragrance/fragrance.service.test.ts` | baru | Unit test bucket fragrance (termasuk supplier fragrance ber-`source: "IMPORT"`) |
| `apps/api/src/test/purchase/po/candidates/general-local/general-local.service.test.ts` | baru | Unit test bucket general local |
| `apps/api/src/test/purchase/po/candidates/general-import/general-import.service.test.ts` | baru | Unit test bucket general import |
| `apps/api/src/test/purchase/po/candidates/buckets.routes.test.ts` | baru | Integration 200/403 ketiga route + isolasi perm general vs fragrance |
| `apps/api/src/test/purchase/po/candidates/buckets.invariant.test.ts` | baru | Penjaga invarian: jumlah 3 bucket == jumlah endpoint candidates lama |

### Fase 3 — Frontend (`apps/web`)

| File | Status | Tanggung jawab |
|---|---|---|
| `apps/web/src/features/purchase/po/candidates/candidates.service.ts` | ubah | +3 fungsi list bucket |
| `apps/web/src/features/purchase/po/candidates/candidates.queries.ts` | ubah | +dimensi `bucket` pada `candidatesKeys` (di bawah `all`) + 3 queryOptions |
| `apps/web/src/features/purchase/po/candidates/use.candidates.ts` | ubah | +3 hook tipis |
| `apps/web/src/features/purchase/po/candidates/components/candidates-list.tsx` | baru | Komponen list bersama (row/loading/empty/error + dialog), props `title`/`subtitle`/query result/`readPerm`/`createPerm` |
| `apps/web/src/features/purchase/po/candidates/components/candidates-card.tsx` | ubah | Refactor jadi pemakai `candidates-list.tsx`; perilaku dan perm tidak berubah |
| `apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx` | ubah | `scope` memilih general/legacy atau scoped fragrance compare/add; `createPerm` tetap gate UI |
| `apps/web/src/app/(application)/purchase/candidates/fragrance/index.tsx` | baru | Route + guard `candidatesFragranceRead` |
| `apps/web/src/app/(application)/purchase/candidates/general-local/index.tsx` | baru | Route + guard `candidatesGeneralRead` |
| `apps/web/src/app/(application)/purchase/candidates/general-import/index.tsx` | baru | Route + guard `candidatesGeneralRead` |
| `apps/web/src/routeTree.gen.ts` | ubah (generated) | Regenerasi wajib, file tracked di git |
| `apps/web/src/components/layout/sidebar.config.ts` | ubah | Grup anak "RM Perlu Diorder" di dalam grup "Purchase" |
| `scripts/parity/allowlist.ts` | ubah | +`"(application)/purchase/candidates"` — wajib, lihat Task 13 |
| `apps/web/src/test/purchase/po/candidates/components/candidates-list.test.tsx` | baru | Test komponen list (mock di layer `apiFetch`) |
| `apps/web/src/test/purchase/po/candidates/routes.test.ts` | baru | Test route guard ketiga halaman |

---

## Catatan Global yang Wajib Dibaca Sebelum Mulai

1. **Branch:** semua task dieksekusi di `feature/po-fragrance-split`. Jangan pindah branch.
2. **Package manager:** `bun` saja. Tidak ada `npm`/`yarn`/`pnpm`/`node`.
3. **Perintah test:**
   - shared: `bun test <path>` dari `packages/shared`
   - backend: `bun test <path>` dari `apps/api`
   - frontend: `bunx vitest run <path>` dari `apps/web`
4. **Sequencing:** Fase 1 (Task 1–2) **memblokir** Fase 2 dan Fase 3. Setelah commit Fase 1, Task 3–8 (BE) dan Task 9–13 (FE) boleh jalan paralel.
5. **`packages/shared` melarang `z.coerce.*`** — rule konvensi `r009-no-coerce` (`packages/shared/scripts/conventions/r009-no-coerce.ts`). Pakai `zQueryNumber` dari `../../lib/boundary.js`. Di plan ini kita tidak menulis parser angka baru sama sekali (query schema di-reexport apa adanya), jadi rule ini otomatis aman — jangan tergoda menambah `z.coerce`.
6. **Export map `packages/shared/package.json` sudah wildcard** (`"./*": "./src/*.ts"`), jadi file baru `src/purchase/po/candidates/bucket.schema.ts` langsung bisa diimport sebagai `@erp/shared/purchase/po/candidates/bucket.schema`. **Tidak ada barrel yang perlu diupdate.**
7. **Pre-commit hook (`lefthook.yml`)** menjalankan `bun scripts/check-parity.ts --strict` dan `bunx turbo run check --filter=...[HEAD]`. Kalau hook gagal, **perbaiki penyebabnya, jangan `--no-verify`**.

---

## Task 1 — RBAC permission keys (GATE)

**REQUIRED SKILL:** `rbac-permissions`, `backend-type-safety`, `frontend-type-safety`, `backend-testing`

Tiga leaf baru di grup `purchase`. Isi grup `purchase` saat ini (`packages/shared/src/rbac/permissions.ts` baris 97–103):

```ts
  purchase: {
    poRead: { key: "purchase:po:read", description: "Lihat daftar, detail, dan Open PO" },
    poCreate: { key: "purchase:po:create", description: "Buat dan edit draft Purchase Order" },
    poDelete: { key: "purchase:po:delete", description: "Hapus draft Purchase Order" },
    poOrder: { key: "purchase:po:order", description: "Order, amend, dan cancel Purchase Order" },
    receiptCreate: { key: "purchase:receipt:create", description: "Catat penerimaan Purchase Order" },
    receiptReverse: { key: "purchase:receipt:reverse", description: "Reverse penerimaan Purchase Order" },
```

### Steps

- [ ] **1.1 — Tulis test yang gagal.** Tambahkan blok berikut di akhir `packages/shared/src/rbac/permissions.test.ts`. Gaya mengikuti test yang sudah ada di file itu (`expect(PERMISSIONS.supplier.fragranceRead).toBe("supplier:fragrance:read")` pada baris 13, dan pola `isValidPermissionKey` + `getAllPermissionKeys` pada baris 34–37).

```ts
test("PERMISSIONS exposes every purchase candidates bucket permission leaf", () => {
  expect(PERMISSIONS.purchase.candidatesGeneralRead).toBe("purchase:candidates:general:read");
  expect(PERMISSIONS.purchase.candidatesFragranceRead).toBe("purchase:candidates:fragrance:read");
  expect(PERMISSIONS.purchase.candidatesFragranceCreate).toBe("purchase:candidates:fragrance:create");
});

test("purchase candidates bucket permission keys are registered", () => {
  const keys = getAllPermissionKeys();
  for (const key of [
    "purchase:candidates:general:read",
    "purchase:candidates:fragrance:read",
    "purchase:candidates:fragrance:create",
  ]) {
    expect(isValidPermissionKey(key)).toBe(true);
    expect(keys).toContain(key);
  }
});

test("purchase candidates permissions carry their catalog descriptions", () => {
  expect(getAllPermissions()).toEqual(expect.arrayContaining([
    { key: "purchase:candidates:general:read", description: "Lihat RM kandidat order general (local & import)", module: "purchase" },
    { key: "purchase:candidates:fragrance:read", description: "Lihat RM kandidat order fragrance", module: "purchase" },
    { key: "purchase:candidates:fragrance:create", description: "Buat PO dari RM kandidat fragrance", module: "purchase" },
  ]));
});
```

- [ ] **1.2 — Jalankan test, harap FAIL.** Dari `packages/shared`:

```bash
bun test src/rbac/permissions.test.ts
```

Expected output: 3 test baru gagal. Pesan tipikal: `Property 'candidatesGeneralRead' does not exist` (TypeScript) dan/atau `expect(received).toBe(expected) ... received: undefined`. Test lama tetap lulus.

- [ ] **1.3 — Implementasi minimal.** Di `packages/shared/src/rbac/permissions.ts`, ganti blok grup `purchase` (baris 97–104) menjadi:

```ts
  purchase: {
    poRead: { key: "purchase:po:read", description: "Lihat daftar, detail, dan Open PO" },
    poCreate: { key: "purchase:po:create", description: "Buat dan edit draft Purchase Order" },
    poDelete: { key: "purchase:po:delete", description: "Hapus draft Purchase Order" },
    poOrder: { key: "purchase:po:order", description: "Order, amend, dan cancel Purchase Order" },
    receiptCreate: { key: "purchase:receipt:create", description: "Catat penerimaan Purchase Order" },
    receiptReverse: { key: "purchase:receipt:reverse", description: "Reverse penerimaan Purchase Order" },
    candidatesGeneralRead: { key: "purchase:candidates:general:read", description: "Lihat RM kandidat order general (local & import)" },
    candidatesFragranceRead: { key: "purchase:candidates:fragrance:read", description: "Lihat RM kandidat order fragrance" },
    candidatesFragranceCreate: { key: "purchase:candidates:fragrance:create", description: "Buat PO dari RM kandidat fragrance" },
  },
```

- [ ] **1.4 — Jalankan test, harap PASS.** Dari `packages/shared`:

```bash
bun test src/rbac/permissions.test.ts
```

Expected output: semua test di file itu lulus (`0 fail`).

### Catatan rollout (tidak ada perubahan kode)

Registry shared membuat key tersedia bagi IAM. Assignment Position non-sistem tetap operasi deployment manual: buyer fragrance menerima read+create fragrance (tanpa `poRead`), sedangkan buyer general menerima general-read + `poRead` + `poCreate`. Dokumen ini tidak mengklaim seed maupun assignment tersebut sudah dijalankan.

---

## Task 2 — Shared response schema untuk bucket (GATE)

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `frontend-type-safety`, `backend-testing`

### Keputusan desain — satu file schema, bukan tiga

Spec §6 telah direkonsiliasi ke satu file karena ketiga bucket punya **bentuk response yang identik byte-for-byte** — field `supplier_slug`, `supplier_name`, `source` yang sama, dari base yang sama. Pembeda antar bucket ada di **predikat query di backend**, bukan di bentuk data.

Konsekuensi: satu file `bucket.schema.ts` + satu file test, di-reexport oleh ketiga schema backend.

### Steps

- [ ] **2.1 — Tulis test yang gagal.** Buat file baru `packages/shared/src/purchase/po/candidates/bucket.schema.test.ts`. Pola mengikuti `packages/shared/src/purchase/po/candidates.schema.test.ts` yang sudah ada.

```ts
import { describe, expect, test } from "bun:test";
import {
  QueryPurchaseRmCandidateSchema,
  ResponsePurchaseRmCandidateBucketSchema,
} from "./bucket.schema.js";

describe("candidates bucket schema", () => {
  test("re-exports the base query schema unchanged", () => {
    expect(QueryPurchaseRmCandidateSchema.parse({})).toEqual({});
    expect(QueryPurchaseRmCandidateSchema.parse({ month: "8", year: "2026" })).toEqual({
      month: 8,
      year: 2026,
    });
    expect(() => QueryPurchaseRmCandidateSchema.parse({ month: 13 })).toThrow();
  });

  test("ResponsePurchaseRmCandidateBucketSchema parses a full row with supplier fields", () => {
    const row = {
      rm_slug: "rm-a",
      rm_code: "RM-A",
      rm_name: "RM A",
      uom: "KG",
      month: 8,
      year: 2026,
      approved_qty: 100,
      supplier_slug: "sup-a",
      supplier_name: "Supplier A",
      source: "LOCAL",
    };
    expect(ResponsePurchaseRmCandidateBucketSchema.parse(row)).toEqual(row);
  });

  test("ResponsePurchaseRmCandidateBucketSchema accepts IMPORT as a source", () => {
    const row = {
      rm_slug: "rm-b",
      rm_code: null,
      rm_name: "RM B",
      uom: null,
      month: 8,
      year: 2026,
      approved_qty: 5,
      supplier_slug: "sup-b",
      supplier_name: "Supplier B",
      source: "IMPORT",
    };
    expect(ResponsePurchaseRmCandidateBucketSchema.parse(row)).toEqual(row);
  });

  test("ResponsePurchaseRmCandidateBucketSchema rejects an unknown source", () => {
    expect(() =>
      ResponsePurchaseRmCandidateBucketSchema.parse({
        rm_slug: "rm-c",
        rm_code: null,
        rm_name: "RM C",
        uom: null,
        month: 8,
        year: 2026,
        approved_qty: 1,
        supplier_slug: "sup-c",
        supplier_name: "Supplier C",
        source: "OFFSHORE",
      }),
    ).toThrow();
  });

  test("ResponsePurchaseRmCandidateBucketSchema requires the supplier fields", () => {
    expect(() =>
      ResponsePurchaseRmCandidateBucketSchema.parse({
        rm_slug: "rm-d",
        rm_code: null,
        rm_name: "RM D",
        uom: null,
        month: 8,
        year: 2026,
        approved_qty: 1,
      }),
    ).toThrow();
  });
});
```

- [ ] **2.2 — Jalankan test, harap FAIL.** Dari `packages/shared`:

```bash
bun test src/purchase/po/candidates/bucket.schema.test.ts
```

Expected output: gagal saat resolusi modul — `Cannot find module './bucket.schema.js'` (file implementasi belum ada). `0 pass`.

- [ ] **2.3 — Implementasi minimal.** Buat file baru `packages/shared/src/purchase/po/candidates/bucket.schema.ts`.

Verifikasi path relatif dari lokasi file baru (`packages/shared/src/purchase/po/candidates/`):
- base schema di `packages/shared/src/purchase/po/candidates.schema.ts` → naik 1 level → `../candidates.schema.js`
- enums di `packages/shared/src/enums.ts` → naik 3 level (`candidates/` → `po/` → `purchase/` → `src/`) → `../../../enums.js`

```ts
import { z } from "zod";
import { SupplierSource } from "../../../enums.js";
import {
  QueryPurchaseRmCandidateSchema,
  ResponsePurchaseRmCandidateSchema,
} from "../candidates.schema.js";

/**
 * Query contract for every candidates bucket. Re-exported from the base
 * schema verbatim — bucket selection lives in the route path, not in the
 * query string, so duplicating the shape here would only invite drift.
 */
export {
  QueryPurchaseRmCandidateSchema,
  type QueryPurchaseRmCandidateDTO,
} from "../candidates.schema.js";

/**
 * Response row for a bucketed candidates list: the base candidate row plus the
 * RM's preferred supplier. One schema serves all three buckets — their shapes
 * are identical; only the backend supplier predicate differs.
 */
export const ResponsePurchaseRmCandidateBucketSchema =
  ResponsePurchaseRmCandidateSchema.extend({
    supplier_slug: z.string(),
    supplier_name: z.string(),
    source: z.enum(SupplierSource),
  });
export type ResponsePurchaseRmCandidateBucketDTO = z.infer<
  typeof ResponsePurchaseRmCandidateBucketSchema
>;
```

- [ ] **2.4 — Jalankan test, harap PASS.** Dari `packages/shared`:

```bash
bun test src/purchase/po/candidates/bucket.schema.test.ts
```

Expected output: 5 test lulus, `0 fail`.

- [ ] **2.5 — Jalankan gate paket shared.** Dari `packages/shared`:

```bash
bun run gate
```

Expected output: `check:conventions` melaporkan 0 error (khususnya R009 no-coerce), `tsc --noEmit` selesai tanpa output, lalu seluruh `bun test` di paket lulus.

- [ ] **2.6 — Commit Fase 1 (GATE).** Dari root repo:

```bash
git add packages/shared/src/rbac/permissions.ts packages/shared/src/rbac/permissions.test.ts packages/shared/src/purchase/po/candidates/bucket.schema.ts packages/shared/src/purchase/po/candidates/bucket.schema.test.ts
git commit -m "feat(shared): permission key dan schema bucket RM candidates"
```

Expected output: commit dibuat, lefthook `parity` + `check-affected` lulus.

> **GATE.** Commit ini memblokir Fase 2 dan Fase 3. Setelah commit ini masuk, Task 3–8 (backend) dan Task 9–13 (frontend) boleh dikerjakan paralel — keduanya hanya butuh schema ini untuk meng-compile, bukan satu sama lain.

---

## Task 3 — DB service bersama backend (D1-consistent)

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

Tambahkan DB service `candidates.bucket.service.ts` yang memuat logika periode + exclusion PO aktif + mapping untuk bucket dan menerima predikat supplier. Nama `.service.ts` menegaskan ownership Prisma sesuai D1: hanya service layer yang mengakses database.

**Endpoint lama tidak boleh berubah perilakunya.** `listCandidates` di `candidates.service.ts` masih dipakai kartu ringkasan di `/purchase/draft`, dan endpoint lama merespons dengan bentuk base (tanpa field supplier). Karena itu helper ini **ditambahkan sebagai file terpisah** dan `candidates.service.ts` **tidak disentuh sama sekali** — tidak ada refactor yang berisiko mengubah perilaku endpoint lama. Duplikasi yang tersisa hanya blok `where` periode/exclusion, dan itu sengaja: menggabungkannya berarti menambah percabangan opsional di jalur produksi yang sudah stabil, dengan imbalan yang tidak sepadan. Task 8 memasang test invarian yang mengunci kedua jalur agar tetap konsisten.

Verifikasi path relatif dari `apps/api/src/modules/application/purchase/po/candidates/`: menuju `apps/api/src/config/` perlu naik 5 level (`candidates/` → `po/` → `purchase/` → `application/` → `modules/` → `src/`) → `../../../../../config/prisma.js`. Sama dengan `candidates.service.ts` baris 1.

### Steps

- [ ] **3.1 — Tulis DB service.** Buat file baru `apps/api/src/modules/application/purchase/po/candidates/candidates.bucket.service.ts`.

Gaya wajib (mengikuti `apps/api/src/modules/application/purchase/po/suppliers/suppliers.service.ts`): `deleted_at: null` di root dan di relasi, `select` pada relasi nested, Decimal dikonversi `.toNumber()` (nullable → `?.toNumber() ?? null`), dan return selalu lewat `Schema.array().parse(...)`.

```ts
import type { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import {
  ResponsePurchaseRmCandidateBucketSchema,
  type QueryPurchaseRmCandidateDTO,
  type ResponsePurchaseRmCandidateBucketDTO,
} from "@erp/shared/purchase/po/candidates/bucket.schema";

const MAX_CANDIDATES = 500; // ponytail: fixed capacity, mirrors candidates.service.ts; add pagination when a single bucket can exceed one selection view.

/**
 * Shared query for every candidates bucket: approved RM Work Orders for the
 * period, minus RMs that already sit on an active PO in that period, joined to
 * the RM's preferred supplier. The ONLY thing a bucket varies is
 * `supplierWhere` — the predicate applied to that preferred supplier.
 *
 * Callers pass e.g. `{ is_fragrance: true }` or
 * `{ is_fragrance: false, source: "IMPORT" }`.
 */
export const listCandidatesForSupplierWhere = async (
  query: QueryPurchaseRmCandidateDTO,
  supplierWhere: Prisma.SupplierWhereInput,
): Promise<ResponsePurchaseRmCandidateBucketDTO[]> => {
  const now = new Date();
  const month = query.month ?? now.getMonth() + 1;
  const year = query.year ?? now.getFullYear();

  const rows = await prisma.rMWorkOrder.findMany({
    where: {
      status: "APPROVED",
      month,
      year,
      rm: {
        deleted_at: null,
        purchase_order_items: {
          none: {
            po: {
              status: { in: ["DRAFT", "ORDERED", "PARTIALLY_RECEIVED"] },
              po_date: {
                gte: new Date(Date.UTC(year, month - 1, 1)),
                lt: new Date(Date.UTC(year, month, 1)),
              },
            },
          },
        },
        supplier_materials: {
          some: { is_preferred: true, supplier: { deleted_at: null, ...supplierWhere } },
        },
      },
    },
    include: {
      rm: {
        include: {
          unit: true,
          supplier_materials: {
            where: { is_preferred: true, supplier: { deleted_at: null } },
            take: 1,
            select: { supplier: { select: { slug: true, name: true, source: true } } },
          },
        },
      },
    },
    orderBy: { rm: { name: "asc" } },
    take: MAX_CANDIDATES,
  });

  return ResponsePurchaseRmCandidateBucketSchema.array().parse(
    rows.flatMap((row) => {
      // `where` already guarantees a preferred supplier exists, but the nested
      // `include` filter is evaluated separately — keep the row-level guard so a
      // future divergence drops the row instead of throwing on undefined.
      const preferred = row.rm.supplier_materials[0];
      if (!preferred) return [];
      return [{
        rm_slug: row.rm.slug,
        rm_code: row.rm.barcode,
        rm_name: row.rm.name,
        uom: row.rm.unit?.name ?? null,
        month: row.month,
        year: row.year,
        approved_qty: row.quantity.toNumber(),
        supplier_slug: preferred.supplier.slug,
        supplier_name: preferred.supplier.name,
        source: preferred.supplier.source,
      }];
    }),
  );
};
```

- [ ] **3.2 — Typecheck helper.** Dari `apps/api`:

```bash
bun run typecheck
```

Expected output: `tsc --noEmit` selesai tanpa output (exit 0). Kalau `@erp/shared/purchase/po/candidates/bucket.schema` tidak resolve, artinya commit Fase 1 belum ada di working tree — hentikan dan selesaikan Task 1–2 dulu.

- [ ] **3.3 — Verifikasi endpoint lama tetap hijau.** Dari `apps/api`:

```bash
bun test src/test/purchase/po/candidates/
```

Expected output: seluruh test di `candidates.service.test.ts` (5 test) dan `candidates.routes.test.ts` (2 test) lulus, `0 fail`. Ini membuktikan `listCandidates` lama tidak tersentuh.

- [ ] **3.4 — Commit.**

```bash
git add apps/api/src/modules/application/purchase/po/candidates/candidates.bucket.service.ts
git commit -m "feat(purchase): helper query RM candidates per predikat supplier"
```

Expected output: commit dibuat, hook lulus.

---

## Task 4 — Bucket `fragrance` (backend)

**REQUIRED SKILL:** `backend-schema-dto`, `backend-service`, `backend-controller-routes`, `backend-testing`, `backend-type-safety`, `rbac-permissions`

Final scope for this task also includes `GET /:rm_slug/suppliers` and `POST /:rm_slug/add-to-draft`. Both require fragrance-read; POST additionally requires fragrance-create, logs activity, returns 201, and delegates draft writes with `FRAGRANCE_ONLY`. Scope checks use locked active RM/preferred-supplier classification and generic 403 responses.

> **Final-contract override for the historical steps below:** the list-only snippets in 4.3–4.7 are incomplete. The implemented route/service/controller must include the two scoped endpoints and behavior in the preceding paragraph; do not execute those snippets as a full-file replacement.

Path relatif yang berlaku untuk **semua file di** `apps/api/src/modules/application/purchase/po/candidates/fragrance/` — direktori ini satu level lebih dalam dari `suppliers/`, jadi setiap `../` di `suppliers.controller.ts`/`suppliers.route.ts` bertambah satu: menuju `apps/api/src/lib/` dan `apps/api/src/middleware/` perlu **6** level (`fragrance/` → `candidates/` → `po/` → `purchase/` → `application/` → `modules/` → `src/`).

### Steps

- [ ] **4.1 — Tulis test service yang gagal.** Buat file baru `apps/api/src/test/purchase/po/candidates/fragrance/fragrance.service.test.ts`.

Path relatif dari `apps/api/src/test/purchase/po/candidates/fragrance/`: menuju `apps/api/src/` perlu naik **5** level (`fragrance/` → `candidates/` → `po/` → `purchase/` → `test/` → `src/`). Jadi `../../../../../config/prisma.js` dan `../../../../../modules/...`.

Fakta test yang berlaku untuk seluruh test backend di plan ini:
- **Tidak ada helper factory.** Data dibuat manual via `prisma.*.create()` di dalam `beforeEach`.
- **`resetDatabase()` TIDAK dipanggil per-file.** Sudah global lewat `apps/api/bunfig.toml` (`preload = ["./src/test/preload.ts"]`) yang menjalankannya di `beforeAll`/`afterAll` proses.
- **Tiap file punya `cleanup()` sendiri**, scoped ke prefix file itu, dipanggil di `beforeEach` **dan** `afterEach`.
- **`rawMaterial.id` di-set manual sama dengan slug**, supaya `prisma.rMWorkOrder.deleteMany({ where: { rm_id: { startsWith: SLUG_PREFIX } } })` bisa menyaring berdasarkan prefix.
- Pakai `test(...)`, **bukan** `it(...)`.
- Import service pakai **path relatif ber-`.js`**, bukan alias.

```ts
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../../config/prisma.js";
import { listFragranceCandidates } from "../../../../../modules/application/purchase/po/candidates/fragrance/fragrance.service.js";

const PREFIX = "RM-FRG-SVC-";
const SLUG_PREFIX = "rm-frg-svc-";
const ACTOR = "fragrance-svc@test.local";

const RM_FRAGRANCE_LOCAL = `${SLUG_PREFIX}frg-local`;
const RM_FRAGRANCE_IMPORT = `${SLUG_PREFIX}frg-import`;
const RM_GENERAL_LOCAL = `${SLUG_PREFIX}gen-local`;
const RM_GENERAL_IMPORT = `${SLUG_PREFIX}gen-import`;

const cleanup = async (): Promise<void> => {
  await prisma.supplierMaterial.deleteMany({
    where: {
      OR: [
        { raw_material: { slug: { startsWith: SLUG_PREFIX } } },
        { supplier: { slug: { startsWith: SLUG_PREFIX } } },
      ],
    },
  });
  await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { startsWith: SLUG_PREFIX } } });
  await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
  await prisma.supplier.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
  await prisma.unit.deleteMany({ where: { slug: `${SLUG_PREFIX}kg` } });
};

/** Creates one RM + one preferred supplier in the requested bucket + one APPROVED work order. */
const seedPair = async (
  key: string,
  options: { is_fragrance: boolean; source: "LOCAL" | "IMPORT"; unitId?: number },
): Promise<void> => {
  const rm = await prisma.rawMaterial.create({
    data: {
      id: key,
      slug: key,
      barcode: `${PREFIX}${key}`,
      name: `RM ${key}`,
      unit_id: options.unitId,
      is_others: false,
      updated_by: ACTOR,
    },
  });
  const supplier = await prisma.supplier.create({
    data: {
      code: `FRG-${key}`.slice(0, 15),
      slug: `${SLUG_PREFIX}sup-${key}`,
      name: `Supplier ${key}`,
      source: options.source,
      currency: options.source === "IMPORT" ? "USD" : "IDR",
      is_fragrance: options.is_fragrance,
      updated_by: ACTOR,
    },
  });
  await prisma.supplierMaterial.create({
    data: {
      supplier_id: supplier.id,
      raw_material_id: rm.id,
      unit_price: 1000,
      min_buy: 1,
      lead_time: 7,
      is_preferred: true,
    },
  });
  await prisma.rMWorkOrder.create({
    data: {
      rm_id: rm.id,
      month: 8,
      year: 2026,
      quantity: 25,
      status: "APPROVED",
      approved_by: ACTOR,
      approved_at: new Date(),
      created_by: ACTOR,
    },
  });
};

beforeEach(async () => {
  await cleanup();
  const unit = await prisma.unit.create({ data: { slug: `${SLUG_PREFIX}kg`, name: "KG" } });
  await seedPair(RM_FRAGRANCE_LOCAL, { is_fragrance: true, source: "LOCAL", unitId: unit.id });
  await seedPair(RM_FRAGRANCE_IMPORT, { is_fragrance: true, source: "IMPORT" });
  await seedPair(RM_GENERAL_LOCAL, { is_fragrance: false, source: "LOCAL" });
  await seedPair(RM_GENERAL_IMPORT, { is_fragrance: false, source: "IMPORT" });
});

afterEach(cleanup);

describe("fragrance candidates service", () => {
  test("includes an RM whose preferred supplier is fragrance", async () => {
    const rows = await listFragranceCandidates({ month: 8, year: 2026 });
    const row = rows.find((candidate) => candidate.rm_slug === RM_FRAGRANCE_LOCAL);

    expect(row).toMatchObject({
      rm_slug: RM_FRAGRANCE_LOCAL,
      rm_code: `${PREFIX}${RM_FRAGRANCE_LOCAL}`,
      uom: "KG",
      month: 8,
      year: 2026,
      approved_qty: 25,
      supplier_slug: `${SLUG_PREFIX}sup-${RM_FRAGRANCE_LOCAL}`,
      supplier_name: `Supplier ${RM_FRAGRANCE_LOCAL}`,
      source: "LOCAL",
    });
  });

  test("includes a fragrance supplier with source IMPORT (fragrance never filters on source)", async () => {
    const rows = await listFragranceCandidates({ month: 8, year: 2026 });
    const row = rows.find((candidate) => candidate.rm_slug === RM_FRAGRANCE_IMPORT);

    expect(row).toBeDefined();
    expect(row?.source).toBe("IMPORT");
  });

  test("excludes RMs whose preferred supplier is general (local or import)", async () => {
    const rows = await listFragranceCandidates({ month: 8, year: 2026 });

    expect(rows.find((candidate) => candidate.rm_slug === RM_GENERAL_LOCAL)).toBeUndefined();
    expect(rows.find((candidate) => candidate.rm_slug === RM_GENERAL_IMPORT)).toBeUndefined();
  });

  test("excludes a different period", async () => {
    const rows = await listFragranceCandidates({ month: 1, year: 2026 });

    expect(rows.find((candidate) => candidate.rm_slug === RM_FRAGRANCE_LOCAL)).toBeUndefined();
  });
});
```

- [ ] **4.2 — Jalankan test, harap FAIL.** Dari `apps/api`:

```bash
bun test src/test/purchase/po/candidates/fragrance/fragrance.service.test.ts
```

Expected output: gagal saat resolusi modul — `Cannot find module '.../candidates/fragrance/fragrance.service.js'`. `0 pass`.

- [ ] **4.3 — Buat schema.** File baru `apps/api/src/modules/application/purchase/po/candidates/fragrance/fragrance.schema.ts` — satu baris, pola dari `apps/api/src/modules/application/purchase/po/suppliers/suppliers.schema.ts`:

```ts
export * from "@erp/shared/purchase/po/candidates/bucket.schema";
```

- [ ] **4.4 — Buat service.** File baru `apps/api/src/modules/application/purchase/po/candidates/fragrance/fragrance.service.ts`:

```ts
import { listCandidatesForSupplierWhere } from "../candidates.bucket.service.js";
import type {
  QueryPurchaseRmCandidateDTO,
  ResponsePurchaseRmCandidateBucketDTO,
} from "./fragrance.schema.js";

/**
 * RMs whose preferred supplier is a fragrance supplier. Deliberately does NOT
 * filter on `source`: a fragrance supplier belongs to this bucket whether it is
 * LOCAL or IMPORT (spec §4.1).
 */
export const listFragranceCandidates = (
  query: QueryPurchaseRmCandidateDTO,
): Promise<ResponsePurchaseRmCandidateBucketDTO[]> =>
  listCandidatesForSupplierWhere(query, { is_fragrance: true });
```

- [ ] **4.5 — Buat controller.** File baru `apps/api/src/modules/application/purchase/po/candidates/fragrance/fragrance.controller.ts`. Pola dari `suppliers.controller.ts` (`getValidated<DTO>(c, "query")` → `import * as xService` → `sendSuccess(c, data, 200)`), dengan path naik **6** level:

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../../../lib/api.response.js";
import { getValidated } from "../../../../../../lib/validator.js";
import type { QueryPurchaseRmCandidateDTO } from "./fragrance.schema.js";
import * as fragranceService from "./fragrance.service.js";

export const listFragranceCandidatesHandler = async (c: Context) => {
  const query = getValidated<QueryPurchaseRmCandidateDTO>(c, "query");
  const data = await fragranceService.listFragranceCandidates(query);

  return sendSuccess(c, data, 200);
};
```

- [ ] **4.6 — Buat route.** File baru `apps/api/src/modules/application/purchase/po/candidates/fragrance/fragrance.route.ts`:

```ts
import { Hono } from "hono";
import { validate } from "../../../../../../lib/validator.js";
import { requirePerm } from "../../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../../types/index.js";
import { QueryPurchaseRmCandidateSchema } from "./fragrance.schema.js";
import { listFragranceCandidatesHandler } from "./fragrance.controller.js";

const fragranceCandidatesRoute = new Hono<{ Variables: { user: RequestUser } }>();

fragranceCandidatesRoute.get(
  "/",
  requirePerm("purchase:candidates:fragrance:read"),
  validate("query", QueryPurchaseRmCandidateSchema, 400),
  listFragranceCandidatesHandler,
);

export default fragranceCandidatesRoute;
```

- [ ] **4.7 — Mount route.** Di `apps/api/src/modules/application/purchase/po/po.route.ts`, tambahkan import setelah baris 22 (`import suppliersRoute from "./suppliers/suppliers.route.js";`):

```ts
import fragranceCandidatesRoute from "./candidates/fragrance/fragrance.route.js";
```

lalu tambahkan mount **tepat setelah** baris 62 (`poRoute.route("/candidates", suppliersRoute);`):

```ts
poRoute.route("/candidates/fragrance", fragranceCandidatesRoute);
```

- [ ] **4.8 — Jalankan test, harap PASS.** Dari `apps/api`:

```bash
bun test src/test/purchase/po/candidates/fragrance/fragrance.service.test.ts
```

Expected output: 4 test lulus, `0 fail`.

- [ ] **4.9 — Commit.**

```bash
git add apps/api/src/modules/application/purchase/po/candidates/fragrance apps/api/src/modules/application/purchase/po/po.route.ts apps/api/src/test/purchase/po/candidates/fragrance
git commit -m "feat(purchase): endpoint RM candidates bucket fragrance"
```

Expected output: commit dibuat, hook lulus.

---

## Task 5 — Bucket `general-local` (backend)

**REQUIRED SKILL:** `backend-schema-dto`, `backend-service`, `backend-controller-routes`, `backend-testing`, `backend-type-safety`, `rbac-permissions`

### Steps

- [ ] **5.1 — Tulis test service yang gagal.** Buat file baru `apps/api/src/test/purchase/po/candidates/general-local/general-local.service.test.ts`. Kedalaman direktori sama dengan Task 4.1, jadi path relatifnya juga naik **5** level.

```ts
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../../config/prisma.js";
import { listGeneralLocalCandidates } from "../../../../../modules/application/purchase/po/candidates/general-local/general-local.service.js";

const PREFIX = "RM-GLO-SVC-";
const SLUG_PREFIX = "rm-glo-svc-";
const ACTOR = "general-local-svc@test.local";

const RM_GENERAL_LOCAL = `${SLUG_PREFIX}gen-local`;
const RM_GENERAL_IMPORT = `${SLUG_PREFIX}gen-import`;
const RM_FRAGRANCE_LOCAL = `${SLUG_PREFIX}frg-local`;

const cleanup = async (): Promise<void> => {
  await prisma.supplierMaterial.deleteMany({
    where: {
      OR: [
        { raw_material: { slug: { startsWith: SLUG_PREFIX } } },
        { supplier: { slug: { startsWith: SLUG_PREFIX } } },
      ],
    },
  });
  await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { startsWith: SLUG_PREFIX } } });
  await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
  await prisma.supplier.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
  await prisma.unit.deleteMany({ where: { slug: `${SLUG_PREFIX}kg` } });
};

/** Creates one RM + one preferred supplier in the requested bucket + one APPROVED work order. */
const seedPair = async (
  key: string,
  options: { is_fragrance: boolean; source: "LOCAL" | "IMPORT"; unitId?: number },
): Promise<void> => {
  const rm = await prisma.rawMaterial.create({
    data: {
      id: key,
      slug: key,
      barcode: `${PREFIX}${key}`,
      name: `RM ${key}`,
      unit_id: options.unitId,
      is_others: false,
      updated_by: ACTOR,
    },
  });
  const supplier = await prisma.supplier.create({
    data: {
      code: `GLO-${key}`.slice(0, 15),
      slug: `${SLUG_PREFIX}sup-${key}`,
      name: `Supplier ${key}`,
      source: options.source,
      currency: options.source === "IMPORT" ? "USD" : "IDR",
      is_fragrance: options.is_fragrance,
      updated_by: ACTOR,
    },
  });
  await prisma.supplierMaterial.create({
    data: {
      supplier_id: supplier.id,
      raw_material_id: rm.id,
      unit_price: 1000,
      min_buy: 1,
      lead_time: 7,
      is_preferred: true,
    },
  });
  await prisma.rMWorkOrder.create({
    data: {
      rm_id: rm.id,
      month: 8,
      year: 2026,
      quantity: 25,
      status: "APPROVED",
      approved_by: ACTOR,
      approved_at: new Date(),
      created_by: ACTOR,
    },
  });
};

beforeEach(async () => {
  await cleanup();
  const unit = await prisma.unit.create({ data: { slug: `${SLUG_PREFIX}kg`, name: "KG" } });
  await seedPair(RM_GENERAL_LOCAL, { is_fragrance: false, source: "LOCAL", unitId: unit.id });
  await seedPair(RM_GENERAL_IMPORT, { is_fragrance: false, source: "IMPORT" });
  await seedPair(RM_FRAGRANCE_LOCAL, { is_fragrance: true, source: "LOCAL" });
});

afterEach(cleanup);

describe("general-local candidates service", () => {
  test("includes an RM whose preferred supplier is general + LOCAL", async () => {
    const rows = await listGeneralLocalCandidates({ month: 8, year: 2026 });
    const row = rows.find((candidate) => candidate.rm_slug === RM_GENERAL_LOCAL);

    expect(row).toMatchObject({
      rm_slug: RM_GENERAL_LOCAL,
      rm_code: `${PREFIX}${RM_GENERAL_LOCAL}`,
      uom: "KG",
      month: 8,
      year: 2026,
      approved_qty: 25,
      supplier_slug: `${SLUG_PREFIX}sup-${RM_GENERAL_LOCAL}`,
      supplier_name: `Supplier ${RM_GENERAL_LOCAL}`,
      source: "LOCAL",
    });
  });

  test("excludes general IMPORT and fragrance RMs", async () => {
    const rows = await listGeneralLocalCandidates({ month: 8, year: 2026 });

    expect(rows.find((candidate) => candidate.rm_slug === RM_GENERAL_IMPORT)).toBeUndefined();
    expect(rows.find((candidate) => candidate.rm_slug === RM_FRAGRANCE_LOCAL)).toBeUndefined();
  });

  test("excludes a different period", async () => {
    const rows = await listGeneralLocalCandidates({ month: 1, year: 2026 });

    expect(rows.find((candidate) => candidate.rm_slug === RM_GENERAL_LOCAL)).toBeUndefined();
  });
});
```

- [ ] **5.2 — Jalankan test, harap FAIL.** Dari `apps/api`:

```bash
bun test src/test/purchase/po/candidates/general-local/general-local.service.test.ts
```

Expected output: `Cannot find module '.../candidates/general-local/general-local.service.js'`. `0 pass`.

- [ ] **5.3 — Buat schema.** File baru `apps/api/src/modules/application/purchase/po/candidates/general-local/general-local.schema.ts`:

```ts
export * from "@erp/shared/purchase/po/candidates/bucket.schema";
```

- [ ] **5.4 — Buat service.** File baru `apps/api/src/modules/application/purchase/po/candidates/general-local/general-local.service.ts`:

```ts
import { listCandidatesForSupplierWhere } from "../candidates.bucket.service.js";
import type {
  QueryPurchaseRmCandidateDTO,
  ResponsePurchaseRmCandidateBucketDTO,
} from "./general-local.schema.js";

/** RMs whose preferred supplier is a non-fragrance LOCAL supplier. */
export const listGeneralLocalCandidates = (
  query: QueryPurchaseRmCandidateDTO,
): Promise<ResponsePurchaseRmCandidateBucketDTO[]> =>
  listCandidatesForSupplierWhere(query, { is_fragrance: false, source: "LOCAL" });
```

- [ ] **5.5 — Buat controller.** File baru `apps/api/src/modules/application/purchase/po/candidates/general-local/general-local.controller.ts`:

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../../../lib/api.response.js";
import { getValidated } from "../../../../../../lib/validator.js";
import type { QueryPurchaseRmCandidateDTO } from "./general-local.schema.js";
import * as generalLocalService from "./general-local.service.js";

export const listGeneralLocalCandidatesHandler = async (c: Context) => {
  const query = getValidated<QueryPurchaseRmCandidateDTO>(c, "query");
  const data = await generalLocalService.listGeneralLocalCandidates(query);

  return sendSuccess(c, data, 200);
};
```

- [ ] **5.6 — Buat route.** File baru `apps/api/src/modules/application/purchase/po/candidates/general-local/general-local.route.ts`:

```ts
import { Hono } from "hono";
import { validate } from "../../../../../../lib/validator.js";
import { requirePerm } from "../../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../../types/index.js";
import { QueryPurchaseRmCandidateSchema } from "./general-local.schema.js";
import { listGeneralLocalCandidatesHandler } from "./general-local.controller.js";

const generalLocalCandidatesRoute = new Hono<{ Variables: { user: RequestUser } }>();

generalLocalCandidatesRoute.get(
  "/",
  requirePerm("purchase:candidates:general:read"),
  validate("query", QueryPurchaseRmCandidateSchema, 400),
  listGeneralLocalCandidatesHandler,
);

export default generalLocalCandidatesRoute;
```

- [ ] **5.7 — Mount route.** Di `apps/api/src/modules/application/purchase/po/po.route.ts`, tambahkan import di bawah import fragrance dari Task 4.7:

```ts
import generalLocalCandidatesRoute from "./candidates/general-local/general-local.route.js";
```

lalu mount tepat di bawah baris mount fragrance:

```ts
poRoute.route("/candidates/general/local", generalLocalCandidatesRoute);
```

- [ ] **5.8 — Jalankan test, harap PASS.** Dari `apps/api`:

```bash
bun test src/test/purchase/po/candidates/general-local/general-local.service.test.ts
```

Expected output: 3 test lulus, `0 fail`.

- [ ] **5.9 — Commit.**

```bash
git add apps/api/src/modules/application/purchase/po/candidates/general-local apps/api/src/modules/application/purchase/po/po.route.ts apps/api/src/test/purchase/po/candidates/general-local
git commit -m "feat(purchase): endpoint RM candidates bucket general local"
```

Expected output: commit dibuat, hook lulus.

---

## Task 6 — Bucket `general-import` (backend)

**REQUIRED SKILL:** `backend-schema-dto`, `backend-service`, `backend-controller-routes`, `backend-testing`, `backend-type-safety`, `rbac-permissions`

### Steps

- [ ] **6.1 — Tulis test service yang gagal.** Buat file baru `apps/api/src/test/purchase/po/candidates/general-import/general-import.service.test.ts`. Kedalaman sama dengan Task 4.1/5.1 → naik **5** level.

```ts
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../../config/prisma.js";
import { listGeneralImportCandidates } from "../../../../../modules/application/purchase/po/candidates/general-import/general-import.service.js";

const PREFIX = "RM-GIM-SVC-";
const SLUG_PREFIX = "rm-gim-svc-";
const ACTOR = "general-import-svc@test.local";

const RM_GENERAL_IMPORT = `${SLUG_PREFIX}gen-import`;
const RM_GENERAL_LOCAL = `${SLUG_PREFIX}gen-local`;
const RM_FRAGRANCE_IMPORT = `${SLUG_PREFIX}frg-import`;

const cleanup = async (): Promise<void> => {
  await prisma.supplierMaterial.deleteMany({
    where: {
      OR: [
        { raw_material: { slug: { startsWith: SLUG_PREFIX } } },
        { supplier: { slug: { startsWith: SLUG_PREFIX } } },
      ],
    },
  });
  await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { startsWith: SLUG_PREFIX } } });
  await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
  await prisma.supplier.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
  await prisma.unit.deleteMany({ where: { slug: `${SLUG_PREFIX}kg` } });
};

/** Creates one RM + one preferred supplier in the requested bucket + one APPROVED work order. */
const seedPair = async (
  key: string,
  options: { is_fragrance: boolean; source: "LOCAL" | "IMPORT"; unitId?: number },
): Promise<void> => {
  const rm = await prisma.rawMaterial.create({
    data: {
      id: key,
      slug: key,
      barcode: `${PREFIX}${key}`,
      name: `RM ${key}`,
      unit_id: options.unitId,
      is_others: false,
      updated_by: ACTOR,
    },
  });
  const supplier = await prisma.supplier.create({
    data: {
      code: `GIM-${key}`.slice(0, 15),
      slug: `${SLUG_PREFIX}sup-${key}`,
      name: `Supplier ${key}`,
      source: options.source,
      currency: options.source === "IMPORT" ? "USD" : "IDR",
      is_fragrance: options.is_fragrance,
      updated_by: ACTOR,
    },
  });
  await prisma.supplierMaterial.create({
    data: {
      supplier_id: supplier.id,
      raw_material_id: rm.id,
      unit_price: 1000,
      min_buy: 1,
      lead_time: 7,
      is_preferred: true,
    },
  });
  await prisma.rMWorkOrder.create({
    data: {
      rm_id: rm.id,
      month: 8,
      year: 2026,
      quantity: 25,
      status: "APPROVED",
      approved_by: ACTOR,
      approved_at: new Date(),
      created_by: ACTOR,
    },
  });
};

beforeEach(async () => {
  await cleanup();
  const unit = await prisma.unit.create({ data: { slug: `${SLUG_PREFIX}kg`, name: "KG" } });
  await seedPair(RM_GENERAL_IMPORT, { is_fragrance: false, source: "IMPORT", unitId: unit.id });
  await seedPair(RM_GENERAL_LOCAL, { is_fragrance: false, source: "LOCAL" });
  await seedPair(RM_FRAGRANCE_IMPORT, { is_fragrance: true, source: "IMPORT" });
});

afterEach(cleanup);

describe("general-import candidates service", () => {
  test("includes an RM whose preferred supplier is general + IMPORT", async () => {
    const rows = await listGeneralImportCandidates({ month: 8, year: 2026 });
    const row = rows.find((candidate) => candidate.rm_slug === RM_GENERAL_IMPORT);

    expect(row).toMatchObject({
      rm_slug: RM_GENERAL_IMPORT,
      rm_code: `${PREFIX}${RM_GENERAL_IMPORT}`,
      uom: "KG",
      month: 8,
      year: 2026,
      approved_qty: 25,
      supplier_slug: `${SLUG_PREFIX}sup-${RM_GENERAL_IMPORT}`,
      supplier_name: `Supplier ${RM_GENERAL_IMPORT}`,
      source: "IMPORT",
    });
  });

  test("excludes general LOCAL and fragrance RMs (a fragrance IMPORT supplier is NOT general-import)", async () => {
    const rows = await listGeneralImportCandidates({ month: 8, year: 2026 });

    expect(rows.find((candidate) => candidate.rm_slug === RM_GENERAL_LOCAL)).toBeUndefined();
    expect(rows.find((candidate) => candidate.rm_slug === RM_FRAGRANCE_IMPORT)).toBeUndefined();
  });

  test("excludes a different period", async () => {
    const rows = await listGeneralImportCandidates({ month: 1, year: 2026 });

    expect(rows.find((candidate) => candidate.rm_slug === RM_GENERAL_IMPORT)).toBeUndefined();
  });
});
```

- [ ] **6.2 — Jalankan test, harap FAIL.** Dari `apps/api`:

```bash
bun test src/test/purchase/po/candidates/general-import/general-import.service.test.ts
```

Expected output: `Cannot find module '.../candidates/general-import/general-import.service.js'`. `0 pass`.

- [ ] **6.3 — Buat schema.** File baru `apps/api/src/modules/application/purchase/po/candidates/general-import/general-import.schema.ts`:

```ts
export * from "@erp/shared/purchase/po/candidates/bucket.schema";
```

- [ ] **6.4 — Buat service.** File baru `apps/api/src/modules/application/purchase/po/candidates/general-import/general-import.service.ts`:

```ts
import { listCandidatesForSupplierWhere } from "../candidates.bucket.service.js";
import type {
  QueryPurchaseRmCandidateDTO,
  ResponsePurchaseRmCandidateBucketDTO,
} from "./general-import.schema.js";

/** RMs whose preferred supplier is a non-fragrance IMPORT supplier. */
export const listGeneralImportCandidates = (
  query: QueryPurchaseRmCandidateDTO,
): Promise<ResponsePurchaseRmCandidateBucketDTO[]> =>
  listCandidatesForSupplierWhere(query, { is_fragrance: false, source: "IMPORT" });
```

- [ ] **6.5 — Buat controller.** File baru `apps/api/src/modules/application/purchase/po/candidates/general-import/general-import.controller.ts`:

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../../../lib/api.response.js";
import { getValidated } from "../../../../../../lib/validator.js";
import type { QueryPurchaseRmCandidateDTO } from "./general-import.schema.js";
import * as generalImportService from "./general-import.service.js";

export const listGeneralImportCandidatesHandler = async (c: Context) => {
  const query = getValidated<QueryPurchaseRmCandidateDTO>(c, "query");
  const data = await generalImportService.listGeneralImportCandidates(query);

  return sendSuccess(c, data, 200);
};
```

- [ ] **6.6 — Buat route.** File baru `apps/api/src/modules/application/purchase/po/candidates/general-import/general-import.route.ts`:

```ts
import { Hono } from "hono";
import { validate } from "../../../../../../lib/validator.js";
import { requirePerm } from "../../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../../types/index.js";
import { QueryPurchaseRmCandidateSchema } from "./general-import.schema.js";
import { listGeneralImportCandidatesHandler } from "./general-import.controller.js";

const generalImportCandidatesRoute = new Hono<{ Variables: { user: RequestUser } }>();

generalImportCandidatesRoute.get(
  "/",
  requirePerm("purchase:candidates:general:read"),
  validate("query", QueryPurchaseRmCandidateSchema, 400),
  listGeneralImportCandidatesHandler,
);

export default generalImportCandidatesRoute;
```

- [ ] **6.7 — Mount route.** Di `apps/api/src/modules/application/purchase/po/po.route.ts`, tambahkan import di bawah import general-local dari Task 5.7:

```ts
import generalImportCandidatesRoute from "./candidates/general-import/general-import.route.js";
```

lalu mount tepat di bawah baris mount general-local:

```ts
poRoute.route("/candidates/general/import", generalImportCandidatesRoute);
```

Blok mount di `po.route.ts` sekarang harus berbunyi persis:

```ts
poRoute.route("/candidates", candidatesRoute);
poRoute.route("/candidates", suppliersRoute);
poRoute.route("/candidates/fragrance", fragranceCandidatesRoute);
poRoute.route("/candidates/general/local", generalLocalCandidatesRoute);
poRoute.route("/candidates/general/import", generalImportCandidatesRoute);
```

- [ ] **6.8 — Jalankan test, harap PASS.** Dari `apps/api`:

```bash
bun test src/test/purchase/po/candidates/general-import/general-import.service.test.ts
```

Expected output: 3 test lulus, `0 fail`.

- [ ] **6.9 — Verifikasi seluruh sub-tree candidates hijau.** Dari `apps/api`:

```bash
bun test src/test/purchase/po/candidates/
```

Expected output: test lama (`candidates.service.test.ts` 5 test, `candidates.routes.test.ts` 2 test) plus 10 test bucket baru lulus, `0 fail`.

- [ ] **6.10 — Commit.**

```bash
git add apps/api/src/modules/application/purchase/po/candidates/general-import apps/api/src/modules/application/purchase/po/po.route.ts apps/api/src/test/purchase/po/candidates/general-import
git commit -m "feat(purchase): endpoint RM candidates bucket general import"
```

Expected output: commit dibuat, hook lulus.

---

## Task 7 — Integration test permission (200 vs 403)

**REQUIRED SKILL:** `backend-testing`, `backend-security-review`, `rbac-permissions`, `backend-type-safety`

Satu file gabungan untuk ketiga route — dipilih agar setup token dan seed data dipakai bersama, dan agar isolasi perm lintas-bucket (general vs fragrance) bisa diuji dalam satu konteks. Konsisten: **tidak ada** file routes test per bucket.

File: `apps/api/src/test/purchase/po/candidates/buckets.routes.test.ts` — kedalaman **sama** dengan `candidates.routes.test.ts` yang sudah ada, jadi path relatifnya identik: naik **4** level ke `src/` (`candidates/` → `po/` → `purchase/` → `test/` → `src/`), dan `../../../setup.js` untuk `src/test/setup.ts`.

### TIGA PERINGATAN WAJIB

1. **`is_system: false` MUTLAK.** `apps/api/src/middleware/permission.ts` baris 12–15 membuat user dengan `is_system: true` **bypass semua pengecekan key**. Kalau token test dibuat dengan `is_system: true`, test 403 akan palsu-lulus sebagai 200 dan gate permission ini tidak menguji apa pun.
2. **`sub: TEST_STAFF_ID` MUTLAK.** Middleware auth membutuhkan account yang benar-benar ada di database. `TEST_STAFF_ID` di-seed oleh `resetDatabase()` (`apps/api/src/test/setup.ts` baris 8 dan 94). UUID karangan akan gagal di layer auth (401), bukan di layer permission — hasilnya test 403 tidak pernah mencapai kode yang dimaksud.
3. **Prefix path `/api/app` WAJIB.** Route dipanggil sebagai `app.request("/api/app/purchase/po/candidates/fragrance?month=8&year=2026")`. Tanpa prefix, hasilnya 404 dan assertion status apa pun jadi tidak bermakna.

### Steps

- [ ] **7.1 — Tulis test yang gagal.** Buat file baru `apps/api/src/test/purchase/po/candidates/buckets.routes.test.ts`:

```ts
import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../../setup.js";

const PREFIX = "RM-BKT-RT-";
const SLUG_PREFIX = "rm-bkt-route-";
const ACTOR = "candidates-buckets-route@test.local";

const RM_FRAGRANCE = `${SLUG_PREFIX}frg`;
const RM_GENERAL_LOCAL = `${SLUG_PREFIX}gen-local`;
const RM_GENERAL_IMPORT = `${SLUG_PREFIX}gen-import`;

let fragranceReadToken = "";
let generalReadToken = "";
let noPermToken = "";

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

const cleanup = async (): Promise<void> => {
  await prisma.supplierMaterial.deleteMany({
    where: {
      OR: [
        { raw_material: { slug: { startsWith: SLUG_PREFIX } } },
        { supplier: { slug: { startsWith: SLUG_PREFIX } } },
      ],
    },
  });
  await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { startsWith: SLUG_PREFIX } } });
  await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
  await prisma.supplier.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
};

/** Creates one RM + one preferred supplier in the requested bucket + one APPROVED work order. */
const seedPair = async (
  key: string,
  options: { is_fragrance: boolean; source: "LOCAL" | "IMPORT" },
): Promise<void> => {
  const rm = await prisma.rawMaterial.create({
    data: {
      id: key,
      slug: key,
      barcode: `${PREFIX}${key}`,
      name: `RM ${key}`,
      is_others: false,
      updated_by: ACTOR,
    },
  });
  const supplier = await prisma.supplier.create({
    data: {
      code: `BKT-${key}`.slice(0, 15),
      slug: `${SLUG_PREFIX}sup-${key}`,
      name: `Supplier ${key}`,
      source: options.source,
      currency: options.source === "IMPORT" ? "USD" : "IDR",
      is_fragrance: options.is_fragrance,
      updated_by: ACTOR,
    },
  });
  await prisma.supplierMaterial.create({
    data: {
      supplier_id: supplier.id,
      raw_material_id: rm.id,
      unit_price: 1000,
      min_buy: 1,
      lead_time: 7,
      is_preferred: true,
    },
  });
  await prisma.rMWorkOrder.create({
    data: {
      rm_id: rm.id,
      month: 8,
      year: 2026,
      quantity: 25,
      status: "APPROVED",
      approved_by: ACTOR,
      approved_at: new Date(),
      created_by: ACTOR,
    },
  });
};

beforeAll(async () => {
  // is_system MUST stay false — a system user bypasses requirePerm entirely
  // (middleware/permission.ts:12-15), which would turn every 403 case green.
  fragranceReadToken = await encryptAccess({
    sub: TEST_STAFF_ID,
    role: "staff",
    perms: ["purchase:candidates:fragrance:read"],
    is_system: false,
    email: ACTOR,
  });
  generalReadToken = await encryptAccess({
    sub: TEST_STAFF_ID,
    role: "staff",
    perms: ["purchase:candidates:general:read"],
    is_system: false,
    email: ACTOR,
  });
  noPermToken = await encryptAccess({
    sub: TEST_STAFF_ID,
    role: "staff",
    perms: [],
    is_system: false,
    email: ACTOR,
  });
});

beforeEach(async () => {
  await cleanup();
  await seedPair(RM_FRAGRANCE, { is_fragrance: true, source: "LOCAL" });
  await seedPair(RM_GENERAL_LOCAL, { is_fragrance: false, source: "LOCAL" });
  await seedPair(RM_GENERAL_IMPORT, { is_fragrance: false, source: "IMPORT" });
});

afterEach(cleanup);

describe("GET /purchase/po/candidates/fragrance", () => {
  test("200 with purchase:candidates:fragrance:read, returns the seeded fragrance row", async () => {
    const res = await app.request("/api/app/purchase/po/candidates/fragrance?month=8&year=2026", {
      headers: auth(fragranceReadToken),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.some((row: { rm_slug: string }) => row.rm_slug === RM_FRAGRANCE)).toBe(true);
    expect(body.data.some((row: { rm_slug: string }) => row.rm_slug === RM_GENERAL_LOCAL)).toBe(false);
  });

  test("403 without any permission", async () => {
    const res = await app.request("/api/app/purchase/po/candidates/fragrance?month=8&year=2026", {
      headers: auth(noPermToken),
    });

    expect(res.status).toBe(403);
  });

  test("403 when the caller only holds purchase:candidates:general:read", async () => {
    const res = await app.request("/api/app/purchase/po/candidates/fragrance?month=8&year=2026", {
      headers: auth(generalReadToken),
    });

    expect(res.status).toBe(403);
  });
});

describe("GET /purchase/po/candidates/general/local", () => {
  test("200 with purchase:candidates:general:read, returns the seeded general local row", async () => {
    const res = await app.request("/api/app/purchase/po/candidates/general/local?month=8&year=2026", {
      headers: auth(generalReadToken),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.some((row: { rm_slug: string }) => row.rm_slug === RM_GENERAL_LOCAL)).toBe(true);
    expect(body.data.some((row: { rm_slug: string }) => row.rm_slug === RM_FRAGRANCE)).toBe(false);
  });

  test("403 without any permission", async () => {
    const res = await app.request("/api/app/purchase/po/candidates/general/local?month=8&year=2026", {
      headers: auth(noPermToken),
    });

    expect(res.status).toBe(403);
  });
});

describe("GET /purchase/po/candidates/general/import", () => {
  test("200 with purchase:candidates:general:read, returns the seeded general import row", async () => {
    const res = await app.request("/api/app/purchase/po/candidates/general/import?month=8&year=2026", {
      headers: auth(generalReadToken),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.some((row: { rm_slug: string }) => row.rm_slug === RM_GENERAL_IMPORT)).toBe(true);
    expect(body.data.some((row: { rm_slug: string }) => row.rm_slug === RM_GENERAL_LOCAL)).toBe(false);
  });

  test("403 without any permission", async () => {
    const res = await app.request("/api/app/purchase/po/candidates/general/import?month=8&year=2026", {
      headers: auth(noPermToken),
    });

    expect(res.status).toBe(403);
  });
});
```

- [ ] **7.2 — Jalankan test.** Dari `apps/api`:

```bash
bun test src/test/purchase/po/candidates/buckets.routes.test.ts
```

Expected output: 7 test lulus, `0 fail`. Route sudah dipasang di Task 4–6, jadi ini adalah verifikasi, bukan siklus merah-hijau baru. **Kalau ada test 403 yang justru mengembalikan 200**, periksa `is_system` di token (harus `false`) sebelum menyalahkan route. **Kalau mengembalikan 404**, periksa prefix `/api/app` dan urutan mount di `po.route.ts`.

- [ ] **7.3 — Commit.**

```bash
git add apps/api/src/test/purchase/po/candidates/buckets.routes.test.ts
git commit -m "test(purchase): integration permission gate RM candidates bucket"
```

Expected output: commit dibuat, hook lulus.

---

## Task 8 — Test penjaga invarian

**REQUIRED SKILL:** `backend-testing`, `backend-service`, `backend-type-safety`

Untuk periode yang sama, jumlah baris ketiga bucket harus **sama** dengan jumlah baris endpoint candidates lama. Ini yang mengunci keputusan Task 3 (helper terpisah, `candidates.service.ts` tidak disentuh) agar tidak diam-diam melenceng.

Data seed mencakup ketiga bucket. Karena invarian spec §4.2 menyatakan setiap RM aktif punya **tepat satu** preferred supplier, perbandingan dilakukan pada himpunan RM milik test ini saja (di-scope lewat prefix) — bukan pada seluruh tabel, yang bisa saja berisi RM dari test lain tanpa preferred supplier.

### Steps

- [ ] **8.1 — Tulis test.** Buat file baru `apps/api/src/test/purchase/po/candidates/buckets.invariant.test.ts`. Kedalaman sama dengan `candidates.routes.test.ts` → naik **4** level ke `src/`.

```ts
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { listCandidates } from "../../../../modules/application/purchase/po/candidates/candidates.service.js";
import { listFragranceCandidates } from "../../../../modules/application/purchase/po/candidates/fragrance/fragrance.service.js";
import { listGeneralLocalCandidates } from "../../../../modules/application/purchase/po/candidates/general-local/general-local.service.js";
import { listGeneralImportCandidates } from "../../../../modules/application/purchase/po/candidates/general-import/general-import.service.js";

const PREFIX = "RM-INV-SVC-";
const SLUG_PREFIX = "rm-inv-svc-";
const ACTOR = "candidates-invariant@test.local";

const RM_FRAGRANCE_LOCAL = `${SLUG_PREFIX}frg-local`;
const RM_FRAGRANCE_IMPORT = `${SLUG_PREFIX}frg-import`;
const RM_GENERAL_LOCAL = `${SLUG_PREFIX}gen-local`;
const RM_GENERAL_IMPORT = `${SLUG_PREFIX}gen-import`;

const cleanup = async (): Promise<void> => {
  await prisma.supplierMaterial.deleteMany({
    where: {
      OR: [
        { raw_material: { slug: { startsWith: SLUG_PREFIX } } },
        { supplier: { slug: { startsWith: SLUG_PREFIX } } },
      ],
    },
  });
  await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { startsWith: SLUG_PREFIX } } });
  await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
  await prisma.supplier.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
};

/** Creates one RM + one preferred supplier in the requested bucket + one APPROVED work order. */
const seedPair = async (
  key: string,
  options: { is_fragrance: boolean; source: "LOCAL" | "IMPORT" },
): Promise<void> => {
  const rm = await prisma.rawMaterial.create({
    data: {
      id: key,
      slug: key,
      barcode: `${PREFIX}${key}`,
      name: `RM ${key}`,
      is_others: false,
      updated_by: ACTOR,
    },
  });
  const supplier = await prisma.supplier.create({
    data: {
      code: `INV-${key}`.slice(0, 15),
      slug: `${SLUG_PREFIX}sup-${key}`,
      name: `Supplier ${key}`,
      source: options.source,
      currency: options.source === "IMPORT" ? "USD" : "IDR",
      is_fragrance: options.is_fragrance,
      updated_by: ACTOR,
    },
  });
  await prisma.supplierMaterial.create({
    data: {
      supplier_id: supplier.id,
      raw_material_id: rm.id,
      unit_price: 1000,
      min_buy: 1,
      lead_time: 7,
      is_preferred: true,
    },
  });
  await prisma.rMWorkOrder.create({
    data: {
      rm_id: rm.id,
      month: 8,
      year: 2026,
      quantity: 25,
      status: "APPROVED",
      approved_by: ACTOR,
      approved_at: new Date(),
      created_by: ACTOR,
    },
  });
};

const owned = (rows: { rm_slug: string }[]): string[] =>
  rows.map((row) => row.rm_slug).filter((slug) => slug.startsWith(SLUG_PREFIX)).sort();

beforeEach(async () => {
  await cleanup();
  await seedPair(RM_FRAGRANCE_LOCAL, { is_fragrance: true, source: "LOCAL" });
  await seedPair(RM_FRAGRANCE_IMPORT, { is_fragrance: true, source: "IMPORT" });
  await seedPair(RM_GENERAL_LOCAL, { is_fragrance: false, source: "LOCAL" });
  await seedPair(RM_GENERAL_IMPORT, { is_fragrance: false, source: "IMPORT" });
});

afterEach(cleanup);

describe("candidates bucket invariant", () => {
  test("the three buckets partition the legacy candidates list for the same period", async () => {
    const period = { month: 8, year: 2026 };
    const [legacy, fragrance, generalLocal, generalImport] = await Promise.all([
      listCandidates(period),
      listFragranceCandidates(period),
      listGeneralLocalCandidates(period),
      listGeneralImportCandidates(period),
    ]);

    const legacySlugs = owned(legacy);
    const bucketSlugs = [
      ...owned(fragrance),
      ...owned(generalLocal),
      ...owned(generalImport),
    ].sort();

    // Same count — no RM is dropped by, or duplicated across, the buckets.
    expect(bucketSlugs.length).toBe(legacySlugs.length);
    expect(bucketSlugs).toEqual(legacySlugs);
    // All four seeded RMs are actually present, so the equality above is not
    // trivially satisfied by two empty lists.
    expect(legacySlugs).toEqual([
      RM_FRAGRANCE_IMPORT,
      RM_FRAGRANCE_LOCAL,
      RM_GENERAL_IMPORT,
      RM_GENERAL_LOCAL,
    ].sort());
  });

  test("each seeded RM lands in exactly one bucket", async () => {
    const period = { month: 8, year: 2026 };
    const [fragrance, generalLocal, generalImport] = await Promise.all([
      listFragranceCandidates(period),
      listGeneralLocalCandidates(period),
      listGeneralImportCandidates(period),
    ]);

    expect(owned(fragrance)).toEqual([RM_FRAGRANCE_IMPORT, RM_FRAGRANCE_LOCAL].sort());
    expect(owned(generalLocal)).toEqual([RM_GENERAL_LOCAL]);
    expect(owned(generalImport)).toEqual([RM_GENERAL_IMPORT]);
  });
});
```

- [ ] **8.2 — Jalankan test, harap PASS.** Dari `apps/api`:

```bash
bun test src/test/purchase/po/candidates/buckets.invariant.test.ts
```

Expected output: 2 test lulus, `0 fail`.

- [ ] **8.3 — Jalankan gate backend.** Dari `apps/api`:

```bash
bun run gate
```

Expected output: `check:conventions` 0 error, `check:arch` semua rule lulus (khususnya N1 naming — `.shared.ts` termasuk suffix yang diizinkan), lalu `tsc --noEmit` tanpa output.

- [ ] **8.4 — Commit.**

```bash
git add apps/api/src/test/purchase/po/candidates/buckets.invariant.test.ts
git commit -m "test(purchase): penjaga invarian partisi bucket RM candidates"
```

Expected output: commit dibuat, hook lulus.

---

## Task 9 — Frontend: service + queries + hooks

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-testing`, `frontend-type-safety`

> **Final-contract override:** besides the three list functions shown in the historical steps, this task includes `listFragranceSuppliers`, `addFragranceCandidateToDraft`, `fragranceSuppliers` query options, and the scoped `useActionAddFragranceRmCandidateToPo` action with explicit DTO/error generics and candidate/PO invalidation.

Semua file di `apps/web/src/features/purchase/po/candidates/`.

### Steps

- [ ] **9.1 — Tulis test service yang gagal.** Tambahkan blok berikut di akhir `apps/web/src/test/purchase/po/candidates/candidates.service.test.ts` (file sudah ada). Kalau file itu belum meng-import ketiga fungsi baru, tambahkan juga ke import statement-nya.

```ts
describe("bucket candidate services", () => {
    const bucketRow = {
        rm_slug: "rm-a",
        rm_code: "RM-A",
        rm_name: "RM A",
        uom: "KG",
        month: 8,
        year: 2026,
        approved_qty: 10,
        supplier_slug: "sup-a",
        supplier_name: "Supplier A",
        source: "LOCAL",
    };

    test("listFragranceCandidates hits the fragrance endpoint", async () => {
        apiFetchMock.mockResolvedValueOnce([bucketRow]);
        const rows = await listFragranceCandidates({ month: 8, year: 2026 });

        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/fragrance", {
            searchParams: { month: 8, year: 2026 },
        });
        expect(rows).toEqual([bucketRow]);
    });

    test("listGeneralLocalCandidates hits the general/local endpoint", async () => {
        apiFetchMock.mockResolvedValueOnce([bucketRow]);
        await listGeneralLocalCandidates({ month: 8, year: 2026 });

        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/general/local", {
            searchParams: { month: 8, year: 2026 },
        });
    });

    test("listGeneralImportCandidates hits the general/import endpoint", async () => {
        apiFetchMock.mockResolvedValueOnce([{ ...bucketRow, source: "IMPORT" }]);
        await listGeneralImportCandidates({ month: 8, year: 2026 });

        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/general/import", {
            searchParams: { month: 8, year: 2026 },
        });
    });

    test("bucket services reject a payload missing the supplier fields", async () => {
        apiFetchMock.mockResolvedValueOnce([{
            rm_slug: "rm-a", rm_code: null, rm_name: "RM A", uom: null,
            month: 8, year: 2026, approved_qty: 10,
        }]);

        await expect(listFragranceCandidates({ month: 8, year: 2026 })).rejects.toThrow();
    });
});
```

- [ ] **9.2 — Jalankan test, harap FAIL.** Dari `apps/web`:

```bash
bunx vitest run src/test/purchase/po/candidates/candidates.service.test.ts
```

Expected output: gagal — `listFragranceCandidates is not exported by .../candidates.service.ts` (atau `is not a function`). Test lama di file itu tetap lulus.

- [ ] **9.3 — Tambah fungsi service.** Di `apps/web/src/features/purchase/po/candidates/candidates.service.ts`, tambahkan import schema bucket di bawah import yang sudah ada:

```ts
import {
    ResponsePurchaseRmCandidateBucketSchema,
    type ResponsePurchaseRmCandidateBucketDTO,
} from "@erp/shared/purchase/po/candidates/bucket.schema";
```

lalu tambahkan tiga fungsi di bawah `listCandidates` (sebelum `listSuppliers`). Pola persis mengikuti `listCandidates` yang sudah ada:

```ts
export const listFragranceCandidates = (
    query: QueryPurchaseRmCandidateDTO,
): Promise<ResponsePurchaseRmCandidateBucketDTO[]> => {
    const { month, year } = QueryPurchaseRmCandidateSchema.parse(query);
    return apiFetch<ResponsePurchaseRmCandidateBucketDTO[]>(`${BASE}/fragrance`, {
        searchParams: { month, year },
    }).then((response) => ResponsePurchaseRmCandidateBucketSchema.array().parse(response));
};

export const listGeneralLocalCandidates = (
    query: QueryPurchaseRmCandidateDTO,
): Promise<ResponsePurchaseRmCandidateBucketDTO[]> => {
    const { month, year } = QueryPurchaseRmCandidateSchema.parse(query);
    return apiFetch<ResponsePurchaseRmCandidateBucketDTO[]>(`${BASE}/general/local`, {
        searchParams: { month, year },
    }).then((response) => ResponsePurchaseRmCandidateBucketSchema.array().parse(response));
};

export const listGeneralImportCandidates = (
    query: QueryPurchaseRmCandidateDTO,
): Promise<ResponsePurchaseRmCandidateBucketDTO[]> => {
    const { month, year } = QueryPurchaseRmCandidateSchema.parse(query);
    return apiFetch<ResponsePurchaseRmCandidateBucketDTO[]>(`${BASE}/general/import`, {
        searchParams: { month, year },
    }).then((response) => ResponsePurchaseRmCandidateBucketSchema.array().parse(response));
};
```

> Catatan path: `BASE` tetap `"/purchase/po/candidates"`. Path API memakai **dua segmen** (`general/local`), berbeda dari path halaman frontend yang memakai **dash** (`general-local`). Lihat peringatan di Task 11.

- [ ] **9.4 — Jalankan test, harap PASS.** Dari `apps/web`:

```bash
bunx vitest run src/test/purchase/po/candidates/candidates.service.test.ts
```

Expected output: seluruh test di file itu lulus, `0 failed`.

- [ ] **9.5 — Tambah queryKey + queryOptions bucket.** Ganti isi `apps/web/src/features/purchase/po/candidates/candidates.queries.ts` menjadi:

```ts
import { queryOptions } from "@tanstack/react-query";
import type { QueryPurchaseRmCandidateDTO } from "@erp/shared/purchase/po/candidates.schema";
import * as candidatesService from "./candidates.service";

/** Bucket identifiers; also the cache-key discriminator between the three lists. */
export type CandidateBucket = "fragrance" | "general-local" | "general-import";

export const candidatesKeys = {
    all: ["purchase-po-candidates"] as const,
    list: (query: QueryPurchaseRmCandidateDTO) => [...candidatesKeys.all, "list", query] as const,
    suppliers: (rmSlug: string) => [...candidatesKeys.all, "suppliers", rmSlug] as const,
    // Deliberately nested under `all`: useActionAddRmCandidateToPo invalidates
    // `candidatesKeys.all`, and every bucket list must be swept by that same
    // invalidation once an RM gains an active PO line.
    bucket: (bucket: CandidateBucket, query: QueryPurchaseRmCandidateDTO) =>
        [...candidatesKeys.all, "bucket", bucket, query] as const,
};

export const candidatesQueries = {
    list: (query: QueryPurchaseRmCandidateDTO) =>
        queryOptions({
            queryKey: candidatesKeys.list(query),
            queryFn: () => candidatesService.listCandidates(query),
        }),
    suppliers: (rmSlug: string) =>
        queryOptions({
            queryKey: candidatesKeys.suppliers(rmSlug),
            queryFn: () => candidatesService.listSuppliers(rmSlug),
        }),
    fragrance: (query: QueryPurchaseRmCandidateDTO) =>
        queryOptions({
            queryKey: candidatesKeys.bucket("fragrance", query),
            queryFn: () => candidatesService.listFragranceCandidates(query),
        }),
    generalLocal: (query: QueryPurchaseRmCandidateDTO) =>
        queryOptions({
            queryKey: candidatesKeys.bucket("general-local", query),
            queryFn: () => candidatesService.listGeneralLocalCandidates(query),
        }),
    generalImport: (query: QueryPurchaseRmCandidateDTO) =>
        queryOptions({
            queryKey: candidatesKeys.bucket("general-import", query),
            queryFn: () => candidatesService.listGeneralImportCandidates(query),
        }),
};
```

- [ ] **9.6 — Tambah 3 hook tipis.** Di `apps/web/src/features/purchase/po/candidates/use.candidates.ts`, tambahkan tepat di bawah `useRmCandidates` (baris 16–18) — mengikuti bentuknya persis:

```ts
/** RM candidates whose preferred supplier is a fragrance supplier (any source). */
export function useFragranceRmCandidates(month: number, year: number) {
    return useQuery(candidatesQueries.fragrance({ month, year }));
}

/** RM candidates whose preferred supplier is a non-fragrance LOCAL supplier. */
export function useGeneralLocalRmCandidates(month: number, year: number) {
    return useQuery(candidatesQueries.generalLocal({ month, year }));
}

/** RM candidates whose preferred supplier is a non-fragrance IMPORT supplier. */
export function useGeneralImportRmCandidates(month: number, year: number) {
    return useQuery(candidatesQueries.generalImport({ month, year }));
}
```

- [ ] **9.7 — Typecheck.** Dari `apps/web`:

```bash
bun run typecheck
```

Expected output: `tsc --noEmit` selesai tanpa output (exit 0).

- [ ] **9.8 — Commit.**

```bash
git add apps/web/src/features/purchase/po/candidates/candidates.service.ts apps/web/src/features/purchase/po/candidates/candidates.queries.ts apps/web/src/features/purchase/po/candidates/use.candidates.ts apps/web/src/test/purchase/po/candidates/candidates.service.test.ts
git commit -m "feat(purchase): service dan query hooks RM candidates per bucket"
```

Expected output: commit dibuat, hook lulus.

---

## Task 10 — Frontend: komponen list bersama

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-query-hooks`, `frontend-testing`, `frontend-type-safety`, `rbac-permissions`

Isi baris/loading/empty/error + dialog **diangkat dari** `candidates-card.tsx` (83 baris) ke komponen baru. `candidates-card.tsx` **tetap ada**, tetap dirender di `/purchase/draft` (dipanggil di `apps/web/src/features/purchase/po/components/index.tsx` baris 16 dan 123: `{mode === "draft" && <RmOrderCandidatesCard />}`), dan **perilakunya tidak berubah** — perm-nya tetap `PERMISSIONS.purchase.poRead` dan tombol Add to PO di dalam dialog tetap dijaga `PERMISSIONS.purchase.poCreate`.

General/legacy tetap memakai compare dialog lama. Halaman fragrance memakai scoped compare service/query dan scoped add action; ia tidak memanggil endpoint compare legacy, create/replace PO generik, atau membutuhkan `purchase:po:read`/`purchase:po:create`.

> **Final-contract override for the historical component snippets below:** `RmCandidatesList` carries `scope?: "general" | "fragrance"` into `RmSupplierCompareDialog`; the dialog selects the corresponding compare query and add action. A `createPerm`-only change is insufficient and must not replace the scoped implementation.

### Steps

- [ ] **10.1 — Tulis test komponen yang gagal.** Buat file baru `apps/web/src/test/purchase/po/candidates/components/candidates-list.test.tsx`. Pola verbatim dari `candidates-card.test.tsx` yang sudah ada. Mock dipasang di layer `apiFetch` (**bukan** service), supaya Zod parse ikut ter-exercise — karena itu payload mock **wajib valid** terhadap schema bucket, termasuk `supplier_slug`, `supplier_name`, dan `source`.

```tsx
/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));

import { apiFetch } from "@/lib/api";
import { RmCandidatesList } from "@/features/purchase/po/candidates/components/candidates-list";
import { useFragranceRmCandidates } from "@/features/purchase/po/candidates/use.candidates";
import { PERMISSIONS } from "@/shared/permissions";

const apiFetchMock = vi.mocked(apiFetch);

function wrapper({ children }: { children: ReactNode }) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
    apiFetchMock.mockReset();
});

function FragrancePanel() {
    const query = useFragranceRmCandidates(8, 2026);
    return (
        <RmCandidatesList
            title="RM Fragrance Perlu Diorder"
            subtitle="RM fragrance dengan Work Order disetujui periode berjalan."
            data={query.data}
            isLoading={query.isLoading}
            isError={query.isError}
            refetch={query.refetch}
            readPerm={PERMISSIONS.purchase.candidatesFragranceRead}
            createPerm={PERMISSIONS.purchase.candidatesFragranceCreate}
        />
    );
}

describe("RmCandidatesList", () => {
    test("renders candidate rows including the preferred supplier", async () => {
        apiFetchMock.mockResolvedValueOnce([{
            rm_slug: "rm-a",
            rm_code: "RM-A",
            rm_name: "RM A",
            uom: "KG",
            month: 8,
            year: 2026,
            approved_qty: 120,
            supplier_slug: "sup-a",
            supplier_name: "Supplier A",
            source: "LOCAL",
        }]);
        render(<FragrancePanel />, { wrapper });

        expect(await screen.findByText("RM A")).toBeDefined();
        expect(screen.getByText(/120/)).toBeDefined();
        expect(screen.getByText(/Supplier A/)).toBeDefined();
    });

    test("calls the fragrance endpoint", async () => {
        apiFetchMock.mockResolvedValueOnce([]);
        render(<FragrancePanel />, { wrapper });

        await screen.findByText(/tidak ada rm/i);
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/fragrance", {
            searchParams: { month: 8, year: 2026 },
        });
    });

    test("renders empty state when there are no candidates", async () => {
        apiFetchMock.mockResolvedValueOnce([]);
        render(<FragrancePanel />, { wrapper });

        expect(await screen.findByText(/tidak ada rm/i)).toBeDefined();
    });

    test("renders error state with retry", async () => {
        apiFetchMock.mockRejectedValueOnce(new Error("network"));
        render(<FragrancePanel />, { wrapper });

        expect(await screen.findByRole("button", { name: /coba lagi/i })).toBeDefined();
    });

    test("renders the provided title and subtitle", async () => {
        apiFetchMock.mockResolvedValueOnce([]);
        render(<FragrancePanel />, { wrapper });

        expect(await screen.findByText("RM Fragrance Perlu Diorder")).toBeDefined();
        expect(screen.getByText(/RM fragrance dengan Work Order disetujui/)).toBeDefined();
    });
});
```

- [ ] **10.2 — Jalankan test, harap FAIL.** Dari `apps/web`:

```bash
bunx vitest run src/test/purchase/po/candidates/components/candidates-list.test.tsx
```

Expected output: gagal saat resolusi modul — `Failed to resolve import "@/features/purchase/po/candidates/components/candidates-list"`. `0 passed`.

- [ ] **10.3 — Buat komponen list bersama.** File baru `apps/web/src/features/purchase/po/candidates/components/candidates-list.tsx`:

```tsx
import { useState } from "react";
import { AlertTriangle, PackageSearch } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { usePermissions } from "@/features/auth/use.permissions";
import type { PermissionKey } from "@/shared/permissions";
import type { ResponsePurchaseRmCandidateDTO } from "@erp/shared/purchase/po/candidates.schema";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/bucket.schema";
import { RmSupplierCompareDialog } from "./rm-supplier-compare-dialog";

/**
 * A row from either the legacy combined endpoint (no supplier fields) or a
 * bucket endpoint (supplier fields present). Bucket rows are structurally
 * assignable to this type, so one component serves both surfaces.
 */
export type RmCandidateRow = ResponsePurchaseRmCandidateDTO &
    Partial<Pick<ResponsePurchaseRmCandidateBucketDTO, "supplier_slug" | "supplier_name" | "source">>;

export type RmCandidatesListProps = {
    title: string;
    subtitle: string;
    data: RmCandidateRow[] | undefined;
    isLoading: boolean;
    isError: boolean;
    refetch: () => unknown;
    /** Gate for seeing the list at all; the card renders nothing without it. */
    readPerm: PermissionKey;
    /** Gate for the "Add to PO" action inside the supplier compare dialog. */
    createPerm: PermissionKey;
};

export function RmCandidatesList({
    title,
    subtitle,
    data,
    isLoading,
    isError,
    refetch,
    readPerm,
    createPerm,
}: RmCandidatesListProps) {
    const { has } = usePermissions();
    const candidates = data ?? [];
    const [selectedRm, setSelectedRm] = useState<{ slug: string; qty: number } | null>(null);

    if (!has(readPerm)) return null;

    return (
        <>
            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="space-y-1 p-4 md:p-6">
                    <h2 className="text-sm font-bold text-foreground">{title}</h2>
                    <p className="text-xs text-muted-foreground">{subtitle}</p>
                </CardHeader>
                <CardContent className="border-t border-border p-4 md:p-6">
                    {isLoading ? (
                        <div className="flex flex-col gap-2">
                            <Skeleton className="h-10 w-full" />
                            <Skeleton className="h-10 w-full" />
                        </div>
                    ) : isError ? (
                        <div className="flex flex-col items-center gap-2 py-6 text-center">
                            <AlertTriangle className="h-8 w-8 text-destructive" aria-hidden />
                            <p className="text-sm font-semibold">Gagal memuat RM candidates</p>
                            <Button variant="outline" size="sm" onClick={() => refetch()}>
                                Coba lagi
                            </Button>
                        </div>
                    ) : candidates.length === 0 ? (
                        <div className="flex flex-col items-center gap-2 py-6 text-center">
                            <PackageSearch className="h-8 w-8 text-muted-foreground" aria-hidden />
                            <p className="text-sm text-muted-foreground">Tidak ada RM yang perlu di-order bulan ini.</p>
                        </div>
                    ) : (
                        <div className="flex flex-col gap-2">
                            {candidates.map((row) => (
                                <div
                                    key={row.rm_slug}
                                    className="flex items-center justify-between gap-3 rounded-md border border-border p-3"
                                >
                                    <div>
                                        <p className="text-sm font-semibold text-foreground">{row.rm_name}</p>
                                        <p className="text-xs text-muted-foreground">
                                            {row.rm_code ?? "-"} · {row.approved_qty} {row.uom ?? ""}
                                        </p>
                                        {row.supplier_name != null && (
                                            <p className="text-[10px] text-muted-foreground">
                                                {row.supplier_name} · {row.source ?? "-"}
                                            </p>
                                        )}
                                    </div>
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => setSelectedRm({ slug: row.rm_slug, qty: row.approved_qty })}
                                    >
                                        Detail
                                    </Button>
                                </div>
                            ))}
                        </div>
                    )}
                </CardContent>
            </Card>

            <RmSupplierCompareDialog
                rmSlug={selectedRm?.slug ?? null}
                defaultQty={selectedRm?.qty ?? 0}
                createPerm={createPerm}
                open={selectedRm !== null}
                onOpenChange={(open) => {
                    if (!open) setSelectedRm(null);
                }}
            />
        </>
    );
}
```

- [ ] **10.4 — Tambah prop `createPerm` pada dialog.** Di `apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx`:

Ganti tipe props (baris 51–56):

```tsx
export type RmSupplierCompareDialogProps = {
    rmSlug: string | null;
    defaultQty: number;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /**
     * Permission gating the "Add to PO" button. Defaults to the general
     * `purchase:po:create` so existing call sites keep their behaviour; the
     * fragrance page passes `purchase:candidates:fragrance:create`.
     */
    createPerm?: PermissionKey;
};
```

Ganti signature komponen (baris 58–63):

```tsx
export function RmSupplierCompareDialog({
    rmSlug,
    defaultQty,
    open,
    onOpenChange,
    createPerm = PERMISSIONS.purchase.poCreate,
}: RmSupplierCompareDialogProps) {
```

Ganti baris 65:

```tsx
    const canCreate = has(createPerm);
```

Ganti import `PERMISSIONS` (baris 29) agar juga membawa tipenya:

```tsx
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
```

Snippet ini hanya menjelaskan gate UI historis; final implementation juga wajib mempertahankan `scope`-based scoped fragrance query/action sesuai override Task 10.

- [ ] **10.5 — Refactor `candidates-card.tsx` jadi pemakai komponen bersama.** Ganti **seluruh isi** `apps/web/src/features/purchase/po/candidates/components/candidates-card.tsx` menjadi:

```tsx
import { PERMISSIONS } from "@/shared/permissions";
import { useRmCandidates } from "../use.candidates";
import { RmCandidatesList } from "./candidates-list";

/**
 * Combined summary card on /purchase/draft. Backed by the legacy
 * `GET /purchase/po/candidates` endpoint and gated by `purchase:po:read` —
 * unchanged behaviour, now rendered through the shared list component.
 */
export function RmOrderCandidatesCard() {
    const now = new Date();
    const { data, isLoading, isError, refetch } = useRmCandidates(now.getMonth() + 1, now.getFullYear());

    return (
        <RmCandidatesList
            title="RM Perlu Diorder Bulan Ini"
            subtitle="RM dengan Work Order disetujui periode berjalan."
            data={data}
            isLoading={isLoading}
            isError={isError}
            refetch={refetch}
            readPerm={PERMISSIONS.purchase.poRead}
            createPerm={PERMISSIONS.purchase.poCreate}
        />
    );
}
```

- [ ] **10.6 — Jalankan test komponen, harap PASS.** Dari `apps/web`:

```bash
bunx vitest run src/test/purchase/po/candidates/components/
```

Expected output: 5 test `candidates-list.test.tsx` lulus **dan** 3 test `candidates-card.test.tsx` (yang sudah ada) tetap lulus, plus `rm-supplier-compare-dialog.test.tsx` lulus. `0 failed`. Test kartu yang tetap hijau adalah bukti perilaku `/purchase/draft` tidak berubah.

- [ ] **10.7 — Typecheck.** Dari `apps/web`:

```bash
bun run typecheck
```

Expected output: `tsc --noEmit` selesai tanpa output (exit 0).

- [ ] **10.8 — Commit.**

```bash
git add apps/web/src/features/purchase/po/candidates/components apps/web/src/test/purchase/po/candidates/components/candidates-list.test.tsx
git commit -m "refactor(purchase): angkat list RM candidates ke komponen bersama"
```

Expected output: commit dibuat, hook lulus.

---

## Task 11 — Frontend: route files + sidebar

**REQUIRED SKILL:** `frontend-dev-flow`, `frontend-query-hooks`, `frontend-ui-design`, `frontend-type-safety`, `rbac-permissions`

### PERHATIAN — perbedaan path yang DISENGAJA

Path halaman frontend memakai **dash satu segmen**: `/purchase/candidates/general-local` dan `/purchase/candidates/general-import`.
Path API memakai **dua segmen**: `/purchase/po/candidates/general/local` dan `/purchase/po/candidates/general/import`.

Ini **disengaja** (spec §8.1) dan **bukan salah tulis**. Jangan "diperbaiki" jadi seragam.

### PERHATIAN — `routeTree.gen.ts`

`apps/web/src/routeTree.gen.ts` di-generate otomatis oleh plugin `tanstackStart()` di `apps/web/vite.config.ts` saat `bun run dev`/`bun run build`, **tapi file-nya tracked di git**. Menambah file route tanpa meregenerasi dan meng-commit `routeTree.gen.ts` membuat `bun run typecheck` gagal. Step 11.6 menangani ini secara eksplisit.

### Steps

- [ ] **11.1 — Buat route fragrance.** File baru `apps/web/src/app/(application)/purchase/candidates/fragrance/index.tsx`. Template dari `apps/web/src/app/(application)/suppliers/fragrance/index.tsx`. Route ID literal **wajib** berprefix `/(application)/`.

```tsx
import { createFileRoute } from "@tanstack/react-router";
import { candidatesQueries } from "@/features/purchase/po/candidates/candidates.queries";
import { RmCandidatesList } from "@/features/purchase/po/candidates/components/candidates-list";
import { useFragranceRmCandidates } from "@/features/purchase/po/candidates/use.candidates";
import { usePageTitle } from "@/components/providers/page-title";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

const period = () => {
    const now = new Date();
    return { month: now.getMonth() + 1, year: now.getFullYear() };
};

export const Route = createFileRoute("/(application)/purchase/candidates/fragrance/")({
    loader: ({ context }) => context.queryClient.ensureQueryData(candidatesQueries.fragrance(period())),
    beforeLoad: ({ context }) =>
        requirePermission(context.store, PERMISSIONS.purchase.candidatesFragranceRead),
    component: FragranceCandidatesPage,
});

function FragranceCandidatesPage() {
    usePageTitle("RM Fragrance Perlu Diorder");
    const { month, year } = period();
    const { data, isLoading, isError, refetch } = useFragranceRmCandidates(month, year);

    return (
        <div className="flex w-full flex-col gap-5">
            <div>
                <h1 className="bg-linear-to-r from-primary to-primary/60 bg-clip-text text-2xl font-bold uppercase tracking-tight text-transparent">
                    RM Fragrance Perlu Diorder
                </h1>
                <p className="text-sm font-medium text-muted-foreground">
                    RM fragrance dengan Work Order disetujui periode berjalan.
                </p>
            </div>
            <RmCandidatesList
                title="RM Fragrance Perlu Diorder"
                subtitle="RM fragrance dengan Work Order disetujui periode berjalan."
                data={data}
                isLoading={isLoading}
                isError={isError}
                refetch={refetch}
                readPerm={PERMISSIONS.purchase.candidatesFragranceRead}
                createPerm={PERMISSIONS.purchase.candidatesFragranceCreate}
            />
        </div>
    );
}
```

> Tidak ada `validateSearch`/`loaderDeps`: periode diambil dari kalender berjalan seperti kartu yang sudah ada, bukan dari query string. Menambahkan filter periode di URL adalah scope terpisah.

- [ ] **11.2 — Buat route general local.** File baru `apps/web/src/app/(application)/purchase/candidates/general-local/index.tsx`:

```tsx
import { createFileRoute } from "@tanstack/react-router";
import { candidatesQueries } from "@/features/purchase/po/candidates/candidates.queries";
import { RmCandidatesList } from "@/features/purchase/po/candidates/components/candidates-list";
import { useGeneralLocalRmCandidates } from "@/features/purchase/po/candidates/use.candidates";
import { usePageTitle } from "@/components/providers/page-title";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

const period = () => {
    const now = new Date();
    return { month: now.getMonth() + 1, year: now.getFullYear() };
};

export const Route = createFileRoute("/(application)/purchase/candidates/general-local/")({
    loader: ({ context }) => context.queryClient.ensureQueryData(candidatesQueries.generalLocal(period())),
    beforeLoad: ({ context }) =>
        requirePermission(context.store, PERMISSIONS.purchase.candidatesGeneralRead),
    component: GeneralLocalCandidatesPage,
});

function GeneralLocalCandidatesPage() {
    usePageTitle("RM General Local Perlu Diorder");
    const { month, year } = period();
    const { data, isLoading, isError, refetch } = useGeneralLocalRmCandidates(month, year);

    return (
        <div className="flex w-full flex-col gap-5">
            <div>
                <h1 className="bg-linear-to-r from-primary to-primary/60 bg-clip-text text-2xl font-bold uppercase tracking-tight text-transparent">
                    RM General Local Perlu Diorder
                </h1>
                <p className="text-sm font-medium text-muted-foreground">
                    RM dengan supplier utama lokal non-fragrance.
                </p>
            </div>
            <RmCandidatesList
                title="RM General Local Perlu Diorder"
                subtitle="RM dengan supplier utama lokal non-fragrance."
                data={data}
                isLoading={isLoading}
                isError={isError}
                refetch={refetch}
                readPerm={PERMISSIONS.purchase.candidatesGeneralRead}
                createPerm={PERMISSIONS.purchase.poCreate}
            />
        </div>
    );
}
```

- [ ] **11.3 — Buat route general import.** File baru `apps/web/src/app/(application)/purchase/candidates/general-import/index.tsx`:

```tsx
import { createFileRoute } from "@tanstack/react-router";
import { candidatesQueries } from "@/features/purchase/po/candidates/candidates.queries";
import { RmCandidatesList } from "@/features/purchase/po/candidates/components/candidates-list";
import { useGeneralImportRmCandidates } from "@/features/purchase/po/candidates/use.candidates";
import { usePageTitle } from "@/components/providers/page-title";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

const period = () => {
    const now = new Date();
    return { month: now.getMonth() + 1, year: now.getFullYear() };
};

export const Route = createFileRoute("/(application)/purchase/candidates/general-import/")({
    loader: ({ context }) => context.queryClient.ensureQueryData(candidatesQueries.generalImport(period())),
    beforeLoad: ({ context }) =>
        requirePermission(context.store, PERMISSIONS.purchase.candidatesGeneralRead),
    component: GeneralImportCandidatesPage,
});

function GeneralImportCandidatesPage() {
    usePageTitle("RM General Import Perlu Diorder");
    const { month, year } = period();
    const { data, isLoading, isError, refetch } = useGeneralImportRmCandidates(month, year);

    return (
        <div className="flex w-full flex-col gap-5">
            <div>
                <h1 className="bg-linear-to-r from-primary to-primary/60 bg-clip-text text-2xl font-bold uppercase tracking-tight text-transparent">
                    RM General Import Perlu Diorder
                </h1>
                <p className="text-sm font-medium text-muted-foreground">
                    RM dengan supplier utama import non-fragrance.
                </p>
            </div>
            <RmCandidatesList
                title="RM General Import Perlu Diorder"
                subtitle="RM dengan supplier utama import non-fragrance."
                data={data}
                isLoading={isLoading}
                isError={isError}
                refetch={refetch}
                readPerm={PERMISSIONS.purchase.candidatesGeneralRead}
                createPerm={PERMISSIONS.purchase.poCreate}
            />
        </div>
    );
}
```

- [ ] **11.4 — Tambah grup sidebar.** Di `apps/web/src/components/layout/sidebar.config.ts`, ganti grup "Purchase" (baris 313–331) menjadi:

```ts
      {
        title: "Purchase",
        icon: ShoppingCart,
        perm: [
          PERMISSIONS.purchase.poRead,
          PERMISSIONS.purchase.candidatesGeneralRead,
          PERMISSIONS.purchase.candidatesFragranceRead,
        ],
        items: [
          {
            title: "Purchase Draft",
            url: "/purchase/draft",
            icon: FileEdit,
            perm: PERMISSIONS.purchase.poRead,
          },
          {
            title: "Purchase Order",
            url: "/purchase/po",
            icon: ClipboardList,
            perm: PERMISSIONS.purchase.poRead,
          },
          {
            title: "RM Perlu Diorder",
            icon: Boxes,
            perm: [
              PERMISSIONS.purchase.candidatesGeneralRead,
              PERMISSIONS.purchase.candidatesFragranceRead,
            ],
            items: [
              {
                title: "Fragrance",
                url: "/purchase/candidates/fragrance",
                icon: FlaskConical,
                perm: PERMISSIONS.purchase.candidatesFragranceRead,
              },
              {
                title: "General Local",
                url: "/purchase/candidates/general-local",
                icon: Store,
                perm: PERMISSIONS.purchase.candidatesGeneralRead,
              },
              {
                title: "General Import",
                url: "/purchase/candidates/general-import",
                icon: TruckElectric,
                perm: PERMISSIONS.purchase.candidatesGeneralRead,
              },
            ],
          },
        ],
      },
```

`Boxes`, `FlaskConical`, `Store`, dan `TruckElectric` **sudah ada** di blok import `lucide-react` di baris 1–23 file itu — tidak ada import baru yang perlu ditambahkan.

**`BLOCKED_SUBMODULES` TIDAK diubah.** Path `/purchase/candidates/*` bukan child dari `/purchase/po`, jadi tidak ada item yang keliru ikut aktif.

- [ ] **11.5 — Tambah allowlist parity (WAJIB — kalau dilewat, commit ditolak).** Di `scripts/parity/allowlist.ts`, tambahkan satu entri:

```ts
// Documented intentional FE-only surfaces (no BE module by design).
// Additions require review — this is the only escape hatch from --strict.
export const FE_ALLOWLIST: readonly string[] = [
  "(application)/settings", // pure UI page (renders rbac settings) — no data module
  "(application)/purchase/draft", // standalone DRAFT list reusing BE module application/purchase/po
  "(application)/purchase/candidates", // bucketed RM candidate pages reusing BE module application/purchase/po/candidates
];
```

**Kenapa wajib:** `scripts/parity/module-parity.ts` mengumpulkan direktori FE dua level di bawah `app/(application)/`, sehingga direktori baru `purchase/candidates/` terdeteksi sebagai entry `(application)/purchase/candidates` dengan leaf `candidates`. Satu-satunya BE module berleaf `candidates` ada di `purchase/po/candidates`, jadi `moduleRelPath` (`purchase/candidates`) tidak cocok dan menghasilkan warning `kind: "path"`. `lefthook.yml` menjalankan `bun scripts/check-parity.ts --strict` di **pre-commit dan pre-push**, dan `--strict` menaikkan warning itu menjadi error — commit akan ditolak. Ini sudah diverifikasi dengan simulasi sebelum plan ini ditulis. Preseden persis: `(application)/purchase/draft`, yang ada di allowlist untuk alasan yang sama.

- [ ] **11.6 — Regenerasi dan commit `routeTree.gen.ts`.** Dari `apps/web`:

```bash
bun run build
```

Expected output: Vite build sukses. Efek sampingnya, plugin `tanstackStart()` menulis ulang `apps/web/src/routeTree.gen.ts` dengan ketiga route baru. Verifikasi dari root repo:

```bash
git diff --stat apps/web/src/routeTree.gen.ts
```

Expected output: baris menunjukkan `apps/web/src/routeTree.gen.ts` berubah (penambahan entry `PurchaseCandidatesFragranceIndexRoute`, `PurchaseCandidatesGeneralLocalIndexRoute`, `PurchaseCandidatesGeneralImportIndexRoute`). Kalau diff-nya **kosong**, route belum ter-generate — periksa penamaan direktori dan literal `createFileRoute` sebelum lanjut.

- [ ] **11.7 — Verifikasi parity + typecheck.** Dari root repo:

```bash
bun scripts/check-parity.ts --strict
```

Expected output: `enum-parity: 0 error` dan `module-parity: 0 error`.

Lalu dari `apps/web`:

```bash
bun run typecheck
```

Expected output: `tsc --noEmit` selesai tanpa output (exit 0).

- [ ] **11.8 — Commit.** Dari root repo:

```bash
git add "apps/web/src/app/(application)/purchase/candidates" apps/web/src/routeTree.gen.ts apps/web/src/components/layout/sidebar.config.ts scripts/parity/allowlist.ts
git commit -m "feat(purchase): halaman dan sidebar RM candidates per bucket"
```

Expected output: commit dibuat, hook `parity` dan `check-affected` lulus.

---

## Task 12 — Frontend: test route guard

**REQUIRED SKILL:** `frontend-testing`, `frontend-security-review`, `rbac-permissions`, `frontend-type-safety`

### Steps

- [ ] **12.1 — Tulis test.** Buat file baru `apps/web/src/test/purchase/po/candidates/routes.test.ts`. Pola verbatim dari `apps/web/src/test/purchase/po/routes.test.ts`.

Catatan: `requirePermission` (`apps/web/src/features/auth/require-permission.ts`) **early-return kalau `isServer`**, jadi test wajib jalan di jsdom — karena itu docblock `@vitest-environment jsdom` di baris pertama tidak boleh dihapus.

```ts
// @vitest-environment jsdom
import { createStore } from "jotai";
import { isRedirect } from "@tanstack/react-router";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { Route as FragranceCandidatesRoute } from "@/app/(application)/purchase/candidates/fragrance/index";
import { Route as GeneralLocalCandidatesRoute } from "@/app/(application)/purchase/candidates/general-local/index";
import { Route as GeneralImportCandidatesRoute } from "@/app/(application)/purchase/candidates/general-import/index";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import type { AuthUser } from "@/features/auth/auth.schema";

const fragranceQueryMock = vi.fn();
const generalLocalQueryMock = vi.fn();
const generalImportQueryMock = vi.fn();

vi.mock("@/features/purchase/po/candidates/candidates.queries", async (importOriginal) => {
    const actual = await importOriginal<
        typeof import("@/features/purchase/po/candidates/candidates.queries")
    >();
    return {
        ...actual,
        candidatesQueries: {
            ...actual.candidatesQueries,
            fragrance: (query: unknown) => {
                fragranceQueryMock(query);
                return { queryKey: ["purchase-po-candidates", "bucket", "fragrance", query], queryFn: vi.fn() };
            },
            generalLocal: (query: unknown) => {
                generalLocalQueryMock(query);
                return { queryKey: ["purchase-po-candidates", "bucket", "general-local", query], queryFn: vi.fn() };
            },
            generalImport: (query: unknown) => {
                generalImportQueryMock(query);
                return { queryKey: ["purchase-po-candidates", "bucket", "general-import", query], queryFn: vi.fn() };
            },
        },
    };
});

function makeUser(overrides: Partial<AuthUser> = {}): AuthUser {
    return {
        id: "u1",
        email: "a@b.com",
        status: "ACTIVE",
        role: "STAFF",
        permissions: [],
        profile: { first_name: "Mika", last_name: null, photo: null },
        ...overrides,
    };
}

function routeContext(user: AuthUser) {
    const store = createStore();
    store.set(currentUserAtom, user);
    return { context: { store } };
}

function expectDashboardRedirect(invokeBeforeLoad: () => unknown): void {
    try {
        invokeBeforeLoad();
        expect.fail("Expected route guard to throw a redirect");
    } catch (error) {
        expect(isRedirect(error)).toBe(true);
    }
}

describe("purchase RM candidates route guards", () => {
    beforeEach(() => {
        fragranceQueryMock.mockReset();
        generalLocalQueryMock.mockReset();
        generalImportQueryMock.mockReset();
    });

    it("fragrance route requires purchase:candidates:fragrance:read", () => {
        expectDashboardRedirect(() =>
            FragranceCandidatesRoute.options.beforeLoad?.(routeContext(makeUser()) as never),
        );
        expect(() =>
            FragranceCandidatesRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.purchase.candidatesFragranceRead] })) as never,
            ),
        ).not.toThrow();
    });

    it("candidatesGeneralRead alone does NOT unlock the fragrance route", () => {
        expectDashboardRedirect(() =>
            FragranceCandidatesRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.purchase.candidatesGeneralRead] })) as never,
            ),
        );
    });

    it("purchase:po:read alone does NOT unlock the fragrance route", () => {
        expectDashboardRedirect(() =>
            FragranceCandidatesRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.purchase.poRead] })) as never,
            ),
        );
    });

    it("general-local route requires purchase:candidates:general:read", () => {
        expectDashboardRedirect(() =>
            GeneralLocalCandidatesRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.purchase.candidatesFragranceRead] })) as never,
            ),
        );
        expect(() =>
            GeneralLocalCandidatesRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.purchase.candidatesGeneralRead] })) as never,
            ),
        ).not.toThrow();
    });

    it("general-import route requires purchase:candidates:general:read", () => {
        expectDashboardRedirect(() =>
            GeneralImportCandidatesRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.purchase.candidatesFragranceRead] })) as never,
            ),
        );
        expect(() =>
            GeneralImportCandidatesRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.purchase.candidatesGeneralRead] })) as never,
            ),
        ).not.toThrow();
    });

    it("each route loader prefetches its own bucket query option", async () => {
        const cases = [
            [FragranceCandidatesRoute, fragranceQueryMock],
            [GeneralLocalCandidatesRoute, generalLocalQueryMock],
            [GeneralImportCandidatesRoute, generalImportQueryMock],
        ] as const;

        for (const [route, queryMock] of cases) {
            const loader = route.options.loader;
            if (typeof loader !== "function") throw new Error("Candidate routes must define a loader");
            await loader({
                context: { queryClient: { ensureQueryData: (option: unknown) => option } },
            } as never);
            expect(queryMock).toHaveBeenCalledTimes(1);
        }

        expect(fragranceQueryMock).toHaveBeenCalledWith(
            expect.objectContaining({ month: expect.any(Number), year: expect.any(Number) }),
        );
    });
});
```

- [ ] **12.2 — Jalankan test, harap PASS.** Dari `apps/web`:

```bash
bunx vitest run src/test/purchase/po/candidates/routes.test.ts
```

Expected output: 6 test lulus, `0 failed`. Route sudah dibuat di Task 11, jadi ini verifikasi. **Kalau semua guard test gagal karena tidak ada redirect**, periksa docblock `@vitest-environment jsdom` — tanpa itu `requirePermission` early-return dan tidak pernah melempar.

- [ ] **12.3 — Jalankan seluruh test candidates FE.** Dari `apps/web`:

```bash
bunx vitest run src/test/purchase/po/candidates/
```

Expected output: seluruh file di direktori itu lulus (`candidates.service.test.ts`, `use.candidates.test.tsx`, `routes.test.ts`, `components/candidates-card.test.tsx`, `components/candidates-list.test.tsx`, `components/rm-supplier-compare-dialog.test.tsx`), `0 failed`.

- [ ] **12.4 — Commit.**

```bash
git add apps/web/src/test/purchase/po/candidates/routes.test.ts
git commit -m "test(purchase): route guard halaman RM candidates per bucket"
```

Expected output: commit dibuat, hook lulus.

---

## Task 13 — Verifikasi akhir seluruh repo

**REQUIRED SKILL:** `verification-before-completion`

### Status evidence

Implementasi tersedia pada branch hingga commit `d940cd3` (termasuk scoped endpoints dan advisory-lock serialization), tetapi checkbox verifikasi di bawah hanya boleh dicentang dari output segar pada sesi verifikasi. Sesi rekonsiliasi dokumentasi ini menghasilkan output fresh untuk parity strict saja, jadi 13.4 dicentang; gate, typecheck, dan backend suite 13.1–13.3 tetap kosong. Assignment role dan smoke manual juga belum dilakukan dan tetap kosong.

- [ ] **13.1 — Gate repo penuh.** Dari root repo:

```bash
bun run gate
```

Script ini ada di `package.json` root dan berisi `turbo run gate`. Turbo menjalankan task `gate` per paket:
- `packages/shared` → `bun run check:conventions && tsc --noEmit && bun test`
- `apps/api` → `bun run check:conventions && bun run check:arch && bun run typecheck`
- `apps/web` → `bun run check && vitest run --exclude 'src/test/arch/**'`

Expected output: `Tasks: N successful, N total`, `0 failed`. Kalau `apps/api` gagal di N1 naming, periksa suffix file yang baru dibuat.

- [ ] **13.2 — Typecheck frontend eksplisit.** Dari `apps/web`:

```bash
bun run typecheck
```

Expected output: `tsc --noEmit` selesai tanpa output (exit 0).

- [ ] **13.3 — Suite backend penuh.** `turbo run gate` **tidak** menjalankan test backend (task `gate` di `apps/api` berhenti di typecheck karena butuh Postgres + Redis). Jalankan manual dari `apps/api`:

```bash
bun test
```

Expected output: seluruh suite lulus, `0 fail`. Prasyarat: database test sudah ter-migrate (`bun run test:setup`) dan Redis berjalan.

- [x] **13.4 — Parity strict.** Dari root repo (fresh run during final documentation reconciliation: `enum-parity: 0 error`, `module-parity: 0 error`):

```bash
bun scripts/check-parity.ts --strict
```

Expected output: `enum-parity: 0 error`, `module-parity: 0 error`.

- [ ] **13.5 — Langkah rollout permission (manual, di luar kode).** Lewat IAM/Position management, assign bundle minimum berikut dan catat evidence deployment:
  - Buyer fragrance → `purchase:candidates:fragrance:read` + `purchase:candidates:fragrance:create`; tidak perlu `purchase:po:read`/`purchase:po:create` untuk scoped flow.
  - Buyer general → `purchase:candidates:general:read` + `purchase:po:read` + `purchase:po:create`.
  - Buyer gabungan → kedua bundle; create/replace generik memperoleh capability `BOTH`.

Assignment role/Position belum diverifikasi dalam percakapan dokumentasi ini dan checkbox harus tetap kosong.

- [ ] **13.6 — Smoke manual.** Jalankan `bun run dev` dari root, login sebagai user yang punya ketiga key, lalu verifikasi:
  - Sidebar grup "Purchase" menampilkan anak grup "RM Perlu Diorder" dengan tiga item.
  - `/purchase/candidates/fragrance` memuat daftar dan memanggil `GET /api/app/purchase/po/candidates/fragrance`.
  - Compare fragrance memanggil scoped `GET .../fragrance/:rm_slug/suppliers`; add memanggil scoped `POST .../fragrance/:rm_slug/add-to-draft`, menerima 201, dan berfungsi tanpa `purchase:po:read`.
  - `/purchase/candidates/general-local` memanggil `GET /api/app/purchase/po/candidates/general/local`.
  - `/purchase/candidates/general-import` memanggil `GET /api/app/purchase/po/candidates/general/import`.
  - `/purchase/draft` masih menampilkan kartu "RM Perlu Diorder Bulan Ini" dengan isi gabungan seperti sebelumnya.

---

## Self-Review

### 1. Coverage terhadap spec

| Requirement spec | Task |
|---|---|
| §4.1 Aturan bucket (fragrance tidak filter `source`) | 3, 4, 5, 6 |
| §5 Struktur sub-modul backend `{schema,service,controller,route}` | 4, 5, 6 |
| §5.1 Lima endpoint + permission/status-nya | 4, 5, 6 |
| §5.1 Endpoint lama tidak diubah | 3 (keputusan file terpisah), 3.3, 8 |
| §5.2 Prisma query builder (bukan `$queryRaw`), include supplier preferred | 3 |
| §5.3 Anti-duplikasi lewat DB service internal | 3 |
| §6 Satu shared schema bucket + satu test untuk bentuk response bersama | 2 |
| §7.1 Tiga permission key baru | 1 |
| §7.2 Capability `GENERAL_ONLY` / `FRAGRANCE_ONLY` / `BOTH` dan scoped fragrance flow | Global Constraints, 4, 7, 9, 10, 12 |
| §7.4 Role bundle sebagai langkah deployment tersendiri | 1 (catatan), 13.5 |
| §8.1 Sidebar grup anak "RM Perlu Diorder", `BLOCKED_SUBMODULES` tidak diubah | 11.4 |
| §8.2 Tiga route file | 11.1–11.3 |
| §8.3 Service/query/hook bucket + scoped fragrance actions, list bersama, card legacy tetap ada | 9, 10 |
| §9 Scope stabil (compare general/legacy, open-by-rm, Prisma) | Wrapper scoped fragrance mereuse service compare inti; tidak ada migrasi |
| §10 Test BE unit per bucket | 4, 5, 6 |
| §10 Test BE invarian jumlah | 8 |
| §10 Test BE integration 200/403 + isolasi fragrance | 7 |
| §10 Test shared schema | 2 |
| §10 Test FE `candidates-list` + tiap halaman memanggil endpoint yang benar | 10.1, 9.1, 12 |
| §11 Sequencing gate → paralel | Catatan Global + gate di 2.6 |

**Requirement yang tidak tercakup spec dan sudah ditambahkan sebagai task:**

- **`scripts/parity/allowlist.ts` (Task 11.5).** Spec tidak menyebutnya. Tanpa entri ini, `bun scripts/check-parity.ts --strict` di pre-commit **menolak commit** Task 11 dengan `ERROR path (application)/purchase/candidates`. Sudah diverifikasi lewat simulasi `checkModuleParity` sebelum plan ditulis, dan preseden `(application)/purchase/draft` sudah ada di allowlist untuk kasus yang identik.
- **`routeTree.gen.ts` (Task 11.6).** Spec tidak menyebutnya; file tracked di git dan `typecheck` gagal tanpa regenerasi.
- **Scoped fragrance dialog/action.** Final implementation tidak hanya mengganti permission pada endpoint lama: compare/add fragrance memakai endpoint scoped, sedangkan call site general dan legacy tetap berperilaku lama.

### 2. Konsistensi tipe/nama (diverifikasi silang antar task)

| Simbol | Nilai tunggal | Muncul di |
|---|---|---|
| `PERMISSIONS.purchase.candidatesGeneralRead` → `"purchase:candidates:general:read"` | konsisten | 1, 5.6, 6.6, 7, 11.2, 11.3, 11.4, 12 |
| `PERMISSIONS.purchase.candidatesFragranceRead` → `"purchase:candidates:fragrance:read"` | konsisten | 1, 4.6, 7, 10.1, 11.1, 11.4, 12 |
| `PERMISSIONS.purchase.candidatesFragranceCreate` → `"purchase:candidates:fragrance:create"` | konsisten | 1, 10.1, 11.1 |
| `ResponsePurchaseRmCandidateBucketSchema` / `...BucketDTO` | konsisten | 2, 3, 4.4, 5.4, 6.4, 9.3, 10.3 |
| `listCandidatesForSupplierWhere` | konsisten | 3, 4.4, 5.4, 6.4 |
| `listFragranceCandidates` / `listGeneralLocalCandidates` / `listGeneralImportCandidates` | nama BE service **dan** FE service identik, sengaja | 4.4/5.4/6.4 (BE), 9.3 (FE), 4.1/5.1/6.1/8 (test BE), 9.1 (test FE) |
| `useFragranceRmCandidates` / `useGeneralLocalRmCandidates` / `useGeneralImportRmCandidates` | konsisten | 9.6, 10.1, 11.1, 11.2, 11.3 |
| `candidatesQueries.fragrance` / `.generalLocal` / `.generalImport` | konsisten | 9.5, 11.1, 11.2, 11.3, 12.1 |
| `RmCandidatesList` (komponen) | konsisten | 10.1, 10.3, 10.5, 11.1, 11.2, 11.3 |
| Path API `general/local` vs path FE `general-local` | sengaja berbeda, ditandai eksplisit | 9.3, 11 (peringatan) |

### 3. Verifikasi path relatif `.js`

Dihitung, bukan disalin:

| File | Target | Naik | Hasil |
|---|---|---|---|
| `modules/application/purchase/po/candidates/candidates.bucket.service.ts` | `src/config/prisma.js` | 5 | `../../../../../config/prisma.js` — sama dengan `candidates.service.ts` baris 1 ✓ |
| `modules/.../candidates/<bucket>/<bucket>.controller.ts` | `src/lib/api.response.js` | 6 | `../../../../../../lib/api.response.js` — satu level lebih dalam dari `suppliers.controller.ts` (yang pakai 5) ✓ |
| `modules/.../candidates/<bucket>/<bucket>.route.ts` | `src/lib/validator.js`, `src/middleware/permission.js`, `src/types/index.js` | 6 | `../../../../../../…` ✓ |
| `modules/.../candidates/<bucket>/<bucket>.service.ts` | DB service bucket | 1 | `../candidates.bucket.service.js` ✓ |
| `test/purchase/po/candidates/<bucket>/<bucket>.service.test.ts` | `src/config/prisma.js` | 5 | `../../../../../config/prisma.js` — satu level lebih dalam dari `candidates.service.test.ts` (yang pakai 4) ✓ |
| `test/purchase/po/candidates/<bucket>/<bucket>.service.test.ts` | `src/modules/...` | 5 | `../../../../../modules/application/purchase/po/candidates/<bucket>/<bucket>.service.js` ✓ |
| `test/purchase/po/candidates/buckets.routes.test.ts` | `src/app.js`, `src/config/prisma.js`, `src/lib/paseto.js` | 4 | `../../../../…` — identik dengan `candidates.routes.test.ts` ✓ |
| `test/purchase/po/candidates/buckets.routes.test.ts` | `src/test/setup.js` | 3 | `../../../setup.js` ✓ |
| `test/purchase/po/candidates/buckets.invariant.test.ts` | `src/config/prisma.js`, `src/modules/...` | 4 | `../../../../…` ✓ |
| `shared/src/purchase/po/candidates/bucket.schema.ts` | `shared/src/purchase/po/candidates.schema.ts` | 1 | `../candidates.schema.js` ✓ |
| `shared/src/purchase/po/candidates/bucket.schema.ts` | `shared/src/enums.ts` | 3 | `../../../enums.js` ✓ |

---

## Risiko Eksekusi (urut dari yang paling mungkin menggigit)

1. **Pre-commit parity `--strict`.** Kalau Task 11.5 dilewat, commit Task 11 ditolak. Gejalanya bukan error TypeScript, melainkan output `module-parity: 1 error` dari hook — mudah disalahartikan sebagai masalah lain.
2. **`routeTree.gen.ts` lupa di-commit.** `typecheck` gagal dengan error yang menunjuk ke `routeTree.gen.ts`, bukan ke file route yang baru dibuat.
3. **`is_system: true` di token test.** Test 403 palsu-lulus jadi 200 dan gate permission tidak menguji apa pun — kegagalan senyap, gate tetap hijau.
4. **Path relatif `.js` di test bucket.** Direktori test bucket satu level lebih dalam dari test candidates yang sudah ada; menyalin import dari `candidates.service.test.ts` apa adanya akan salah satu level.
5. **Mount route Hono.** `poRoute.route("/candidates", candidatesRoute)` sudah terpasang di baris 61 dengan handler `GET /`. Kalau bucket dipasang sebagai `poRoute.route("/candidates", fragranceRoute)` dengan path `/fragrance` di dalamnya, hasilnya bisa bentrok/urutan yang salah. Ikuti bentuk di Task 6.7 persis.
6. **Nested include vs `where` Prisma.** Filter `supplier_materials.some` di `where` dan filter di `include` dievaluasi terpisah. Kalau `where` di `include` lupa dipasang, mapping bisa mengambil supplier yang bukan preferred. Guard `if (!preferred) return []` di Task 3 menahan crash, tapi bukan penahan kesalahan logika — test bucket-lah yang menangkapnya.
7. **`bun test` backend butuh infra.** Postgres test DB + Redis harus hidup. `turbo run gate` tidak menjalankannya, sehingga gate bisa hijau padahal test bucket belum pernah dijalankan. Task 13.3 memaksanya eksplisit.
8. **Invarian "tepat satu preferred supplier" tidak ditegakkan DB.** Spec §4.2 mengakui ini risiko yang diterima. Kalau di produksi ada RM dengan dua preferred supplier, `take: 1` memilih satu secara non-deterministik dan jumlah bucket tetap sama dengan endpoint lama — jadi test invarian Task 8 **tidak** akan menangkapnya. Ini di luar scope, tapi jangan salah paham bahwa test itu menjaminnya.
