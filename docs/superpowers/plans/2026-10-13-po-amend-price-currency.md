# PO Amend Harga, Currency, Biaya & Termin Nominal + Currency Draft — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Perluas amend PO ORDERED/PARTIALLY_RECEIVED agar dapat mengubah ETA, harga per item, currency, biaya, dan termin berbasis nominal dalam satu operasi atomik, dan izinkan draft memilih currency PO tanpa menulis ke master.

**Architecture:** Kontrak baru `RequestPurchaseOrderAmendSchema` di `@erp/shared`. Backend memindahkan amend ke sub-feature `po/amend/` (pola `po/receipt/`) yang memakai helper `po.service.ts` yang di-export tanpa perubahan logika; termin dihitung oleh fungsi murni `resolveAmendPaymentTerms`. Frontend mengganti `AmendDialog` dengan drawer yang dipecah per bagian, dengan logika murni `po-amend-calc.ts` + `po-amend-payload.ts`.

**Tech Stack:** Bun, Hono, Prisma 7 (`@prisma/adapter-pg`), Zod 4, `@erp/shared`, TanStack Start + React 19, TanStack Query, react-hook-form, Vitest (web), `bun test` (api/shared).

**Spec:** [`docs/superpowers/specs/2026-10-13-po-amend-price-currency-design.md`](../specs/2026-10-13-po-amend-price-currency-design.md)

---

## Execution Context

- Execution mode: `FULL EXECUTION` (dipilih user 2026-10-13)
- Executor: `Inline — superpowers:executing-plans (Claude Code, sesi ini)`
- Branch: `feature/po-amend-payment-invoice` (base `main` @ `04deb8b4`)
- Spec commit: `1f1c1f43` (+ koreksi spec di commit plan ini)
- Contract commit: `2968be54` (Task 3)

## Global Constraints

Gate rules dari SOP (spec §15–§16) yang berlaku di setiap task:

- Wire schema hanya di `@erp/shared`; BE `*.schema.ts` hanya `export *` (R005/CS1); FE import langsung, tanpa mirror (F005).
- Tidak ada `RequestCreate*`/`RequestUpdate*`; setiap `XSchema` punya `XDTO` (R005).
- Tidak ada `z.coerce.*` (R009/F007). FE mengonversi string → number di payload builder.
- Setiap handler mutasi memanggil `logActivity` tepat satu kali (R002); respons via `sendSuccess` (R004); route `export default` (R006).
- ≥2 mutasi dalam satu `prisma.$transaction` (R003). Raw SQL hanya tagged template + `Prisma.join`, row type eksplisit.
- Hanya service menyentuh prisma (D1). Arah layer route → controller → service → schema (L1–L3); tidak ada siklus (C1/C2).
- Tanpa `any`, `as any`, `Record<string, any>`, `Function` (R001/F001). `useMutation` ber-generic eksplisit (F004); hook mutasi `useAction*`/`useForm*` (F002).
- Komponen ≤ 400 baris (F003, advisory).
- Backend & shared: TDD wajib (RED → GREEN). FE: TDD untuk logic/service/hook; komponen presentasi diverifikasi di browser (`docs/conventions/testing-policy.md`).
- Test DB: jalankan test API hanya dengan target `.env.test` yang terverifikasi (`NODE_ENV=test`, `DATABASE_URL` test). **Jangan** menjalankan test terhadap DB produksi (`apps/api/.env` = prod di host ini). Satu runner per pasangan DB/Redis test; catat slot di Verification Ledger.
- Commit di host 2-CPU: `TURBO_CONCURRENCY=1 git commit ...`.
- Lock order amend: PO+supplier → item PO → supplier_materials (konsisten dengan draft/approve).

## Deviasi dari Spec (diputuskan saat planning)

| Spec | Plan | Alasan |
|---|---|---|
| §9 route test di file baru `amend.routes.test.ts` | Route test amend tetap di `apps/api/src/test/purchase/po/po.routes.test.ts` | Fixture token/RBAC/warehouse sudah ada di file itu; menyalin fixture = duplikasi |
| Task 13 drawer memakai `<Form methods>` (frontend-ui-design) | Drawer memakai state React (`useAmendDrawerState`), bukan react-hook-form | Baris harga/biaya/termin saling menghitung ulang; `useFieldArray` + `watch` lebih rumit dan rawan render loop. Konsekuensi: Enter tidak submit. Disetujui user saat frontend-code-review |
| Task 4 `amend.terms.ts` | `amend.utils.ts` | Gate N1/N2 hanya mengizinkan suffix tertentu |
| §9 service test lama dipindah | Test amend lama di `po.service.test.ts` (describe "Purchase Order amend and cancel") dipindah ke `amend/amend.service.test.ts`; test cancel tetap | File baru punya fixture sendiri yang ringkas |

## File Structure

**Shared (`packages/shared/src/purchase/po/`)**
- Modify `po.schema.ts` — export `PurchaseNonnegativeDecimalSchema`, tambah `PurchasePositiveMoneySchema`, tambah `PurchaseOrderAmendAuditSchema` (before/after `AMENDED`), tambah `supplier.currency` opsional pada response.
- Create `amend/amend.schema.ts` — `RequestPurchaseOrderAmendSchema` + DTO.
- Create `amend/amend.schema.test.ts`.
- Modify `po.schema.test.ts` — timeline `AMENDED` lama/baru.

**Backend (`apps/api/src/modules/application/purchase/po/`)**
- Modify `po.service.ts` — export helper (`round2`, `lineSnapshot`, `chargeInputsFromRows`, `makeSlug`, `assertPurchaseTotalsWithinBounds`, `supplierFromLockedPo`, `jakartaDay`, `resolveDetail`); parse timeline `AMENDED` dengan `PurchaseOrderAmendAuditSchema`; `supplier.currency` di detail; currency draft; hapus `amendPurchaseOrder`.
- Modify `po.controller.ts` — hapus `amendHandler`.
- Modify `po.route.ts` — hapus schema & route amend lama; mount `amendRoute`; tambah `currency` pada pick create/replace.
- Create `amend/amend.schema.ts`, `amend/amend.service.ts`, `amend/amend.controller.ts`, `amend/amend.route.ts`.

**Backend tests (`apps/api/src/test/purchase/po/`)**
- Create `amend/amend.terms.test.ts` (unit, tanpa DB fixture).
- Create `amend/amend.service.test.ts` (DB).
- Modify `po.service.test.ts` — hapus test amend yang dipindah; tambah test currency draft.
- Modify `po.routes.test.ts` — migrasi test amend ke payload nominal.

**Frontend (`apps/web/src/features/purchase/po/`)**
- Modify `po.service.ts`, `use.po.ts` — tipe `RequestPurchaseOrderAmendDTO`.
- Create `po-amend-calc.ts`; rewrite `po-amend-payload.ts`.
- Create `components/actions/amend-drawer.tsx`, `amend-price-lines.tsx`, `amend-payment-terms.tsx`, `amend-summary.tsx`, `amend-form.ts`; delete `components/actions/amend-dialog.tsx`.
- Modify `components/po-detail.tsx`, `components/po-timeline.tsx`.
- Modify `components/form/po.form.schema.ts`, `po-editor.tsx`, `po-line-editor.tsx`, `po-editor-defaults.ts`; create `components/form/po-currency-select.tsx`.
- Modify `apps/web/src/features/purchase/docs/purchase-guide-page.tsx`.

**Frontend tests (`apps/web/src/test/purchase/po/`)**
- Create `po-amend-calc.test.ts`; rewrite `po-amend-payload.test.ts`; modify `po.service.test.ts`, `use.po.test.tsx`; create `po-form-currency.test.ts`; update `components/po-timeline.test.tsx`; delete/replace amend-dialog component expectations in `components/po-actions.test.tsx` / `po-detail.test.tsx` that reference the old dialog text.

**Docs**
- `docs/App/purchase/PRD.md`, `docs/App/purchase/business-flow.md`, `apps/api/docs/application/purchase/po/README.md`, `apps/api/docs/application/purchase/po/frontend-integration.md`.

## Dependency Order

```
Phase 0  Task 1 (baseline + DB no-change gate)
Phase 1  Task 2 → Task 3   (shared contract; commit = contract commit)
Phase 2  ┌ BE track: Task 4 → 5 → 6 → 7 → 8 → 9 (gate) 
         └ FE track: Task 10 → 11 → 12 → 13 → 14 → 15 → 16 (gate)   [paralel dengan BE setelah Task 3]
Phase 3  Task 17 (docs) → Task 18 (integration review + fresh gates)
```

FE tidak menunggu BE atau API yang berjalan. Task 8 (draft currency BE) dan Task 15 (draft currency FE) independen satu sama lain.

---

## Phase 0 — Baseline & Database Gate

### Task 1: Baseline dan bukti database tanpa perubahan

**REQUIRED SKILL:** `backend-database`, `verification-before-completion`

**Files:** tidak ada perubahan file; hasil dicatat di Verification Ledger plan ini.

**Verification:** `cd apps/api && bunx prisma validate && bunx prisma migrate diff --from-schema-datamodel prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --exit-code` → exit 0, "No difference detected"

- [ ] **Step 1: Inspeksi model yang dipakai**

Baca `apps/api/prisma/schema.prisma` model `PurchaseOrder` (currency, exchange_rate, exchange_rate_date, exchange_rate_history_id, subtotal/total), `PurchaseOrderItem` (unit_price, unit_price_idr, line_total, line_total_idr), `PurchaseOrderCharge`, `PurchaseOrderPaymentTerm` (amount, amount_idr, percent_of_total Decimal(6,2)), `SupplierMaterial.unit_price`, enum `PurchaseOrderChangeType` (AMENDED, PAYMENT_TERMS_AMENDED). Konfirmasi tidak ada kolom/enum/index baru yang dibutuhkan.

- [ ] **Step 2: Validasi schema**

Run: `cd apps/api && bunx prisma validate`
Expected: `The schema at prisma/schema.prisma is valid`

- [ ] **Step 3: Baseline test terfokus (test DB)**

Verifikasi target dulu: `cd apps/api && NODE_ENV=test bun -e 'console.log(new URL(process.env.DATABASE_URL!).pathname)'` → harus nama DB test dari `.env.test`, bukan DB prod.

Run: `cd apps/api && NODE_ENV=test bun test src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.routes.test.ts src/test/purchase/po/po.payment-terms.test.ts`
Expected: PASS semua. Jika gagal → STOP, catat, investigasi (`systematic-debugging`); baseline gagal tidak boleh diatribusikan ke fitur.

Run: `cd packages/shared && bun test src/purchase/po` → PASS.
Run: `cd apps/web && bun run test:logic -- src/test/purchase/po` → PASS.

- [ ] **Step 4: Catat bukti di Verification Ledger** (bagian akhir plan): perintah, exit code, nama DB test, keputusan "tanpa migrasi".

---

## Phase 1 — Shared Contract

### Task 2: Skema dasar + `RequestPurchaseOrderAmendSchema`

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `test-driven-development`

**Files:**
- Modify: `packages/shared/src/purchase/po/po.schema.ts:35-44`
- Create: `packages/shared/src/purchase/po/amend/amend.schema.ts`
- Test: `packages/shared/src/purchase/po/amend/amend.schema.test.ts`

**Verification:** `cd packages/shared && bun test src/purchase/po/amend && bun run check` → PASS, 0 convention error

- [ ] **Step 1: Tulis test yang gagal**

```ts
// packages/shared/src/purchase/po/amend/amend.schema.test.ts
import { describe, expect, test } from "bun:test";
import { RequestPurchaseOrderAmendSchema } from "./amend.schema.js";

const base = { expected_version: 3, reason: "Supplier revisi harga" };

describe("RequestPurchaseOrderAmendSchema", () => {
  test("accepts an ETA-only amend", () => {
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, expected_delivery_date: "2026-11-02" }).success).toBe(true);
  });

  test("accepts price, charges and nominal terms together", () => {
    const parsed = RequestPurchaseOrderAmendSchema.safeParse({
      ...base,
      items: [{ item_slug: "poi-1", unit_price: 12.5, sync_master_price: true }],
      charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: 11 }],
      payment_terms: [{ slug: "pot-1", amount: 500, due_date: "2026-10-20" }, { amount: 1060, due_date: "2026-12-15" }],
    });
    expect(parsed.success).toBe(true);
  });

  test("requires at least one amendable section", () => {
    const parsed = RequestPurchaseOrderAmendSchema.safeParse(base);
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]?.message).toBe("Minimal satu perubahan wajib diisi");
  });

  test("rejects unknown fields such as qty, notes and supplier", () => {
    for (const extra of [{ notes: "x" }, { supplier_slug: "s" }]) {
      expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, expected_delivery_date: null, ...extra }).success).toBe(false);
    }
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, items: [{ item_slug: "poi-1", unit_price: 1, ordered_qty: 5 }] }).success).toBe(false);
  });

  test("rejects an empty items array", () => {
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, items: [] }).success).toBe(false);
  });

  test("rejects duplicate item slugs and duplicate term slugs", () => {
    const items = RequestPurchaseOrderAmendSchema.safeParse({ ...base, items: [{ item_slug: "a", unit_price: 1 }, { item_slug: "a", unit_price: 2 }] });
    expect(items.error?.issues[0]).toMatchObject({ path: ["items", 1, "item_slug"], message: "Item PO tidak boleh duplikat" });
    const terms = RequestPurchaseOrderAmendSchema.safeParse({ ...base, payment_terms: [{ slug: "t", amount: 1, due_date: "2026-10-01" }, { slug: "t", amount: 1, due_date: "2026-10-02" }] });
    expect(terms.error?.issues[0]).toMatchObject({ path: ["payment_terms", 1, "slug"], message: "Identitas termin pembayaran tidak boleh duplikat" });
  });

  test("term amount must be positive with at most 2 decimals", () => {
    for (const amount of [0, -1, 1.234]) {
      expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, payment_terms: [{ amount, due_date: "2026-10-01" }] }).success).toBe(false);
    }
  });

  test("currency requires expected_exchange_rate_history_id to be present (null allowed)", () => {
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, currency: "USD" }).error?.issues[0]).toMatchObject({ path: ["expected_exchange_rate_history_id"] });
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, currency: "IDR", expected_exchange_rate_history_id: null }).success).toBe(true);
  });

  test("does not coerce numeric strings", () => {
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, items: [{ item_slug: "a", unit_price: "12" }] }).success).toBe(false);
  });
});
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `cd packages/shared && bun test src/purchase/po/amend`
Expected: FAIL — `Cannot find module './amend.schema.js'`

- [ ] **Step 3: Export skema dasar di `po.schema.ts`**

Ganti `const PurchaseNonnegativeDecimalSchema = z` (baris 35) menjadi `export const PurchaseNonnegativeDecimalSchema = z`, lalu tepat di bawah definisinya tambahkan:

```ts
export const PurchasePositiveMoneySchema = PurchaseNonnegativeDecimalSchema.refine((value) => value > 0, "Nominal wajib lebih dari 0");
export type PurchasePositiveMoneyDTO = z.infer<typeof PurchasePositiveMoneySchema>;
export type PurchaseNonnegativeDecimalDTO = z.infer<typeof PurchaseNonnegativeDecimalSchema>;
```

- [ ] **Step 4: Buat `amend.schema.ts`**

```ts
// packages/shared/src/purchase/po/amend/amend.schema.ts
import { z } from "zod";
import { zDate } from "../../../lib/boundary.js";
import { SupplierCurrency } from "../../../enums.js";
import {
  PurchaseNonnegativeDecimalSchema,
  PurchaseOrderChargeInputSchema,
  PurchasePositiveMoneySchema,
} from "../po.schema.js";

const uniqueBy = <T>(key: (row: T) => string | undefined, field: string, message: string) =>
  (rows: readonly T[], ctx: z.RefinementCtx): void => {
    const seen = new Set<string>();
    rows.forEach((row, index) => {
      const value = key(row);
      if (value === undefined) return;
      if (seen.has(value)) ctx.addIssue({ code: "custom", path: [index, field], message });
      seen.add(value);
    });
  };

const AmendItemSchema = z.object({
  item_slug: z.string().trim().min(1).max(255),
  unit_price: PurchaseNonnegativeDecimalSchema,
  sync_master_price: z.boolean().optional(),
}).strict();

const AmendPaymentTermSchema = z.object({
  slug: z.string().trim().min(1).max(255).optional(),
  amount: PurchasePositiveMoneySchema,
  due_date: zDate,
}).strict();

export const RequestPurchaseOrderAmendSchema = z.object({
  expected_version: z.number().int().positive(),
  reason: z.string().trim().min(1, "Alasan amend wajib diisi").max(500),
  expected_delivery_date: zDate.nullable().optional(),
  currency: z.enum(SupplierCurrency).optional(),
  expected_exchange_rate_history_id: z.string().uuid().nullable().optional(),
  items: z.array(AmendItemSchema).min(1).max(200)
    .superRefine(uniqueBy((row) => row.item_slug, "item_slug", "Item PO tidak boleh duplikat")).optional(),
  charges: z.array(PurchaseOrderChargeInputSchema).max(20, "Maksimal 20 biaya tambahan").optional(),
  payment_terms: z.array(AmendPaymentTermSchema).max(20, "Maksimal 20 termin pembayaran")
    .superRefine(uniqueBy((row) => row.slug, "slug", "Identitas termin pembayaran tidak boleh duplikat")).optional(),
}).strict().superRefine((value, ctx) => {
  const touched = value.expected_delivery_date !== undefined || value.currency !== undefined
    || value.items !== undefined || value.charges !== undefined || value.payment_terms !== undefined;
  if (!touched) ctx.addIssue({ code: "custom", path: [], message: "Minimal satu perubahan wajib diisi" });
  if (value.currency !== undefined && value.expected_exchange_rate_history_id === undefined) {
    ctx.addIssue({ code: "custom", path: ["expected_exchange_rate_history_id"], message: "Snapshot kurs wajib dikirim saat mengganti mata uang" });
  }
});
export type RequestPurchaseOrderAmendDTO = z.input<typeof RequestPurchaseOrderAmendSchema>;
```

Catatan: `PurchaseOrderChargeInputSchema` sudah ber-`superRefine`; dipakai sebagai elemen array apa adanya.

- [ ] **Step 5: Jalankan test, pastikan lulus**

Run: `cd packages/shared && bun test src/purchase/po/amend`
Expected: PASS (9 tests)

- [ ] **Step 6: Convention + typecheck**

Run: `cd packages/shared && bun run check`
Expected: `0 error`, tsc tanpa error

- [ ] **Step 7: Commit**

```bash
git add packages/shared/src/purchase/po/po.schema.ts packages/shared/src/purchase/po/amend/
TURBO_CONCURRENCY=1 git commit -m "feat(shared): add PO amend request contract with nominal terms

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 3: Audit timeline `AMENDED` + `supplier.currency` di response

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `test-driven-development`

**Files:**
- Modify: `packages/shared/src/purchase/po/po.schema.ts` (union timeline `AMENDED` ±baris 320-333; `ResponsePurchaseOrderSchema.supplier` baris 403)
- Test: `packages/shared/src/purchase/po/po.schema.test.ts`

**Verification:** `cd packages/shared && bun test src/purchase/po && bun run check` → PASS

- [ ] **Step 1: Tulis test yang gagal** (tambahkan di `po.schema.test.ts`, import `PurchaseOrderAmendAuditSchema` dari `./po.schema.js`)

```ts
describe("AMENDED timeline audit", () => {
  const entry = (before: object, after: object) => ({
    type: "AMENDED", reason: "Revisi", actor: "a@x.id", created_at: "2026-10-13T00:00:00.000Z", before, after,
  });

  test("legacy ETA-only rows still parse", () => {
    expect(PurchaseOrderTimelineEntrySchema.safeParse(entry(
      { version: 2, expected_delivery_date: null },
      { version: 3, expected_delivery_date: "2026-11-02T00:00:00.000Z" },
    )).success).toBe(true);
  });

  test("price, currency, charge and total snapshots parse", () => {
    const parsed = PurchaseOrderTimelineEntrySchema.safeParse(entry(
      { version: 2, expected_delivery_date: null, currency: "USD", exchange_rate: 16000, exchange_rate_history_id: "8b3c1d2e-0f6a-4b7c-9d8e-1a2b3c4d5e6f",
        items: [{ item_slug: "poi-1", rm_name: "Ethanol", unit_price: 12.5 }],
        charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: 11, amount: 165 }],
        subtotal_amount: 1500, total_amount: 1665, total_amount_idr: 26640000 },
      { version: 3, expected_delivery_date: null, currency: "IDR", exchange_rate: 1, exchange_rate_history_id: null,
        items: [{ item_slug: "poi-1", rm_name: "Ethanol", unit_price: 200000 }],
        charges: [], subtotal_amount: 24000000, total_amount: 24000000, total_amount_idr: 24000000 },
    ));
    expect(parsed.success).toBe(true);
  });

  test("PurchaseOrderAmendAuditSchema rejects unknown keys", () => {
    expect(PurchaseOrderAmendAuditSchema.safeParse({ version: 1, expected_delivery_date: null, qty: 4 }).success).toBe(false);
  });

  test("detail supplier currency is optional", () => {
    expect(ResponsePurchaseOrderSchema.shape.supplier.safeParse({ slug: "s", code: "S", name: "Sup" }).success).toBe(true);
    expect(ResponsePurchaseOrderSchema.shape.supplier.safeParse({ slug: "s", code: "S", name: "Sup", currency: "USD" }).success).toBe(true);
  });
});
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `cd packages/shared && bun test src/purchase/po/po.schema.test.ts`
Expected: FAIL — `PurchaseOrderAmendAuditSchema` tidak di-export / keys tidak dikenal

- [ ] **Step 3: Implementasi** — di `po.schema.ts`, sebelum union timeline, tambahkan:

```ts
export const PurchaseOrderAmendAuditSchema = z.object({
  version: z.number().int().positive(),
  expected_delivery_date: zDate.nullable(),
  currency: z.enum(SupplierCurrency).optional(),
  exchange_rate: z.number().positive().optional(),
  exchange_rate_history_id: z.string().nullable().optional(),
  items: z.array(z.object({ item_slug: z.string(), rm_name: z.string(), unit_price: z.number().nonnegative() }).strict()).optional(),
  charges: z.array(z.object({
    label: z.string(), charge_type: PurchaseOrderChargeTypeEnumSchema,
    percent_value: z.number().nullable(), amount: z.number().nonnegative(),
  }).strict()).optional(),
  subtotal_amount: z.number().nonnegative().optional(),
  total_amount: z.number().nonnegative().optional(),
  total_amount_idr: z.number().nonnegative().optional(),
}).strict();
export type PurchaseOrderAmendAuditDTO = z.infer<typeof PurchaseOrderAmendAuditSchema>;
```

Ganti `before`/`after` cabang `type: z.literal("AMENDED")` menjadi `before: PurchaseOrderAmendAuditSchema, after: PurchaseOrderAmendAuditSchema,`.

Ganti `supplier: z.object({ slug: z.string(), code: z.string(), name: z.string() }),` di `ResponsePurchaseOrderSchema` menjadi:

```ts
  supplier: z.object({ slug: z.string(), code: z.string(), name: z.string(), currency: z.enum(SupplierCurrency).optional() }),
```

- [ ] **Step 4: Jalankan test, pastikan lulus**

Run: `cd packages/shared && bun test src/purchase/po`
Expected: PASS

- [ ] **Step 5: Typecheck konsumen**

Run: `cd apps/api && bunx tsc --noEmit` dan `cd apps/web && bunx tsc --noEmit`
Expected: hanya error yang berasal dari `AmendPayloadSchema` lokal di `po.service.ts` bila ada (diperbaiki Task 5). Bila ada error lain → perbaiki sebelum commit.

- [ ] **Step 6: Commit (= contract commit) dan catat SHA di Execution Context**

```bash
git add packages/shared/src/purchase/po/po.schema.ts packages/shared/src/purchase/po/po.schema.test.ts
TURBO_CONCURRENCY=1 git commit -m "feat(shared): extend AMENDED audit and expose supplier currency

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git rev-parse --short HEAD   # tulis ke "Contract commit"
```

---

## Phase 2A — Backend Track (mulai setelah Task 3)

### Task 4: Fungsi murni `resolveAmendPaymentTerms`

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`, `test-driven-development`

**Files:**
- Create: `apps/api/src/modules/application/purchase/po/amend/amend.utils.ts`
- Test: `apps/api/src/test/purchase/po/amend/amend.terms.test.ts`

**Verification:** `cd apps/api && NODE_ENV=test bun test src/test/purchase/po/amend/amend.terms.test.ts` → PASS

Fungsi ini sengaja di file terpisah tanpa import prisma agar dapat diuji murni. Ia hanya mengimpor `Prisma` (Decimal) dan error class.

- [ ] **Step 1: Tulis test yang gagal**

```ts
// apps/api/src/test/purchase/po/amend/amend.terms.test.ts
import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { resolveAmendPaymentTerms, type ExistingAmendTerm } from "../../../../modules/application/purchase/po/amend/amend.utils.js";

const d = (v: string) => new Prisma.Decimal(v);
const day = (v: string) => new Date(`${v}T00:00:00.000Z`);
let counter = 0;
const newSlug = () => `pot-new-${++counter}`;
const paid = (slug: string, amount: string, amountIdr: string, due: string, sortOrder: number): ExistingAmendTerm => ({
  slug, amount: d(amount), amount_idr: d(amountIdr), percent_of_total: d("0"), due_date: day(due),
  status: "PAID", paid_at: day("2026-10-01"), paid_by: "fin@x.id", sort_order: sortOrder,
});
const unpaid = (slug: string, amount: string, due: string, sortOrder: number): ExistingAmendTerm => ({
  slug, amount: d(amount), amount_idr: d(amount), percent_of_total: d("0"), due_date: day(due),
  status: "UNPAID", paid_at: null, paid_by: null, sort_order: sortOrder,
});
const run = (total: string, rate: string, existing: ExistingAmendTerm[], incoming: Array<{ slug?: string; amount: number; due_date: string }>) =>
  resolveAmendPaymentTerms({
    totalAmount: d(total), totalAmountIdr: d(total).mul(d(rate)).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
    exchangeRate: d(rate), existing, incoming: incoming.map((t) => ({ ...t, due_date: day(t.due_date) })), newSlug,
  });

describe("resolveAmendPaymentTerms", () => {
  test("keeps PAID nominal and lets the last UNPAID term absorb the remainder", () => {
    const terms = run("1560", "16000", [paid("p1", "500", "8000000", "2026-10-20", 0), unpaid("u1", "1000", "2026-11-15", 1)], [
      { slug: "p1", amount: 500, due_date: "2026-10-20" },
      { slug: "u1", amount: 600, due_date: "2026-11-15" },
      { amount: 1, due_date: "2026-12-15" },
    ]);
    expect(terms.map((t) => [t.slug, t.amount.toFixed(2), t.status])).toEqual([
      ["p1", "500.00", "PAID"], ["u1", "600.00", "UNPAID"], ["pot-new-1", "460.00", "UNPAID"],
    ]);
    expect(terms[0]!.amountIdr.toFixed(2)).toBe("8000000.00");
    expect(terms.reduce((s, t) => s.add(t.amount), d("0")).toFixed(2)).toBe("1560.00");
    expect(terms.reduce((s, t) => s.add(t.amountIdr), d("0")).toFixed(2)).toBe("24960000.00");
    expect(terms.map((t) => t.percentOfTotal.toFixed(2))).toEqual(["32.05", "38.46", "29.49"]);
    expect(terms.map((t) => t.sortOrder)).toEqual([0, 1, 2]);
  });

  test("rejects a PAID term that is missing or has a changed due date", () => {
    const existing = [paid("p1", "500", "500", "2026-10-20", 0)];
    expect(() => run("1000", "1", existing, [{ amount: 1000, due_date: "2026-11-01" }])).toThrow(expect.objectContaining({ code: "PAID_PAYMENT_TERM_LOCKED" }));
    expect(() => run("1000", "1", existing, [{ slug: "p1", amount: 500, due_date: "2026-10-21" }, { amount: 500, due_date: "2026-11-01" }])).toThrow(expect.objectContaining({ code: "PAID_PAYMENT_TERM_LOCKED" }));
  });

  test("rejects a PAID term whose nominal changed", () => {
    expect(() => run("1000", "1", [paid("p1", "500", "500", "2026-10-20", 0)], [
      { slug: "p1", amount: 400, due_date: "2026-10-20" }, { amount: 600, due_date: "2026-11-01" },
    ])).toThrow(expect.objectContaining({ code: "PAID_PAYMENT_TERM_AMOUNT_LOCKED" }));
  });

  test("rejects a total below the paid amount", () => {
    expect(() => run("400", "1", [paid("p1", "500", "500", "2026-10-20", 0)], [
      { slug: "p1", amount: 500, due_date: "2026-10-20" },
    ])).toThrow(expect.objectContaining({ code: "AMEND_TOTAL_BELOW_PAID" }));
  });

  test("rejects when earlier UNPAID terms leave nothing for the last one", () => {
    expect(() => run("1000", "1", [], [
      { amount: 1000, due_date: "2026-10-20" }, { amount: 5, due_date: "2026-11-20" },
    ])).toThrow(expect.objectContaining({ code: "PAYMENT_TERMS_EXCEED_TOTAL" }));
  });

  test("rejects all-PAID terms whose sum differs from the total", () => {
    expect(() => run("1200", "1", [paid("p1", "1000", "1000", "2026-10-20", 0)], [
      { slug: "p1", amount: 1000, due_date: "2026-10-20" },
    ])).toThrow(expect.objectContaining({ code: "PAYMENT_TERMS_TOTAL_MISMATCH" }));
  });

  test("accepts all-PAID terms equal to the total", () => {
    const terms = run("1000", "1", [paid("p1", "1000", "1000", "2026-10-20", 0)], [{ slug: "p1", amount: 1000, due_date: "2026-10-20" }]);
    expect(terms).toHaveLength(1);
  });

  test("allows an empty term list when nothing is PAID", () => {
    expect(run("1000", "1", [unpaid("u1", "1000", "2026-10-20", 0)], [])).toEqual([]);
  });

  test("ignores the client nominal of the last UNPAID term", () => {
    const terms = run("1000", "1", [], [{ amount: 300, due_date: "2026-10-20" }, { amount: 999, due_date: "2026-11-20" }]);
    expect(terms[1]!.amount.toFixed(2)).toBe("700.00");
  });
});
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `cd apps/api && NODE_ENV=test bun test src/test/purchase/po/amend/amend.terms.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Implementasi**

```ts
// apps/api/src/modules/application/purchase/po/amend/amend.utils.ts
import { Prisma } from "@prisma/client";
import { BadRequestError } from "../../../../../lib/errors.js";

const round2 = (value: Prisma.Decimal): Prisma.Decimal => value.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
const ZERO = new Prisma.Decimal(0);

export type ExistingAmendTerm = {
    slug: string;
    amount: Prisma.Decimal;
    amount_idr: Prisma.Decimal;
    percent_of_total: Prisma.Decimal;
    due_date: Date;
    status: "PAID" | "UNPAID";
    paid_at: Date | null;
    paid_by: string | null;
    sort_order: number;
};

export type AmendTermInput = { slug?: string; amount: number; due_date: Date };

export type ResolvedAmendTerm = {
    slug: string;
    amount: Prisma.Decimal;
    amountIdr: Prisma.Decimal;
    percentOfTotal: Prisma.Decimal;
    dueDate: Date;
    sortOrder: number;
    status: "PAID" | "UNPAID";
    paidAt: Date | null;
    paidBy: string | null;
};

// BR-15 (revised): PAID terms lock their nominal, IDR nominal and due date; percent is derived.
// The last UNPAID term in payload order absorbs the remainder in both currencies.
export function resolveAmendPaymentTerms(input: {
    totalAmount: Prisma.Decimal;
    totalAmountIdr: Prisma.Decimal;
    exchangeRate: Prisma.Decimal;
    existing: readonly ExistingAmendTerm[];
    incoming: readonly AmendTermInput[];
    newSlug: () => string;
}): ResolvedAmendTerm[] {
    const bySlug = new Map(input.existing.map((term) => [term.slug, term]));
    const paid = input.existing.filter((term) => term.status === "PAID");
    for (const term of paid) {
        const replacement = input.incoming.find((candidate) => candidate.slug === term.slug);
        if (replacement === undefined || replacement.due_date.getTime() !== term.due_date.getTime()) {
            throw new BadRequestError("Termin pembayaran yang sudah dibayar tidak dapat diubah", "PAID_PAYMENT_TERM_LOCKED");
        }
        if (!new Prisma.Decimal(replacement.amount).equals(term.amount)) {
            throw new BadRequestError("Nominal termin yang sudah dibayar tidak dapat berubah", "PAID_PAYMENT_TERM_AMOUNT_LOCKED");
        }
    }
    if (input.incoming.length === 0) return [];

    const paidTotal = paid.reduce((sum, term) => sum.add(term.amount), ZERO);
    if (input.totalAmount.lessThan(paidTotal)) {
        throw new BadRequestError("Total baru lebih kecil dari nominal yang sudah dibayar", "AMEND_TOTAL_BELOW_PAID");
    }

    const isPaid = (term: AmendTermInput): boolean => term.slug !== undefined && bySlug.get(term.slug)?.status === "PAID";
    const lastUnpaidIndex = input.incoming.reduce((last, term, index) => (isPaid(term) ? last : index), -1);
    if (lastUnpaidIndex < 0 && !paidTotal.equals(input.totalAmount)) {
        throw new BadRequestError("Total termin tidak sama dengan total Purchase Order", "PAYMENT_TERMS_TOTAL_MISMATCH");
    }

    const rows = input.incoming.map((term, index) => {
        const old = term.slug === undefined ? undefined : bySlug.get(term.slug);
        if (old?.status === "PAID") return { term, old, amount: old.amount, amountIdr: old.amount_idr };
        if (index === lastUnpaidIndex) return { term, old, amount: ZERO, amountIdr: ZERO };
        const amount = round2(new Prisma.Decimal(term.amount));
        return { term, old, amount, amountIdr: round2(amount.mul(input.exchangeRate)) };
    });
    if (lastUnpaidIndex >= 0) {
        const others = rows.filter((_, index) => index !== lastUnpaidIndex);
        const remainder = input.totalAmount.sub(others.reduce((sum, row) => sum.add(row.amount), ZERO));
        const remainderIdr = input.totalAmountIdr.sub(others.reduce((sum, row) => sum.add(row.amountIdr), ZERO));
        if (remainder.lessThanOrEqualTo(0) || remainderIdr.lessThan(0)) {
            throw new BadRequestError("Nominal termin melebihi total Purchase Order", "PAYMENT_TERMS_EXCEED_TOTAL");
        }
        const last = rows[lastUnpaidIndex]!;
        rows[lastUnpaidIndex] = { ...last, amount: remainder, amountIdr: remainderIdr };
    }

    return rows.map((row, sortOrder) => ({
        slug: row.old?.slug ?? input.newSlug(),
        amount: row.amount,
        amountIdr: row.amountIdr,
        percentOfTotal: input.totalAmount.isZero() ? ZERO : round2(row.amount.div(input.totalAmount).mul(100)),
        dueDate: row.term.due_date,
        sortOrder,
        status: row.old?.status ?? "UNPAID",
        paidAt: row.old?.paid_at ?? null,
        paidBy: row.old?.paid_by ?? null,
    }));
}
```

- [ ] **Step 4: Jalankan test, pastikan lulus**

Run: `cd apps/api && NODE_ENV=test bun test src/test/purchase/po/amend/amend.terms.test.ts`
Expected: PASS (9 tests). Bila angka persen pada test pertama berbeda karena pembulatan, periksa rumus — jangan ubah ekspektasi tanpa menghitung ulang manual (500/1560 = 32.051 → 32.05; 600/1560 = 38.461 → 38.46; 460/1560 = 29.487 → 29.49).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/purchase/po/amend/amend.utils.ts apps/api/src/test/purchase/po/amend/amend.terms.test.ts
TURBO_CONCURRENCY=1 git commit -m "feat(api): resolve nominal payment terms for PO amend

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 5: Export helper `po.service.ts` + parse audit `AMENDED` + `supplier.currency`

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts` (baris ±169, 316, 330-345, 994, 1036-1038, 1124, 1185-1200, 1150-1180 `resolveDetail`, dan `jakartaDay`)

**Verification:** `cd apps/api && bunx tsc --noEmit && NODE_ENV=test bun test src/test/purchase/po/po.service.test.ts` → tsc bersih, PASS

- [ ] **Step 1: Export helper tanpa mengubah logika**

Ubah deklarasi berikut dari `const` / `async function` non-export menjadi export (isi tidak berubah):
- `const supplierFromLockedPo` → `export const supplierFromLockedPo`
- `const round2` → `export const round2`
- `const lineSnapshot` → `export const lineSnapshot`
- `const chargeInputsFromRows` → `export const chargeInputsFromRows`
- `const assertPurchaseTotalsWithinBounds` → `export const assertPurchaseTotalsWithinBounds`
- `const makeSlug` → `export const makeSlug`
- `async function resolveDetail(` → `export async function resolveDetail(`
- deklarasi `jakartaDay` (cari `grep -n "jakartaDay =" po.service.ts` atau `function jakartaDay`) → tambahkan `export`

- [ ] **Step 2: Parse audit `AMENDED` dengan skema shared**

Hapus baris 994:
```ts
const AmendPayloadSchema = z.object({ version: z.number().int().positive(), expected_delivery_date: zDate.nullable() });
```
Tambahkan `PurchaseOrderAmendAuditSchema` ke import dari `@erp/shared/purchase/po/po.schema` (blok import baris 9-12), lalu di case `"AMENDED"` ganti:
```ts
                const before = AmendPayloadSchema.parse(row.before);
                const after = AmendPayloadSchema.parse(row.after);
```
menjadi:
```ts
                const before = PurchaseOrderAmendAuditSchema.parse(row.before);
                const after = PurchaseOrderAmendAuditSchema.parse(row.after);
```

- [ ] **Step 3: Isi `supplier.currency` di detail**

Di `resolveDetail`, include supplier menjadi:
```ts
            supplier: { select: { slug: true, code: true, name: true, source: true, is_fragrance: true, currency: true } },
```
Di pemetaan response detail (cari `supplier: {` di dalam `resolveDetail`/mapper detail yang membangun `{ slug, code, name }`), tambahkan `currency: po.supplier.currency`. Bila mapper memakai `toPurchaseOrderResponse` bersama dengan list, tambahkan `currency` hanya bila field supplier tersedia di row (`"currency" in row.supplier ? { currency: row.supplier.currency } : {}`) agar list tidak berubah.

- [ ] **Step 4: Tambah assertion test detail**

Di `po.service.test.ts` describe "Purchase Order draft lifecycle", tambahkan:
```ts
    test("detail exposes the supplier currency", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier", po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 1, manual_qty: 1, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        expect((await detail(created.slug)).supplier).toMatchObject({ slug: "po-svc-supplier", currency: "IDR" });
    });
```

- [ ] **Step 5: Verifikasi**

Run: `cd apps/api && bunx tsc --noEmit` → 0 error
Run: `cd apps/api && NODE_ENV=test bun test src/test/purchase/po/po.service.test.ts` → PASS (termasuk test baru)

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/test/purchase/po/po.service.test.ts
TURBO_CONCURRENCY=1 git commit -m "refactor(api): export PO helpers for amend and parse extended AMENDED audit

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 6: `amendPurchaseOrder` di `po/amend/amend.service.ts`

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`, `test-driven-development`

**Files:**
- Create: `apps/api/src/modules/application/purchase/po/amend/amend.schema.ts`
- Create: `apps/api/src/modules/application/purchase/po/amend/amend.service.ts`
- Test: `apps/api/src/test/purchase/po/amend/amend.service.test.ts`

**Verification:** `cd apps/api && NODE_ENV=test bun test src/test/purchase/po/amend/` → PASS

- [ ] **Step 1: Re-export schema BE**

```ts
// apps/api/src/modules/application/purchase/po/amend/amend.schema.ts
export * from "@erp/shared/purchase/po/amend/amend.schema";
```

- [ ] **Step 2: Tulis test DB yang gagal**

```ts
// apps/api/src/test/purchase/po/amend/amend.service.test.ts
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import {
    approvePurchaseOrder, createDraft, payPurchaseOrderPaymentTerm, submitPurchaseOrder,
} from "../../../../modules/application/purchase/po/po.service.js";
import { amendPurchaseOrder } from "../../../../modules/application/purchase/po/amend/amend.service.js";
import type { RequestUser } from "../../../../types/index.js";

const ACTOR = "po-amend@test.local";
const RM_ID = "rm-po-amend-001";
const RM2_ID = "rm-po-amend-002";
const system: RequestUser = { id: "po-amend-system", role: "superadmin", perms: [], is_system: true, email: ACTOR };
let supplierId = 0;
let warehouseId = "";
const snapshotIds: string[] = [];
const today = new Date();
const poDate = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 11));

async function cleanup() {
    if (supplierId) {
        await prisma.purchaseOrderChange.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order: { supplier_id: supplierId } } } });
        await prisma.purchaseApproval.deleteMany({ where: { purchase_order: { supplier_id: supplierId } } });
        await prisma.purchaseOrderItem.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseOrder.deleteMany({ where: { supplier_id: supplierId } });
        await prisma.supplierMaterial.deleteMany({ where: { supplier_id: supplierId } });
        await prisma.supplier.delete({ where: { id: supplierId } });
        supplierId = 0;
    }
    await prisma.rawMaterial.deleteMany({ where: { id: { in: [RM_ID, RM2_ID] } } });
    if (warehouseId) { await prisma.warehouse.deleteMany({ where: { id: warehouseId } }); warehouseId = ""; }
    if (snapshotIds.length) { await prisma.exchangeRateHistory.deleteMany({ where: { id: { in: snapshotIds.splice(0) } } }); }
}

beforeEach(async () => {
    await cleanup();
    const supplier = await prisma.supplier.create({ data: { code: "PO-AMD-SUP", slug: "po-amend-supplier", name: "PO Amend Supplier", source: "LOCAL", currency: "IDR", updated_by: ACTOR } });
    supplierId = supplier.id;
    await prisma.rawMaterial.createMany({ data: [
        { id: RM_ID, slug: RM_ID, barcode: "RM-PO-AMD-1", name: "RM Amend 1", is_others: false, updated_by: ACTOR },
        { id: RM2_ID, slug: RM2_ID, barcode: "RM-PO-AMD-2", name: "RM Amend 2", is_others: false, updated_by: ACTOR },
    ] });
    await prisma.supplierMaterial.createMany({ data: [
        { supplier_id: supplierId, raw_material_id: RM_ID, unit_price: 1000, is_preferred: true },
        { supplier_id: supplierId, raw_material_id: RM2_ID, unit_price: 2000, is_preferred: true },
    ] });
    const warehouse = await prisma.warehouse.create({ data: { slug: `po-amend-wh-${Date.now()}`, name: "PO Amend WH", type: ["RAW_MATERIAL"], updated_by: ACTOR } });
    warehouseId = warehouse.id;
});
afterEach(cleanup);

async function ordered(opts: { terms?: Array<{ percent_of_total: number; due_date: Date }>; charges?: Array<{ label: string; charge_type: "PERCENT" | "FIXED"; percent_value?: number; fixed_amount?: number }> } = {}) {
    const draft = await createDraft({
        supplier_slug: "po-amend-supplier", po_date: poDate,
        items: [
            { rm_slug: RM_ID, ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] },
            { rm_slug: RM2_ID, ordered_qty: 5, manual_qty: 5, unit_price: 2000, allocations: [] },
        ],
        ...(opts.terms ? { payment_terms: opts.terms } : {}),
        ...(opts.charges ? { charges: opts.charges } : {}),
    }, system, undefined, ACTOR);
    await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { destination_warehouse_id: warehouseId } });
    const submitted = await submitPurchaseOrder(draft.slug, { expected_version: draft.version }, system, ACTOR);
    const approved = await approvePurchaseOrder(draft.slug, { expected_version: submitted.version, expected_exchange_rate_history_id: null }, system, `${ACTOR}.approver`);
    const items = await prisma.purchaseOrderItem.findMany({ where: { po: { slug: draft.slug } }, orderBy: { rm_id: "asc" } });
    const terms = await prisma.purchaseOrderPaymentTerm.findMany({ where: { po: { slug: draft.slug } }, orderBy: { sort_order: "asc" } });
    return { slug: draft.slug, version: approved.version, items, terms };
}

const amend = (slug: string, body: Parameters<typeof amendPurchaseOrder>[1]) => amendPurchaseOrder(slug, body, system, ACTOR);
const due = (v: string) => new Date(`${v}T00:00:00.000Z`);

describe("amendPurchaseOrder — ETA", () => {
    test("changes ETA only and writes an ETA-only AMENDED audit", async () => {
        const po = await ordered();
        const { data, activity } = await amend(po.slug, { expected_version: po.version, reason: "Jadwal kirim", expected_delivery_date: "2026-11-02" });
        expect(data.version).toBe(po.version + 1);
        expect(activity).toBe(`Purchase Order di-amend ${po.slug}: ETA`);
        const change = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po: { slug: po.slug }, type: "AMENDED" } });
        expect(change.after).toEqual({ version: po.version + 1, expected_delivery_date: "2026-11-02T00:00:00.000Z" });
    });

    test("no-op returns 422 without writes", async () => {
        const po = await ordered();
        const before = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug }, include: { changes: true, payment_terms: true, items: true } });
        await expect(amend(po.slug, { expected_version: po.version, reason: "Tidak berubah", items: [{ item_slug: po.items[0]!.slug, unit_price: 1000 }] }))
            .rejects.toMatchObject({ statusCode: 422, message: "Tidak ada perubahan pada amend PO" });
        expect(await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug }, include: { changes: true, payment_terms: true, items: true } })).toEqual(before);
    });

    test("stale version → 409", async () => {
        const po = await ordered();
        await expect(amend(po.slug, { expected_version: po.version - 1, reason: "Lama", expected_delivery_date: "2026-11-02" }))
            .rejects.toMatchObject({ statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION" });
    });
});

describe("amendPurchaseOrder — price & charges", () => {
    test("reprices one item, recomputes snapshots/totals with the locked rate and keeps qty/status", async () => {
        const po = await ordered({ charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: 10 }], terms: [{ percent_of_total: 100, due_date: due("2026-12-01") }] });
        const { data } = await amend(po.slug, {
            expected_version: po.version, reason: "Harga baru supplier",
            items: [{ item_slug: po.items[0]!.slug, unit_price: 1200 }],
            payment_terms: [{ slug: po.terms[0]!.slug, amount: 1, due_date: "2026-12-01" }],
        });
        // subtotal 10*1200 + 5*2000 = 22000; PPN 10% = 2200; total 24200
        expect(data).toMatchObject({ subtotal_amount: 22000, total_amount: 24200, total_amount_idr: 24200, status: "ORDERED" });
        const item = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: po.items[0]!.id } });
        expect(item.unit_price.toFixed(2)).toBe("1200.00");
        expect(item.line_total?.toFixed(2)).toBe("12000.00");
        expect(item.ordered_qty.toFixed(2)).toBe("10.00");
        const charge = await prisma.purchaseOrderCharge.findFirstOrThrow({ where: { po: { slug: po.slug } } });
        expect(charge.amount.toFixed(2)).toBe("2200.00");
        const terms = await prisma.purchaseOrderPaymentTerm.findMany({ where: { po: { slug: po.slug } } });
        expect(terms.map((t) => t.amount.toFixed(2))).toEqual(["24200.00"]);
        expect(terms[0]!.slug).toBe(po.terms[0]!.slug);
        const audit = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po: { slug: po.slug }, type: "AMENDED" } });
        expect(audit.before).toMatchObject({ items: [{ item_slug: po.items[0]!.slug, rm_name: "RM Amend 1", unit_price: 1000 }], total_amount: 22000 });
        expect(audit.after).toMatchObject({ items: [{ item_slug: po.items[0]!.slug, unit_price: 1200 }], total_amount: 24200 });
    });

    test("total change without payment_terms is rejected when the PO has terms", async () => {
        const po = await ordered({ terms: [{ percent_of_total: 100, due_date: due("2026-12-01") }] });
        await expect(amend(po.slug, { expected_version: po.version, reason: "Harga", items: [{ item_slug: po.items[0]!.slug, unit_price: 1100 }] }))
            .rejects.toMatchObject({ statusCode: 400, code: "AMEND_PAYMENT_TERMS_REQUIRED" });
    });

    test("PO without terms can be repriced without sending terms", async () => {
        const po = await ordered();
        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Harga", items: [{ item_slug: po.items[0]!.slug, unit_price: 1100 }] });
        expect(data.total_amount).toBe(21000);
    });

    test("replaces charges", async () => {
        const po = await ordered();
        const { data, activity } = await amend(po.slug, { expected_version: po.version, reason: "Ongkir", charges: [{ label: "Ongkir", charge_type: "FIXED", fixed_amount: 500 }] });
        expect(data.total_amount).toBe(20500);
        expect(activity).toBe(`Purchase Order di-amend ${po.slug}: biaya`);
    });

    test("unknown item slug → 422 with field path", async () => {
        const po = await ordered();
        await expect(amend(po.slug, { expected_version: po.version, reason: "x", items: [{ item_slug: "poi-unknown", unit_price: 1 }] }))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["items", 0, "item_slug"] }] });
    });

    test("sync_master_price updates supplier master price in the same transaction", async () => {
        const po = await ordered();
        await amend(po.slug, { expected_version: po.version, reason: "Harga baru", items: [{ item_slug: po.items[0]!.slug, unit_price: 1300, sync_master_price: true }] });
        const master = await prisma.supplierMaterial.findFirstOrThrow({ where: { supplier_id: supplierId, raw_material_id: RM_ID } });
        expect(master.unit_price.toFixed(2)).toBe("1300.00");
    });

    test("sync_master_price without supplier material → 422 at the row", async () => {
        const po = await ordered();
        await prisma.supplierMaterial.deleteMany({ where: { supplier_id: supplierId, raw_material_id: RM_ID } });
        await expect(amend(po.slug, { expected_version: po.version, reason: "x", items: [{ item_slug: po.items[0]!.slug, unit_price: 1300, sync_master_price: true }] }))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["items", 0, "sync_master_price"] }] });
    });
});

describe("amendPurchaseOrder — PAID terms", () => {
    test("keeps PAID nominal and rebalances the last UNPAID term", async () => {
        const po = await ordered({ terms: [{ percent_of_total: 50, due_date: due("2026-11-01") }, { percent_of_total: 50, due_date: due("2026-12-01") }] });
        const paidPo = await payPurchaseOrderPaymentTerm(po.slug, po.terms[0]!.slug, { expected_version: po.version }, system, ACTOR);
        const { data } = await amend(po.slug, {
            expected_version: paidPo.version, reason: "Harga naik",
            items: [{ item_slug: po.items[0]!.slug, unit_price: 2000 }],
            payment_terms: [
                { slug: po.terms[0]!.slug, amount: 10000, due_date: "2026-11-01" },
                { slug: po.terms[1]!.slug, amount: 1, due_date: "2026-12-01" },
            ],
        });
        // total 10*2000 + 5*2000 = 30000; paid 10000 stays; last absorbs 20000
        expect(data.payment_terms?.map((t) => [t.amount, t.status])).toEqual([[10000, "PAID"], [20000, "UNPAID"]]);
        expect(data.payment_status).toBe("PARTIALLY_PAID");
    });

    test("total below paid amount → AMEND_TOTAL_BELOW_PAID", async () => {
        const po = await ordered({ terms: [{ percent_of_total: 100, due_date: due("2026-11-01") }] });
        const paidPo = await payPurchaseOrderPaymentTerm(po.slug, po.terms[0]!.slug, { expected_version: po.version }, system, ACTOR);
        await expect(amend(po.slug, {
            expected_version: paidPo.version, reason: "Diskon",
            items: [{ item_slug: po.items[0]!.slug, unit_price: 500 }],
            payment_terms: [{ slug: po.terms[0]!.slug, amount: 20000, due_date: "2026-11-01" }],
        })).rejects.toMatchObject({ code: "AMEND_TOTAL_BELOW_PAID" });
    });
});

describe("amendPurchaseOrder — currency", () => {
    async function snapshot(usd: string) {
        const row = await prisma.exchangeRateHistory.create({ data: { usd_sell: usd, cny_sell: "2200", eur_sell: "17500", jpy_sell: "110", fetched_at: new Date() } });
        snapshotIds.push(row.id);
        return row.id;
    }

    test("switches IDR → USD with the latest master snapshot and requires all prices + charges", async () => {
        const po = await ordered({ terms: [{ percent_of_total: 100, due_date: due("2026-12-01") }] });
        const snapshotId = await snapshot("16000");
        const { data, activity } = await amend(po.slug, {
            expected_version: po.version, reason: "Supplier tagih USD", currency: "USD", expected_exchange_rate_history_id: snapshotId,
            items: [{ item_slug: po.items[0]!.slug, unit_price: 0.07 }, { item_slug: po.items[1]!.slug, unit_price: 0.13 }],
            charges: [],
            payment_terms: [{ slug: po.terms[0]!.slug, amount: 1, due_date: "2026-12-01" }],
        });
        // subtotal 10*0.07 + 5*0.13 = 1.35 USD; IDR 21600
        expect(data).toMatchObject({ currency: "USD", exchange_rate: 16000, exchange_rate_history_id: snapshotId, total_amount: 1.35, total_amount_idr: 21600 });
        expect(activity).toBe(`Purchase Order di-amend ${po.slug}: mata uang IDR→USD, harga 2 item, termin`);
    });

    test("rejects currency change with a PAID term", async () => {
        const po = await ordered({ terms: [{ percent_of_total: 100, due_date: due("2026-12-01") }] });
        const paidPo = await payPurchaseOrderPaymentTerm(po.slug, po.terms[0]!.slug, { expected_version: po.version }, system, ACTOR);
        const snapshotId = await snapshot("16000");
        await expect(amend(po.slug, {
            expected_version: paidPo.version, reason: "USD", currency: "USD", expected_exchange_rate_history_id: snapshotId,
            items: [{ item_slug: po.items[0]!.slug, unit_price: 1 }, { item_slug: po.items[1]!.slug, unit_price: 1 }], charges: [],
        })).rejects.toMatchObject({ code: "AMEND_CURRENCY_PAID_TERM_EXISTS" });
    });

    test("rejects currency change without every item price", async () => {
        const po = await ordered();
        const snapshotId = await snapshot("16000");
        await expect(amend(po.slug, {
            expected_version: po.version, reason: "USD", currency: "USD", expected_exchange_rate_history_id: snapshotId,
            items: [{ item_slug: po.items[0]!.slug, unit_price: 1 }], charges: [],
        })).rejects.toMatchObject({ code: "AMEND_CURRENCY_REQUIRES_ALL_PRICES" });
    });

    test("rejects currency change without charges", async () => {
        const po = await ordered();
        const snapshotId = await snapshot("16000");
        await expect(amend(po.slug, {
            expected_version: po.version, reason: "USD", currency: "USD", expected_exchange_rate_history_id: snapshotId,
            items: [{ item_slug: po.items[0]!.slug, unit_price: 1 }, { item_slug: po.items[1]!.slug, unit_price: 1 }],
        })).rejects.toMatchObject({ code: "AMEND_CURRENCY_REQUIRES_CHARGES" });
    });

    test("stale snapshot id → 409 PURCHASE_EXCHANGE_RATE_CHANGED", async () => {
        const po = await ordered();
        const old = await snapshot("15900");
        await new Promise((resolve) => setTimeout(resolve, 5));
        await snapshot("16000");
        await expect(amend(po.slug, {
            expected_version: po.version, reason: "USD", currency: "USD", expected_exchange_rate_history_id: old,
            items: [{ item_slug: po.items[0]!.slug, unit_price: 1 }, { item_slug: po.items[1]!.slug, unit_price: 1 }], charges: [],
        })).rejects.toMatchObject({ statusCode: 409, code: "PURCHASE_EXCHANGE_RATE_CHANGED" });
    });

    test("sync_master_price is rejected when PO currency differs from supplier currency", async () => {
        const po = await ordered();
        const snapshotId = await snapshot("16000");
        await expect(amend(po.slug, {
            expected_version: po.version, reason: "USD", currency: "USD", expected_exchange_rate_history_id: snapshotId,
            items: [{ item_slug: po.items[0]!.slug, unit_price: 1, sync_master_price: true }, { item_slug: po.items[1]!.slug, unit_price: 1 }], charges: [],
        })).rejects.toMatchObject({ statusCode: 422, details: [{ path: ["items", 0, "sync_master_price"] }] });
    });
});

describe("amendPurchaseOrder — concurrency", () => {
    test("amend and pay racing on the same version: exactly one succeeds", async () => {
        const po = await ordered({ terms: [{ percent_of_total: 50, due_date: due("2026-11-01") }, { percent_of_total: 50, due_date: due("2026-12-01") }] });
        const results = await Promise.allSettled([
            amend(po.slug, { expected_version: po.version, reason: "ETA", expected_delivery_date: "2026-11-05" }),
            payPurchaseOrderPaymentTerm(po.slug, po.terms[0]!.slug, { expected_version: po.version }, system, ACTOR),
        ]);
        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        const rejected = results.find((r) => r.status === "rejected");
        expect(rejected?.status === "rejected" && rejected.reason).toMatchObject({ statusCode: 409 });
    });
});
```

Catatan untuk executor: nama export service (`createDraft`, `submitPurchaseOrder`, `approvePurchaseOrder`, `payPurchaseOrderPaymentTerm`) dan signature-nya mengikuti `po.service.ts` saat ini (`createDraft(body, actor, candidateScopeAssertion, actorEmail)`, lainnya `(slug, body, actor, actorEmail)`). `RequestUser` mengikuti `apps/api/src/types/index.ts` (`id`, `role`, `perms`, `email`, `is_system`).

- [ ] **Step 3: Jalankan, pastikan gagal**

Run: `cd apps/api && NODE_ENV=test bun test src/test/purchase/po/amend/amend.service.test.ts`
Expected: FAIL — `amend.service.js` tidak ditemukan

- [ ] **Step 4: Implementasi service**

```ts
// apps/api/src/modules/application/purchase/po/amend/amend.service.ts
import { Prisma } from "@prisma/client";
import { prisma } from "../../../../../config/prisma.js";
import { BadRequestError, ConflictError, ValidationError } from "../../../../../lib/errors.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { ResponsePurchaseOrderDTO } from "../po.schema.js";
import type { RequestPurchaseOrderAmendDTO } from "./amend.schema.js";
import {
    assertPurchaseOrderPermission, assertPurchaseTotalsWithinBounds, calculatePurchaseOrderTotals,
    chargeInputsFromRows, jakartaDay, lineSnapshot, lockPurchaseOrder, lockPurchaseOrderItems, makeSlug,
    recalculatePaymentStatus, resolveApprovalRate, resolveDetail, stalePurchaseOrder, supplierFromLockedPo,
    type ChargeInput,
} from "../po.service.js";
import { resolveAmendPaymentTerms, type ResolvedAmendTerm } from "./amend.utils.js";

export type AmendPurchaseOrderResult = { data: ResponsePurchaseOrderDTO; activity: string };

const iso = (value: Date | null): string | null => value?.toISOString() ?? null;
const sameDay = (left: Date | null, right: Date | null): boolean => (left?.getTime() ?? null) === (right?.getTime() ?? null);

export const amendPurchaseOrder = async (
    slug: string,
    body: RequestPurchaseOrderAmendDTO,
    actor: RequestUser,
    actorEmail: string,
): Promise<AmendPurchaseOrderResult> => {
    const result = await prisma.$transaction(async (tx) => {
        const po = await lockPurchaseOrder(tx, slug);
        assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "order");
        if (po.status !== "ORDERED" && po.status !== "PARTIALLY_RECEIVED") {
            throw new ValidationError("Purchase Order tidak dapat di-amend pada status ini");
        }
        if (po.version !== body.expected_version) stalePurchaseOrder();

        const items = await lockPurchaseOrderItems(tx, po.id);
        const existingTerms = await tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } });
        const nextCurrency = body.currency ?? po.currency;
        const currencyChanged = nextCurrency !== po.currency;

        let rate = po.exchange_rate;
        let rateDate = po.exchange_rate_date;
        let historyId = po.exchange_rate_history_id;
        if (currencyChanged) {
            if (existingTerms.some((term) => term.status === "PAID")) {
                throw new BadRequestError("Mata uang tidak dapat diganti selama ada termin yang sudah dibayar", "AMEND_CURRENCY_PAID_TERM_EXISTS");
            }
            const priced = new Set((body.items ?? []).map((item) => item.item_slug));
            if (items.some((item) => !priced.has(item.slug))) {
                throw new BadRequestError("Ganti mata uang wajib menyertakan harga baru untuk semua item", "AMEND_CURRENCY_REQUIRES_ALL_PRICES");
            }
            if (body.charges === undefined) {
                throw new BadRequestError("Ganti mata uang wajib menyertakan biaya tambahan", "AMEND_CURRENCY_REQUIRES_CHARGES");
            }
            const resolved = await resolveApprovalRate(tx, nextCurrency);
            if (resolved.snapshotId !== (body.expected_exchange_rate_history_id ?? null)) {
                throw new ConflictError("Kurs master berubah sejak pratinjau. Muat ulang sebelum menyimpan amend", "PURCHASE_EXCHANGE_RATE_CHANGED");
            }
            rate = resolved.rate;
            rateDate = resolved.fetchedAt ? jakartaDay(resolved.fetchedAt) : null;
            historyId = resolved.snapshotId;
        }

        const itemBySlug = new Map(items.map((item) => [item.slug, item]));
        const priceInputs = (body.items ?? []).map((input, index) => {
            const item = itemBySlug.get(input.item_slug);
            if (!item) throw new ValidationError("Item PO tidak ditemukan", [{ path: ["items", index, "item_slug"], message: "Item bukan milik Purchase Order ini" }]);
            return { item, index, unitPrice: new Prisma.Decimal(input.unit_price), sync: input.sync_master_price === true };
        });

        const syncInputs = priceInputs.filter((input) => input.sync);
        const syncWrites: Array<{ supplierMaterialId: number; unitPrice: Prisma.Decimal }> = [];
        if (syncInputs.length > 0) {
            const supplier = await tx.supplier.findUniqueOrThrow({ where: { id: po.supplier_id }, select: { currency: true } });
            const materials = await tx.$queryRaw<Array<{ id: number; raw_material_id: string }>>(Prisma.sql`
                SELECT id, raw_material_id FROM "supplier_materials"
                WHERE supplier_id = ${po.supplier_id} AND raw_material_id IN (${Prisma.join(syncInputs.map((input) => input.item.rm_id))})
                ORDER BY id
                FOR UPDATE
            `);
            const materialByRm = new Map(materials.map((row) => [row.raw_material_id, row.id]));
            for (const input of syncInputs) {
                const path = ["items", input.index, "sync_master_price"];
                if (supplier.currency !== nextCurrency) {
                    throw new ValidationError("Harga master tidak dapat disimpan karena mata uang PO berbeda dari supplier", [{ path, message: "Mata uang PO berbeda dari mata uang supplier" }]);
                }
                const supplierMaterialId = materialByRm.get(input.item.rm_id);
                if (supplierMaterialId === undefined) {
                    throw new ValidationError("Supplier belum terdaftar untuk RM ini", [{ path, message: "Supplier belum terdaftar untuk RM ini" }]);
                }
                syncWrites.push({ supplierMaterialId, unitPrice: input.unitPrice });
            }
        }

        const priceBySlug = new Map(priceInputs.map((input) => [input.item.slug, input.unitPrice]));
        const nextLines = items.map((item) => ({ item, unitPrice: priceBySlug.get(item.slug) ?? item.unit_price }));
        const changedLines = currencyChanged ? nextLines : nextLines.filter((line) => !line.unitPrice.equals(line.item.unit_price));

        const chargeRows = await tx.purchaseOrderCharge.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } });
        const financialsTouched = currencyChanged || body.items !== undefined || body.charges !== undefined;
        const chargeInputs: ChargeInput[] = body.charges ?? chargeInputsFromRows(chargeRows);
        const computed = financialsTouched
            ? calculatePurchaseOrderTotals(nextLines.map((line) => ({ orderedQty: line.item.ordered_qty.minus(line.item.cancelled_qty), unitPrice: line.unitPrice })), rate, chargeInputs)
            : null;
        if (computed) assertPurchaseTotalsWithinBounds(computed);
        const amounts = computed ?? { subtotalAmount: po.subtotal_amount, subtotalAmountIdr: po.subtotal_amount_idr, totalAmount: po.total_amount, totalAmountIdr: po.total_amount_idr, resolvedCharges: [] };
        const totalChanged = !amounts.totalAmount.equals(po.total_amount) || !amounts.totalAmountIdr.equals(po.total_amount_idr);
        const chargesChanged = computed !== null && (
            chargeRows.length !== computed.resolvedCharges.length
            || computed.resolvedCharges.some((charge, index) => {
                const old = chargeRows[index];
                return old === undefined || old.label !== charge.label || old.charge_type !== charge.chargeType
                    || (old.percent_value?.toFixed(2) ?? null) !== (charge.percentValue?.toFixed(2) ?? null)
                    || !old.amount.equals(charge.amount) || !old.amount_idr.equals(charge.amountIdr);
            })
        );

        if (totalChanged && body.payment_terms === undefined && existingTerms.length > 0) {
            throw new BadRequestError("Total PO berubah; susunan termin pembayaran wajib dikirim", "AMEND_PAYMENT_TERMS_REQUIRED");
        }
        let resolvedTerms: ResolvedAmendTerm[] | null = null;
        if (body.payment_terms !== undefined) {
            resolvedTerms = resolveAmendPaymentTerms({
                totalAmount: amounts.totalAmount, totalAmountIdr: amounts.totalAmountIdr, exchangeRate: rate,
                existing: existingTerms, newSlug: () => makeSlug("pot"),
                incoming: body.payment_terms.map((term) => ({ ...(term.slug === undefined ? {} : { slug: term.slug }), amount: term.amount, due_date: new Date(term.due_date) })),
            });
        }
        const existingBySlug = new Map(existingTerms.map((term) => [term.slug, term]));
        const isUnchangedTerm = (term: ResolvedAmendTerm): boolean => {
            const old = existingBySlug.get(term.slug);
            return old !== undefined && old.sort_order === term.sortOrder && old.amount.equals(term.amount)
                && old.amount_idr.equals(term.amountIdr) && old.percent_of_total.equals(term.percentOfTotal)
                && old.due_date.getTime() === term.dueDate.getTime();
        };
        const termsChanged = resolvedTerms !== null
            && (resolvedTerms.length !== existingTerms.length || resolvedTerms.some((term) => !isUnchangedTerm(term)));

        const nextEta = body.expected_delivery_date === undefined ? po.expected_delivery_date
            : body.expected_delivery_date === null ? null : new Date(body.expected_delivery_date);
        const etaChanged = !sameDay(po.expected_delivery_date, nextEta);

        if (!etaChanged && !currencyChanged && changedLines.length === 0 && !chargesChanged && !termsChanged) {
            throw new ValidationError("Tidak ada perubahan pada amend PO");
        }

        if (changedLines.length > 0) {
            const rows = changedLines.map((line) => {
                const snap = lineSnapshot(line.item.ordered_qty, line.unitPrice, rate);
                return Prisma.sql`(${line.item.id}, ${line.unitPrice.toFixed(2)}::numeric, ${snap.unit_price_idr.toFixed(2)}::numeric, ${snap.line_total.toFixed(2)}::numeric, ${snap.line_total_idr.toFixed(2)}::numeric)`;
            });
            await tx.$executeRaw(Prisma.sql`
                UPDATE purchase_order_items AS i
                SET unit_price = v.unit_price, unit_price_idr = v.unit_price_idr, line_total = v.line_total, line_total_idr = v.line_total_idr, updated_at = NOW()
                FROM (VALUES ${Prisma.join(rows)}) AS v(id, unit_price, unit_price_idr, line_total, line_total_idr)
                WHERE i.id = v.id
            `);
        }
        if (syncWrites.length > 0) {
            await tx.$executeRaw(Prisma.sql`
                UPDATE supplier_materials AS sm
                SET unit_price = v.unit_price, updated_at = NOW()
                FROM (VALUES ${Prisma.join(syncWrites.map((w) => Prisma.sql`(${w.supplierMaterialId}::integer, ${w.unitPrice.toFixed(2)}::numeric)`))}) AS v(id, unit_price)
                WHERE sm.id = v.id
            `);
        }
        if (chargesChanged && computed) {
            await tx.purchaseOrderCharge.deleteMany({ where: { po_id: po.id } });
            if (computed.resolvedCharges.length > 0) {
                await tx.purchaseOrderCharge.createMany({ data: computed.resolvedCharges.map((charge) => ({
                    slug: makeSlug("poc"), po_id: po.id, label: charge.label, charge_type: charge.chargeType,
                    percent_value: charge.percentValue, amount: charge.amount, amount_idr: charge.amountIdr, sort_order: charge.sortOrder,
                })) });
            }
        }
        let nextPaymentStatus = po.payment_status;
        if (termsChanged && resolvedTerms) {
            const keep = resolvedTerms.filter(isUnchangedTerm).map((term) => term.slug);
            await tx.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: po.id, slug: { notIn: keep } } });
            const create = resolvedTerms.filter((term) => !keep.includes(term.slug));
            if (create.length > 0) {
                await tx.purchaseOrderPaymentTerm.createMany({ data: create.map((term) => ({
                    slug: term.slug, po_id: po.id, percent_of_total: term.percentOfTotal, due_date: term.dueDate,
                    amount: term.amount, amount_idr: term.amountIdr, status: term.status, paid_at: term.paidAt,
                    paid_by: term.paidBy, sort_order: term.sortOrder,
                })) });
            }
            nextPaymentStatus = recalculatePaymentStatus(resolvedTerms.filter((term) => term.status === "PAID").length, resolvedTerms.length);
        }

        const updated = await tx.purchaseOrder.updateMany({
            where: { id: po.id, version: po.version },
            data: {
                expected_delivery_date: nextEta, currency: nextCurrency, exchange_rate: rate,
                exchange_rate_date: rateDate, exchange_rate_history_id: historyId,
                subtotal_amount: amounts.subtotalAmount, subtotal_amount_idr: amounts.subtotalAmountIdr,
                total_amount: amounts.totalAmount, total_amount_idr: amounts.totalAmountIdr,
                payment_status: nextPaymentStatus, version: po.version + 1, updated_by: actorEmail,
            },
        });
        if (updated.count !== 1) stalePurchaseOrder();

        const auditChanged = etaChanged || currencyChanged || changedLines.length > 0 || chargesChanged;
        if (auditChanged) {
            const names = new Map((await tx.purchaseOrderItem.findMany({ where: { id: { in: changedLines.map((line) => line.item.id) } }, select: { id: true, rm_name_snapshot: true } }))
                .map((row) => [row.id, row.rm_name_snapshot]));
            const side = (version: number, eta: Date | null, currency: string, exchangeRate: Prisma.Decimal, snapshot: string | null,
                price: (line: (typeof nextLines)[number]) => Prisma.Decimal,
                charges: Array<{ label: string; charge_type: "PERCENT" | "FIXED"; percent_value: number | null; amount: number }>,
                totals: { subtotal: Prisma.Decimal; total: Prisma.Decimal; totalIdr: Prisma.Decimal }) => ({
                version, expected_delivery_date: iso(eta),
                ...(currencyChanged ? { currency, exchange_rate: exchangeRate.toNumber(), exchange_rate_history_id: snapshot } : {}),
                ...(changedLines.length > 0 ? { items: changedLines.map((line) => ({ item_slug: line.item.slug, rm_name: names.get(line.item.id) ?? "", unit_price: price(line).toNumber() })) } : {}),
                ...(chargesChanged ? { charges } : {}),
                ...(totalChanged ? { subtotal_amount: totals.subtotal.toNumber(), total_amount: totals.total.toNumber(), total_amount_idr: totals.totalIdr.toNumber() } : {}),
            });
            await tx.purchaseOrderChange.create({ data: {
                po_id: po.id, type: "AMENDED", reason: body.reason, created_by: actorEmail,
                before: side(po.version, po.expected_delivery_date, po.currency, po.exchange_rate, po.exchange_rate_history_id, (line) => line.item.unit_price,
                    chargeRows.map((row) => ({ label: row.label, charge_type: row.charge_type, percent_value: row.percent_value?.toNumber() ?? null, amount: row.amount.toNumber() })),
                    { subtotal: po.subtotal_amount, total: po.total_amount, totalIdr: po.total_amount_idr }),
                after: side(po.version + 1, nextEta, nextCurrency, rate, historyId, (line) => line.unitPrice,
                    amounts.resolvedCharges.map((charge) => ({ label: charge.label, charge_type: charge.chargeType, percent_value: charge.percentValue?.toNumber() ?? null, amount: charge.amount.toNumber() })),
                    { subtotal: amounts.subtotalAmount, total: amounts.totalAmount, totalIdr: amounts.totalAmountIdr }),
            } });
        }
        if (termsChanged && resolvedTerms) {
            const auditTerm = (term: { slug: string; percent_of_total: Prisma.Decimal; due_date: Date; amount: Prisma.Decimal; amount_idr: Prisma.Decimal; status: "PAID" | "UNPAID"; paid_at: Date | null; paid_by: string | null; sort_order: number }) => ({
                slug: term.slug, percent_of_total: term.percent_of_total.toNumber(), due_date: term.due_date.toISOString(),
                amount: term.amount.toNumber(), amount_idr: term.amount_idr.toNumber(), status: term.status,
                paid_at: term.paid_at?.toISOString() ?? null, paid_by: term.paid_by, sort_order: term.sort_order,
            });
            await tx.purchaseOrderChange.create({ data: {
                po_id: po.id, type: "PAYMENT_TERMS_AMENDED", reason: body.reason, created_by: actorEmail,
                before: { version: po.version, term_count: existingTerms.length, terms: existingTerms.map(auditTerm) },
                after: { version: po.version + 1, term_count: resolvedTerms.length, terms: resolvedTerms.map((term) => auditTerm({
                    slug: term.slug, percent_of_total: term.percentOfTotal, due_date: term.dueDate, amount: term.amount, amount_idr: term.amountIdr,
                    status: term.status, paid_at: term.paidAt, paid_by: term.paidBy, sort_order: term.sortOrder,
                })) },
            } });
        }

        const parts = [
            etaChanged ? "ETA" : null,
            currencyChanged ? `mata uang ${po.currency}→${nextCurrency}` : null,
            changedLines.length > 0 ? `harga ${changedLines.length} item` : null,
            chargesChanged ? "biaya" : null,
            termsChanged ? "termin" : null,
        ].filter((part): part is string => part !== null);
        return { slug: po.slug, activity: `Purchase Order di-amend ${po.slug}: ${parts.join(", ")}` };
    });
    return { data: await resolveDetail(result.slug, actor, false), activity: result.activity };
};
```

Catatan implementasi:
- Bila `percent_of_total` lama pada termin persen (PO pra-amend) tidak sama dengan persen turunan, `isUnchangedTerm` akan menganggapnya berubah — ini benar: amend yang menyentuh termin menormalkan persen ke turunan nominal.
- `chargesChanged` saat `charges` tidak dikirim tetapi harga berubah akan `true` bila biaya PERCENT bergeser — biaya ditulis ulang dan diaudit.
- Prisma Decimal `percent_value` di `PurchaseOrderCharge` bertipe `Decimal | null`.

- [ ] **Step 5: Jalankan test, pastikan lulus**

Run: `cd apps/api && NODE_ENV=test bun test src/test/purchase/po/amend/`
Expected: PASS semua. Gagal → `systematic-debugging`; jangan melonggarkan assertion.

- [ ] **Step 6: Typecheck + konvensi**

Run: `cd apps/api && bunx tsc --noEmit && bun run check:conventions`
Expected: 0 error

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/modules/application/purchase/po/amend/ apps/api/src/test/purchase/po/amend/amend.service.test.ts
TURBO_CONCURRENCY=1 git commit -m "feat(api): amend PO price, currency, charges and nominal terms atomically

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 7: Controller + route amend, hapus jalur amend lama, migrasi test

**REQUIRED SKILL:** `backend-controller-routes`, `rbac-permissions`, `backend-type-safety`, `backend-testing`

**Files:**
- Create: `apps/api/src/modules/application/purchase/po/amend/amend.controller.ts`
- Create: `apps/api/src/modules/application/purchase/po/amend/amend.route.ts`
- Modify: `apps/api/src/modules/application/purchase/po/po.route.ts` (hapus baris 88-108 `sharedPaymentTermsSchema`/`amendPaymentTermSchema`/`amendPaymentTermsSchema`/`amendSchema`, baris 134 route amend, import `amendHandler`; mount `amendRoute`)
- Modify: `apps/api/src/modules/application/purchase/po/po.controller.ts:121-131` (hapus `amendHandler`)
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts:3006-3145` (hapus `amendPurchaseOrder` lama)
- Modify: `apps/api/src/test/purchase/po/po.service.test.ts` (pindahkan/hapus test amend lama ±baris 7, 249, 1818-1830, 2543-2700)
- Modify: `apps/api/src/test/purchase/po/po.routes.test.ts` (baris 62, 458, 557-571, 586-636, 999-1013)

**Verification:** `cd apps/api && NODE_ENV=test bun test src/test/purchase/po/` → PASS; `bun run check:conventions` → 0 error

- [ ] **Step 1: Ubah test route ke kontrak baru (RED)**

Di `po.routes.test.ts`:
1. Test "create -> ... -> header-only amend -> cancel": ganti dua baris activity menjadi
```ts
        const amendActivity = await prisma.loggingActivity.findFirst({ where: { email: ACTOR, activity: "UPDATE", description: `Purchase Order di-amend ${draft.slug}: ETA` } });
        expect(amendActivity?.description).toBe(`Purchase Order di-amend ${draft.slug}: ETA`);
```
2. Test "no-op amend returns 422 ...": ganti ekspektasi pesan menjadi `{ message: "Tidak ada perubahan pada amend PO" }`.
3. Test "rejects duplicate payment-term slugs ...": payload termin menjadi `{ slug: "payment-term-a", amount: 50, due_date: "2026-10-11" }` (dua kali), ekspektasi `details` tetap path `["payment_terms", 1, "slug"]`.
4. Tambahkan test baru setelahnya:
```ts
    test("amend accepts nominal terms and rejects percent-based terms with 400", async () => {
        const res = await app.request("/api/app/purchase/po/po-route-detail-a/amend", {
            method: "PATCH", headers: json(orderToken),
            body: JSON.stringify({ expected_version: 1, reason: "Format lama", payment_terms: [{ percent_of_total: 100, due_date: "2026-10-11" }] }),
        });
        expect(res.status).toBe(400);
    });

    test("amend reprices an ordered PO and logs one activity row", async () => {
        const ordered = await createOrdered();
        const detailRow = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: ordered.slug }, include: { items: true, payment_terms: true } });
        const before = await prisma.loggingActivity.count({ where: { email: ACTOR } });
        const res = await app.request(`/api/app/purchase/po/${ordered.slug}/amend`, {
            method: "PATCH", headers: json(orderToken),
            body: JSON.stringify({
                expected_version: ordered.version, reason: "Harga baru",
                items: [{ item_slug: detailRow.items[0]!.slug, unit_price: 1100 }],
                ...(detailRow.payment_terms.length > 0 ? { payment_terms: detailRow.payment_terms.map((t) => ({ slug: t.slug, amount: Number(t.amount), due_date: t.due_date.toISOString().slice(0, 10) })) } : {}),
            }),
        });
        expect(res.status).toBe(200);
        expect((await res.json()).data.items[0]).toMatchObject({ unit_price: 1100 });
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(before + 1);
    });
```
5. Test "amend rejects notes, item, or supplier fields with 400": tetap; body `items: []` kini ditolak oleh `.min(1)` → masih 400. Ganti judulnya menjadi `"amend rejects notes, empty items, or supplier fields with 400"`.

Run: `cd apps/api && NODE_ENV=test bun test src/test/purchase/po/po.routes.test.ts`
Expected: FAIL pada test yang diubah (route masih jalur lama).

- [ ] **Step 2: Controller**

```ts
// apps/api/src/modules/application/purchase/po/amend/amend.controller.ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { ParamPurchaseOrderDTO } from "../po.schema.js";
import type { RequestPurchaseOrderAmendDTO } from "./amend.schema.js";
import * as amendService from "./amend.service.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

export const amendHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<RequestPurchaseOrderAmendDTO>(c, "json");
    const actor = c.get("user");
    const { data, activity } = await amendService.amendPurchaseOrder(slug, body, actor, actor.email);
    await logActivity(c, "UPDATE", activity);
    return sendSuccess(c, data, 200);
};
```

- [ ] **Step 3: Route**

```ts
// apps/api/src/modules/application/purchase/po/amend/amend.route.ts
import { Hono } from "hono";
import { validate } from "../../../../../lib/validator.js";
import { requireAnyPerm } from "../../../../../middleware/permission.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { RequestUser } from "../../../../../types/index.js";
import { ParamPurchaseOrderSchema } from "../po.schema.js";
import { RequestPurchaseOrderAmendSchema } from "./amend.schema.js";
import { amendHandler } from "./amend.controller.js";

const amendRoute = new Hono<{ Variables: { user: RequestUser } }>();
const orderPermissions = [PERMISSIONS.purchase.fragranceOrder, PERMISSIONS.purchase.importOrder, PERMISSIONS.purchase.localOrder] as const;
const slugSchema = ParamPurchaseOrderSchema.pick({ slug: true }).required({ slug: true });

amendRoute.patch("/:slug/amend", requireAnyPerm(...orderPermissions), validate("param", slugSchema, 400), validate("json", RequestPurchaseOrderAmendSchema, 400), amendHandler);

export default amendRoute;
```

- [ ] **Step 4: Bersihkan jalur lama dan mount**

Di `po.route.ts`: hapus `amendHandler` dari import controller; hapus definisi `sharedPaymentTermsSchema`, `amendPaymentTermSchema`, `amendPaymentTermsSchema`, `amendSchema`; hapus baris `poRoute.patch("/:slug/amend", ...)`; tambah `import amendRoute from "./amend/amend.route.js";` dan `poRoute.route("/", amendRoute);` tepat setelah `poRoute.route("/", receiptRoute);`.

Di `po.controller.ts`: hapus `amendHandler` (baris 121-131).

Di `po.service.ts`: hapus seluruh `export const amendPurchaseOrder = async (...) => { ... };` (baris ±3006-3145). Hapus import yang menjadi tidak terpakai (cek dengan `bunx tsc --noEmit` + lint).

Di `po.service.test.ts`: hapus import `amendPurchaseOrder as amendPurchaseOrderService`, helper `const amendPurchaseOrder = ...` (baris 249), dan test amend di describe "Purchase Order amend and cancel" (cakupannya kini di `amend/amend.service.test.ts`). Test di ±baris 1818 yang memanggil amend: ganti ke import `amendPurchaseOrder` dari `../../../modules/application/purchase/po/amend/amend.service.js` dengan payload nominal yang setara, atau pindahkan ke `amend.service.test.ts` bila hanya menguji guard amend. Jangan menghapus test tanpa padanan cakupan — catat mapping lama→baru di commit message body.

- [ ] **Step 5: Jalankan suite PO**

Run: `cd apps/api && NODE_ENV=test bun test src/test/purchase/po/`
Expected: PASS

- [ ] **Step 6: Konvensi + arsitektur + typecheck**

Run: `cd apps/api && bun run check`
Expected: 0 error (R002, R004, R005, R006, L1-L3, C1, C2)

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/modules/application/purchase/po/ apps/api/src/test/purchase/po/
TURBO_CONCURRENCY=1 git commit -m "feat(api): route PO amend through the amend sub-feature

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 8: Currency pada draft (create/replace)

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `test-driven-development`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.route.ts` (`createDraftSchema`, `replaceDraftSchema` pick: tambah `currency: true`)
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts` (`createDraft` ±2462-2560, `replaceDraft` ±3461-3600, `validateDraftItems` ±1994-2110 — signature tipe body ditambah `"currency"`)
- Test: `apps/api/src/test/purchase/po/po.service.test.ts`

**Verification:** `cd apps/api && NODE_ENV=test bun test src/test/purchase/po/po.service.test.ts -t "draft currency"` → PASS

- [ ] **Step 1: Tulis test yang gagal** (describe baru di `po.service.test.ts`)

```ts
describe("Purchase Order draft currency", () => {
    const base = () => ({ supplier_slug: "po-svc-supplier", po_date: inMonth(0, 11) });

    test("defaults to the supplier currency", async () => {
        const po = await createDraft({ ...base(), items: [{ rm_slug: RM_SLUG, ordered_qty: 1, manual_qty: 1, unit_price: 1000, allocations: [] }] }, ACTOR);
        expect(po.currency).toBe("IDR");
    });

    test("honours a different currency and requires override_reason on every line", async () => {
        await expect(createDraft({ ...base(), currency: "USD", exchange_rate: 16000, exchange_rate_date: inMonth(0, 10),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 1, manual_qty: 1, unit_price: 1000, allocations: [] }] }, ACTOR))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["items", 0, "override_reason"] }] });
        const po = await createDraft({ ...base(), currency: "USD", exchange_rate: 16000, exchange_rate_date: inMonth(0, 10),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 1, manual_qty: 1, unit_price: 0.07, override_reason: "Harga USD", allocations: [] }] }, ACTOR);
        expect(po).toMatchObject({ currency: "USD", exchange_rate: 16000 });
    });

    test("rejects sync_master_price when the PO currency differs from the supplier", async () => {
        await expect(createDraft({ ...base(), currency: "USD", exchange_rate: 16000, exchange_rate_date: inMonth(0, 10),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 1, manual_qty: 1, unit_price: 0.07, override_reason: "USD", sync_master_price: true, allocations: [] }] }, ACTOR))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["items", 0, "sync_master_price"] }] });
        const master = await prisma.supplierMaterial.findFirstOrThrow({ where: { supplier_id: supplierId, raw_material_id: RM_ID } });
        expect(master.unit_price.toFixed(2)).toBe("1000.00");
    });

    test("replaceDraft keeps an explicitly chosen currency", async () => {
        const po = await createDraft({ ...base(), currency: "USD", exchange_rate: 16000, exchange_rate_date: inMonth(0, 10),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 1, manual_qty: 1, unit_price: 0.07, override_reason: "USD", allocations: [] }] }, ACTOR);
        const replaced = await replaceDraft(po.slug, { ...base(), expected_version: po.version, currency: "USD", exchange_rate: 16000, exchange_rate_date: inMonth(0, 10),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 2, manual_qty: 2, unit_price: 0.07, override_reason: "USD", allocations: [] }] }, ACTOR);
        expect(replaced.currency).toBe("USD");
    });
});
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `cd apps/api && NODE_ENV=test bun test src/test/purchase/po/po.service.test.ts -t "draft currency"`
Expected: FAIL — currency USD diabaikan (`currency` = IDR) / tidak ada error override.

- [ ] **Step 3: Implementasi**

1. `po.route.ts`: di `createDraftSchema` dan `replaceDraftSchema` `.pick({...})` tambahkan `currency: true,`.
2. `po.service.ts`: tambahkan `"currency"` ke `Pick<..., ...>` tipe body pada `createDraft`, `replaceDraft`, dan `validateDraftItems`.
3. Di `createDraft` dan `replaceDraft`, setelah `lockedSupplier` tersedia:
```ts
        const poCurrency = body.currency ?? lockedSupplier.currency;
```
   lalu ganti setiap `currency: lockedSupplier.currency` (di `resolvePurchaseExchangeRate({...})` dan data create/update PO — baris ±2481, 2547, 3503, 3586) menjadi `currency: poCurrency`.
4. `validateDraftItems` menerima ctx tambahan `currencyMismatch: boolean` (`poCurrency !== lockedSupplier.currency`, dihitung di pemanggil). Di dalam loop item, sebelum pengecekan harga default:
```ts
        if (ctx.currencyMismatch && item.sync_master_price === true) {
            throw new ValidationError("Harga master tidak dapat disimpan karena mata uang PO berbeda dari supplier", [{
                path: ["items", index, "sync_master_price"],
                message: "Mata uang PO berbeda dari mata uang supplier",
            }]);
        }
        const defaultPrice = ctx.currencyMismatch ? undefined : supplierMaterial?.unitPrice;
```
   dan hapus deklarasi `const defaultPrice = supplierMaterial?.unitPrice;` yang lama. Dengan `defaultPrice` undefined, guard `override_reason` yang sudah ada otomatis mewajibkan alasan per baris.

- [ ] **Step 4: Jalankan test, pastikan lulus + regresi**

Run: `cd apps/api && NODE_ENV=test bun test src/test/purchase/po/`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/purchase/po/po.route.ts apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/test/purchase/po/po.service.test.ts
TURBO_CONCURRENCY=1 git commit -m "feat(api): let PO drafts choose a currency without touching master data

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 9: Gate backend — security review, test final, code review

**REQUIRED SKILL:** `backend-security-review`, `backend-testing`, `backend-code-review`

**Files:** bukti di `docs/superpowers/reviews/2026-10-13-po-amend-price-currency-backend-security-evidence.md` (format mengikuti review security PO sebelumnya, mis. `docs/superpowers/reviews/2026-10-09-po-detail-items-security-evidence.md`).

**Verification:** `bun run check:security` → PASS; `cd apps/api && NODE_ENV=test bun test src/test/purchase` → PASS

- [ ] **Step 1:** Jalankan `backend-security-review` atas diff `main...HEAD` untuk `apps/api`: authZ (`order` + kategori supplier via `assertPurchaseOrderPermission`), raw SQL (VALUES + tagged template), mass assignment (strict schema), data exposure (`supplier.currency`), konkurensi. Simpan temuan + resolusi ke file review. **STOP** dan tunggu persetujuan user atas temuan (gate row).
- [ ] **Step 2:** Run `cd apps/api && NODE_ENV=test bun test src/test/purchase` → PASS (catat jumlah test).
- [ ] **Step 3:** Jalankan `backend-code-review` (pending-change). **STOP** dan tunggu persetujuan sebelum menerapkan perbaikan.
- [ ] **Step 4:** Commit file review: `git add docs/superpowers/reviews/... && TURBO_CONCURRENCY=1 git commit -m "docs(purchase): backend security evidence for PO amend" ...`

---

## Phase 2B — Frontend Track (mulai setelah Task 3, paralel dengan 2A)

### Task 10: Service + hook amend memakai `RequestPurchaseOrderAmendDTO`

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/purchase/po/po.service.ts:152-158`
- Modify: `apps/web/src/features/purchase/po/use.po.ts:371-384`
- Test: `apps/web/src/test/purchase/po/po.service.test.ts`, `apps/web/src/test/purchase/po/use.po.test.tsx`

**Verification:** `cd apps/web && bun run test:logic -- src/test/purchase/po/po.service.test.ts src/test/purchase/po/use.po.test.tsx` → PASS

- [ ] **Step 1: Test service yang gagal** — tambahkan di `po.service.test.ts` (ikuti pola mock `apiFetch` yang sudah dipakai file itu):

```ts
it("amendPurchaseOrder sends the nominal amend body to PATCH /amend", async () => {
    const body: RequestPurchaseOrderAmendDTO = {
        expected_version: 4, reason: "Harga baru",
        items: [{ item_slug: "poi-1", unit_price: 1200 }],
        payment_terms: [{ slug: "pot-1", amount: 24200, due_date: "2026-12-01" }],
    };
    apiFetchMock.mockResolvedValueOnce(orderedPoFixture);
    await poService.amendPurchaseOrder("po-1", body);
    expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/po-1/amend", { method: "PATCH", json: body });
});
```
(import `type RequestPurchaseOrderAmendDTO` dari `@erp/shared/purchase/po/amend/amend.schema`; `orderedPoFixture`/`apiFetchMock` = nama fixture/mock yang sudah ada di file — sesuaikan dengan yang tersedia di `apps/web/src/test/purchase/po/fixtures.ts`.)

- [ ] **Step 2:** Run `cd apps/web && bun run test:logic -- src/test/purchase/po/po.service.test.ts` → FAIL typecheck/vitest (tipe body lama tidak menerima `items`).

- [ ] **Step 3: Implementasi**

```ts
// po.service.ts
import type { RequestPurchaseOrderAmendDTO } from "@erp/shared/purchase/po/amend/amend.schema";

export const amendPurchaseOrder = (slug: string, body: RequestPurchaseOrderAmendDTO): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(`${BASE}/${encodeURIComponent(slug)}/amend`, { method: "PATCH", json: body })
        .then((response) => ResponsePurchaseOrderSchema.parse(response));
```

```ts
// use.po.ts
    const amend = useMutation<ResponsePurchaseOrderDTO, ApiClientError, { slug: string; body: RequestPurchaseOrderAmendDTO }>({
        mutationFn: ({ slug, body }) => poService.amendPurchaseOrder(slug, body),
        onSuccess: () => void invalidate(),
        onError: (error, { slug }) => {
            if (error.status === 409) void refreshAfterConflict(slug).catch(() => undefined);
        },
    });
```

- [ ] **Step 4:** Run `cd apps/web && bun run test:logic -- src/test/purchase/po/po.service.test.ts src/test/purchase/po/use.po.test.tsx` → PASS (perbarui body di test hook amend yang ada ke bentuk nominal bila ada).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/purchase/po/po.service.ts apps/web/src/features/purchase/po/use.po.ts apps/web/src/test/purchase/po/
TURBO_CONCURRENCY=1 git commit -m "feat(web): type PO amend service and hook with the shared amend contract

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 11: `po-amend-calc.ts` — pratinjau total & penyeimbangan termin

**REQUIRED SKILL:** `frontend-testing`, `frontend-type-safety`, `test-driven-development`

**Files:**
- Create: `apps/web/src/features/purchase/po/po-amend-calc.ts`
- Test: `apps/web/src/test/purchase/po/po-amend-calc.test.ts`

**Verification:** `cd apps/web && bun run test:logic -- src/test/purchase/po/po-amend-calc.test.ts` → PASS

- [ ] **Step 1: Test yang gagal**

```ts
// apps/web/src/test/purchase/po/po-amend-calc.test.ts
import { describe, expect, it } from "vitest";
import { calculateAmendTotals, rebalanceAmendTerms, summarizeAmendTerms, round2 } from "@/features/purchase/po/po-amend-calc";

describe("calculateAmendTotals", () => {
    it("mirrors server rounding: subtotal once, each charge, IDR per part", () => {
        const totals = calculateAmendTotals(
            [{ effectiveQty: 10, unitPrice: 1200 }, { effectiveQty: 5, unitPrice: 2000 }],
            [{ charge_type: "PERCENT", percent_value: 10 }, { charge_type: "FIXED", fixed_amount: 500 }],
            1,
        );
        expect(totals).toEqual({ subtotal: 22000, chargeTotal: 2700, total: 24700, totalIdr: 24700 });
    });

    it("converts with the rate", () => {
        expect(calculateAmendTotals([{ effectiveQty: 10, unitPrice: 0.07 }, { effectiveQty: 5, unitPrice: 0.13 }], [], 16000))
            .toEqual({ subtotal: 1.35, chargeTotal: 0, total: 1.35, totalIdr: 21600 });
    });
});

describe("rebalanceAmendTerms", () => {
    const paid = { slug: "p1", amount: 500, due_date: "2026-10-20", locked: true };
    it("puts the remainder on the last unlocked term", () => {
        expect(rebalanceAmendTerms([paid, { slug: "u1", amount: 1000, due_date: "2026-11-15", locked: false }], 1560, "2026-12-01"))
            .toEqual([paid, { slug: "u1", amount: 1060, due_date: "2026-11-15", locked: false }]);
    });
    it("appends an unlocked term when every term is paid and the total grew", () => {
        expect(rebalanceAmendTerms([paid], 800, "2026-12-01"))
            .toEqual([paid, { amount: 300, due_date: "2026-12-01", locked: false }]);
    });
    it("leaves an empty term list alone", () => {
        expect(rebalanceAmendTerms([], 800, "2026-12-01")).toEqual([]);
    });
});

describe("summarizeAmendTerms", () => {
    it("derives percentages and flags no error", () => {
        expect(summarizeAmendTerms([{ amount: 500, locked: true }, { amount: 600, locked: false }, { amount: 460, locked: false }], 1560))
            .toEqual({ paidTotal: 500, percentages: [32.05, 38.46, 29.49], error: null });
    });
    it("flags total below paid", () => {
        expect(summarizeAmendTerms([{ amount: 500, locked: true }], 400).error).toBe("Total baru lebih kecil dari nominal yang sudah dibayar");
    });
    it("flags a non-positive remainder", () => {
        expect(summarizeAmendTerms([{ amount: 1000, locked: false }, { amount: 0, locked: false }], 1000).error).toBe("Nominal termin melebihi total PO");
    });
});

describe("round2", () => {
    it("rounds half up", () => { expect(round2(1.005)).toBe(1.01); expect(round2(2.675)).toBe(2.68); });
});
```

- [ ] **Step 2:** Run → FAIL (module tidak ada).

- [ ] **Step 3: Implementasi**

```ts
// apps/web/src/features/purchase/po/po-amend-calc.ts
// Preview only: the server recomputes every amount. Rounding mirrors po.service.ts
// (subtotal rounded once, each charge rounded, IDR rounded per part, half-up to 2 dp).
export const round2 = (value: number): number => {
    const sign = value < 0 ? -1 : 1;
    return (sign * Math.round(Math.abs(value) * 100 + 1e-9)) / 100;
};

export type AmendCalcLine = { effectiveQty: number; unitPrice: number };
export type AmendCalcCharge = { charge_type: "PERCENT" | "FIXED"; percent_value?: number; fixed_amount?: number };
export type AmendTotals = { subtotal: number; chargeTotal: number; total: number; totalIdr: number };

export function calculateAmendTotals(lines: readonly AmendCalcLine[], charges: readonly AmendCalcCharge[], rate: number): AmendTotals {
    const subtotal = round2(lines.reduce((sum, line) => sum + line.effectiveQty * line.unitPrice, 0));
    const subtotalIdr = round2(subtotal * rate);
    const amounts = charges.map((charge) => round2(charge.charge_type === "PERCENT" ? subtotal * (charge.percent_value ?? 0) / 100 : charge.fixed_amount ?? 0));
    const chargeTotal = round2(amounts.reduce((sum, amount) => sum + amount, 0));
    const chargeTotalIdr = round2(amounts.reduce((sum, amount) => sum + round2(amount * rate), 0));
    return { subtotal, chargeTotal, total: round2(subtotal + chargeTotal), totalIdr: round2(subtotalIdr + chargeTotalIdr) };
}

export type AmendTermRow = { slug?: string; amount: number; due_date: string; locked: boolean };

export function rebalanceAmendTerms(terms: readonly AmendTermRow[], total: number, defaultDueDate: string): AmendTermRow[] {
    if (terms.length === 0) return [];
    const lastUnlocked = terms.reduce((last, term, index) => (term.locked ? last : index), -1);
    const paidTotal = round2(terms.filter((term) => term.locked).reduce((sum, term) => sum + term.amount, 0));
    if (lastUnlocked < 0) {
        return total > paidTotal ? [...terms, { amount: round2(total - paidTotal), due_date: defaultDueDate, locked: false }] : [...terms];
    }
    const others = round2(terms.reduce((sum, term, index) => (index === lastUnlocked ? sum : sum + term.amount), 0));
    return terms.map((term, index) => (index === lastUnlocked ? { ...term, amount: round2(total - others) } : term));
}

export function summarizeAmendTerms(terms: ReadonlyArray<{ amount: number; locked: boolean }>, total: number): { paidTotal: number; percentages: number[]; error: string | null } {
    const paidTotal = round2(terms.filter((term) => term.locked).reduce((sum, term) => sum + term.amount, 0));
    const percentages = terms.map((term) => (total > 0 ? round2((term.amount / total) * 100) : 0));
    const lastUnlocked = terms.reduce((last, term, index) => (term.locked ? last : index), -1);
    const error = total < paidTotal ? "Total baru lebih kecil dari nominal yang sudah dibayar"
        : lastUnlocked >= 0 && (terms[lastUnlocked]?.amount ?? 0) <= 0 ? "Nominal termin melebihi total PO"
        : null;
    return { paidTotal, percentages, error };
}
```

- [ ] **Step 4:** Run → PASS. Bila `round2(1.005)` gagal karena floating point, epsilon `1e-9` di atas adalah perbaikannya — jangan ubah ekspektasi test.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/purchase/po/po-amend-calc.ts apps/web/src/test/purchase/po/po-amend-calc.test.ts
TURBO_CONCURRENCY=1 git commit -m "feat(web): preview PO amend totals and rebalance nominal terms

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 12: `po-amend-payload.ts` — payload minimal sesuai kontrak

**REQUIRED SKILL:** `frontend-schema-dto`, `frontend-testing`, `frontend-type-safety`, `test-driven-development`

**Files:**
- Modify (rewrite): `apps/web/src/features/purchase/po/po-amend-payload.ts`
- Test (rewrite): `apps/web/src/test/purchase/po/po-amend-payload.test.ts`

**Verification:** `cd apps/web && bun run test:logic -- src/test/purchase/po/po-amend-payload.test.ts` → PASS

- [ ] **Step 1: Test yang gagal (ganti isi file test)**

```ts
// apps/web/src/test/purchase/po/po-amend-payload.test.ts
import { describe, expect, it } from "vitest";
import { buildPurchaseOrderAmendPayload, type AmendSnapshot } from "@/features/purchase/po/po-amend-payload";

const initial: AmendSnapshot = {
    expectedDeliveryDate: "2026-11-01", currency: "IDR", exchangeRateHistoryId: null,
    items: [{ slug: "poi-1", unitPrice: 1000, syncMasterPrice: false }, { slug: "poi-2", unitPrice: 2000, syncMasterPrice: false }],
    charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: 10 }],
    terms: [{ slug: "pot-1", amount: 22000, due_date: "2026-12-01" }],
};
const build = (current: Partial<AmendSnapshot>) =>
    buildPurchaseOrderAmendPayload({ expectedVersion: 4, reason: "  Revisi  ", initial, current: { ...initial, ...current } });

describe("buildPurchaseOrderAmendPayload", () => {
    it("sends only ETA when only ETA changed", () => {
        expect(build({ expectedDeliveryDate: "2026-11-05" })).toEqual({ expected_version: 4, reason: "Revisi", expected_delivery_date: "2026-11-05" });
    });
    it("clears ETA with null", () => {
        expect(build({ expectedDeliveryDate: "" })).toMatchObject({ expected_delivery_date: null });
    });
    it("sends changed prices and terms", () => {
        expect(build({
            items: [{ slug: "poi-1", unitPrice: 1200, syncMasterPrice: true }, initial.items[1]!],
            terms: [{ slug: "pot-1", amount: 24200, due_date: "2026-12-01" }],
        })).toEqual({
            expected_version: 4, reason: "Revisi",
            items: [{ item_slug: "poi-1", unit_price: 1200, sync_master_price: true }],
            payment_terms: [{ slug: "pot-1", amount: 24200, due_date: "2026-12-01" }],
        });
    });
    it("sends every item, charges and snapshot id on currency change", () => {
        const payload = build({ currency: "USD", exchangeRateHistoryId: "8b3c1d2e-0f6a-4b7c-9d8e-1a2b3c4d5e6f",
            items: [{ slug: "poi-1", unitPrice: 0.07, syncMasterPrice: false }, { slug: "poi-2", unitPrice: 0.13, syncMasterPrice: false }],
            charges: [], terms: [{ slug: "pot-1", amount: 1.35, due_date: "2026-12-01" }] });
        expect(payload).toMatchObject({
            currency: "USD", expected_exchange_rate_history_id: "8b3c1d2e-0f6a-4b7c-9d8e-1a2b3c4d5e6f",
            items: [{ item_slug: "poi-1", unit_price: 0.07 }, { item_slug: "poi-2", unit_price: 0.13 }], charges: [],
        });
    });
    it("sends terms whenever the total changed even if term rows look equal", () => {
        expect(buildPurchaseOrderAmendPayload({ expectedVersion: 4, reason: "x", initial, current: { ...initial, items: [{ slug: "poi-1", unitPrice: 1100, syncMasterPrice: false }, initial.items[1]!] }, totalChanged: true }))
            .toHaveProperty("payment_terms");
    });
    it("throws when nothing changed", () => {
        expect(() => build({})).toThrow("Tidak ada perubahan pada amend PO");
    });
});
```

- [ ] **Step 2:** Run → FAIL.

- [ ] **Step 3: Implementasi (ganti seluruh isi file)**

```ts
// apps/web/src/features/purchase/po/po-amend-payload.ts
import {
    RequestPurchaseOrderAmendSchema,
    type RequestPurchaseOrderAmendDTO,
} from "@erp/shared/purchase/po/amend/amend.schema";
import type { SupplierCurrencyDTO } from "@erp/shared";
import type { AmendCalcCharge } from "./po-amend-calc";

export type AmendCharge = AmendCalcCharge & { label: string };
export type AmendSnapshot = {
    expectedDeliveryDate: string;              // YYYY-MM-DD, "" = kosong
    currency: SupplierCurrencyDTO;
    exchangeRateHistoryId: string | null;
    items: Array<{ slug: string; unitPrice: number; syncMasterPrice: boolean }>;
    charges: AmendCharge[];
    terms: Array<{ slug?: string; amount: number; due_date: string }>;
};

const chargeKey = (charges: readonly AmendCharge[]): string =>
    JSON.stringify(charges.map((c) => [c.label.trim(), c.charge_type, c.percent_value ?? null, c.fixed_amount ?? null]));
const termKey = (terms: AmendSnapshot["terms"]): string =>
    JSON.stringify(terms.map((t) => [t.slug ?? null, t.amount, t.due_date]));

export function buildPurchaseOrderAmendPayload(input: {
    expectedVersion: number;
    reason: string;
    initial: AmendSnapshot;
    current: AmendSnapshot;
    totalChanged?: boolean;
}): RequestPurchaseOrderAmendDTO {
    const { initial, current } = input;
    const payload: RequestPurchaseOrderAmendDTO = { expected_version: input.expectedVersion, reason: input.reason.trim() };
    if (initial.expectedDeliveryDate !== current.expectedDeliveryDate) {
        payload.expected_delivery_date = current.expectedDeliveryDate === "" ? null : current.expectedDeliveryDate;
    }
    const currencyChanged = initial.currency !== current.currency;
    if (currencyChanged) {
        payload.currency = current.currency;
        payload.expected_exchange_rate_history_id = current.exchangeRateHistoryId;
    }
    const initialPrice = new Map(initial.items.map((item) => [item.slug, item.unitPrice]));
    const items = current.items.filter((item) => currencyChanged || item.syncMasterPrice || initialPrice.get(item.slug) !== item.unitPrice);
    if (items.length > 0) {
        payload.items = items.map((item) => ({ item_slug: item.slug, unit_price: item.unitPrice, ...(item.syncMasterPrice ? { sync_master_price: true } : {}) }));
    }
    if (currencyChanged || chargeKey(initial.charges) !== chargeKey(current.charges)) {
        payload.charges = current.charges.map((charge) => ({
            label: charge.label.trim(), charge_type: charge.charge_type,
            ...(charge.charge_type === "PERCENT" ? { percent_value: charge.percent_value } : { fixed_amount: charge.fixed_amount }),
        }));
    }
    if (input.totalChanged === true || termKey(initial.terms) !== termKey(current.terms)) {
        if (initial.terms.length > 0 || current.terms.length > 0) {
            payload.payment_terms = current.terms.map((term) => ({ ...(term.slug === undefined ? {} : { slug: term.slug }), amount: term.amount, due_date: term.due_date }));
        }
    }
    const touched = ["expected_delivery_date", "currency", "items", "charges", "payment_terms"].some((key) => key in payload);
    if (!touched) throw new Error("Tidak ada perubahan pada amend PO");
    return RequestPurchaseOrderAmendSchema.parse(payload);
}
```

Catatan: `RequestPurchaseOrderAmendSchema.parse` mengembalikan output (`due_date` menjadi `Date`). Karena `RequestPurchaseOrderAmendDTO` = `z.input`, kembalikan `payload` (bukan hasil parse) setelah validasi agar tanggal tetap string `YYYY-MM-DD` di wire: ganti baris terakhir menjadi `RequestPurchaseOrderAmendSchema.parse(payload); return payload;`.

- [ ] **Step 4:** Run → PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/purchase/po/po-amend-payload.ts apps/web/src/test/purchase/po/po-amend-payload.test.ts
TURBO_CONCURRENCY=1 git commit -m "feat(web): build minimal PO amend payload for price, currency and nominal terms

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 13: Drawer amend (UI)

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `component-refactoring`

**Files:**
- Create: `apps/web/src/features/purchase/po/components/actions/amend-form.ts` (tipe form + konversi detail → state)
- Create: `apps/web/src/features/purchase/po/components/actions/amend-drawer.tsx`
- Create: `apps/web/src/features/purchase/po/components/actions/amend-price-lines.tsx`
- Create: `apps/web/src/features/purchase/po/components/actions/amend-payment-terms.tsx`
- Create: `apps/web/src/features/purchase/po/components/actions/amend-summary.tsx`
- Delete: `apps/web/src/features/purchase/po/components/actions/amend-dialog.tsx`
- Modify: `apps/web/src/features/purchase/po/components/po-detail.tsx:23,341-348`
- Modify tests yang mereferensikan teks dialog lama: `apps/web/src/test/purchase/po/components/po-actions.test.tsx`, `po-detail.test.tsx` (ganti selector "Amend PO" dialog → drawer; jangan menambah test presentasi baru)

**Verification:** `cd apps/web && bunx tsc --noEmit && bun run test:logic -- src/test/purchase/po && bun run test:ui -- src/test/purchase/po/components` → PASS; bukti browser (Step 7)

- [ ] **Step 1: `amend-form.ts`** — state & konversi

```ts
// apps/web/src/features/purchase/po/components/actions/amend-form.ts
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { SupplierCurrencyDTO } from "@erp/shared";
import type { AmendCharge, AmendSnapshot } from "../../po-amend-payload";
import type { AmendTermRow } from "../../po-amend-calc";

export type AmendLine = { slug: string; label: string; uom: string | null; effectiveQty: number; initialPrice: number; price: string; syncMasterPrice: boolean };
export type AmendState = {
    reason: string;
    expectedDeliveryDate: string;
    currency: SupplierCurrencyDTO;
    lines: AmendLine[];
    charges: Array<{ label: string; charge_type: "PERCENT" | "FIXED"; value: string }>;
    terms: AmendTermRow[];
};

const day = (value: Date | string | null | undefined): string => (value ? new Date(value).toISOString().slice(0, 10) : "");

export function amendStateFromDetail(po: ResponsePurchaseOrderDTO): AmendState {
    return {
        reason: "",
        expectedDeliveryDate: day(po.expected_delivery_date),
        currency: po.currency,
        lines: (po.items ?? []).map((item) => ({
            slug: item.slug, label: `${item.rm.code ?? ""} ${item.rm.name}`.trim(), uom: item.rm.uom,
            effectiveQty: item.ordered_qty - item.cancelled_qty, initialPrice: item.unit_price, price: String(item.unit_price), syncMasterPrice: false,
        })),
        charges: (po.charges ?? []).map((charge) => ({
            label: charge.label, charge_type: charge.charge_type,
            value: String(charge.charge_type === "PERCENT" ? charge.percent_value ?? 0 : charge.amount),
        })),
        terms: (po.payment_terms ?? []).map((term) => ({ slug: term.slug, amount: term.amount, due_date: day(term.due_date), locked: term.status === "PAID" })),
    };
}

export const chargesFromState = (charges: AmendState["charges"]): AmendCharge[] => charges.map((charge) => ({
    label: charge.label, charge_type: charge.charge_type,
    ...(charge.charge_type === "PERCENT" ? { percent_value: Number(charge.value) } : { fixed_amount: Number(charge.value) }),
}));

export function snapshotFromState(state: AmendState, exchangeRateHistoryId: string | null): AmendSnapshot {
    return {
        expectedDeliveryDate: state.expectedDeliveryDate,
        currency: state.currency,
        exchangeRateHistoryId,
        items: state.lines.map((line) => ({ slug: line.slug, unitPrice: Number(line.price), syncMasterPrice: line.syncMasterPrice })),
        charges: chargesFromState(state.charges),
        terms: state.terms.map((term) => ({ ...(term.slug === undefined ? {} : { slug: term.slug }), amount: term.amount, due_date: term.due_date })),
    };
}
```

- [ ] **Step 2: `amend-price-lines.tsx`**

```tsx
// apps/web/src/features/purchase/po/components/actions/amend-price-lines.tsx
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { CURRENCY_SYMBOL } from "@/lib/utils/currency";
import { formatCurrencyAmount } from "@/lib/utils";
import type { SupplierCurrencyDTO } from "@erp/shared";
import type { AmendLine } from "./amend-form";

export function AmendPriceLines({ lines, currency, syncDisabledReason, onChange }: {
    lines: AmendLine[];
    currency: SupplierCurrencyDTO;
    syncDisabledReason: string | null;
    onChange: (index: number, patch: Partial<AmendLine>) => void;
}) {
    return <section className="flex flex-col gap-2" aria-label="Harga item">
        <h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">Harga Item</h3>
        {lines.map((line, index) => {
            const price = Number(line.price);
            const changed = line.price !== "" && price !== line.initialPrice;
            return <div key={line.slug} className={`grid gap-2 rounded-md border p-3 sm:grid-cols-[minmax(0,1fr)_160px_120px] sm:items-center ${changed ? "border-primary/60 bg-primary/5" : "border-border"}`}>
                <div className="min-w-0">
                    <p className="truncate text-xs font-bold">{line.label}</p>
                    <p className="text-[11px] text-muted-foreground">Qty efektif {line.effectiveQty.toLocaleString("id-ID")} {line.uom ?? ""}
                        {changed && <span className="ml-2 line-through">{formatCurrencyAmount(line.initialPrice, currency)}</span>}</p>
                </div>
                <div className="relative">
                    <Input inputMode="decimal" aria-label={`Harga baru ${line.label}`} value={line.price} onChange={(event) => onChange(index, { price: event.target.value })} className="h-9 pr-10 text-right text-xs tabular-nums" />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">{CURRENCY_SYMBOL[currency]}</span>
                </div>
                <p className="text-right text-xs font-black tabular-nums">{Number.isFinite(price) ? formatCurrencyAmount(price * line.effectiveQty, currency) : "—"}</p>
                <label className="flex items-center gap-2 text-[11px] sm:col-span-3">
                    {syncDisabledReason
                        ? <Tooltip><TooltipTrigger asChild><span className="flex items-center gap-2 text-muted-foreground"><Checkbox disabled checked={false} aria-label={`Simpan ke harga master ${line.label}`} />Simpan ke harga master</span></TooltipTrigger><TooltipContent>{syncDisabledReason}</TooltipContent></Tooltip>
                        : <><Checkbox checked={line.syncMasterPrice} onCheckedChange={(checked) => onChange(index, { syncMasterPrice: checked === true })} aria-label={`Simpan ke harga master ${line.label}`} />Simpan ke harga master</>}
                </label>
            </div>;
        })}
    </section>;
}
```

(Bila `@/components/ui/checkbox` atau `tooltip` belum ada, pakai komponen yang dipakai `po-line-editor.tsx` untuk toggle `sync_master_price` — cek `grep -n "sync_master_price" -A6 components/form/po-line-editor.tsx` dan reuse komponen yang sama.)

- [ ] **Step 3: `amend-payment-terms.tsx`**

```tsx
// apps/web/src/features/purchase/po/components/actions/amend-payment-terms.tsx
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCurrencyAmount } from "@/lib/utils";
import type { SupplierCurrencyDTO } from "@erp/shared";
import type { AmendTermRow } from "../../po-amend-calc";

export function AmendPaymentTerms({ terms, percentages, currency, error, onChange, onAdd, onRemove }: {
    terms: AmendTermRow[];
    percentages: number[];
    currency: SupplierCurrencyDTO;
    error: string | null;
    onChange: (index: number, patch: Partial<AmendTermRow>) => void;
    onAdd: () => void;
    onRemove: (index: number) => void;
}) {
    const lastUnlocked = terms.reduce((last, term, index) => (term.locked ? last : index), -1);
    return <section className="flex flex-col gap-2" aria-label="Termin pembayaran">
        <div className="flex items-center justify-between"><h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">Termin Pembayaran</h3>
            <Button type="button" variant="outline" size="sm" onClick={onAdd}><Plus className="mr-1.5 size-4" />Tambah termin</Button></div>
        {terms.map((term, index) => {
            const auto = index === lastUnlocked;
            return <div key={term.slug ?? `new-${index}`} className="grid grid-cols-[32px_minmax(0,1fr)_150px_64px_32px] items-center gap-2">
                <span className="text-xs font-bold">#{index + 1}</span>
                {term.locked || auto
                    ? <p className="text-xs tabular-nums"><span className="font-black">{formatCurrencyAmount(term.amount, currency)}</span> <span className={term.locked ? "text-success" : "text-muted-foreground"}>{term.locked ? "Lunas · Terkunci" : "Sisa otomatis"}</span></p>
                    : <Input inputMode="decimal" aria-label={`Nominal termin ${index + 1}`} value={String(term.amount)} onChange={(event) => onChange(index, { amount: Number(event.target.value) })} className="h-9 text-right text-xs tabular-nums" />}
                <Input type="date" aria-label={`Jatuh tempo termin ${index + 1}`} disabled={term.locked} value={term.due_date} onChange={(event) => onChange(index, { due_date: event.target.value })} className="h-9 text-xs" />
                <span className="text-right text-[11px] tabular-nums text-muted-foreground">{percentages[index]?.toLocaleString("id-ID", { maximumFractionDigits: 2 })}%</span>
                {term.locked ? <span /> : <Button type="button" variant="ghost" size="icon" aria-label={`Hapus termin ${index + 1}`} onClick={() => onRemove(index)}><Trash2 className="size-4" /></Button>}
            </div>;
        })}
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </section>;
}
```

- [ ] **Step 4: `amend-summary.tsx`**

```tsx
// apps/web/src/features/purchase/po/components/actions/amend-summary.tsx
import { formatCurrencyAmount } from "@/lib/utils";
import type { SupplierCurrencyDTO } from "@erp/shared";
import type { AmendTotals } from "../../po-amend-calc";

export function AmendSummary({ before, after, beforeCurrency, afterCurrency }: { before: AmendTotals; after: AmendTotals; beforeCurrency: SupplierCurrencyDTO; afterCurrency: SupplierCurrencyDTO }) {
    const row = (label: string, from: number, to: number) => <div className="grid grid-cols-[100px_1fr] gap-2 text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="tabular-nums">{formatCurrencyAmount(from, beforeCurrency)} → <span className="font-black">{formatCurrencyAmount(to, afterCurrency)}</span></span>
    </div>;
    return <section className="flex flex-col gap-1 rounded-md border border-border bg-muted/40 p-3" aria-label="Ringkasan amend">
        <h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">Ringkasan</h3>
        {row("Subtotal", before.subtotal, after.subtotal)}
        {row("Biaya", before.chargeTotal, after.chargeTotal)}
        {row("Total", before.total, after.total)}
        {row("Total IDR", before.totalIdr, after.totalIdr)}
    </section>;
}
```

- [ ] **Step 5: `amend-drawer.tsx`** (shell; ≤ 400 baris)

```tsx
// apps/web/src/features/purchase/po/components/actions/amend-drawer.tsx
import { useEffect, useMemo, useState } from "react";
import { useSetAtom } from "jotai";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { errorAtom } from "@/shared/store";
import { SupplierCurrency } from "@erp/shared/enums";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { SupplierCurrencyDTO } from "@erp/shared";
import { useExchangeRates } from "@/features/master/exchange-rate/use.exchange-rate";
import { useActionPurchaseOrder } from "../../use.po";
import { calculateAmendTotals, rebalanceAmendTerms, summarizeAmendTerms } from "../../po-amend-calc";
import { buildPurchaseOrderAmendPayload } from "../../po-amend-payload";
import { formatPoNumberLabel } from "../../po-number-label";
import { PoConflictNotice } from "../form/po-conflict-notice";
import { useConflictReload } from "./use-conflict-reload";
import { amendStateFromDetail, chargesFromState, snapshotFromState, type AmendState } from "./amend-form";
import { AmendPriceLines } from "./amend-price-lines";
import { AmendPaymentTerms } from "./amend-payment-terms";
import { AmendSummary } from "./amend-summary";

const CURRENCIES = Object.values(SupplierCurrency) as SupplierCurrencyDTO[];

export function AmendDrawer({ open, onOpenChange, po }: { open: boolean; onOpenChange: (open: boolean) => void; po: ResponsePurchaseOrderDTO }) {
    const { amend, refreshAfterConflict } = useActionPurchaseOrder();
    const setError = useSetAtom(errorAtom);
    const { currentVersion, isStale, isReloading, markStale, reload } = useConflictReload({ open, slug: po.slug, version: po.version, refreshAfterConflict });
    const { rates, isLoading: ratesLoading } = useExchangeRates();
    const [source, setSource] = useState(po);
    const initial = useMemo(() => amendStateFromDetail(source), [source]);
    const [state, setState] = useState<AmendState>(initial);
    const [formError, setFormError] = useState<string | null>(null);

    useEffect(() => { if (open) { setSource(po); setState(amendStateFromDetail(po)); setFormError(null); } }, [open, po.slug, po.version]); // eslint-disable-line react-hooks/exhaustive-deps

    const hasPaid = initial.terms.some((term) => term.locked);
    const currencyChanged = state.currency !== initial.currency;
    const rate = state.currency === "IDR" ? 1 : currencyChanged ? rates?.rates[state.currency] : source.exchange_rate;
    const rateUnavailable = currencyChanged && state.currency !== "IDR" && !(typeof rate === "number" && rate > 0);
    const supplierCurrency = source.supplier.currency;
    const syncDisabledReason = supplierCurrency === undefined ? "Mata uang supplier tidak diketahui"
        : supplierCurrency !== state.currency ? `Mata uang PO berbeda dari mata uang supplier (${supplierCurrency})` : null;

    const before = calculateAmendTotals(initial.lines.map((l) => ({ effectiveQty: l.effectiveQty, unitPrice: l.initialPrice })), chargesFromState(initial.charges), source.exchange_rate);
    const after = calculateAmendTotals(state.lines.map((l) => ({ effectiveQty: l.effectiveQty, unitPrice: Number(l.price) || 0 })), chargesFromState(state.charges), typeof rate === "number" ? rate : 0);
    const totalChanged = after.total !== before.total;
    const termSummary = summarizeAmendTerms(state.terms, after.total);
    const pricesMissing = state.lines.some((line) => line.price.trim() === "" || !Number.isFinite(Number(line.price)));

    // Rebalance through the last unlocked term whenever the total moves.
    useEffect(() => {
        setState((current) => ({ ...current, terms: rebalanceAmendTerms(current.terms, after.total, current.expectedDeliveryDate || new Date().toISOString().slice(0, 10)) }));
    }, [after.total]);

    const patch = (next: Partial<AmendState>) => setState((current) => ({ ...current, ...next }));
    const changeCurrency = (currency: SupplierCurrencyDTO) => patch({
        currency,
        lines: state.lines.map((line) => ({ ...line, price: currency === initial.currency ? String(line.initialPrice) : "", syncMasterPrice: false })),
    });

    const submit = () => {
        setFormError(null);
        if (!state.reason.trim()) return setFormError("Alasan amend wajib diisi");
        if (pricesMissing) return setFormError("Semua harga wajib diisi");
        if (rateUnavailable) return setFormError(`Kurs master ${state.currency} tidak tersedia`);
        if (termSummary.error) return setFormError(termSummary.error);
        let body;
        try {
            body = buildPurchaseOrderAmendPayload({
                expectedVersion: currentVersion, reason: state.reason,
                initial: snapshotFromState(initial, source.exchange_rate_history_id),
                current: snapshotFromState(state, currencyChanged ? rates?.id ?? null : source.exchange_rate_history_id),
                totalChanged,
            });
        } catch (error) {
            return setFormError(error instanceof Error ? error.message : "Periksa data amend");
        }
        amend.mutate({ slug: po.slug, body }, {
            onSuccess: () => onOpenChange(false),
            onError: (error) => { if (error.status === 409) markStale(); setError({ message: error.message }); },
        });
    };

    return <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent className="flex w-full flex-col gap-4 overflow-y-auto sm:max-w-3xl">
            <SheetHeader>
                <SheetTitle>Amend PO {formatPoNumberLabel(source)} · {source.supplier.name} · v{currentVersion}</SheetTitle>
                <SheetDescription>Qty tidak bisa diubah — gunakan Cancel Sisa untuk pengurangan.</SheetDescription>
            </SheetHeader>
            {isStale && <PoConflictNotice reloading={isReloading} onReload={() => void reload().then((fresh) => { if (fresh) { setSource(fresh); setState(amendStateFromDetail(fresh)); } }).catch(() => undefined)} />}
            <label className="flex flex-col gap-1 text-xs font-bold">Alasan perubahan*
                <Textarea value={state.reason} maxLength={500} onChange={(event) => patch({ reason: event.target.value })} placeholder="Alasan perubahan..." /></label>
            <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-xs font-bold">Perkiraan pengiriman
                    <Input type="date" value={state.expectedDeliveryDate} onChange={(event) => patch({ expectedDeliveryDate: event.target.value })} className="h-9 text-xs" /></label>
                <div className="flex flex-col gap-1 text-xs font-bold">Mata uang
                    <Select value={state.currency} onValueChange={(value) => changeCurrency(value as SupplierCurrencyDTO)} disabled={hasPaid}>
                        <SelectTrigger aria-label="Mata uang" className="h-9 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>{CURRENCIES.map((currency) => <SelectItem key={currency} value={currency}>{currency}</SelectItem>)}</SelectContent>
                    </Select>
                    {hasPaid && <p className="text-[11px] font-normal text-muted-foreground">Ada termin lunas — batalkan pelunasan dulu untuk mengganti mata uang.</p>}
                </div>
            </div>
            {currencyChanged && <div className="rounded-md border border-warning/50 bg-warning/10 p-3 text-xs">
                {ratesLoading ? "Memuat kurs master..." : rateUnavailable ? `Kurs master ${state.currency} tidak tersedia. Tidak dapat menyimpan amend.`
                    : `Kurs master: 1 ${state.currency} = Rp${Number(rate).toLocaleString("id-ID")}${rates?.stale ? " · data kurs kedaluwarsa" : ""}`}
                <p className="mt-1 font-bold">Semua harga wajib diisi ulang dalam mata uang baru. Periksa biaya nominal.</p>
            </div>}
            <AmendPriceLines lines={state.lines} currency={state.currency} syncDisabledReason={syncDisabledReason}
                onChange={(index, next) => patch({ lines: state.lines.map((line, i) => (i === index ? { ...line, ...next } : line)) })} />
            <section className="flex flex-col gap-2" aria-label="Biaya">
                <h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">Biaya</h3>
                {state.charges.map((charge, index) => <div key={index} className="grid grid-cols-[minmax(0,1fr)_120px_120px_32px] items-center gap-2">
                    <Input aria-label={`Label biaya ${index + 1}`} value={charge.label} onChange={(event) => patch({ charges: state.charges.map((c, i) => (i === index ? { ...c, label: event.target.value } : c)) })} className="h-9 text-xs" />
                    <Select value={charge.charge_type} onValueChange={(value) => patch({ charges: state.charges.map((c, i) => (i === index ? { ...c, charge_type: value as "PERCENT" | "FIXED", value: "" } : c)) })}>
                        <SelectTrigger aria-label={`Tipe biaya ${index + 1}`} className="h-9 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent><SelectItem value="PERCENT">Persentase</SelectItem><SelectItem value="FIXED">Nominal</SelectItem></SelectContent>
                    </Select>
                    <Input inputMode="decimal" aria-label={`Nilai biaya ${index + 1}`} value={charge.value} onChange={(event) => patch({ charges: state.charges.map((c, i) => (i === index ? { ...c, value: event.target.value } : c)) })} className={`h-9 text-right text-xs ${currencyChanged && charge.charge_type === "FIXED" ? "border-warning" : ""}`} />
                    <Button type="button" variant="ghost" size="icon" aria-label={`Hapus biaya ${index + 1}`} onClick={() => patch({ charges: state.charges.filter((_, i) => i !== index) })}>×</Button>
                </div>)}
                <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => patch({ charges: [...state.charges, { label: "", charge_type: "FIXED", value: "" }] })}>Tambah biaya</Button>
            </section>
            <AmendSummary before={before} after={after} beforeCurrency={initial.currency} afterCurrency={state.currency} />
            <AmendPaymentTerms terms={state.terms} percentages={termSummary.percentages} currency={state.currency} error={termSummary.error}
                onChange={(index, next) => setState((current) => ({ ...current, terms: rebalanceAmendTerms(current.terms.map((term, i) => (i === index ? { ...term, ...next } : term)), after.total, current.expectedDeliveryDate) }))}
                onAdd={() => setState((current) => ({ ...current, terms: rebalanceAmendTerms([...current.terms, { amount: 0, due_date: current.expectedDeliveryDate || new Date().toISOString().slice(0, 10), locked: false }], after.total, current.expectedDeliveryDate) }))}
                onRemove={(index) => setState((current) => ({ ...current, terms: rebalanceAmendTerms(current.terms.filter((_, i) => i !== index), after.total, current.expectedDeliveryDate) }))} />
            {formError && <p role="alert" className="text-xs text-destructive">{formError}</p>}
            <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>Batal</Button>
                <Button type="button" size="sm" onClick={submit} disabled={amend.isPending || isReloading || rateUnavailable}>{amend.isPending ? "Memproses..." : "Simpan Amend"}</Button>
            </div>
        </SheetContent>
    </Sheet>;
}
```

Catatan: biaya diedit inline di drawer (bukan `POChargesEditor`, karena komponen itu terikat `useFormContext<PurchaseOrderFormValues>` milik editor draft). Bila `formatPoNumberLabel` membutuhkan argumen berbeda, gunakan signature yang ada di `po-number-label.ts`. Error API ber-path field (422) dari server ditampilkan via `errorAtom` (pesan) — drawer ini tidak memakai react-hook-form.

- [ ] **Step 6: Wire ke detail dan hapus dialog lama**

Di `po-detail.tsx`: ganti `import { AmendDialog } from "./actions/amend-dialog";` → `import { AmendDrawer } from "./actions/amend-drawer";`, dan blok `<AmendDialog ... />` menjadi:
```tsx
      <AmendDrawer open={amendOpen} onOpenChange={setAmendOpen} po={po} />
```
Hapus `components/actions/amend-dialog.tsx`. Perbarui test komponen yang memakai teks/role dialog lama (`grep -rn "Amend PO\|Simpan Amend\|amend-dialog" apps/web/src/test`) agar menunjuk drawer; hanya selector, bukan cakupan baru.

- [ ] **Step 7: Verifikasi**

Run: `cd apps/web && bunx tsc --noEmit && bun run lint -- src/features/purchase/po` → bersih
Run: `cd apps/web && bun run test:logic -- src/test/purchase/po && bun run test:ui -- src/test/purchase/po/components` → PASS
Browser (`webapp-testing`, dev server `bun run dev` di `apps/web` port 3001 + API test/dev — **bukan** prod): buka PO ORDERED → Amend; tangkap screenshot ke `docs/superpowers/reviews/2026-10-13-po-amend-ui/`:
1. drawer awal; 2. harga diubah + highlight + ringkasan; 3. ganti currency (kurs tampil, harga kosong); 4. PO dengan termin PAID (select currency disabled, termin terkunci, sisa otomatis); 5. error "Nominal termin melebihi total PO"; 6. lebar 390px (tanpa scroll horizontal); 7. navigasi keyboard Tab sampai "Simpan Amend".

- [ ] **Step 8: Commit**

```bash
git add apps/web/src/features/purchase/po/components/ apps/web/src/test/purchase/po/ docs/superpowers/reviews/2026-10-13-po-amend-ui/
TURBO_CONCURRENCY=1 git commit -m "feat(web): replace amend dialog with price, currency, charges and terms drawer

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 14: Timeline `AMENDED` diperluas

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/po-timeline.tsx:38-42`
- Test: `apps/web/src/test/purchase/po/components/po-timeline.test.tsx` (tambah satu kasus render data baru; test komponen ini sudah ada)

**Verification:** `cd apps/web && bun run test:ui -- src/test/purchase/po/components/po-timeline.test.tsx` → PASS; screenshot timeline

- [ ] **Step 1: Implementasi** — ganti blok `entry.type === "AMENDED"` dengan:

```tsx
                    {entry.type === "AMENDED" && (
                        <div className="mt-1 flex flex-col gap-0.5 text-xs text-muted-foreground">
                            {formatEta(entry.before.expected_delivery_date) !== formatEta(entry.after.expected_delivery_date) && <p>ETA: {formatEta(entry.before.expected_delivery_date)} → {formatEta(entry.after.expected_delivery_date)}</p>}
                            {entry.after.currency && <p>Mata uang: {entry.before.currency} → {entry.after.currency} (kurs {entry.before.exchange_rate?.toLocaleString("id-ID")} → {entry.after.exchange_rate?.toLocaleString("id-ID")})</p>}
                            {(entry.after.items ?? []).map((item) => {
                                const old = entry.before.items?.find((row) => row.item_slug === item.item_slug);
                                return <p key={item.item_slug}>{item.rm_name}: {old?.unit_price.toLocaleString("id-ID")} → {item.unit_price.toLocaleString("id-ID")}</p>;
                            })}
                            {entry.after.charges && <p>Biaya: {(entry.before.charges ?? []).map((c) => c.label).join(", ") || "—"} → {entry.after.charges.map((c) => c.label).join(", ") || "—"}</p>}
                            {entry.after.total_amount !== undefined && <p>Total: {entry.before.total_amount?.toLocaleString("id-ID")} → {entry.after.total_amount.toLocaleString("id-ID")}</p>}
                        </div>
                    )}
```

- [ ] **Step 2: Test** — tambahkan di `po-timeline.test.tsx`:

```tsx
it("renders price, currency and total changes of an AMENDED entry", () => {
    render(<PurchaseOrderTimeline timeline={[{
        type: "AMENDED", reason: "Revisi", actor: "a@x.id", created_at: new Date("2026-10-13"),
        before: { version: 2, expected_delivery_date: null, currency: "IDR", exchange_rate: 1, items: [{ item_slug: "poi-1", rm_name: "Ethanol", unit_price: 1000 }], total_amount: 22000 },
        after: { version: 3, expected_delivery_date: null, currency: "USD", exchange_rate: 16000, items: [{ item_slug: "poi-1", rm_name: "Ethanol", unit_price: 0.07 }], total_amount: 1.35 },
    }]} />);
    expect(screen.getByText(/Mata uang: IDR → USD/)).toBeInTheDocument();
    expect(screen.getByText(/Ethanol:/)).toBeInTheDocument();
    expect(screen.getByText(/Total:/)).toBeInTheDocument();
});
```

- [ ] **Step 3:** Run → PASS. Test lama (ETA saja) tetap PASS.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/features/purchase/po/components/po-timeline.tsx apps/web/src/test/purchase/po/components/po-timeline.test.tsx
TURBO_CONCURRENCY=1 git commit -m "feat(web): show price, currency and total changes in the PO timeline

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 15: Currency di editor draft

**REQUIRED SKILL:** `frontend-schema-dto`, `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`, `component-refactoring`

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/form/po.form.schema.ts` (tambah field form-only `supplier_currency`; aturan mismatch)
- Modify: `apps/web/src/features/purchase/po/components/form/po-editor.tsx:77-84` (effect) + render select
- Create: `apps/web/src/features/purchase/po/components/form/po-currency-select.tsx`
- Modify: `apps/web/src/features/purchase/po/components/form/po-line-editor.tsx` (prop `currencyMismatch`)
- Modify: `apps/web/src/features/purchase/po/components/form/po-editor-defaults.ts` (default `supplier_currency`)
- Test: `apps/web/src/test/purchase/po/po-form-currency.test.ts`

**Verification:** `cd apps/web && bun run test:logic -- src/test/purchase/po/po-form-currency.test.ts` → PASS; screenshot editor

- [ ] **Step 1: Test yang gagal (form schema)**

```ts
// apps/web/src/test/purchase/po/po-form-currency.test.ts
import { describe, expect, it } from "vitest";
import { PurchaseOrderFormSchema } from "@/features/purchase/po/components/form/po.form.schema";
import { toPurchaseOrderRequest } from "@/features/purchase/po/components/form/po-form-payload";

const base = {
    supplier_slug: "sup", destination_warehouse_slug: "wh", po_date: "2026-10-13",
    currency: "USD" as const, supplier_currency: "IDR" as const, exchange_rate: "16000", exchange_rate_date: "2026-10-13",
    items: [{ rm_slug: "rm-1", ordered_qty: "1", manual_qty: "1", unit_price: "0.07", master_unit_price: "1000", allocations: [], sync_master_price: false, override_reason: "" }],
};

describe("draft currency rules", () => {
    it("requires override_reason on every line when the PO currency differs from the supplier", () => {
        const result = PurchaseOrderFormSchema.safeParse(base);
        expect(result.error?.issues.map((i) => i.path.join("."))).toContain("items.0.override_reason");
    });
    it("rejects sync_master_price when currencies differ", () => {
        const result = PurchaseOrderFormSchema.safeParse({ ...base, items: [{ ...base.items[0], override_reason: "USD", sync_master_price: true }] });
        expect(result.error?.issues.map((i) => i.path.join("."))).toContain("items.0.sync_master_price");
    });
    it("passes with reasons and no sync", () => {
        expect(PurchaseOrderFormSchema.safeParse({ ...base, items: [{ ...base.items[0], override_reason: "Harga USD" }] }).success).toBe(true);
    });
    it("never sends supplier_currency on the wire", () => {
        const parsed = PurchaseOrderFormSchema.parse({ ...base, items: [{ ...base.items[0], override_reason: "Harga USD" }] });
        expect(toPurchaseOrderRequest(parsed)).not.toHaveProperty("supplier_currency");
        expect(toPurchaseOrderRequest(parsed)).toMatchObject({ currency: "USD" });
    });
});
```

(Nama fungsi payload di `po-form-payload.ts` — cek `grep -n "^export" components/form/po-form-payload.ts`; gunakan nama yang ada.)

- [ ] **Step 2:** Run → FAIL.

- [ ] **Step 3: Form schema** — di `PurchaseOrderFormSchema` `.extend({...})` tambahkan:
```ts
    // FE-only baseline: supplier currency, never sent (toPurchaseOrderRequest builds fields explicitly).
    supplier_currency: RequestPurchaseOrderSchema.shape.currency,
```
Di `superRefine`, di dalam `value.items.forEach(...)` tambahkan:
```ts
        const currencyMismatch = value.supplier_currency !== undefined && value.currency !== undefined && value.currency !== value.supplier_currency;
        if (currencyMismatch && !(item.override_reason ?? "").trim()) ctx.addIssue({ code: "custom", path: ["items", index, "override_reason"], message: "Alasan wajib diisi karena mata uang PO berbeda dari supplier" });
        if (currencyMismatch && item.sync_master_price === true) ctx.addIssue({ code: "custom", path: ["items", index, "sync_master_price"], message: "Harga master tidak dapat disimpan karena mata uang PO berbeda dari supplier" });
```
Di `po-editor-defaults.ts`, default values menambahkan `supplier_currency: initial?.supplier.currency` (edit draft) atau `undefined` (draft baru).

- [ ] **Step 4:** Run test → PASS.

- [ ] **Step 5: `po-currency-select.tsx`**

```tsx
// apps/web/src/features/purchase/po/components/form/po-currency-select.tsx
import { SelectForm } from "@/components/ui/form/select";
import { SupplierCurrency } from "@erp/shared/enums";
import type { Control } from "react-hook-form";
import type { PurchaseOrderFormValues } from "./po.form.schema";

export function PoCurrencySelect({ control, supplierCurrency, currency }: { control: Control<PurchaseOrderFormValues>; supplierCurrency: string | undefined; currency: string | undefined }) {
    const mismatch = supplierCurrency !== undefined && currency !== undefined && currency !== supplierCurrency;
    return <div className="flex flex-col gap-1">
        <SelectForm name="currency" control={control} label="Mata uang PO" options={Object.values(SupplierCurrency).map((value) => ({ value, label: value }))} />
        {mismatch && <p className="text-[11px] text-warning">Berbeda dari mata uang supplier ({supplierCurrency}) — harga master tidak dipakai, alasan override wajib, simpan ke harga master nonaktif.</p>}
    </div>;
}
```

- [ ] **Step 6: `po-editor.tsx`** — ganti effect baris 77-84 agar hanya reset saat supplier berganti:

```tsx
    // Reset to the supplier currency only when the supplier changes; a user-chosen currency survives re-renders.
    const lastSupplierSlug = useRef<string | undefined>(undefined);
    useEffect(() => {
        if (!selectedSupplier || lastSupplierSlug.current === selectedSupplier.slug) return;
        const isInitialEdit = lastSupplierSlug.current === undefined && form.getValues("currency") !== undefined && form.getValues("supplier_currency") !== undefined;
        lastSupplierSlug.current = selectedSupplier.slug;
        form.setValue("supplier_currency", selectedSupplier.currency);
        if (isInitialEdit) return;
        form.setValue("currency", selectedSupplier.currency);
        if (selectedSupplier.currency === "IDR") {
            form.setValue("exchange_rate", undefined);
            form.setValue("exchange_rate_date", null);
        }
    }, [form, selectedSupplier]);
```
Tambahkan `useRef` ke import React. Tambahkan effect: saat `currency` berubah ke `IDR`, kosongkan `exchange_rate`/`exchange_rate_date` (pindahkan dari effect lama). Render `<PoCurrencySelect control={form.control} supplierCurrency={form.watch("supplier_currency")} currency={currency} />` di samping field supplier (grid header form). Ubah label panel kurs `Kurs {currency} — supplier ini menggunakan mata uang non-IDR` → `Kurs {currency}`. Bila `po-editor.tsx` melewati 400 baris, ekstrak blok panel kurs (baris ±330-346) ke `po-exchange-rate-panel.tsx`.

- [ ] **Step 7: `po-line-editor.tsx`** — tambah prop `currencyMismatch: boolean` (dioper dari editor: `currency !== supplier_currency`):
- saat `currencyMismatch`, jangan set `unit_price` dari harga master saat RM dipilih (bungkus `setValue(\`items.${index}.unit_price\`, ...)` prefill dengan `if (!currencyMismatch)`), dan set `master_unit_price` ke `null`;
- toggle `sync_master_price` `disabled={currencyMismatch || !supplierMaterial}` dengan teks bantuan "Nonaktif: mata uang PO berbeda dari supplier".

- [ ] **Step 8: Verifikasi**

Run: `cd apps/web && bunx tsc --noEmit && bun run test:logic -- src/test/purchase/po` → PASS
Browser: buat draft supplier IDR → pilih USD → harga master tidak ter-prefill, toggle simpan master nonaktif, alasan wajib; ganti supplier → currency kembali ke supplier. Screenshot ke `docs/superpowers/reviews/2026-10-13-po-amend-ui/draft-currency-*.png`.

- [ ] **Step 9: Commit**

```bash
git add apps/web/src/features/purchase/po/components/form/ apps/web/src/test/purchase/po/po-form-currency.test.ts docs/superpowers/reviews/2026-10-13-po-amend-ui/
TURBO_CONCURRENCY=1 git commit -m "feat(web): choose PO currency in the draft editor without saving to master

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 16: Gate frontend — security review, logic gate, code review

**REQUIRED SKILL:** `frontend-security-review`, `frontend-testing`, `frontend-code-review`

**Files:** `docs/superpowers/reviews/2026-10-13-po-amend-price-currency-frontend-security-evidence.md`

**Verification:** `cd apps/web && bun run check && bun run test:logic` → PASS; `bun run check:security` → PASS

- [ ] **Step 1:** `frontend-security-review` atas diff `apps/web` (tidak ada token/redirect/HTML mentah baru; nilai uang dirender sebagai teks). Simpan bukti. **STOP** menunggu persetujuan (gate row).
- [ ] **Step 2:** Run `cd apps/web && bun run check && bun run test:logic` → PASS.
- [ ] **Step 3:** `frontend-code-review` pending-change. **STOP** menunggu persetujuan sebelum menerapkan perbaikan.
- [ ] **Step 4:** Commit bukti review.

---

## Phase 3 — Dokumentasi & Integrasi

### Task 17: Dokumentasi domain dan integrasi

**REQUIRED SKILL:** N/A — dokumentasi (tanpa layer kode); verifikasi lewat `check:workflow` + `git diff --check`

**Files:**
- Modify: `docs/App/purchase/PRD.md` (BR-8, BR-15, tabel aksi Amend ±baris 215, katalog error ±248, catatan perbaikan #7 ±baris 288)
- Modify: `docs/App/purchase/business-flow.md` (§4 currency draft, §6 Amend, tabel §13, §15 delta)
- Modify: `apps/api/docs/application/purchase/po/README.md`, `apps/api/docs/application/purchase/po/frontend-integration.md`
- Modify: `apps/web/src/features/purchase/docs/purchase-guide-page.tsx` (teks Amend)

**Verification:** `bun run check:workflow && git diff --check` → exit 0

- [ ] **Step 1: PRD**
  - BR-8 tambah kalimat: "Bila mata uang PO berbeda dari mata uang supplier, harga master tidak menjadi pembanding; setiap baris wajib `override_reason` dan `sync_master_price` ditolak."
  - BR-15 ganti menjadi: "Termin PAID tidak boleh berubah **nominal, nominal IDR, maupun due date**; persennya turunan `nominal / total`. Amend yang mengubah total menyusun ulang termin UNPAID dalam nominal; termin UNPAID terakhir menyerap sisa."
  - Tabel aksi: "Amend PO | `order` | Ubah ETA, harga per item, mata uang (tanpa termin PAID), biaya, dan termin nominal; alasan wajib".
  - Katalog error: tambah `AMEND_CURRENCY_PAID_TERM_EXISTS`, `AMEND_CURRENCY_REQUIRES_ALL_PRICES`, `AMEND_CURRENCY_REQUIRES_CHARGES`, `AMEND_PAYMENT_TERMS_REQUIRED`, `AMEND_TOTAL_BELOW_PAID`, `PAYMENT_TERMS_EXCEED_TOTAL`, `PAYMENT_TERMS_TOTAL_MISMATCH`.
  - Catatan perbaikan #7: tandai **Diputuskan 2026-10-13** — "harga, mata uang, biaya, dan termin boleh di-amend; qty tetap lewat Cancel Sisa" + tautan spec.
- [ ] **Step 2: business-flow** — tulis ulang §6 mengikuti urutan guard spec §7.2; §4 tambah "Currency draft"; tabel §13 baris Amend; §15 tambah delta 2026-10-13 dan dua temuan (Cancel Sisa tidak menyeimbangkan termin; Cancel Sisa membuang biaya dari total) sebagai **temuan terbuka**.
- [ ] **Step 3: API docs** — endpoint `PATCH /purchase/po/:slug/amend` dengan body baru, contoh request/response, kode error; `frontend-integration.md` tambah aturan `expected_exchange_rate_history_id = rates.id` dan payload minimal.
- [ ] **Step 4: Guide page** — ganti teks amend menjadi deskripsi kemampuan baru (string saja).
- [ ] **Step 5:** Run `bun run check:workflow && git diff --check` → exit 0; `cd apps/web && bunx tsc --noEmit` (guide page).
- [ ] **Step 6: Commit**

```bash
git add docs/App/purchase/ apps/api/docs/application/purchase/po/ apps/web/src/features/purchase/docs/purchase-guide-page.tsx
TURBO_CONCURRENCY=1 git commit -m "docs(purchase): document PO amend price, currency and nominal terms

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 18: Review whole-branch + gate final

**REQUIRED SKILL:** `requesting-code-review`, `receiving-code-review`, `verification-before-completion`

**Files:** verification ledger di plan ini.

**Verification:** semua perintah di Step 2 exit 0 (fresh, bukan cache)

- [ ] **Step 1:** `requesting-code-review` atas `git merge-base main HEAD`..HEAD. Proses temuan via `receiving-code-review`. **STOP** menunggu persetujuan sebelum menerapkan perbaikan.
- [ ] **Step 2: Gate fresh** (serial, host 2-CPU):
  - `cd packages/shared && bun run gate`
  - `cd apps/api && bun run check && NODE_ENV=test bun test src/test/purchase` (target DB test terverifikasi dulu)
  - `cd apps/web && bun run check && bun run test:logic && bun run test:ui -- src/test/purchase/po`
  - `bun run check:security`
  - `bun run check:workflow`
- [ ] **Step 3:** Isi Verification Ledger (perintah, exit, waktu, lingkungan). Status yang boleh diklaim mengikuti `docs/ai-development-flow.md` §16.
- [ ] **Step 4:** Lanjut `finishing-a-development-branch` (PR ke `main`). Spec B (invoice saat bayar termin) dimulai setelah PR ini.

---

## Verification Ledger

| Task | Owner | Command | Environment | Exit | Evidence | Pending |
|---|---|---|---|---|---|---|
| 1 | inline | `prisma validate` | apps/api | 0 | "schema is valid"; tidak ada perubahan `prisma/` (no-change decision) | — |
| 1 | inline | `CREATE DATABASE` + `migrate deploy` + `migrate status` | test DB `mandalika_test_recommendation_20261009`, Redis db 15 (DB sebelumnya sengaja di-drop) | 0 | "Database schema is up to date!" | — |
| 1 | inline | `NODE_ENV=test bun test po.service/po.routes/po.payment-terms` | test DB | 0 | 193 pass / 0 fail | — |
| 1 | inline | `bun test src/purchase/po` (shared) | — | 0 | 78 pass | — |
| 1 | inline | `bun run test:logic -- src/test/purchase/po` (web) | — | 0 | 21 files / 178 pass | — |
| 2 | inline | `bun test src/purchase/po/amend` (RED→GREEN) + `bun run check` (shared) | — | 0 | 9 pass; 0 error | — |
| 3 | inline | `bun test src/purchase/po` + api/web `tsc --noEmit` (4GB heap) | — | 0 | 91 pass; tsc 0 | — |
| 4 | inline | `bun test --serial amend/amend.terms.test.ts` (RED→GREEN) + `check:arch` | test DB | 0 | 9 pass; arch 21 pass (file renamed `amend.terms.ts`→`amend.utils.ts` for N1/N2) | — |
| 5 | inline | api `tsc` + `po.service.test.ts` | test DB | 0 | 129 pass (supplier.currency assertion added after the change; no RED captured) | — |
| 6 | inline | `bun test --serial amend/amend.service.test.ts` (RED→GREEN) | test DB | 0 | 19/19 (junit names verified) | — |
| 7 | inline | `bun test --serial src/test/purchase/po/` + `bun run check` (api) | test DB | 0 | 348 pass; check 0 | — |
| 8 | inline | `-t "draft currency"` (RED→GREEN) + `bun test --serial src/test/purchase/` | test DB | 0 | 4 pass; 409 pass (replace default kept = supplier currency, as spec; existing lock test enforces it) | — |
| 9 | inline | `bun run check:security` | — | 0 | PASS (19 files, backend scope) | — |
| 9 | inline | backend-code-review → fix #1 (pesan kurs amend, RED→GREEN) | test DB | 0 | amend 29 pass; tsc 0; fix #2 dipindah ke FE (sync hanya untuk harga berubah) | — |
| 10–13 | inline | `test:logic`/`test:ui` purchase + `bun run check` (web) | — | 0 | logic 190, ui 247; 7 test amend-dialog dimigrasi ke drawer | — |
| 14 | inline | po-timeline test (RED→GREEN) | — | 0 | ui 244 | — |
| 15 | inline | po-form-currency (RED→GREEN, test 1 diperketat agar tidak lulus karena aturan harga lama) | — | 0 | logic 194, ui 248; po-editor 388 baris | — |
| 16 | inline | `check:security` | — | 0 | PASS (43 files, 2 scopes) | — |
| 16 | inline | frontend-code-review → 3 urgent (IDR snapshot null, rescale termin saat ganti currency, error path tak dirender hilang) + hook extraction (RED→GREEN) | — | 0 | logic 200, ui 249, check 0; fix #3 pertama (mapPath) terbukti tidak efektif oleh test, diganti filter di setError | — |
| 13–15 | — | Browser verification | — | — | skipped — not requested (user; prod pm2 pada :3000/:3001) | — |
| 17 | inline | `check:workflow` + `git diff --check` | — | 0 | 0 error | — |
| 18 | subagent (read-only) | whole-branch review `04deb8b4..80a20c41` | — | — | 1 critical (candidates re-denominate draft currency), 2 important, 7 minor; user approved 1–7, 9, 10; #8 documented | — |
| 18 | inline | fixes `59bdef22` (BE, RED→GREEN candidates), `0b6bbfa6` (FE, RED→GREEN), `317a01f3` (docs) | test DB | 0 | candidates 51, amend 32, web logic 207, ui 250 | — |
| 18 | inline | fresh gates @ `317a01f3`: shared `gate`; api `check`; `bun test --serial src/test/purchase`; web `check`; `test:logic` (full); `test:ui -- src/test/purchase`; `check:security`; `check:workflow` | test DB `mandalika_test_recommendation_20261009`, Redis db 15 | 0 (all) | shared 658/0; api purchase 414/0; web logic 1225/0; web ui purchase 250/0; security PASS 53 files 2 scopes; workflow 0 error | Not run: full API suite outside `src/test/purchase`, full web `test:ui` outside purchase, browser (waived) |
| 18 | Codex (cross-agent, read-only) | round 1 → REVISE (F1–F4 medium) | — | — | All verified; fixed in `7951355b` (BE) + `083d89c7` (FE), RED→GREEN; legacy-audit backfill in F2 rejected (YAGNI, not deployed); see `docs/superpowers/reviews/2026-10-13-po-amend-price-currency-codex-review.md` | — |
| 18 | inline | full fresh gates @ `857d91e2` (same script as above) | test DB `mandalika_test_recommendation_20261009`, Redis db 15 | 0 (all) | shared 658/0; api check 0; api purchase 417/0; web check 0; web logic 1226/0; web ui purchase 252/0; security PASS 55 files; workflow 0 | — |
| 18 | Codex | round 2 → APPROVED + F5 (low, regression from F2) | — | — | fixed `7c8eb8d1` (RED→GREEN) | — |
| 18 | inline | incremental @ `7c8eb8d1` (web-only change): web `check`; `test:ui -- src/test/purchase`; `check:security` | — | 0 | check 0; ui purchase 253/0; security PASS 55 files. Backend/shared/web-logic evidence from `857d91e2` unaffected (no changes there) | Not run: full API suite outside purchase, full web test:ui outside purchase, browser (waived) |

## Self-Review (plan vs spec)

- Spec §4.1 currency draft → Task 8 (BE), Task 15 (FE). §4.2–4.6 → Task 4, 6. §4.7 → Task 6 test "keeps qty/status". §5.1 → Task 2. §5.2 → Task 3, 5, 14. §5.3 → Task 3, 5. §6 → Task 1. §7.1–7.4 → Task 5–7. §7.5 → Task 8. §8.1 → Task 10. §8.2 → Task 11–12. §8.3 → Task 13. §8.4 → Task 15. §8.5 → Task 14. §9 → per task + Task 9/16/18. §10 → Task 17. §11 → Task 18 (deploy di luar plan; PR saja). §12 → Task 18 ledger. §13 temuan → Task 17 Step 2.
- Tipe konsisten: `resolveAmendPaymentTerms`/`ExistingAmendTerm`/`ResolvedAmendTerm` (Task 4) dipakai di Task 6; `AmendSnapshot`/`buildPurchaseOrderAmendPayload` (Task 12) dipakai Task 13; `calculateAmendTotals`/`rebalanceAmendTerms`/`summarizeAmendTerms` (Task 11) dipakai Task 13; `amendPurchaseOrder` mengembalikan `{ data, activity }` (Task 6) dipakai controller Task 7.
