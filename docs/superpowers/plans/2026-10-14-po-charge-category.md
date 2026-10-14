# PO Jenis Biaya & Scope Perhitungan — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tambahkan master Jenis Biaya yang dikelola Accounting, wajibkan setiap charge PO memilih jenis, dan hasilkan scope angka terpisah (tagihan supplier sebagai basis termin, biaya pihak ketiga, landed cost, PPN masukan, pajak dibayar di muka, beban) tanpa menggeser angka PO lama.

**Architecture:** Master baru `PurchaseChargeCategory` (pola `master/unit`). Baris charge PO menyimpan FK kategori plus snapshot `treatment`/`billed_by`. `calculatePurchaseOrderTotals` di `po.service.ts` menghasilkan `supplierPayable` dan `thirdParty` di samping total; semua jalur yang menulis charge (create, replace, financials, submit, approve, cancel, amend) memakai satu helper `resolveChargeCategories` dalam transaksi yang sama. Termin pindah basis ke tagihan supplier. Frontend menambah fitur `master/charge-category`, picker jenis di editor draft dan drawer amend, ringkasan scope, kartu rincian di detail, dan seksi pihak ketiga di print.

**Tech Stack:** Bun, Hono, Prisma 7 (`@prisma/adapter-pg`), Zod 4, `@erp/shared`, TanStack Start + React 19, TanStack Query, react-hook-form, Vitest (web), `bun test` (api/shared).

**Spec:** [`docs/superpowers/specs/2026-10-14-po-charge-category-design.md`](../specs/2026-10-14-po-charge-category-design.md)

---

## Execution Context

- Execution mode: `FULL EXECUTION` (dipilih user 2026-10-14: "Lanjutkan Implementasi 1, Inline")
- Executor: `Inline — superpowers:executing-plans (Claude Code, Opus 5.5)`
- Branch: `feature/po-charge-category` (base `main` @ `798e3cdc`)
- Spec commit: `22aa144f`
- Contract commit: `PENDING` (diisi setelah Task 4)

## Global Constraints

Gate rules dari SOP (spec §15–§16) yang berlaku di setiap task:

- Wire schema hanya di `@erp/shared`; BE `*.schema.ts` hanya `export *` (R005/CS1); FE import langsung, tanpa mirror (F005).
- Tidak ada `RequestCreate*`/`RequestUpdate*`; setiap `XSchema` punya `XDTO` (R005). Update memakai `RequestChargeCategoryBaseSchema.partial()` di route (Zod 4 menolak `.partial()` pada objek ber-refine); kombinasi hasil gabungan divalidasi service.
- Tidak ada `z.coerce.*` (R009/F007). Query/param memakai `zQueryNumber`/`zQueryBool`; FE mengonversi string → number di payload builder.
- Setiap handler mutasi memanggil `logActivity` tepat satu kali (R002); respons via `sendSuccess` (R004); route `export default` (R006).
- ≥2 mutasi dalam satu `prisma.$transaction` (R003). Single mutation dipetakan via `isPrismaNotFoundError`/`isPrismaUniqueError`/`isPrismaForeignKeyError` (R007). Raw SQL hanya tagged template + `Prisma.join`, row type eksplisit.
- Hanya service menyentuh prisma (D1). Arah layer route → controller → service → schema (L1–L3); `po.service.ts` tidak mengimpor `charge-category.service.ts` (S1) — resolve kategori lewat `tx.purchaseChargeCategory` langsung.
- Tanpa `any`, `as any`, `Record<string, any>`, `Function` (R001/F001). `useMutation` ber-generic eksplisit (F004); hook mutasi `useAction*`/`useForm*` (F002). Komponen ≤ 400 baris (F003, advisory).
- Backend & shared: TDD wajib (RED → GREEN). FE: TDD untuk logic/service/query/hook; komponen presentasi diverifikasi di browser dan dicatat di `docs/superpowers/verification/` (`docs/conventions/testing-policy.md`).
- Test DB: jalankan test API hanya dengan target `.env.test` yang terverifikasi (`NODE_ENV=test`, `DATABASE_URL` test). **Jangan** menjalankan test atau migrasi terhadap DB produksi (`apps/api/.env` = prod di host ini). Prisma CLI anak proses wajib diberi `DATABASE_URL` eksplisit. Satu runner per pasangan DB/Redis test; catat slot di Verification Ledger.
- Commit di host 2-CPU: `TURBO_CONCURRENCY=1 git commit ...`. Pesan commit Conventional Commits, subject ≤ 72 karakter, diakhiri `Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>`.
- Lock order PO tidak berubah: PO+supplier → item PO → supplier_materials.
- **Alur SOP (`docs/ai-development-flow.md` §3, §5–§7, §9–§10):** prasyarat database → shared-contract → fork konsumen; entry track BE = `feature-context-load` → `backend-dev-flow` (Task 5), entry track FE = `feature-context-load` → `frontend-dev-flow` (Task 10), masing-masing mencatat context record (neighbor, kontrak, gotchas, ownership) di Verification Ledger. Setiap layer: load skill → implement → verify → checkpoint. Dalam FULL EXECUTION orchestrator mengumumkan `Invoking <skill> for <Layer>.` dan lanjut tanpa menunggu, **kecuali** di dua gate tetap (security review, code review) yang berhenti menunggu go-ahead; dalam STEP-BY-STEP setiap baris menunggu persetujuan dan gate berhenti dua kali. Urutan review per task: specification-compliance → fixes → code-quality → fixes. Bukti security review di `docs/superpowers/reviews/2026-10-14-po-charge-category-security-evidence.md` (marker `Status: PASS`, gate `check:security`); bukti UI di `docs/superpowers/verification/`.
- **Hook dan kompilasi per commit:** pre-commit = `bunx turbo run check --filter=...[HEAD]` (paket terdampak **dan dependennya**); `check` `dependsOn: ["^build"]`; `@erp/web` bergantung pada `@erp/api` dan `@erp/shared`, dan `@erp/api#build` = `prisma generate && tsc -p tsconfig.build.json` (source produksi, tanpa `src/test`). `@erp/web#check` menjalankan `tsc --noEmit` atas seluruh `apps/web` termasuk test. Konsekuensi: **source produksi API, seluruh web, dan shared harus compile di setiap commit**; `bun run typecheck` API (termasuk test) menjadi gate di setiap commit BE track agar pre-push `gate` tidak mengejutkan. Plan menjaga ini dengan tahap kompatibilitas: Task 2 mengisi kolom baru dengan nilai legacy di semua jalur tulis; Task 4 menyertakan mapping response BE dan fixture BE/FE; Task 6–7 adalah satu commit karena `ChargeInput.category` wajib memaksa semua pemanggil (termasuk satu baris di `amend.service.ts`) berubah bersamaan. Tidak ada kemerahan test runtime antar-commit: Task 2 memverifikasi suite API penuh + migrasi (fixture Prisma/SQL langsung tersebar lintas modul), Task 4 memverifikasi suite purchase API serta logic/ui PO web (mapping candidates + passthrough FE ikut contract commit).

## Deviasi dari Spec (diputuskan saat planning)

| Spec | Plan | Alasan |
|---|---|---|
| §5.3 `charge_breakdown` wajib di response | `supplier_payable_amount(_idr)` wajib (list + detail); `charge_breakdown` **optional, detail-only** seperti `charges` | Endpoint list memakai `mapPurchaseOrderListRow` tanpa baris charge; menghitung breakdown di list butuh query tambahan tanpa konsumen |
| §3 tabel route "PUT `/:slug/financials`" | Route yang ada adalah `PATCH /:slug/financials`; tidak diubah | Kesalahan tulis di spec; perilaku sama |
| §4.5 "cancel tidak berubah" | `cancelPurchaseOrder` ikut menghitung ulang dengan charge dan menulis `supplier_payable_amount(_idr)` | Temuan: hari ini cancel memanggil `calculatePurchaseOrderTotals(lines, rate)` **tanpa charge**, sehingga `total_amount` kehilangan biaya setelah cancel sisa. `supplier_payable` harus ditulis di jalur ini, jadi defeknya diperbaiki sekaligus (dicatat di §13 spec saat Task 17) |
| §7.1 `resolveChargeCategories(tx, poId \| null, inputs)` | Signature `resolveChargeCategories(tx, inputs, poId?: string)` mengembalikan `ChargeInput[]` yang sudah membawa `category` | Satu tipe `ChargeInput` dipakai kalkulasi dan penulisan; tidak ada map terpisah |
| §5.2 `RequestChargeCategorySchema.partial()` | Shared mengekspor `RequestChargeCategoryBaseSchema` (tanpa refine) + `RequestChargeCategorySchema = Base.superRefine(...)`; route update memakai `Base.partial()`; service memvalidasi kombinasi hasil gabungan (400) | Zod 4.4.3 lokal melempar `.partial() cannot be used on object schemas containing refinements` (diverifikasi) — Codex F1 |
| §4.4 cancel | Cancel menulis ulang baris charge dengan nilai hasil hitung ulang (PERCENT ikut subtotal baru) dalam transaksi yang sama; termin dan `payment_status` tidak disentuh; selisih termin adalah keadaan tersimpan yang ditampilkan di detail, pemulihan lewat amend hanya bila status dan termin PAID mengizinkan | Tanpa itu `charge_breakdown`, print, dan tabel charge membaca nilai lama sementara total baru — Codex F2; klaim "diselesaikan lewat amend" dibatasi karena amend hanya ORDERED/PARTIALLY_RECEIVED dan `AMEND_TOTAL_BELOW_PAID` — Codex F8 |
| §4.4 basis termin | `calculatePurchaseOrderPaymentTerms({ amount, amountIdr }, terms)` menerima basis IDR hasil penjumlahan per bagian, tidak lagi `round(amount × kurs)` | Kurs pecahan membuat `Σ bagian IDR ≠ round(total × kurs)`; amend seluruh-PAID gagal cek kesamaan IDR — Codex F3 |
| Urutan commit | Tahap kompatibilitas: Task 2 menulis nilai legacy ke kolom baru di semua jalur **dan** memperbarui 21 fixture Prisma/SQL langsung; Task 4 memuat mapping response BE, mapping candidates, passthrough `category_slug` FE, dan fixture BE/FE; Task 6–7 satu commit; typecheck API hijau di setiap commit BE | Pre-commit mem-build `@erp/api` lewat dependensi web (`check` → `^build`), jadi klaim "commit tetap bisa walau typecheck merah" salah — Codex F5 ronde 1–3 |
| §8.4 picker | `useChargeCategorySelector({ extraOptions })`: fetch hanya `is_active: true` (sort nama, take 500) dan menggabungkan kategori yang sudah dipakai PO dari `po.charges[].category` + snapshot, tanpa fetch kedua; kelengkapan kategori aktif dijamin oleh batas server 200 aktif (`CHARGE_CATEGORY_LIMIT`, spec §4.1) alih-alih paginasi picker | Filter setelah fetch satu halaman bisa kehilangan kategori; paginasi picker untuk master yang realistis < 50 baris adalah YAGNI, batas eksplisit lebih murah dan deterministik — Codex F7 ronde 1–2 |
| §8.3 dialog master | Form memakai `charge-category.form.schema.ts` (string input) + `toChargeCategoryRequest()` | Resolver schema wire menolak string dari `InputForm` sebelum submit — Codex F6 |
| §4.1 batas 200 aktif | `assertActiveCapacity` memegang `pg_advisory_xact_lock` sebelum `count` dalam transaksi yang sama; test dua create bersamaan pada 199 | `count()` lalu tulis di READ COMMITTED bisa menghasilkan 201 — Codex F11 |
| §9 "regresi fixture lama memakai slug legacy" | Konstanta `LEGACY_CHARGE_CATEGORY_SLUG = "legacy-other"` di `src/test/setup.ts` + `ensureLegacyChargeCategory()` dipanggil dari `resetDatabase()` | `resetDatabase()` tidak menyentuh tabel master, tetapi helper menjamin baris legacy ada walau DB test dibuat dari `migrate reset` yang gagal seed |

## File Structure

**Database (`apps/api/prisma/`)**
- Modify `schema.prisma` — enum `PurchaseChargeTreatment`, `PurchaseChargeBilledBy`; model `PurchaseChargeCategory`; kolom baru `PurchaseOrderCharge` dan `PurchaseOrder`.
- Create `migrations/20261014090000_purchase_charge_categories/migration.sql` — DDL + backfill.
- Modify `seed.ts` — seed kategori awal + permission posisi.

**Shared (`packages/shared/src/`)**
- Modify `enums.ts` — dua enum + schema + DTO.
- Create `master/charge-category/charge-category.schema.ts` (+ `.test.ts`).
- Modify `rbac/permissions.ts`, `rbac/purchase-capabilities.ts`, `rbac/permissions.test.ts`.
- Modify `purchase/po/po.schema.ts` (+ `.test.ts`), `purchase/approval/approval.schema.ts` (+ `.test.ts`), `purchase/po/amend/amend.schema.test.ts`.

**Backend (`apps/api/src/`)**
- Create `modules/application/master/charge-category/charge-category.{schema,service,controller,route}.ts`; modify `master/master.route.ts`.
- Modify `modules/application/purchase/po/po.service.ts` — `ChargeInput`/`ResolvedCharge`/`PurchaseOrderTotals`, `resolveChargeCategories`, `chargeInputsFromRows`, `chargeBreakdownFromRows`, `createChargesAndPaymentTerms`, create/replace/financials/submit/preview/approve/cancel, `resolveDetail`, `mapPurchaseOrderDetail`, `mapPurchaseOrderListRow`, `PurchaseOrderDetailPayload`.
- Modify `modules/application/purchase/po/amend/amend.service.ts`, `amend/amend.utils.ts`.
- Modify `modules/application/purchase/po/candidates/candidates.service.ts` — mapping `category_slug` saat replace.
- Modify `test/setup.ts` — `LEGACY_CHARGE_CATEGORY_SLUG`, `ensureLegacyChargeCategory`.
- Create `test/master/charge-category/charge-category.service.test.ts`, `charge-category.routes.test.ts`, `test/purchase/po/po.charge-categories.test.ts`, `test/purchase/po/po.supplier-payable.test.ts`.
- Modify `test/purchase/po/po.charges.test.ts`, `po.service.test.ts`, `po.routes.test.ts`, `po.correction.test.ts`, `amend/amend.service.test.ts`, `amend/amend.terms.test.ts`, `candidates/buckets.routes.test.ts`, `candidates/candidates.service.test.ts` — fixture `category_slug`.

**Frontend (`apps/web/src/`)**
- Create `features/master/charge-category/charge-category.service.ts`, `charge-category.queries.ts`, `charge-category.labels.ts`, `use.charge-category.ts`, `use.charge-category-picker.ts`, `components/index.tsx`, `components/table/columns.tsx`, `components/charge-category-form-dialog.tsx`.
- Create `app/(application)/master/charge-category/index.tsx`; modify `components/layout/sidebar.config.ts`.
- Modify `features/purchase/po/components/form/po.form.schema.ts`, `po-editor-defaults.ts`, `po-form-payload.ts`, `po-charges-editor.tsx`, `po-subform-drawer.tsx`, `po-editor.tsx`.
- Create `features/purchase/po/components/form/po-charge-category-select.tsx`, `features/purchase/po/components/po-charge-scope-summary.tsx`, `features/purchase/po/components/po-charge-breakdown-card.tsx`.
- Create `features/purchase/po/po-charge-scope.ts`; modify `features/purchase/po/po-amend-calc.ts`, `po-amend-payload.ts`, `components/actions/amend-form.ts`, `use-amend-drawer-state.ts`, `amend-charges.tsx`, `amend-summary.tsx`, `amend-drawer.tsx`.
- Modify `features/purchase/po/components/po-lines-table.tsx`, `po-detail.tsx`, `po-print.ts`, `po-timeline.tsx`, `actions/approve-dialog.tsx`.

**Frontend tests (`apps/web/src/test/`)**
- Create `master/charge-category/charge-category.service.test.ts`, `charge-category.queries.test.ts`, `use.charge-category-picker.test.tsx`, `purchase/po/po-charge-scope.test.ts`.
- Modify `purchase/po/fixtures.ts`, `po.service.test.ts`, `po-amend-calc.test.ts`, `po-amend-payload.test.ts`, `amend-form.test.ts`, `use-amend-drawer-state.test.ts`, `po-form-currency.test.ts`, `components/amend-summary.test.tsx`, `components/po-timeline.test.tsx`, `components/po-print.test.ts`, `components/po-charges-editor.test.tsx`, `components/po-detail.test.tsx`, `components/po-actions.test.tsx`.

**Docs**
- `docs/App/purchase/PRD.md`, `docs/App/purchase/business-flow.md`, `apps/api/docs/application/purchase/po/README.md`, `frontend-integration.md`, `apps/api/docs/application/master/README.md`, create `apps/api/docs/application/master/charge-category/README.md`, `docs/superpowers/verification/2026-10-14-po-charge-category-ui-verification.md`, `docs/superpowers/reviews/2026-10-14-po-charge-category-security-evidence.md` (Task 9 + 16), `docs/superpowers/reviews/2026-10-14-po-charge-category-plan-review-r{1,2,3}.md` (balasan Codex utuh + disposisi).

## Dependency Order

```
Phase 0  Task 1 (baseline)
Phase 1  Task 2 (database: schema + migration + seed + test helper)   ← gate DB
Phase 2  Task 3 → Task 4 (shared contract; commit Task 4 = contract commit)
Phase 3  ┌ BE track: Task 5 → 6 → 7 → 8 → 9 (gate)
         └ FE track: Task 10 → 11 → 12 → 13 → 14 → 15 → 16 (gate)   [paralel dengan BE setelah Task 4]
Phase 4  Task 17 (docs) → Task 18 (review whole-branch + gate final)
```

FE tidak menunggu BE atau API yang berjalan; FE memakai DTO dari contract commit dan mock `apiFetch`. Task 5 (master BE) dan Task 10–11 (master FE) independen. Task 12 dan 13 independen satu sama lain; Task 14 butuh 13; Task 15 butuh 12 (komponen summary) dan 4.

---

## Phase 0 — Baseline

### Task 1: Baseline test terfokus

**REQUIRED SKILL:** `backend-testing`, `verification-before-completion`

**Files:** tidak ada perubahan; hasil dicatat di Verification Ledger.

**Verification:** suite PO dan shared hijau sebelum perubahan apa pun.

- [ ] **Step 1: Verifikasi target DB test**

Run: `cd apps/api && NODE_ENV=test bun -e 'console.log(new URL(process.env.DATABASE_URL!).pathname)'`
Expected: nama DB test dari `.env.test` (bukan DB prod). Jika bukan, STOP.

- [ ] **Step 2: Baseline shared**

Run: `cd packages/shared && bun test src/purchase src/rbac`
Expected: semua PASS. Catat jumlah test.

- [ ] **Step 3: Baseline API terfokus**

Run: `cd apps/api && NODE_ENV=test bun test src/test/purchase/po src/test/master/unit`
Expected: semua PASS. Catat jumlah test di Verification Ledger.

- [ ] **Step 4: Baseline FE logic**

Run: `cd apps/web && bun run test:logic -- src/test/purchase/po`
Expected: semua PASS.

---

## Phase 1 — Database Gate

### Task 2: Prisma schema, migrasi + backfill, helper test

**Files:**
- Modify: `apps/api/prisma/schema.prisma`
- Create: `apps/api/prisma/migrations/20261014090000_purchase_charge_categories/migration.sql`
- Create: `apps/api/prisma/migrations/20261014090000_purchase_charge_categories/down.sql` (skrip rollback manual, isi persis spec §11; Prisma mengabaikan file selain `migration.sql`)
- Modify: `apps/api/src/test/setup.ts`
- Modify (kompatibilitas penulisan, sementara): `apps/api/src/modules/application/purchase/po/po.service.ts`, `apps/api/src/modules/application/purchase/po/amend/amend.service.ts`
- Modify (fixture Prisma/SQL langsung, 21 titik, daftar di Step 7b): `apps/api/src/test/forecast/rm/*.test.ts`, `test/master/exchange-rate/service.test.ts`, `test/purchase/receipt/receipt.fixtures.ts`, `test/purchase/po/po.database.test.ts`, `po.service.test.ts`, `po.lines.service.test.ts`, `test/purchase/po/candidates/*.test.ts`, `test/migration/purchase-index-plans.test.ts`

**REQUIRED SKILL:** `backend-database`, `backend-type-safety`

**Verification:** `cd apps/api && bun run typecheck` → exit 0, `bun run test` (suite API penuh, serial) → PASS, `bun run test:migration` → PASS (fixture Prisma/SQL langsung tersebar di forecast, exchange-rate, receipt, candidates, migration); `scripts/prisma-test-target.sh migrate deploy` lalu `scripts/prisma-test-target.sh migrate diff --from-url "<DATABASE_URL dari .env.test>" --to-schema-datamodel prisma/schema.prisma --exit-code` → exit 0 "No difference detected".

- [ ] **Step 1: Tambah enum dan model di `schema.prisma`**

Di blok enum (setelah `enum PurchaseOrderChargeType`):

```prisma
enum PurchaseChargeTreatment {
  LANDED_COST
  INPUT_VAT
  PREPAID_TAX
  PERIOD_EXPENSE
}

enum PurchaseChargeBilledBy {
  SUPPLIER
  THIRD_PARTY
}
```

Model baru, letakkan sebelum `model PurchaseOrderCharge`:

```prisma
model PurchaseChargeCategory {
  id                    Int                      @id @default(autoincrement())
  slug                  String                   @unique @db.VarChar(100)
  name                  String                   @unique @db.VarChar(100)
  treatment             PurchaseChargeTreatment
  billed_by             PurchaseChargeBilledBy
  default_charge_type   PurchaseOrderChargeType?
  default_percent_value Decimal?                 @db.Decimal(6, 2)
  is_active             Boolean                  @default(true)
  is_system             Boolean                  @default(false)
  created_at            DateTime                 @default(now())
  updated_at            DateTime                 @updatedAt
  charges               PurchaseOrderCharge[]

  @@index([is_active, name])
  @@map("purchase_charge_categories")
}
```

`model PurchaseOrderCharge` — tambah di bawah `sort_order`:

```prisma
  category_id   Int
  // Snapshot of the master at write time: accounting may retire or re-classify a category later.
  treatment     PurchaseChargeTreatment
  billed_by     PurchaseChargeBilledBy
```
dan relasi + index:
```prisma
  category      PurchaseChargeCategory  @relation(fields: [category_id], references: [id], onDelete: Restrict)

  @@unique([po_id, sort_order])
  @@index([category_id])
  @@map("purchase_order_charges")
```

`model PurchaseOrder` — tambah setelah `subtotal_amount_idr`:

```prisma
  // Goods + charges billed by the supplier: the payment-term and payment-status basis.
  supplier_payable_amount     Decimal                    @db.Decimal(18, 2)
  supplier_payable_amount_idr Decimal                    @db.Decimal(18, 2)
```

- [ ] **Step 2: Validasi schema**

Run: `cd apps/api && bunx prisma validate`
Expected: `The schema at prisma/schema.prisma is valid`

- [ ] **Step 3: Tulis migrasi manual (DDL + backfill, urutan tetap)**

File `apps/api/prisma/migrations/20261014090000_purchase_charge_categories/migration.sql`:

```sql
-- CreateEnum
CREATE TYPE "PurchaseChargeTreatment" AS ENUM ('LANDED_COST', 'INPUT_VAT', 'PREPAID_TAX', 'PERIOD_EXPENSE');
CREATE TYPE "PurchaseChargeBilledBy" AS ENUM ('SUPPLIER', 'THIRD_PARTY');

-- CreateTable
CREATE TABLE "purchase_charge_categories" (
    "id" SERIAL NOT NULL,
    "slug" VARCHAR(100) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "treatment" "PurchaseChargeTreatment" NOT NULL,
    "billed_by" "PurchaseChargeBilledBy" NOT NULL,
    "default_charge_type" "PurchaseOrderChargeType",
    "default_percent_value" DECIMAL(6,2),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_charge_categories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "purchase_charge_categories_slug_key" ON "purchase_charge_categories"("slug");
CREATE UNIQUE INDEX "purchase_charge_categories_name_key" ON "purchase_charge_categories"("name");
CREATE INDEX "purchase_charge_categories_is_active_name_idx" ON "purchase_charge_categories"("is_active", "name");

-- System row: every pre-existing charge is re-homed here so no PO amount moves.
INSERT INTO "purchase_charge_categories" ("slug", "name", "treatment", "billed_by", "is_active", "is_system", "updated_at")
VALUES ('legacy-other', 'Biaya lain (legacy)', 'LANDED_COST', 'SUPPLIER', true, true, CURRENT_TIMESTAMP);

-- AlterTable: purchase_order_charges (nullable first, backfill, then NOT NULL)
ALTER TABLE "purchase_order_charges"
    ADD COLUMN "category_id" INTEGER,
    ADD COLUMN "treatment" "PurchaseChargeTreatment",
    ADD COLUMN "billed_by" "PurchaseChargeBilledBy";

UPDATE "purchase_order_charges"
SET "category_id" = (SELECT "id" FROM "purchase_charge_categories" WHERE "slug" = 'legacy-other'),
    "treatment" = 'LANDED_COST',
    "billed_by" = 'SUPPLIER';

ALTER TABLE "purchase_order_charges"
    ALTER COLUMN "category_id" SET NOT NULL,
    ALTER COLUMN "treatment" SET NOT NULL,
    ALTER COLUMN "billed_by" SET NOT NULL;

CREATE INDEX "purchase_order_charges_category_id_idx" ON "purchase_order_charges"("category_id");

ALTER TABLE "purchase_order_charges"
    ADD CONSTRAINT "purchase_order_charges_category_id_fkey"
    FOREIGN KEY ("category_id") REFERENCES "purchase_charge_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AlterTable: purchase_orders (supplier payable = total, since every legacy charge is billed by the supplier)
ALTER TABLE "purchase_orders"
    ADD COLUMN "supplier_payable_amount" DECIMAL(18,2),
    ADD COLUMN "supplier_payable_amount_idr" DECIMAL(18,2);

UPDATE "purchase_orders"
SET "supplier_payable_amount" = "total_amount",
    "supplier_payable_amount_idr" = "total_amount_idr";

ALTER TABLE "purchase_orders"
    ALTER COLUMN "supplier_payable_amount" SET NOT NULL,
    ALTER COLUMN "supplier_payable_amount_idr" SET NOT NULL;
```

- [ ] **Step 4: Terapkan ke DB test dan buktikan tidak ada drift**

Gunakan wrapper yang memvalidasi target sebelum koneksi pertama: `apps/api/scripts/prisma-test-target.sh` (menolak selain `flamboyan_test` lokal, menyiapkan shadow DB).

Run: `cd apps/api && scripts/prisma-test-target.sh migrate deploy`
Expected: `1 migration found ... Applying migration 20261014090000_purchase_charge_categories ... All migrations have been successfully applied.`

Run: `cd apps/api && TEST_URL="$(grep -E '^DATABASE_URL=' .env.test | cut -d= -f2- | tr -d '"')" && scripts/prisma-test-target.sh migrate diff --from-url "$TEST_URL" --to-schema-datamodel prisma/schema.prisma --exit-code`
Expected: exit 0, `No difference detected.`

Run: `cd apps/api && bunx prisma generate`
Expected: client ter-generate dengan `PurchaseChargeCategory`.

- [ ] **Step 5: Verifikasi backfill di DB test**

Run:
```bash
cd apps/api && NODE_ENV=test bun -e '
import prisma from "./src/config/prisma.js";
const legacy = await prisma.purchaseChargeCategory.findUnique({ where: { slug: "legacy-other" } });
const [charges] = await prisma.$queryRaw`SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE category_id IS NULL)::int AS unassigned FROM purchase_order_charges`;
const [orders] = await prisma.$queryRaw`SELECT COUNT(*) FILTER (WHERE supplier_payable_amount <> total_amount OR supplier_payable_amount_idr <> total_amount_idr)::int AS mismatch FROM purchase_orders`;
console.log({ legacySystem: legacy?.is_system, charges, orders });
await prisma.$disconnect();'
```
Expected: `legacySystem: true`, `charges.unassigned: 0`, `orders.mismatch: 0`. Tipe baris raw tidak dideklarasikan karena ini skrip verifikasi sekali jalan, bukan kode produk.

- [ ] **Step 6: Helper legacy di `src/test/setup.ts`**

Tambahkan export dan panggil dari `resetDatabase()` (di akhir fungsi, setelah semua `deleteMany`):

```ts
export const LEGACY_CHARGE_CATEGORY_SLUG = "legacy-other";

export async function ensureLegacyChargeCategory(): Promise<void> {
  await prisma.purchaseChargeCategory.upsert({
    where: { slug: LEGACY_CHARGE_CATEGORY_SLUG },
    create: { slug: LEGACY_CHARGE_CATEGORY_SLUG, name: "Biaya lain (legacy)", treatment: "LANDED_COST", billed_by: "SUPPLIER", is_system: true },
    update: {},
  });
}
```
Di dalam `resetDatabase()`, baris terakhir: `await ensureLegacyChargeCategory();`

- [ ] **Step 7: Kompatibilitas penulisan (agar `@erp/api#build` dan typecheck hijau di commit ini)**

Kolom baru `NOT NULL` tanpa default membuat `purchaseOrder.create` dan `createMany` charge gagal compile. Isi nilai legacy yang **benar untuk keadaan sekarang** (semua charge adalah supplier/landed, jadi tagihan supplier = total). Semua baris ini digantikan di Task 7–8.

Di `po.service.ts`, tambahkan helper sementara di dekat `createChargesAndPaymentTerms`:
```ts
// TEMPORARY (removed in Task 7): until charges carry a category, every charge is the legacy one.
const legacyChargeCategoryId = async (tx: Prisma.TransactionClient): Promise<number> =>
    (await tx.purchaseChargeCategory.findUniqueOrThrow({ where: { slug: "legacy-other" }, select: { id: true } })).id;
```
`createChargesAndPaymentTerms` — `createMany` charges bertambah `category_id: legacyId, treatment: "LANDED_COST", billed_by: "SUPPLIER"` dengan `const legacyId = await legacyChargeCategoryId(tx);` di awal fungsi (hanya bila `charges.length > 0`).
Di setiap penulisan total PO (`createDraft` ±2570, `updateDraftFinancials` ±1122, `submitPurchaseOrder` ±2651, `approvePurchaseOrder` ±2831, `replaceDraft` ±3476): tambah `supplier_payable_amount: totals.totalAmount, supplier_payable_amount_idr: totals.totalAmountIdr`. `cancelPurchaseOrder` (±3310): `supplier_payable_amount: totals.totalAmount, supplier_payable_amount_idr: totals.totalAmountIdr` (totals cancel yang ada).
Di `amend/amend.service.ts`: `createMany` charges bertambah `category_id: await legacyChargeCategoryId(tx)` (ekspor helper dari `po.service.ts` sementara), `treatment: "LANDED_COST"`, `billed_by: "SUPPLIER"`; `updateMany.data` bertambah `supplier_payable_amount: amounts.totalAmount, supplier_payable_amount_idr: amounts.totalAmountIdr`.

Run: `cd apps/api && bun run typecheck` → exit 0.

- [ ] **Step 7b: Fixture test yang membuat PO/charge langsung (Prisma atau SQL)**

Kolom `NOT NULL` tanpa default juga mematahkan setiap fixture yang memanggil `prisma.purchaseOrder.create` langsung. Sapuan `grep -rn "purchaseOrder\.create(\|purchaseOrder\.createMany(" apps/api/src/test` (20 titik) — tambahkan `supplier_payable_amount` dan `supplier_payable_amount_idr` = nilai `total_amount`/`total_amount_idr` fixture itu:
- `test/forecast/rm/rm-forecast.routes.test.ts:281,342,920`; `rm-forecast.work-order.service.test.ts:96,113`; `rm-forecast.read.shared.test.ts:180`
- `test/master/exchange-rate/service.test.ts:179`
- `test/purchase/receipt/receipt.fixtures.ts:174,239`
- `test/purchase/po/po.database.test.ts:56,129,278`; `po.service.test.ts:2410`; `po.lines.service.test.ts:32`
- `test/purchase/po/candidates/buckets.routes.test.ts:241,294,337`; `candidates.service.test.ts:115,135,216`
Tidak ada `purchaseOrderCharge.create` langsung di test saat ini (sapuan kosong); yang baru dibuat plan ini (Task 5, 6, 7) sudah memuat `category_id`/`treatment`/`billed_by`.
SQL mentah: `test/migration/purchase-index-plans.test.ts:205` meng-INSERT ke tabel `purchase_orders` ter-migrasi dengan daftar kolom eksplisit → tambahkan `supplier_payable_amount, supplier_payable_amount_idr` ke daftar kolom dan `100, 100` ke `SELECT`. `purchase-database-contract.test.ts` dan `po-correction-rate-lock.test.ts` membuat tabel sendiri (`CREATE TABLE`) dan tidak terpengaruh.

Run: `cd apps/api && bun run test` → PASS (seluruh suite API; angka tidak berubah, kolom baru terisi = total). Run: `bun run test:migration` → PASS.

- [ ] **Step 8: Commit**

```bash
TURBO_CONCURRENCY=1 git add apps/api/prisma apps/api/src/test apps/api/src/modules/application/purchase/po
TURBO_CONCURRENCY=1 git commit -m "feat(db): add purchase charge categories and supplier payable totals

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

## Phase 2 — Shared Contract

### Task 3: Enum, schema master Jenis Biaya, permission, kapabilitas

**Files:**
- Modify: `packages/shared/src/enums.ts`
- Create: `packages/shared/src/master/charge-category/charge-category.schema.ts`
- Create: `packages/shared/src/master/charge-category/charge-category.schema.test.ts`
- Modify: `packages/shared/src/rbac/permissions.ts`, `packages/shared/src/rbac/purchase-capabilities.ts`, `packages/shared/src/rbac/permissions.test.ts`

**REQUIRED SKILL:** `backend-schema-dto`, `rbac-permissions`, `backend-type-safety`

**Verification:** `cd packages/shared && bun test src/master/charge-category src/rbac && bun run check:conventions` → PASS, parity enum 0 error.

- [ ] **Step 1: Enum di `enums.ts`**

Setelah `export const PurchaseOrderChargeType = [...]`:
```ts
export const PurchaseChargeTreatment = ["LANDED_COST", "INPUT_VAT", "PREPAID_TAX", "PERIOD_EXPENSE"] as const;
export const PurchaseChargeBilledBy = ["SUPPLIER", "THIRD_PARTY"] as const;
```
Di blok schema: `export const PurchaseChargeTreatmentEnumSchema = z.enum(PurchaseChargeTreatment);` dan `export const PurchaseChargeBilledByEnumSchema = z.enum(PurchaseChargeBilledBy);`
Di blok DTO: `export type PurchaseChargeTreatmentDTO = z.infer<typeof PurchaseChargeTreatmentEnumSchema>;` dan `export type PurchaseChargeBilledByDTO = z.infer<typeof PurchaseChargeBilledByEnumSchema>;`

- [ ] **Step 2: Test schema master (RED)**

File `packages/shared/src/master/charge-category/charge-category.schema.test.ts`:
```ts
import { describe, expect, test } from "bun:test";
import {
  QueryChargeCategorySchema, RequestChargeCategoryBaseSchema, RequestChargeCategorySchema, ResponseChargeCategorySchema,
} from "./charge-category.schema.ts";

describe("RequestChargeCategorySchema", () => {
  test("accepts a percent category with a default percent", () => {
    const parsed = RequestChargeCategorySchema.parse({ name: " PPN Lokal 11% ", treatment: "INPUT_VAT", billed_by: "SUPPLIER", default_charge_type: "PERCENT", default_percent_value: 11 });
    expect(parsed).toEqual({ name: "PPN Lokal 11%", treatment: "INPUT_VAT", billed_by: "SUPPLIER", default_charge_type: "PERCENT", default_percent_value: 11, is_active: true });
  });
  test("rejects a default percent when the default type is not PERCENT", () => {
    const result = RequestChargeCategorySchema.safeParse({ name: "Freight", treatment: "LANDED_COST", billed_by: "THIRD_PARTY", default_charge_type: "FIXED", default_percent_value: 5 });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["default_percent_value"]);
  });
  test("base schema supports partial for PUT", () => {
    expect(RequestChargeCategoryBaseSchema.partial().safeParse({ is_active: false }).success).toBe(true);
  });
  test("rejects unknown treatment and a string is_active", () => {
    expect(RequestChargeCategorySchema.safeParse({ name: "X", treatment: "TAX", billed_by: "SUPPLIER" }).success).toBe(false);
    expect(RequestChargeCategorySchema.safeParse({ name: "X", treatment: "INPUT_VAT", billed_by: "SUPPLIER", is_active: "true" }).success).toBe(false);
  });
});

describe("QueryChargeCategorySchema", () => {
  test("parses is_active and paging from URL strings", () => {
    expect(QueryChargeCategorySchema.parse({ is_active: "true", page: "2", take: "50" })).toEqual({ is_active: true, page: 2, take: 50 });
  });
});

describe("ResponseChargeCategorySchema", () => {
  test("accepts an ISO date and nullable defaults", () => {
    const parsed = ResponseChargeCategorySchema.parse({ id: 1, slug: "freight", name: "Freight", treatment: "LANDED_COST", billed_by: "THIRD_PARTY", default_charge_type: null, default_percent_value: null, is_active: true, is_system: false, created_at: "2026-10-14T00:00:00.000Z", updated_at: "2026-10-14T00:00:00.000Z" });
    expect(parsed.created_at).toBeInstanceOf(Date);
  });
});
```

Run: `cd packages/shared && bun test src/master/charge-category`
Expected: FAIL — module not found.

- [ ] **Step 3: Schema master (GREEN)**

File `packages/shared/src/master/charge-category/charge-category.schema.ts`:
```ts
import { z } from "zod";
import { zDate, zQueryBool, zQueryNumber } from "../../lib/boundary.js";
import {
  PurchaseChargeBilledByEnumSchema,
  PurchaseChargeTreatmentEnumSchema,
  PurchaseOrderChargeTypeEnumSchema,
} from "../../enums.js";

export const QueryChargeCategorySchema = z.object({
  search: z.string().trim().max(100).optional(),
  is_active: zQueryBool.optional(),
  sortBy: z.enum(["name", "created_at"]).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(20).optional(),
});
export type QueryChargeCategoryDTO = z.infer<typeof QueryChargeCategorySchema>;

export const ParamChargeCategorySchema = z.object({
  id: zQueryNumber.pipe(z.number().int().positive()),
});
export type ParamChargeCategoryDTO = z.infer<typeof ParamChargeCategorySchema>;

// Zod 4 forbids .partial() on refined objects; the base is exported for the PUT (partial) route.
export const RequestChargeCategoryBaseSchema = z.object({
  name: z.string().trim().min(1, "Nama jenis biaya wajib diisi").max(100),
  treatment: PurchaseChargeTreatmentEnumSchema,
  billed_by: PurchaseChargeBilledByEnumSchema,
  default_charge_type: PurchaseOrderChargeTypeEnumSchema.nullable().optional(),
  default_percent_value: z.number().finite().min(0.01).max(100).nullable().optional(),
  is_active: z.boolean().default(true),
});
export const RequestChargeCategorySchema = RequestChargeCategoryBaseSchema.superRefine((value, ctx) => {
  if (value.default_percent_value != null && value.default_charge_type !== "PERCENT") {
    ctx.addIssue({ code: "custom", path: ["default_percent_value"], message: "Persentase default hanya untuk tipe Persentase" });
  }
});
export type RequestChargeCategoryDTO = z.input<typeof RequestChargeCategorySchema>;

export const ResponseChargeCategorySchema = z.object({
  id: z.number().int().positive(),
  slug: z.string(),
  name: z.string(),
  treatment: PurchaseChargeTreatmentEnumSchema,
  billed_by: PurchaseChargeBilledByEnumSchema,
  default_charge_type: PurchaseOrderChargeTypeEnumSchema.nullable(),
  default_percent_value: z.number().nullable(),
  is_active: z.boolean(),
  is_system: z.boolean(),
  created_at: zDate,
  updated_at: zDate,
}).strict();
export type ResponseChargeCategoryDTO = z.infer<typeof ResponseChargeCategorySchema>;
```
Cek `zQueryBool` ada di `packages/shared/src/lib/boundary.ts` (`grep -n "zQueryBool" packages/shared/src/lib/boundary.ts`); jika namanya berbeda, pakai nama yang ada.

Run: `cd packages/shared && bun test src/master/charge-category`
Expected: PASS (5 test).

- [ ] **Step 4: Permission (RED → GREEN)**

Tambahkan ke `permissions.test.ts` di test "PERMISSIONS exposes flat string leaves":
```ts
  expect(PERMISSIONS.master.chargeCategoryRead).toBe("master:charge_category:read");
  expect(PERMISSIONS.master.chargeCategoryCreate).toBe("master:charge_category:create");
  expect(PERMISSIONS.master.chargeCategoryUpdate).toBe("master:charge_category:update");
  expect(PERMISSIONS.master.chargeCategoryDelete).toBe("master:charge_category:delete");
```
Dan test baru:
```ts
test("draft capability requires the charge category read key", () => {
  expect(missingPurchaseCapabilityPermissions("LOCAL", "draft", [
    PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localWrite, PERMISSIONS.supplier.read,
    PERMISSIONS.warehouse.read, PERMISSIONS.inventory.rmRead,
  ])).toEqual([PERMISSIONS.master.chargeCategoryRead]);
  expect(missingPurchaseCapabilityPermissions("LOCAL", "read", [PERMISSIONS.purchase.localRead])).toEqual([]);
});
```
Run: `cd packages/shared && bun test src/rbac` → FAIL.

`permissions.ts`, blok `master` setelah `unitDelete`:
```ts
    chargeCategoryRead: { key: "master:charge_category:read", description: "Lihat jenis biaya PO" },
    chargeCategoryCreate: { key: "master:charge_category:create", description: "Tambah jenis biaya PO" },
    chargeCategoryUpdate: { key: "master:charge_category:update", description: "Edit jenis biaya PO" },
    chargeCategoryDelete: { key: "master:charge_category:delete", description: "Hapus jenis biaya PO" },
```
`purchase-capabilities.ts`, array kapabilitas `draft` — tambah baris terakhir `PERMISSIONS.master.chargeCategoryRead,` dengan komentar `// Charge category picker (draft editor + amend drawer).` dan perbarui doc comment: "`draft` is the full bundle the draft editor needs (supplier, warehouse, RM, charge category)".

Run: `cd packages/shared && bun test src/rbac` → PASS. Jika ada test lain yang menghitung jumlah permission `draft` (cari `purchaseCapabilityPermissions(` di `apps/web/src/test`), catat untuk Task 10.

- [ ] **Step 5: Konvensi + parity**

Run: `cd packages/shared && bun run check:conventions && bun run typecheck`
Expected: 0 error. Run `bun scripts/check-enum-parity.ts` bila ada (lihat lefthook `parity`): 0 error, karena enum shared cocok dengan Prisma.

- [ ] **Step 6: Commit**

```bash
TURBO_CONCURRENCY=1 git add packages/shared/src/enums.ts packages/shared/src/master/charge-category packages/shared/src/rbac
TURBO_CONCURRENCY=1 git commit -m "feat(shared): add charge category contract and permissions

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

### Task 4: Kontrak PO, approval preview, audit AMENDED (contract commit)

**Files:**
- Modify: `packages/shared/src/purchase/po/po.schema.ts`, `po.schema.test.ts`
- Modify: `packages/shared/src/purchase/approval/approval.schema.ts`, `approval.schema.test.ts`
- Modify: `packages/shared/src/purchase/po/amend/amend.schema.test.ts`
- Modify (mapping BE agar response memenuhi kontrak di commit yang sama): `apps/api/src/modules/application/purchase/po/po.service.ts` — `LockedPurchaseOrderRow`, `PURCHASE_ORDER_COLUMNS`, `PurchaseOrderDetailPayload`, `mapPurchaseOrderDetail`, `PurchaseOrderListRowPayload` + `mapPurchaseOrderListRow` (2 pemanggil), `resolveDetail` include, `previewPurchaseOrderApproval`
- Modify (fixture BE, `category_slug`): `apps/api/src/test/purchase/po/po.service.test.ts`, `po.routes.test.ts`, `po.correction.test.ts`, `amend/amend.service.test.ts`, `candidates/buckets.routes.test.ts`, `candidates/candidates.service.test.ts` (+ `receipt/receipt.routes.test.ts` bila membuat charge)
- Modify (fixture FE): `apps/web/src/test/purchase/po/fixtures.ts`, `po.service.test.ts`, `po-amend-payload.test.ts`, `components/po-editor.test.tsx`, `components/po-actions.test.tsx`, dan literal `ResponsePurchaseOrderDTO` lain (`grep -rln "total_amount_idr:" apps/web/src/test`)
- Modify (passthrough FE): `apps/web/src/features/purchase/po/components/form/po-editor-defaults.ts`, `po-form-payload.ts`, `po-subform-drawer.tsx`, `apps/web/src/features/purchase/po/po-amend-payload.ts`, `components/actions/amend-form.ts`, `amend-charges.tsx`
- Modify (mapping candidates BE): `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts`

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `frontend-type-safety`, `backend-testing`, `frontend-testing`

**Verification:** `cd packages/shared && bun test src/purchase && bun run typecheck` → PASS; `cd apps/api && bun run typecheck && NODE_ENV=test bun test src/test/purchase` → PASS; `cd apps/web && bun run typecheck && bun run test:logic -- src/test/purchase/po` → PASS. Semua di commit yang sama (contract commit) agar hook `check` dan test runtime tetap hijau.

- [ ] **Step 1: Test kontrak (RED)**

Tambahkan ke `po.schema.test.ts`:
```ts
describe("charge category contract", () => {
  test("charge input requires category_slug", () => {
    const result = PurchaseOrderChargeInputSchema.safeParse({ label: "Freight", charge_type: "FIXED", fixed_amount: 10 });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join("."))).toContain("category_slug");
    expect(PurchaseOrderChargeInputSchema.safeParse({ label: "Freight", charge_type: "FIXED", fixed_amount: 10, category_slug: "freight" }).success).toBe(true);
  });
  test("charge response carries category snapshot", () => {
    expect(PurchaseOrderChargeResponseSchema.safeParse({ slug: "poc-1", label: "Freight", charge_type: "FIXED", percent_value: null, amount: 10, amount_idr: 10 }).success).toBe(false);
    expect(PurchaseOrderChargeResponseSchema.parse({ slug: "poc-1", label: "Freight", charge_type: "FIXED", percent_value: null, amount: 10, amount_idr: 10, category: { slug: "freight", name: "Freight" }, treatment: "LANDED_COST", billed_by: "THIRD_PARTY" }).billed_by).toBe("THIRD_PARTY");
  });
  test("PO response requires supplier payable and accepts an optional breakdown", () => {
    // basePendingResponse adalah fixture lama file ini; setelah Step 4 ia memuat supplier_payable_*, jadi buang keduanya dulu.
    const { supplier_payable_amount: _a, supplier_payable_amount_idr: _b, ...base } = basePendingResponse as Record<string, unknown>;
    expect(ResponsePurchaseOrderSchema.safeParse(base).success).toBe(false);
    const parsed = ResponsePurchaseOrderSchema.parse({ ...base, supplier_payable_amount: 100, supplier_payable_amount_idr: 100,
      charge_breakdown: { third_party: { amount: 0, amount_idr: 0 }, landed_cost: { amount: 100, amount_idr: 100 }, input_vat: { amount: 0, amount_idr: 0 }, prepaid_tax: { amount: 0, amount_idr: 0 }, period_expense: { amount: 0, amount_idr: 0 } } });
    expect(parsed.charge_breakdown?.landed_cost.amount).toBe(100);
  });
  test("AMENDED audit keeps accepting legacy charge entries and the new category fields", () => {
    expect(PurchaseOrderAmendAuditSchema.safeParse({ version: 2, expected_delivery_date: null, charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: 10, amount: 2000 }] }).success).toBe(true);
    expect(PurchaseOrderAmendAuditSchema.safeParse({ version: 2, expected_delivery_date: null, supplier_payable_amount: 1, supplier_payable_amount_idr: 1,
      charges: [{ label: "Bea Masuk", charge_type: "FIXED", percent_value: null, amount: 500, category_name: "Bea Masuk", treatment: "LANDED_COST", billed_by: "THIRD_PARTY" }] }).success).toBe(true);
  });
});
```
`basePendingResponse` sudah ada di `po.schema.test.ts` (±baris 762); letakkan describe baru setelah deklarasinya.

Tambahkan ke `approval.schema.test.ts`:
```ts
test("approval preview carries supplier payable and third-party totals", () => {
  const result = ResponsePurchaseOrderApprovalPreviewSchema.safeParse({ version: 2, currency: "IDR", exchange_rate: 1, exchange_rate_history_id: null, fetched_at: null, stale: false,
    subtotal_amount: 100, subtotal_amount_idr: 100, total_amount: 150, total_amount_idr: 150, draft_total_amount_idr: 150 });
  expect(result.success).toBe(false);
  expect(ResponsePurchaseOrderApprovalPreviewSchema.parse({ version: 2, currency: "IDR", exchange_rate: 1, exchange_rate_history_id: null, fetched_at: null, stale: false,
    subtotal_amount: 100, subtotal_amount_idr: 100, total_amount: 150, total_amount_idr: 150, draft_total_amount_idr: 150,
    supplier_payable_amount: 100, supplier_payable_amount_idr: 100, third_party_amount: 50, third_party_amount_idr: 50 }).third_party_amount).toBe(50);
});
```
Di `amend.schema.test.ts`, setiap fixture `charges: [...]` tambahkan `category_slug: "legacy-other"`; tambah test:
```ts
test("rejects amend charges without category_slug", () => {
  const result = RequestPurchaseOrderAmendSchema.safeParse({ expected_version: 1, reason: "x", charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: 11 }] });
  expect(result.success).toBe(false);
  expect(result.error?.issues[0]?.path).toEqual(["charges", 0, "category_slug"]);
});
```

Run: `cd packages/shared && bun test src/purchase` → FAIL pada test baru.

- [ ] **Step 2: Implementasi di `po.schema.ts` (GREEN)**

Import tambahan dari `../../enums.js`: `PurchaseChargeBilledByEnumSchema`, `PurchaseChargeTreatmentEnumSchema`.

`PurchaseOrderChargeInputSchema` — tambah field setelah `fixed_amount`:
```ts
  category_slug: z.string().trim().min(1, "Jenis biaya wajib dipilih").max(100),
```

`PurchaseOrderChargeResponseSchema` — ganti menjadi:
```ts
export const PurchaseOrderChargeResponseSchema = z.object({
  slug: z.string(), label: z.string(), charge_type: PurchaseOrderChargeTypeEnumSchema,
  percent_value: z.number().nullable(), amount: z.number(), amount_idr: z.number(),
  category: z.object({ slug: z.string(), name: z.string() }).strict(),
  // Snapshot taken when the charge was written; the master may change later.
  treatment: PurchaseChargeTreatmentEnumSchema,
  billed_by: PurchaseChargeBilledByEnumSchema,
}).strict();
```

Tambahkan setelahnya:
```ts
const MoneyPairSchema = z.object({ amount: z.number().nonnegative(), amount_idr: z.number().nonnegative() }).strict();
export const PurchaseOrderChargeBreakdownSchema = z.object({
  third_party: MoneyPairSchema,
  landed_cost: MoneyPairSchema,
  input_vat: MoneyPairSchema,
  prepaid_tax: MoneyPairSchema,
  period_expense: MoneyPairSchema,
}).strict();
export type PurchaseOrderChargeBreakdownDTO = z.infer<typeof PurchaseOrderChargeBreakdownSchema>;
```

`PurchaseOrderAmendAuditSchema.charges` element — tambah:
```ts
    category_name: z.string().optional(),
    treatment: PurchaseChargeTreatmentEnumSchema.optional(),
    billed_by: PurchaseChargeBilledByEnumSchema.optional(),
```
dan di level objek audit setelah `total_amount_idr`:
```ts
  supplier_payable_amount: z.number().nonnegative().optional(),
  supplier_payable_amount_idr: z.number().nonnegative().optional(),
```

`ResponsePurchaseOrderSchema` — setelah `subtotal_amount_idr`:
```ts
  // Goods + charges billed by the supplier (payment-term basis). Always present: the migration backfills every PO.
  supplier_payable_amount: z.number().nonnegative(),
  supplier_payable_amount_idr: z.number().nonnegative(),
```
dan di blok detail-only setelah `charges`:
```ts
  // Detail-only: derived from charge rows (treatment/billed_by snapshots).
  charge_breakdown: PurchaseOrderChargeBreakdownSchema.optional(),
```

- [ ] **Step 3: Implementasi di `approval.schema.ts`**

`ResponsePurchaseOrderApprovalPreviewSchema` — setelah `draft_total_amount_idr`:
```ts
  supplier_payable_amount: z.number().nonnegative(),
  supplier_payable_amount_idr: z.number().nonnegative(),
  third_party_amount: z.number().nonnegative(),
  third_party_amount_idr: z.number().nonnegative(),
```

- [ ] **Step 4: Perbaiki fixture shared lain yang kini gagal**

Run: `cd packages/shared && bun test src/purchase`
Setiap fixture `ResponsePurchaseOrderSchema.parse(...)` atau charges response yang gagal: tambahkan `supplier_payable_amount`/`supplier_payable_amount_idr` (= `total_amount`), dan untuk charge response tambah `category: { slug: "legacy-other", name: "Biaya lain (legacy)" }, treatment: "LANDED_COST", billed_by: "SUPPLIER"`. Setiap charge input tambah `category_slug: "legacy-other"`.
Expected setelah perbaikan: PASS.

- [ ] **Step 4b: Mapping response BE memenuhi kontrak (baris sudah terisi sejak Task 2)**

`LockedPurchaseOrderRow` + `PurchaseOrderListRowPayload` + `PurchaseOrderDetailPayload.po` (otomatis lewat `Omit<LockedPurchaseOrderRow>`): tambah
```ts
    supplier_payable_amount: Prisma.Decimal;
    supplier_payable_amount_idr: Prisma.Decimal;
```
`PURCHASE_ORDER_COLUMNS`: tambah `po.supplier_payable_amount, po.supplier_payable_amount_idr,` setelah `po.subtotal_amount_idr,`.
`PurchaseOrderDetailPayload.charges` element bertambah `treatment: PurchaseChargeTreatment; billed_by: PurchaseChargeBilledBy; category: { slug: string; name: string };` (impor tipe dari `@prisma/client`).
`resolveDetail` include: `charges: { orderBy: { sort_order: "asc" as const }, include: { category: { select: { slug: true, name: true } } } },`.
`mapPurchaseOrderDetail`: setelah `subtotal_amount_idr` tambah `supplier_payable_amount: toMoneyNumber(payload.po.supplier_payable_amount), supplier_payable_amount_idr: toMoneyNumber(payload.po.supplier_payable_amount_idr),`; charges map bertambah `category: charge.category, treatment: charge.treatment, billed_by: charge.billed_by`. (`charge_breakdown` ditambahkan di Task 7 bersama `chargeBreakdownFromRows`; field itu optional.)
`mapPurchaseOrderListRow` + dua pemanggilnya (±1594, ±1913): teruskan dan petakan `supplier_payable_amount(_idr)` (baris berasal dari `prisma.purchaseOrder.findMany`, kolom ikut otomatis).
`previewPurchaseOrderApproval`: tambah `supplier_payable_amount: toMoneyNumber(totals.totalAmount), supplier_payable_amount_idr: toMoneyNumber(totals.totalAmountIdr), third_party_amount: 0, third_party_amount_idr: 0` — nilai kompatibilitas (semua charge legacy = supplier) sampai Task 7 menggantinya dengan `totals.supplierPayableAmount` dan `totals.thirdPartyAmount`.
`candidates/candidates.service.ts` ±382: kedua cabang charge yang dibangun dari `detail.charges` bertambah `category_slug: charge.category.slug` — tanpa ini `RequestPurchaseOrderSchema.pick(...).parse` di add-to-draft gagal begitu kontrak wajib `category_slug` (suite `candidates/` ada di verification task ini).

- [ ] **Step 4c: Fixture BE dan FE mengikuti kontrak**

BE: `grep -rn "charge_type: \"" apps/api/src/test --include=*.ts | grep -v "category_slug\|category_id\|treatment"` → setiap objek charge **input** (punya `fixed_amount`/`percent_value`, dikirim ke service/route) bertambah `category_slug: LEGACY_CHARGE_CATEGORY_SLUG` (import dari `setup.js`). Lokasi yang diketahui: `po.routes.test.ts:725`, `po.service.test.ts:487,2001,2027`, `po.correction.test.ts:183,222,240,249,296` (+ tipe `PurchaseOrderChargeInputDTO` di helper 121), `candidates/buckets.routes.test.ts:152`, `amend/amend.service.test.ts` (helper `ordered()` + semua `charges:` inline). Objek yang dibuat via `prisma.purchaseOrderCharge.create` butuh `category_id` (id legacy via `findUniqueOrThrow({ where: { slug: LEGACY_CHARGE_CATEGORY_SLUG } })`), `treatment: "LANDED_COST"`, `billed_by: "SUPPLIER"`. Server masih mengabaikan `category_slug` sampai Task 7; semua suite tetap hijau.
FE: `fixtures.ts` — `fullDraftPoFixture` + `supplier_payable_amount: 50000, supplier_payable_amount_idr: 50000`; `buildPurchaseOrder.charges` seed bertambah opsional `billed_by?`, `treatment?`, `category?` dengan mapping `{ slug, amount_idr: charge.amount, category: charge.category ?? { slug: "legacy-other", name: "Biaya lain (legacy)" }, treatment: charge.treatment ?? "LANDED_COST", billed_by: charge.billed_by ?? "SUPPLIER", ...charge }`; override `supplier_payable_amount?` default `total_amount`. `po.service.test.ts` `listRow` dan literal lain (`grep -rln "total_amount_idr:" apps/web/src/test`) bertambah `supplier_payable_amount`/`_idr` = `total_amount`.

Run: `cd apps/api && bun run typecheck && NODE_ENV=test bun test src/test/purchase` → PASS.

- [ ] **Step 4d: Passthrough `category_slug` di pembangun charge FE (agar form, payload, dan test FE tetap valid)**

`PurchaseOrderFormChargeSchema` otomatis mewajibkan `category_slug` (dibangun dari `PurchaseOrderChargeInputSchema.shape`), dan setiap builder FE mem-parse ulang dengan schema wire. Sapuan `grep -rn "charge_type" apps/web/src/features --include=*.ts --include=*.tsx`:
- `components/form/po-editor-defaults.ts`: `defaultCharge = () => ({ label: "", charge_type: "PERCENT" as const, percent_value: "", fixed_amount: "", category_slug: "" })`; `buildDefaultValues` charges map bertambah `category_slug: charge.category.slug`.
- `components/form/po-form-payload.ts` ±64–66: kedua cabang bertambah `category_slug: charge.category_slug`.
- `components/form/po-subform-drawer.tsx` `toChargesPayload` ±36: bertambah `category_slug: charge.category_slug`.
- `po-amend-payload.ts`: `AmendCharge = AmendCalcCharge & { label: string; category_slug: string }`; `chargeKey` ikut `c.category_slug`; payload charge map bertambah `category_slug: charge.category_slug`.
- `components/actions/amend-form.ts`: `AmendState.charges` element bertambah `category_slug: string`; `amendStateFromDetail` mengisi `category_slug: charge.category.slug`; `chargesFromState` menyertakan `category_slug`; tombol tambah di `amend-charges.tsx` memberi `category_slug: ""`.
- `po-corrections.ts` (`FormChargeSlice` lokal tanpa kategori) tidak berubah: koreksi approver hanya menyentuh tipe/nilai.
Picker UI, `billed_by`, dan ringkasan scope tetap di Task 12–14; sampai saat itu editor draft tidak bisa menyimpan charge baru (field wajib kosong) — kesenjangan fungsional di branch yang belum di-merge, bukan regresi di `main`.

Test FE yang mengirim charge **input** bertambah `category_slug: "legacy-other"`: `test/purchase/po/po-amend-payload.test.ts:7` (+ snapshot `initial`), `components/po-editor.test.tsx:333`, `components/po-actions.test.tsx:281` (ekspektasi `body.charges`). `po-corrections.test.ts` dan `use-amend-drawer-state.test.ts` memakai response/slice, sudah tercakup `fixtures.ts`.

Run: `cd apps/web && bun run typecheck && bun run test:logic -- src/test/purchase/po && bun run test:ui -- src/test/purchase/po/components` → PASS.

- [ ] **Step 5: Typecheck + konvensi shared**

Run: `cd packages/shared && bun run typecheck && bun run check:conventions` → exit 0.

- [ ] **Step 6: Commit (contract commit)**

```bash
TURBO_CONCURRENCY=1 git add packages/shared/src/purchase apps/api/src/modules/application/purchase/po apps/api/src/test apps/web/src/test apps/web/src/features/purchase/po
TURBO_CONCURRENCY=1 git commit -m "feat(shared): add charge category and supplier payable to PO contract

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```
Catat hash sebagai **Contract commit** di Execution Context.

---

## Phase 3A — Backend Track (mulai setelah Task 4)

### Task 5: Modul master `charge-category` (schema, service, controller, route, test)

**Files:**
- Create: `apps/api/src/modules/application/master/charge-category/charge-category.schema.ts`
- Create: `apps/api/src/modules/application/master/charge-category/charge-category.service.ts`
- Create: `apps/api/src/modules/application/master/charge-category/charge-category.controller.ts`
- Create: `apps/api/src/modules/application/master/charge-category/charge-category.route.ts`
- Modify: `apps/api/src/modules/application/master/master.route.ts`
- Create: `apps/api/src/test/master/charge-category/charge-category.service.test.ts`
- Create: `apps/api/src/test/master/charge-category/charge-category.routes.test.ts`

**REQUIRED SKILL:** `feature-context-load` (entry track BE: catat neighbor `master/unit`, kontrak Task 3, ownership di Verification Ledger), `backend-dev-flow`, `backend-service`, `backend-controller-routes`, `backend-testing`, `backend-type-safety`, `rbac-permissions`

**Verification:** `cd apps/api && NODE_ENV=test bun test src/test/master/charge-category` → PASS; `bun run typecheck && bun run check:conventions` → exit 0.

- [ ] **Step 1: Service test (RED)**

File `apps/api/src/test/master/charge-category/charge-category.service.test.ts`:
```ts
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as service from "../../../modules/application/master/charge-category/charge-category.service.js";

const PREFIX = "CC-SVC-";
const ACTOR = "charge-category-service@test.local";
let supplierId = 0;

async function cleanup(): Promise<void> {
    if (supplierId) {
        await prisma.purchaseOrderCharge.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseOrder.deleteMany({ where: { supplier_id: supplierId } });
        await prisma.supplier.delete({ where: { id: supplierId } });
        supplierId = 0;
    }
    await prisma.purchaseChargeCategory.deleteMany({ where: { OR: [{ name: { startsWith: PREFIX } }, { slug: { startsWith: "cc-svc-fill-" } }] } });
}
beforeEach(cleanup);
afterEach(cleanup);

const body = (name: string) => ({ name: `${PREFIX}${name}`, treatment: "LANDED_COST" as const, billed_by: "THIRD_PARTY" as const });

describe("charge category service", () => {
    test("creates with a normalized unique slug and defaults", async () => {
        const created = await service.create(body("Freight"), ACTOR);
        expect(created).toMatchObject({ slug: "cc-svc-freight", is_active: true, is_system: false, default_charge_type: null, default_percent_value: null });
        const again = await service.create({ ...body("Freight"), name: `${PREFIX}freight` }, ACTOR);
        expect(again.slug).toBe("cc-svc-freight-2");
    });

    test("rejects a duplicate name with a 400", async () => {
        await service.create(body("Dup"), ACTOR);
        await expect(service.create(body("Dup"), ACTOR)).rejects.toMatchObject({ statusCode: 400, message: "Nama jenis biaya sudah digunakan" });
    });

    test("lists active only when requested and sorts by name", async () => {
        await service.create({ ...body("Zeta"), is_active: false }, ACTOR);
        await service.create(body("Alpha"), ACTOR);
        const all = await service.list({ search: PREFIX, sortBy: "name", sortOrder: "asc", page: 1, take: 20 });
        expect(all.items.map((item) => item.name)).toEqual([`${PREFIX}Alpha`, `${PREFIX}Zeta`]);
        const active = await service.list({ search: PREFIX, is_active: true, page: 1, take: 20 });
        expect(active.items.map((item) => item.name)).toEqual([`${PREFIX}Alpha`]);
    });

    test("updates default percent only for PERCENT type and retires via is_active", async () => {
        const created = await service.create(body("PPN"), ACTOR);
        const updated = await service.update(created.id, { default_charge_type: "PERCENT", default_percent_value: 11, is_active: false }, ACTOR);
        expect(updated).toMatchObject({ default_charge_type: "PERCENT", default_percent_value: 11, is_active: false });
        await expect(service.update(created.id, { default_charge_type: "FIXED" }, ACTOR)).rejects.toMatchObject({ statusCode: 400, message: "Persentase default hanya untuk tipe Persentase" });
        const cleared = await service.update(created.id, { default_charge_type: "FIXED", default_percent_value: null }, ACTOR);
        expect(cleared).toMatchObject({ default_charge_type: "FIXED", default_percent_value: null });
    });

    test("system row: name/treatment/billed_by locked, is_active editable, delete refused", async () => {
        const legacy = await prisma.purchaseChargeCategory.findUniqueOrThrow({ where: { slug: "legacy-other" } });
        await expect(service.update(legacy.id, { name: `${PREFIX}Renamed` }, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "CHARGE_CATEGORY_SYSTEM" });
        await expect(service.remove(legacy.id, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "CHARGE_CATEGORY_SYSTEM" });
        const toggled = await service.update(legacy.id, { is_active: false }, ACTOR);
        expect(toggled.is_active).toBe(false);
        await service.update(legacy.id, { is_active: true }, ACTOR);
    });

    test("refuses the 201st active category and a reactivation past the limit (409 CHARGE_CATEGORY_LIMIT)", async () => {
        const existingActive = await prisma.purchaseChargeCategory.count({ where: { is_active: true } });
        const fill = 200 - existingActive;
        await prisma.purchaseChargeCategory.createMany({ data: Array.from({ length: fill }, (_, i) => ({ slug: `cc-svc-fill-${i}`, name: `${PREFIX}Fill ${i}`, treatment: "PERIOD_EXPENSE" as const, billed_by: "THIRD_PARTY" as const })) });
        await expect(service.create(body("Overflow"), ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "CHARGE_CATEGORY_LIMIT" });
        const inactive = await service.create({ ...body("Sleeping"), is_active: false }, ACTOR);
        await expect(service.update(inactive.id, { is_active: true }, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "CHARGE_CATEGORY_LIMIT" });
        await expect(service.update(inactive.id, { name: `${PREFIX}Sleeping 2` }, ACTOR)).resolves.toMatchObject({ is_active: false });
    });

    test("two concurrent creates at 199 active yield exactly one 409 and 200 active (advisory lock)", async () => {
        const existingActive = await prisma.purchaseChargeCategory.count({ where: { is_active: true } });
        await prisma.purchaseChargeCategory.createMany({ data: Array.from({ length: 199 - existingActive }, (_, i) => ({ slug: `cc-svc-fill-${i}`, name: `${PREFIX}Fill ${i}`, treatment: "PERIOD_EXPENSE" as const, billed_by: "THIRD_PARTY" as const })) });
        const results = await Promise.allSettled([service.create(body("Race A"), ACTOR), service.create(body("Race B"), ACTOR)]);
        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        expect(results.filter((r) => r.status === "rejected" && (r.reason as { code?: string }).code === "CHARGE_CATEGORY_LIMIT")).toHaveLength(1);
        expect(await prisma.purchaseChargeCategory.count({ where: { is_active: true } })).toBe(200);
    });

    test("a name-only update never re-activates a category that was deactivated meanwhile (no is_active rewrite)", async () => {
        const existingActive = await prisma.purchaseChargeCategory.count({ where: { is_active: true } });
        await prisma.purchaseChargeCategory.createMany({ data: Array.from({ length: 199 - existingActive }, (_, i) => ({ slug: `cc-svc-fill-${i}`, name: `${PREFIX}Fill ${i}`, treatment: "PERIOD_EXPENSE" as const, billed_by: "THIRD_PARTY" as const })) });
        const a = await service.create(body("Active A"), ACTOR); // 200 active
        await service.update(a.id, { is_active: false }, ACTOR); // 199
        await service.create(body("Filler B"), ACTOR); // 200 again
        const renamed = await service.update(a.id, { name: `${PREFIX}Active A renamed` }, ACTOR);
        expect(renamed.is_active).toBe(false);
        expect(await prisma.purchaseChargeCategory.count({ where: { is_active: true } })).toBe(200);
    });

    test("concurrent name update and create at 199 active serialize on the capacity lock", async () => {
        const existingActive = await prisma.purchaseChargeCategory.count({ where: { is_active: true } });
        await prisma.purchaseChargeCategory.createMany({ data: Array.from({ length: 198 - existingActive }, (_, i) => ({ slug: `cc-svc-fill-${i}`, name: `${PREFIX}Fill ${i}`, treatment: "PERIOD_EXPENSE" as const, billed_by: "THIRD_PARTY" as const })) });
        const a = await service.create(body("Race A"), ACTOR); // 199
        const results = await Promise.allSettled([
            service.update(a.id, { name: `${PREFIX}Race A2` }, ACTOR),
            service.create(body("Race B"), ACTOR),
            service.create(body("Race C"), ACTOR),
        ]);
        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
        expect(await prisma.purchaseChargeCategory.count({ where: { is_active: true } })).toBe(200);
    });

    test("delete is refused while a PO charge references the category", async () => {
        const category = await service.create(body("Used"), ACTOR);
        const supplier = await prisma.supplier.create({ data: { code: "CC-SVC-SUP", slug: "cc-svc-supplier", name: "CC Supplier", source: "LOCAL", currency: "IDR", updated_by: ACTOR } });
        supplierId = supplier.id;
        const po = await prisma.purchaseOrder.create({ data: {
            slug: "cc-svc-po", supplier_id: supplier.id, source: "MANUAL", currency: "IDR", exchange_rate: 1, po_date: new Date("2026-10-01"),
            total_amount: 10, total_amount_idr: 10, subtotal_amount: 0, subtotal_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
            created_by: ACTOR, updated_by: ACTOR,
        } });
        await prisma.purchaseOrderCharge.create({ data: { slug: "cc-svc-charge", po_id: po.id, label: "Freight", charge_type: "FIXED", amount: 10, amount_idr: 10, sort_order: 0, category_id: category.id, treatment: "LANDED_COST", billed_by: "THIRD_PARTY" } });
        await expect(service.remove(category.id, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "CHARGE_CATEGORY_IN_USE" });
        const unused = await service.create(body("Unused"), ACTOR);
        await expect(service.remove(unused.id, ACTOR)).resolves.toEqual({ deleted: 1 });
    });
});
```

Run: `cd apps/api && NODE_ENV=test bun test src/test/master/charge-category/charge-category.service.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 2: Schema BE (re-export saja)**

File `charge-category.schema.ts`:
```ts
export * from "@erp/shared/master/charge-category/charge-category.schema";
```

- [ ] **Step 3: Service (GREEN)**

File `charge-category.service.ts`:
```ts
import { Prisma, type PurchaseChargeCategory } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../../../lib/errors.js";
import { isPrismaForeignKeyError, isPrismaNotFoundError, isPrismaUniqueError } from "../../../../lib/prisma-errors.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import type { QueryChargeCategoryDTO, RequestChargeCategoryDTO, ResponseChargeCategoryDTO } from "./charge-category.schema.js";

const NOT_FOUND = "Jenis biaya tidak ditemukan";
const SYSTEM_LOCKED = "Jenis biaya sistem tidak dapat diubah atau dihapus";
// Keeps the PO picker (single page, take 500) complete without pagination; raise together with the picker's take.
export const ACTIVE_CHARGE_CATEGORY_LIMIT = 200;
// Transaction-scoped advisory lock: under READ COMMITTED two writers could both count 199 and both insert.
const ACTIVE_CAPACITY_LOCK_KEY = 72_400_001n;

const acquireCapacityLock = async (client: Prisma.TransactionClient): Promise<void> => {
    await client.$executeRaw`SELECT pg_advisory_xact_lock(${ACTIVE_CAPACITY_LOCK_KEY})`;
};
// Caller must already hold acquireCapacityLock in the same transaction (idempotent: xact locks are reentrant).
const assertActiveCapacity = async (client: Prisma.TransactionClient): Promise<void> => {
    await acquireCapacityLock(client);
    const active = await client.purchaseChargeCategory.count({ where: { is_active: true } });
    if (active >= ACTIVE_CHARGE_CATEGORY_LIMIT) {
        throw new ConflictError(`Batas ${ACTIVE_CHARGE_CATEGORY_LIMIT} jenis biaya aktif tercapai; nonaktifkan yang tidak dipakai`, "CHARGE_CATEGORY_LIMIT");
    }
};

const mapResponse = (row: PurchaseChargeCategory): ResponseChargeCategoryDTO => ({
    id: row.id, slug: row.slug, name: row.name, treatment: row.treatment, billed_by: row.billed_by,
    default_charge_type: row.default_charge_type, default_percent_value: row.default_percent_value?.toNumber() ?? null,
    is_active: row.is_active, is_system: row.is_system, created_at: row.created_at, updated_at: row.updated_at,
});

const generateUniqueSlug = async (client: Prisma.TransactionClient, name: string, excludedId?: number): Promise<string> => {
    const base = normalizeSlug(name);
    if (!base) throw new BadRequestError("Nama jenis biaya harus menghasilkan slug yang valid");
    let slug = base;
    let counter = 2;
    while (await client.purchaseChargeCategory.findFirst({ where: { slug, ...(excludedId !== undefined && { NOT: { id: excludedId } }) }, select: { id: true } })) {
        if (counter > 100) throw new BadRequestError("Gagal generate slug unik — terlalu banyak duplikasi");
        slug = `${base}-${counter++}`;
    }
    return slug;
};

export const list = async (query: QueryChargeCategoryDTO): Promise<PaginatedResponse<ResponseChargeCategoryDTO, QueryChargeCategoryDTO>> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 20));
    const where: Prisma.PurchaseChargeCategoryWhereInput = {
        ...(query.search ? { name: { contains: query.search, mode: "insensitive" } } : {}),
        ...(query.is_active === undefined ? {} : { is_active: query.is_active }),
    };
    const sortBy = query.sortBy ?? "name";
    const sortOrder = query.sortOrder === "desc" ? "desc" : "asc";
    const [items, total] = await Promise.all([
        prisma.purchaseChargeCategory.findMany({ where, orderBy: { [sortBy]: sortOrder }, skip, take }),
        prisma.purchaseChargeCategory.count({ where }),
    ]);
    return { items: items.map(mapResponse), total, page: Number(query.page ?? 1), take, query };
};

export const detail = async (id: number): Promise<ResponseChargeCategoryDTO> => {
    const row = await prisma.purchaseChargeCategory.findUnique({ where: { id } });
    if (!row) throw new NotFoundError(NOT_FOUND);
    return mapResponse(row);
};

const percentValue = (value: number | null | undefined): Prisma.Decimal | null =>
    value === null || value === undefined ? null : new Prisma.Decimal(value);

export const create = async (data: RequestChargeCategoryDTO, _actorEmail: string): Promise<ResponseChargeCategoryDTO> => {
    try {
        const row = await prisma.$transaction(async (tx) => {
            if (data.is_active ?? true) await assertActiveCapacity(tx);
            const name = data.name.trim();
            const slug = await generateUniqueSlug(tx, name);
            return tx.purchaseChargeCategory.create({ data: {
                name, slug, treatment: data.treatment, billed_by: data.billed_by,
                default_charge_type: data.default_charge_type ?? null,
                default_percent_value: percentValue(data.default_percent_value),
                is_active: data.is_active ?? true,
            } });
        });
        return mapResponse(row);
    } catch (error) {
        if (error instanceof ConflictError) throw error;
        if (isPrismaUniqueError(error)) throw new BadRequestError("Nama jenis biaya sudah digunakan");
        throw error;
    }
};

export const update = async (id: number, data: Partial<RequestChargeCategoryDTO>, _actorEmail: string): Promise<ResponseChargeCategoryDTO> => {
    try {
        const row = await prisma.$transaction(async (tx) => {
            // Lock before reading: a concurrent deactivate+create must not let a stale snapshot re-activate this row.
            await acquireCapacityLock(tx);
            const existing = await tx.purchaseChargeCategory.findUnique({ where: { id } });
            if (!existing) throw new NotFoundError(NOT_FOUND);
            const identityTouched = (data.name !== undefined && data.name.trim() !== existing.name)
                || (data.treatment !== undefined && data.treatment !== existing.treatment)
                || (data.billed_by !== undefined && data.billed_by !== existing.billed_by);
            if (existing.is_system && identityTouched) throw new ConflictError(SYSTEM_LOCKED, "CHARGE_CATEGORY_SYSTEM");
            if (data.is_active === true && !existing.is_active) await assertActiveCapacity(tx);
            const name = data.name?.trim() ?? existing.name;
            const slug = data.name === undefined || name === existing.name ? existing.slug : await generateUniqueSlug(tx, name, id);
            const defaultType = data.default_charge_type === undefined ? existing.default_charge_type : data.default_charge_type;
            const defaultPercent = data.default_percent_value === undefined ? existing.default_percent_value : percentValue(data.default_percent_value);
            // The PUT body is validated by the base schema (no refine); enforce the percent/type rule on the merged result.
            if (defaultPercent !== null && defaultType !== "PERCENT") {
                throw new BadRequestError("Persentase default hanya untuk tipe Persentase");
            }
            return tx.purchaseChargeCategory.update({ where: { id }, data: {
                name, slug,
                treatment: data.treatment ?? existing.treatment,
                billed_by: data.billed_by ?? existing.billed_by,
                default_charge_type: defaultType,
                default_percent_value: defaultPercent,
                // Never rewrite is_active from the snapshot: only an explicit value changes it.
                ...(data.is_active === undefined ? {} : { is_active: data.is_active }),
            } });
        });
        return mapResponse(row);
    } catch (error) {
        if (error instanceof NotFoundError || error instanceof ConflictError || error instanceof BadRequestError) throw error;
        if (isPrismaNotFoundError(error)) throw new NotFoundError(NOT_FOUND);
        if (isPrismaUniqueError(error)) throw new BadRequestError("Nama jenis biaya sudah digunakan");
        throw error;
    }
};

export const remove = async (id: number, _actorEmail: string): Promise<{ deleted: number }> => {
    try {
        return await prisma.$transaction(async (tx) => {
            await acquireCapacityLock(tx); // same serialization point as create/update
            const row = await tx.purchaseChargeCategory.findUnique({ where: { id }, select: { id: true, is_system: true, _count: { select: { charges: true } } } });
            if (!row) throw new NotFoundError(NOT_FOUND);
            if (row.is_system) throw new ConflictError(SYSTEM_LOCKED, "CHARGE_CATEGORY_SYSTEM");
            if (row._count.charges > 0) throw new ConflictError("Jenis biaya masih dipakai oleh Purchase Order; nonaktifkan saja", "CHARGE_CATEGORY_IN_USE");
            await tx.purchaseChargeCategory.delete({ where: { id } });
            return { deleted: 1 };
        });
    } catch (error) {
        if (error instanceof NotFoundError || error instanceof ConflictError) throw error;
        if (isPrismaNotFoundError(error)) throw new NotFoundError(NOT_FOUND);
        // FK Restrict is the last line of defence if a charge lands between the count and the delete.
        if (isPrismaForeignKeyError(error)) throw new ConflictError("Jenis biaya masih dipakai oleh Purchase Order; nonaktifkan saja", "CHARGE_CATEGORY_IN_USE");
        throw error;
    }
};
```
Pastikan `ConflictError` menerima argumen kedua `code` (lihat `apps/api/src/lib/errors.ts`); kalau konstruktor hanya menerima pesan, pakai pola yang dipakai `BadRequestError` di `po.service.ts`.

Run: `cd apps/api && NODE_ENV=test bun test src/test/master/charge-category/charge-category.service.test.ts`
Expected: PASS (10 test, termasuk 400 kombinasi percent/type pada update, 409 batas aktif, race create pada 199, update nama tanpa re-aktivasi, dan race update+create).

- [ ] **Step 4: Route test (RED)**

File `charge-category.routes.test.ts`:
```ts
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";

const PREFIX = "CC-ROUTE-";
const ALL_PERMS = getAllPermissions().map((permission) => permission.key);
let superToken = "";
let readOnlyToken = "";
const auth = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });
const cleanup = () => prisma.purchaseChargeCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS, is_system: true, email: "cc-route-super@test.local" });
    readOnlyToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["master:charge_category:read"], is_system: false, email: "cc-route-staff@test.local" });
    await cleanup();
});
afterAll(cleanup);

describe("master charge-category routes", () => {
    test("read permission lists, but create needs the create key", async () => {
        expect((await app.request("/api/app/master/charge-category", { headers: auth(readOnlyToken) })).status).toBe(200);
        const forbidden = await app.request("/api/app/master/charge-category", { method: "POST", headers: auth(readOnlyToken), body: JSON.stringify({ name: `${PREFIX}X`, treatment: "LANDED_COST", billed_by: "SUPPLIER" }) });
        expect(forbidden.status).toBe(403);
    });

    test("create, detail, update, delete round-trip with activity logs", async () => {
        const created = await app.request("/api/app/master/charge-category", { method: "POST", headers: auth(superToken), body: JSON.stringify({ name: `${PREFIX}Freight`, treatment: "LANDED_COST", billed_by: "THIRD_PARTY", default_charge_type: "FIXED" }) });
        expect(created.status).toBe(201);
        const { data } = (await created.json()) as { data: { id: number; slug: string } };
        expect(data.slug).toBe("cc-route-freight");
        expect((await app.request(`/api/app/master/charge-category/${data.id}`, { headers: auth(superToken) })).status).toBe(200);
        const updated = await app.request(`/api/app/master/charge-category/${data.id}`, { method: "PUT", headers: auth(superToken), body: JSON.stringify({ is_active: false }) });
        expect(updated.status).toBe(200);
        expect(((await updated.json()) as { data: { is_active: boolean } }).data.is_active).toBe(false);
        const badCombo = await app.request(`/api/app/master/charge-category/${data.id}`, { method: "PUT", headers: auth(superToken), body: JSON.stringify({ default_percent_value: 11 }) });
        expect(badCombo.status).toBe(400);
        expect((await app.request(`/api/app/master/charge-category/${data.id}`, { method: "DELETE", headers: auth(superToken) })).status).toBe(200);
        expect(await prisma.loggingActivity.count({ where: { email: "cc-route-super@test.local" } })).toBeGreaterThanOrEqual(3);
    });

    test("validation: percent default requires PERCENT type (400); system row delete is 409", async () => {
        const invalid = await app.request("/api/app/master/charge-category", { method: "POST", headers: auth(superToken), body: JSON.stringify({ name: `${PREFIX}Bad`, treatment: "INPUT_VAT", billed_by: "SUPPLIER", default_charge_type: "FIXED", default_percent_value: 11 }) });
        expect(invalid.status).toBe(400);
        const legacy = await prisma.purchaseChargeCategory.findUniqueOrThrow({ where: { slug: "legacy-other" } });
        const res = await app.request(`/api/app/master/charge-category/${legacy.id}`, { method: "DELETE", headers: auth(superToken) });
        expect(res.status).toBe(409);
        expect(await res.json()).toMatchObject({ code: "CHARGE_CATEGORY_SYSTEM" });
    });
});
```
Run: `cd apps/api && NODE_ENV=test bun test src/test/master/charge-category/charge-category.routes.test.ts` → FAIL (404, route belum ada).

- [ ] **Step 5: Controller + route + mount (GREEN)**

`charge-category.controller.ts`:
```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as chargeCategoryService from "./charge-category.service.js";
import type { ParamChargeCategoryDTO, QueryChargeCategoryDTO, RequestChargeCategoryDTO } from "./charge-category.schema.js";
import type { RequestUser } from "../../../../types/index.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryChargeCategoryDTO>(c, "query");
    return sendSuccess(c, await chargeCategoryService.list(query), 200);
};
export const detailHandler = async (c: Context) => {
    const { id } = getValidated<ParamChargeCategoryDTO>(c, "param");
    return sendSuccess(c, await chargeCategoryService.detail(id), 200);
};
export const createHandler = async (c: Context) => {
    const body = getValidated<RequestChargeCategoryDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await chargeCategoryService.create(body, actorEmail);
    await logActivity(c, "CREATE", `Jenis biaya PO: ${data.name}`);
    return sendSuccess(c, data, 201);
};
export const updateHandler = async (c: Context) => {
    const { id } = getValidated<ParamChargeCategoryDTO>(c, "param");
    const body = getValidated<Partial<RequestChargeCategoryDTO>>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await chargeCategoryService.update(id, body, actorEmail);
    await logActivity(c, "UPDATE", `Jenis biaya PO #${id}: ${data.name}`);
    return sendSuccess(c, data, 200);
};
export const deleteHandler = async (c: Context) => {
    const { id } = getValidated<ParamChargeCategoryDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await chargeCategoryService.remove(id, actorEmail);
    await logActivity(c, "DELETE", `Jenis biaya PO #${id}`);
    return sendSuccess(c, data, 200);
};
```

`charge-category.route.ts`:
```ts
import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import { PERMISSIONS } from "../../../../lib/permissions.js";
import { ParamChargeCategorySchema, QueryChargeCategorySchema, RequestChargeCategoryBaseSchema, RequestChargeCategorySchema } from "./charge-category.schema.js";
import { createHandler, deleteHandler, detailHandler, listHandler, updateHandler } from "./charge-category.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const chargeCategoryRoute = new Hono<{ Variables: { user: RequestUser } }>();

chargeCategoryRoute.get("/", requirePerm(PERMISSIONS.master.chargeCategoryRead), validate("query", QueryChargeCategorySchema), listHandler);
chargeCategoryRoute.post("/", requirePerm(PERMISSIONS.master.chargeCategoryCreate), validate("json", RequestChargeCategorySchema), createHandler);
chargeCategoryRoute.get("/:id", requirePerm(PERMISSIONS.master.chargeCategoryRead), validate("param", ParamChargeCategorySchema), detailHandler);
chargeCategoryRoute.put("/:id", requirePerm(PERMISSIONS.master.chargeCategoryUpdate), validate("param", ParamChargeCategorySchema), validate("json", RequestChargeCategoryBaseSchema.partial()), updateHandler);
chargeCategoryRoute.delete("/:id", requirePerm(PERMISSIONS.master.chargeCategoryDelete), validate("param", ParamChargeCategorySchema), deleteHandler);

export default chargeCategoryRoute;
```
Zod 4.4.3 (lokal) **melempar** `.partial() cannot be used on object schemas containing refinements`; karena itu PUT memakai `RequestChargeCategoryBaseSchema.partial()` dan relasi percent/type pada hasil gabungan dijaga service (Step 3, 400). Route test Step 4 mengimpor `app` sehingga kegagalan import/mount route langsung terdeteksi.

`master.route.ts`: import `chargeCategoryRoute from "./charge-category/charge-category.route.js"` dan `masterRoute.route("/charge-category", chargeCategoryRoute);`.

Run: `cd apps/api && NODE_ENV=test bun test src/test/master/charge-category` → PASS.

- [ ] **Step 6: Typecheck + konvensi + commit**

Run: `cd apps/api && bun run typecheck && bun run check:conventions` → exit 0.
```bash
TURBO_CONCURRENCY=1 git add apps/api/src/modules/application/master apps/api/src/test/master/charge-category
TURBO_CONCURRENCY=1 git commit -m "feat(api): add purchase charge category master module

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

### Task 6: Kalkulasi scope + `resolveChargeCategories` di `po.service.ts`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts` (blok tipe charge ±338–366, `calculatePurchaseOrderCharges` 367–388, `calculatePurchaseOrderTotals` 294–315, `createChargesAndPaymentTerms` 1129–1153)
- Modify: `apps/api/src/test/purchase/po/po.charges.test.ts`
- Create: `apps/api/src/test/purchase/po/po.charge-categories.test.ts`

**REQUIRED SKILL:** `backend-service`, `backend-testing`, `backend-type-safety`

**Verification:** `cd apps/api && NODE_ENV=test bun test src/test/purchase/po/po.charges.test.ts src/test/purchase/po/po.charge-categories.test.ts` → PASS.

- [ ] **Step 1: Test kalkulasi scope (RED)**

Di `po.charges.test.ts`, tambah helper dan test:
```ts
import { calculatePurchaseOrderPaymentTerms, chargeBreakdownFromRows } from "../../../modules/application/purchase/po/po.service.js";
const cat = (treatment: "LANDED_COST" | "INPUT_VAT" | "PREPAID_TAX" | "PERIOD_EXPENSE", billed_by: "SUPPLIER" | "THIRD_PARTY") => ({ id: 1, treatment, billed_by });

describe("charge scopes", () => {
    test("splits supplier payable, third party and total; invariant supplier + third = total", () => {
        const result = calculatePurchaseOrderTotals(
            [{ orderedQty: d("10"), unitPrice: d("1000") }],
            d("2200"),
            [
                { label: "PPN", charge_type: "PERCENT", percent_value: 11, category: cat("INPUT_VAT", "SUPPLIER") },
                { label: "Bea Masuk", charge_type: "FIXED", fixed_amount: 500, category: cat("LANDED_COST", "THIRD_PARTY") },
                { label: "Admin", charge_type: "FIXED", fixed_amount: 0.01, category: cat("PERIOD_EXPENSE", "THIRD_PARTY") },
            ],
        );
        expect(result.subtotalAmount.toFixed(2)).toBe("10000.00");
        expect(result.supplierPayableAmount.toFixed(2)).toBe("11100.00");
        expect(result.thirdPartyAmount.toFixed(2)).toBe("500.01");
        expect(result.totalAmount.toFixed(2)).toBe("11600.01");
        expect(result.supplierPayableAmount.add(result.thirdPartyAmount).toFixed(2)).toBe(result.totalAmount.toFixed(2));
        expect(result.supplierPayableAmountIdr.toFixed(2)).toBe("24420000.00");
        expect(result.thirdPartyAmountIdr.toFixed(2)).toBe("1100022.00");
        expect(result.supplierPayableAmountIdr.add(result.thirdPartyAmountIdr).toFixed(2)).toBe(result.totalAmountIdr.toFixed(2));
        expect(result.resolvedCharges.map((charge) => charge.billedBy)).toEqual(["SUPPLIER", "THIRD_PARTY", "THIRD_PARTY"]);
    });

    test("payment terms take the precomputed IDR basis, so Σ term IDR equals supplier payable IDR with a fractional rate", () => {
        const totals = calculatePurchaseOrderTotals([{ orderedQty: d("1"), unitPrice: d("1.01") }], d("1.5"), [
            { label: "Admin", charge_type: "FIXED", fixed_amount: 0.01, category: cat("PERIOD_EXPENSE", "SUPPLIER") },
        ]);
        expect(totals.supplierPayableAmountIdr.toFixed(2)).toBe("1.54"); // 1.52 + 0.02 per part, not round(1.02 × 1.5) = 1.53
        const terms = calculatePurchaseOrderPaymentTerms({ amount: totals.supplierPayableAmount, amountIdr: totals.supplierPayableAmountIdr }, [
            { percent_of_total: 50, due_date: new Date("2026-12-01") }, { percent_of_total: 50, due_date: new Date("2027-01-01") },
        ]);
        expect(terms.reduce((sum, term) => sum.add(term.amountIdr), d("0")).toFixed(2)).toBe("1.54");
        expect(terms.reduce((sum, term) => sum.add(term.amount), d("0")).toFixed(2)).toBe("1.02");
    });

    test("without charges supplier payable equals the subtotal and third party is zero", () => {
        const result = calculatePurchaseOrderTotals([{ orderedQty: d("1"), unitPrice: d("5") }], d("1"));
        expect(result.supplierPayableAmount.toFixed(2)).toBe("5.00");
        expect(result.thirdPartyAmount.toFixed(2)).toBe("0.00");
    });

    test("breakdown groups charges by treatment and billed_by from row snapshots", () => {
        const breakdown = chargeBreakdownFromRows([
            { treatment: "INPUT_VAT", billed_by: "SUPPLIER", amount: d("1100"), amount_idr: d("1100") },
            { treatment: "LANDED_COST", billed_by: "THIRD_PARTY", amount: d("500"), amount_idr: d("500") },
            { treatment: "PREPAID_TAX", billed_by: "THIRD_PARTY", amount: d("250"), amount_idr: d("250") },
        ], d("10000"), d("10000"));
        expect(breakdown).toEqual({
            third_party: { amount: 750, amount_idr: 750 },
            landed_cost: { amount: 10500, amount_idr: 10500 },
            input_vat: { amount: 1100, amount_idr: 1100 },
            prepaid_tax: { amount: 250, amount_idr: 250 },
            period_expense: { amount: 0, amount_idr: 0 },
        });
    });
});
```
Perbarui dua test lama di file ini: setiap charge input tambah `category: cat("LANDED_COST", "SUPPLIER")`.

Run: `cd apps/api && NODE_ENV=test bun test src/test/purchase/po/po.charges.test.ts` → FAIL (typecheck/field hilang).

- [ ] **Step 2: Tipe dan kalkulasi (GREEN)**

Di `po.service.ts`, impor tipe Prisma: tambah `type PurchaseChargeBilledBy, type PurchaseChargeTreatment` ke import `@prisma/client`, dan `type PurchaseOrderChargeBreakdownDTO` dari `./po.schema.js`.

Ganti blok tipe charge (±338–366):
```ts
export type ChargeCategorySnapshot = { id: number; treatment: PurchaseChargeTreatment; billed_by: PurchaseChargeBilledBy };
export type ChargeInput = {
    label: string;
    charge_type: "PERCENT" | "FIXED";
    percent_value?: number;
    fixed_amount?: number;
    category: ChargeCategorySnapshot;
};
export const chargeInputsFromRows = (rows: ReadonlyArray<{
    label: string;
    charge_type: "PERCENT" | "FIXED";
    percent_value: Prisma.Decimal | null;
    amount: Prisma.Decimal;
    category_id: number;
    treatment: PurchaseChargeTreatment;
    billed_by: PurchaseChargeBilledBy;
}>): ChargeInput[] => rows.map((row) => ({
    label: row.label,
    charge_type: row.charge_type,
    percent_value: row.percent_value === null ? undefined : row.percent_value.toNumber(),
    fixed_amount: row.percent_value === null ? row.amount.toNumber() : undefined,
    category: { id: row.category_id, treatment: row.treatment, billed_by: row.billed_by },
}));

export type ResolvedCharge = {
    label: string;
    chargeType: "PERCENT" | "FIXED";
    percentValue: Prisma.Decimal | null;
    amount: Prisma.Decimal;
    amountIdr: Prisma.Decimal;
    sortOrder: number;
    categoryId: number;
    treatment: PurchaseChargeTreatment;
    billedBy: PurchaseChargeBilledBy;
};

type PurchaseOrderTotals = {
    subtotalAmount: Prisma.Decimal;
    subtotalAmountIdr: Prisma.Decimal;
    totalAmount: Prisma.Decimal;
    totalAmountIdr: Prisma.Decimal;
    // Goods + charges billed by the supplier: payment-term basis.
    supplierPayableAmount: Prisma.Decimal;
    supplierPayableAmountIdr: Prisma.Decimal;
    thirdPartyAmount: Prisma.Decimal;
    thirdPartyAmountIdr: Prisma.Decimal;
    resolvedCharges: ResolvedCharge[];
};
```

`calculatePurchaseOrderCharges` — map menambah `categoryId: charge.category.id, treatment: charge.category.treatment, billedBy: charge.category.billed_by`, dan return bertambah:
```ts
    const sumWhere = (predicate: (charge: ResolvedCharge) => boolean, pick: (charge: ResolvedCharge) => Prisma.Decimal) =>
        round2(resolved.filter(predicate).reduce((sum, charge) => sum.add(pick(charge)), new Prisma.Decimal(0)));
    return {
        charges: resolved,
        chargeTotal: sumWhere(() => true, (c) => c.amount),
        chargeTotalIdr: sumWhere(() => true, (c) => c.amountIdr),
        supplierChargeTotal: sumWhere((c) => c.billedBy === "SUPPLIER", (c) => c.amount),
        supplierChargeTotalIdr: sumWhere((c) => c.billedBy === "SUPPLIER", (c) => c.amountIdr),
        thirdPartyTotal: sumWhere((c) => c.billedBy === "THIRD_PARTY", (c) => c.amount),
        thirdPartyTotalIdr: sumWhere((c) => c.billedBy === "THIRD_PARTY", (c) => c.amountIdr),
    };
```
(perbarui tipe return fungsi sesuai field baru).

`calculatePurchaseOrderTotals` return:
```ts
    return {
        subtotalAmount,
        subtotalAmountIdr,
        totalAmount: round2(subtotalAmount.add(resolvedCharges.chargeTotal)),
        totalAmountIdr: round2(subtotalAmountIdr.add(resolvedCharges.chargeTotalIdr)),
        supplierPayableAmount: round2(subtotalAmount.add(resolvedCharges.supplierChargeTotal)),
        supplierPayableAmountIdr: round2(subtotalAmountIdr.add(resolvedCharges.supplierChargeTotalIdr)),
        thirdPartyAmount: resolvedCharges.thirdPartyTotal,
        thirdPartyAmountIdr: resolvedCharges.thirdPartyTotalIdr,
        resolvedCharges: resolvedCharges.charges,
    };
```

Tambahkan setelah `calculatePurchaseOrderTotals`:
```ts
// Detail-only accounting view, derived from the treatment/billed_by snapshots on each charge row.
export const chargeBreakdownFromRows = (
    rows: ReadonlyArray<{ treatment: PurchaseChargeTreatment; billed_by: PurchaseChargeBilledBy; amount: Prisma.Decimal; amount_idr: Prisma.Decimal }>,
    subtotal: Prisma.Decimal,
    subtotalIdr: Prisma.Decimal,
): PurchaseOrderChargeBreakdownDTO => {
    const pair = (predicate: (row: (typeof rows)[number]) => boolean, base = new Prisma.Decimal(0), baseIdr = new Prisma.Decimal(0)) => {
        const matched = rows.filter(predicate);
        return {
            amount: Number(round2(matched.reduce((sum, row) => sum.add(row.amount), base)).toFixed(2)),
            amount_idr: Number(round2(matched.reduce((sum, row) => sum.add(row.amount_idr), baseIdr)).toFixed(2)),
        };
    };
    return {
        third_party: pair((row) => row.billed_by === "THIRD_PARTY"),
        landed_cost: pair((row) => row.treatment === "LANDED_COST", subtotal, subtotalIdr),
        input_vat: pair((row) => row.treatment === "INPUT_VAT"),
        prepaid_tax: pair((row) => row.treatment === "PREPAID_TAX"),
        period_expense: pair((row) => row.treatment === "PERIOD_EXPENSE"),
    };
};
```

`createChargesAndPaymentTerms` — `createMany` charges bertambah `category_id: charge.categoryId, treatment: charge.treatment, billed_by: charge.billedBy`.

`calculatePurchaseOrderPaymentTerms` — ganti signature agar menerima basis IDR hasil penjumlahan per bagian (Codex F3):
```ts
export type PaymentTermBasis = { amount: Prisma.Decimal; amountIdr: Prisma.Decimal };
export const calculatePurchaseOrderPaymentTerms = (
    basis: PaymentTermBasis,
    terms: PaymentTermInput[],
): ResolvedPaymentTerm[] => {
    const totalAmount = basis.amount;
    const totalAmountIdr = basis.amountIdr;
    // ...sisa fungsi tidak berubah (alokasi per termin, sisa ke termin terakhir, dua mata uang)
```
Hapus parameter `exchangeRate`. Pemanggil diperbarui di Task 7; test lama yang memanggil helper ini langsung (`grep -rn "calculatePurchaseOrderPaymentTerms(" apps/api/src/test`) diubah ke bentuk `({ amount, amountIdr }, terms)`.

Run: `cd apps/api && NODE_ENV=test bun test src/test/purchase/po/po.charges.test.ts` → PASS. Typecheck akan merah di pemanggil lain sampai Task 7; itu diharapkan.

- [ ] **Step 3: Test `resolveChargeCategories` (RED)**

File `apps/api/src/test/purchase/po/po.charge-categories.test.ts`:
```ts
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { resolveChargeCategories } from "../../../modules/application/purchase/po/po.service.js";
import { LEGACY_CHARGE_CATEGORY_SLUG } from "../../setup.js";

const PREFIX = "cc-resolve-";
const ACTOR = "cc-resolve@test.local";
let supplierId = 0;
let activeId = 0;
let inactiveId = 0;
let poId = "";

async function cleanup() {
    if (supplierId) {
        await prisma.purchaseOrderCharge.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseOrder.deleteMany({ where: { supplier_id: supplierId } });
        await prisma.supplier.delete({ where: { id: supplierId } });
        supplierId = 0;
    }
    await prisma.purchaseChargeCategory.deleteMany({ where: { slug: { startsWith: PREFIX } } });
}
beforeEach(async () => {
    await cleanup();
    activeId = (await prisma.purchaseChargeCategory.create({ data: { slug: `${PREFIX}active`, name: "CC Resolve Active", treatment: "LANDED_COST", billed_by: "THIRD_PARTY" } })).id;
    inactiveId = (await prisma.purchaseChargeCategory.create({ data: { slug: `${PREFIX}inactive`, name: "CC Resolve Inactive", treatment: "INPUT_VAT", billed_by: "SUPPLIER", is_active: false } })).id;
    const supplier = await prisma.supplier.create({ data: { code: "CC-RES-SUP", slug: `${PREFIX}supplier`, name: "CC Resolve Supplier", source: "LOCAL", currency: "IDR", updated_by: ACTOR } });
    supplierId = supplier.id;
    const po = await prisma.purchaseOrder.create({ data: {
        slug: `${PREFIX}po`, supplier_id: supplier.id, source: "MANUAL", currency: "IDR", exchange_rate: 1, po_date: new Date("2026-10-01"),
        total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0, created_by: ACTOR, updated_by: ACTOR,
    } });
    poId = po.id;
    await prisma.purchaseOrderCharge.create({ data: { slug: `${PREFIX}charge`, po_id: po.id, label: "Old", charge_type: "FIXED", amount: 1, amount_idr: 1, sort_order: 0, category_id: inactiveId, treatment: "INPUT_VAT", billed_by: "SUPPLIER" } });
});
afterEach(cleanup);

const input = (category_slug: string) => ({ label: "X", charge_type: "FIXED" as const, fixed_amount: 10, category_slug });

describe("resolveChargeCategories", () => {
    test("attaches the master snapshot to each input in order", async () => {
        const resolved = await prisma.$transaction((tx) => resolveChargeCategories(tx, [input(`${PREFIX}active`), input(LEGACY_CHARGE_CATEGORY_SLUG)]));
        expect(resolved.map((charge) => charge.category)).toEqual([
            { id: activeId, treatment: "LANDED_COST", billed_by: "THIRD_PARTY" },
            expect.objectContaining({ treatment: "LANDED_COST", billed_by: "SUPPLIER" }),
        ]);
    });
    test("unknown slug → validation error on charges.<i>.category_slug", async () => {
        await expect(prisma.$transaction((tx) => resolveChargeCategories(tx, [input(`${PREFIX}active`), input("does-not-exist")])))
            .rejects.toMatchObject({ statusCode: 422, issues: [{ path: ["charges", 1, "category_slug"], message: "Jenis biaya tidak ditemukan" }] });
    });
    test("inactive slug is rejected for a new PO but accepted when this PO already uses it", async () => {
        await expect(prisma.$transaction((tx) => resolveChargeCategories(tx, [input(`${PREFIX}inactive`)])))
            .rejects.toMatchObject({ statusCode: 422, issues: [{ path: ["charges", 0, "category_slug"], message: "Jenis biaya sudah nonaktif" }] });
        const resolved = await prisma.$transaction((tx) => resolveChargeCategories(tx, [input(`${PREFIX}inactive`)], poId));
        expect(resolved[0]?.category.id).toBe(inactiveId);
    });
});
```
`statusCode` `ValidationError` di proyek ini: cek `apps/api/src/lib/errors.ts` (amend test memakai 422 untuk "Tidak ada perubahan"); sesuaikan angka bila berbeda. Bentuk `issues` ikuti konstruktor `ValidationError(message, issues)` yang dipakai `amend.service.ts`.

Run: `cd apps/api && NODE_ENV=test bun test src/test/purchase/po/po.charge-categories.test.ts` → FAIL (export tidak ada).

- [ ] **Step 4: Implementasi `resolveChargeCategories` (GREEN)**

Di `po.service.ts`, setelah `chargeInputsFromRows`:
```ts
type ChargeWireInput = z.output<typeof PurchaseOrderChargeInputSchema>;

// Resolves category_slug → master snapshot inside the caller's transaction. An inactive category is
// only accepted when this PO already carries it, so an amend that leaves charges untouched never
// fails because accounting retired a category meanwhile.
export async function resolveChargeCategories(
    tx: Prisma.TransactionClient,
    inputs: readonly ChargeWireInput[],
    poId?: string,
): Promise<ChargeInput[]> {
    if (inputs.length === 0) return [];
    const slugs = [...new Set(inputs.map((input) => input.category_slug))];
    const [categories, usedRows] = await Promise.all([
        tx.purchaseChargeCategory.findMany({ where: { slug: { in: slugs } }, select: { id: true, slug: true, treatment: true, billed_by: true, is_active: true } }),
        poId === undefined ? Promise.resolve([]) : tx.purchaseOrderCharge.findMany({ where: { po_id: poId }, select: { category_id: true } }),
    ]);
    const bySlug = new Map(categories.map((category) => [category.slug, category]));
    const usedIds = new Set(usedRows.map((row) => row.category_id));
    const issues: Array<{ path: Array<string | number>; message: string }> = [];
    const resolved = inputs.map((input, index): ChargeInput | null => {
        const category = bySlug.get(input.category_slug);
        if (!category) { issues.push({ path: ["charges", index, "category_slug"], message: "Jenis biaya tidak ditemukan" }); return null; }
        if (!category.is_active && !usedIds.has(category.id)) { issues.push({ path: ["charges", index, "category_slug"], message: "Jenis biaya sudah nonaktif" }); return null; }
        return {
            label: input.label, charge_type: input.charge_type,
            ...(input.percent_value === undefined ? {} : { percent_value: input.percent_value }),
            ...(input.fixed_amount === undefined ? {} : { fixed_amount: input.fixed_amount }),
            category: { id: category.id, treatment: category.treatment, billed_by: category.billed_by },
        };
    });
    if (issues.length > 0) throw new ValidationError("Jenis biaya tidak valid", issues);
    return resolved.filter((charge): charge is ChargeInput => charge !== null);
}
```
Impor `PurchaseOrderChargeInputSchema` dari `./po.schema.js` bila belum.

Run: `cd apps/api && NODE_ENV=test bun test src/test/purchase/po/po.charge-categories.test.ts src/test/purchase/po/po.charges.test.ts` → PASS.

- [ ] **Step 5: Tidak ada commit terpisah — lanjut langsung ke Task 7**

`ChargeInput.category` wajib membuat pemanggil di `po.service.ts` dan satu baris di `amend.service.ts` tidak compile sampai Task 7 Step 4; pre-commit mem-build `@erp/api` (Global Constraints), jadi Task 6 dan 7 adalah **satu commit**. Perintah commit di bawah ini dipindah ke Task 7 Step 7 dan tidak dijalankan di sini:

```bash
TURBO_CONCURRENCY=1 git add apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/test/purchase/po/po.charges.test.ts apps/api/src/test/purchase/po/po.charge-categories.test.ts
TURBO_CONCURRENCY=1 git commit -m "feat(api): compute supplier payable and third-party scopes for PO charges

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

### Task 7: Wiring scope ke create/replace/financials/submit/preview/approve/cancel, detail & list mapping, fixture

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts` — `mapPurchaseOrderDetail` (`charge_breakdown`), `updateDraftFinancials` (±1093–1125), `createDraft` (±2544–2575), `submitPurchaseOrder` (±2635–2660), `computeLockedAmounts` + `previewPurchaseOrderApproval` + `approvePurchaseOrder` (±2744–2835), `cancelPurchaseOrder` (±3290–3315), `replaceDraft` (±3432–3480); hapus helper sementara `legacyChargeCategoryId` dari Task 2
- Modify: `apps/api/src/modules/application/purchase/po/amend/amend.service.ts` — satu baris `chargeInputs` (agar compile; sisanya Task 8)
- Modify: `apps/api/prisma/seed.ts` (Step 0)
- Modify: `apps/api/src/modules/application/purchase/po/po.route.ts` (tidak ada perubahan schema: `category_slug` ikut dari shared)
- Modify tests: `po.service.test.ts`, `po.routes.test.ts`, `po.correction.test.ts`, `candidates/buckets.routes.test.ts`, `candidates/candidates.service.test.ts`, `amend/amend.service.test.ts` (fixture saja), `receipt/receipt.routes.test.ts` (bila membuat charge)

**REQUIRED SKILL:** `backend-service`, `backend-testing`, `backend-type-safety`

**Verification:** `cd apps/api && bun run typecheck` → exit 0; `NODE_ENV=test bun test src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.routes.test.ts src/test/purchase/po/po.supplier-payable.test.ts src/test/purchase/po/po.correction.test.ts src/test/purchase/po/po.charges.test.ts src/test/purchase/po/po.charge-categories.test.ts src/test/purchase/receipt` → PASS.

- [ ] **Step 0: Seed kategori awal + permission (dipindah dari Task 2/3)**

`apps/api/prisma/seed.ts`: tambahkan `PERMISSIONS.master.chargeCategoryRead,` ke `purchaseStaffPermissions` (komentar `// Charge category picker in the draft editor and amend drawer.`), lalu setelah seeding positions:
```ts
console.log("Seeding purchase charge categories...");
const chargeCategorySeeds = [
    { slug: "freight", name: "Freight", treatment: "LANDED_COST", billed_by: "THIRD_PARTY", default_charge_type: "FIXED", default_percent_value: null },
    { slug: "bea-masuk", name: "Bea Masuk", treatment: "LANDED_COST", billed_by: "THIRD_PARTY", default_charge_type: "FIXED", default_percent_value: null },
    { slug: "ppn-impor", name: "PPN Impor", treatment: "INPUT_VAT", billed_by: "THIRD_PARTY", default_charge_type: "FIXED", default_percent_value: null },
    { slug: "pph-22-impor", name: "PPh 22 Impor", treatment: "PREPAID_TAX", billed_by: "THIRD_PARTY", default_charge_type: "FIXED", default_percent_value: null },
    { slug: "ppn-lokal-11", name: "PPN Lokal 11%", treatment: "INPUT_VAT", billed_by: "SUPPLIER", default_charge_type: "PERCENT", default_percent_value: 11 },
] as const;
for (const seed of chargeCategorySeeds) {
    await prisma.purchaseChargeCategory.upsert({ where: { slug: seed.slug }, update: {}, create: { ...seed } });
}
await prisma.purchaseChargeCategory.upsert({
    where: { slug: "legacy-other" }, update: {},
    create: { slug: "legacy-other", name: "Biaya lain (legacy)", treatment: "LANDED_COST", billed_by: "SUPPLIER", is_system: true },
});
```
`update: {}` menjamin seed tidak menimpa perubahan Accounting.

- [ ] **Step 1: Test integrasi baru (RED) di `po.routes.test.ts`**

Tambahkan di describe route PO yang sudah punya fixture `createDraft()` / `createToken`:
```ts
    test("third-party charge raises total but not supplier payable; terms follow supplier payable", async () => {
        const freight = await prisma.purchaseChargeCategory.create({ data: { slug: "route-freight-3p", name: "Route Freight 3P", treatment: "LANDED_COST", billed_by: "THIRD_PARTY" } });
        try {
            const draft = await createDraft();
            const res = await app.request(`/api/app/purchase/po/${draft.slug}/financials`, {
                method: "PATCH", headers: json(createToken),
                body: JSON.stringify({
                    expected_version: draft.version,
                    charges: [
                        { label: "PPN", charge_type: "PERCENT", percent_value: 10, category_slug: LEGACY_CHARGE_CATEGORY_SLUG },
                        { label: "Freight", charge_type: "FIXED", fixed_amount: 500, category_slug: "route-freight-3p" },
                    ],
                    payment_terms: [{ percent_of_total: 100, due_date: "2026-10-11" }],
                }),
            });
            expect(res.status).toBe(200);
            const data = PurchaseOrderEnvelopeSchema.parse(await res.json()).data;
            expect(data.supplier_payable_amount).toBe(data.subtotal_amount * 1.1);
            expect(data.total_amount).toBe(data.supplier_payable_amount + 500);
            expect(data.payment_terms?.[0]?.amount).toBe(data.supplier_payable_amount);
            // legacy-other is LANDED_COST/SUPPLIER, so landed cost = goods + PPN(legacy) + freight.
            expect(data.charge_breakdown).toMatchObject({ third_party: { amount: 500 }, landed_cost: { amount: data.supplier_payable_amount + 500 }, input_vat: { amount: 0 } });
            expect(data.charges?.[1]).toMatchObject({ category: { slug: "route-freight-3p", name: "Route Freight 3P" }, treatment: "LANDED_COST", billed_by: "THIRD_PARTY" });
        } finally {
            await prisma.purchaseOrderCharge.deleteMany({ where: { category_id: freight.id } });
            await prisma.purchaseChargeCategory.delete({ where: { id: freight.id } });
        }
    });

    test("charge without category_slug → 400 at validation; unknown slug → 422 on charges.<i>.category_slug", async () => {
        const draft = await createDraft();
        const missing = await app.request(`/api/app/purchase/po/${draft.slug}/financials`, { method: "PATCH", headers: json(createToken),
            body: JSON.stringify({ expected_version: draft.version, charges: [{ label: "X", charge_type: "FIXED", fixed_amount: 1 }] }) });
        expect(missing.status).toBe(400);
        const unknown = await app.request(`/api/app/purchase/po/${draft.slug}/financials`, { method: "PATCH", headers: json(createToken),
            body: JSON.stringify({ expected_version: draft.version, charges: [{ label: "X", charge_type: "FIXED", fixed_amount: 1, category_slug: "nope" }] }) });
        expect(unknown.status).toBe(422);
        expect(await unknown.json()).toMatchObject({ issues: [{ path: ["charges", 0, "category_slug"] }] });
    });
```
Import `LEGACY_CHARGE_CATEGORY_SLUG` dari `../../setup.js`. Sesuaikan bentuk `issues` dengan respons error proyek (lihat test validasi lain di file ini).

File baru `apps/api/src/test/purchase/po/po.supplier-payable.test.ts` (fixture meniru `amend/amend.service.test.ts`):
```ts
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import {
    approvePurchaseOrder, cancelPurchaseOrder, createDraft, payPurchaseOrderPaymentTerm, previewPurchaseOrderApproval, submitPurchaseOrder,
} from "../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../types/index.js";
import { LEGACY_CHARGE_CATEGORY_SLUG } from "../../setup.js";

const ACTOR = "po-payable@test.local";
const RM_ID = "rm-po-payable-001";
const system: RequestUser = { id: "po-payable-system", role: "superadmin", perms: [], is_system: true, email: ACTOR };
let supplierId = 0;
let warehouseId = "";
let thirdPartyId = 0;
let vatId = 0;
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
    await prisma.rawMaterial.deleteMany({ where: { id: RM_ID } });
    if (warehouseId) { await prisma.warehouse.deleteMany({ where: { id: warehouseId } }); warehouseId = ""; }
    await prisma.purchaseChargeCategory.deleteMany({ where: { slug: { in: ["payable-bea-masuk", "payable-ppn"] } } });
}

beforeEach(async () => {
    await cleanup();
    const supplier = await prisma.supplier.create({ data: { code: "PO-PAY-SUP", slug: "po-payable-supplier", name: "PO Payable Supplier", source: "LOCAL", currency: "IDR", updated_by: ACTOR } });
    supplierId = supplier.id;
    await prisma.rawMaterial.create({ data: { id: RM_ID, slug: RM_ID, barcode: "RM-PO-PAY-1", name: "RM Payable 1", is_others: false, updated_by: ACTOR } });
    await prisma.supplierMaterial.create({ data: { supplier_id: supplierId, raw_material_id: RM_ID, unit_price: 1000, is_preferred: true } });
    const warehouse = await prisma.warehouse.create({ data: { slug: `po-payable-wh-${Date.now()}`, name: "PO Payable WH", type: ["RAW_MATERIAL"], updated_by: ACTOR } });
    warehouseId = warehouse.id;
    thirdPartyId = (await prisma.purchaseChargeCategory.create({ data: { slug: "payable-bea-masuk", name: "Payable Bea Masuk", treatment: "LANDED_COST", billed_by: "THIRD_PARTY" } })).id;
    // legacy-other is LANDED_COST; PPN needs a real INPUT_VAT/SUPPLIER category for the breakdown assertions.
    vatId = (await prisma.purchaseChargeCategory.create({ data: { slug: "payable-ppn", name: "Payable PPN", treatment: "INPUT_VAT", billed_by: "SUPPLIER", default_charge_type: "PERCENT", default_percent_value: 10 } })).id;
});
afterEach(cleanup);

// qty 10 × 1000 = 10000; PPN 10% supplier = 1000; Bea Masuk 500 pihak ketiga.
async function submitted() {
    const draft = await createDraft({
        supplier_slug: "po-payable-supplier", po_date: poDate,
        items: [{ rm_slug: RM_ID, ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] }],
        charges: [
            { label: "PPN", charge_type: "PERCENT", percent_value: 10, category_slug: "payable-ppn" },
            { label: "Bea Masuk", charge_type: "FIXED", fixed_amount: 500, category_slug: "payable-bea-masuk" },
        ],
        payment_terms: [{ percent_of_total: 100, due_date: new Date("2026-12-01T00:00:00.000Z") }],
    }, system, undefined, ACTOR);
    await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { destination_warehouse_id: warehouseId } });
    const pending = await submitPurchaseOrder(draft.slug, { expected_version: draft.version }, system, ACTOR);
    return { slug: draft.slug, version: pending.version };
}

describe("supplier payable across the PO lifecycle", () => {
    test("draft, preview and approve keep supplier payable = goods + supplier charges; terms follow it", async () => {
        const po = await submitted();
        const preview = await previewPurchaseOrderApproval(po.slug, system);
        expect(preview).toMatchObject({ subtotal_amount: 10000, supplier_payable_amount: 11000, third_party_amount: 500, total_amount: 11500 });
        const approved = await approvePurchaseOrder(po.slug, { expected_version: preview.version, expected_exchange_rate_history_id: preview.exchange_rate_history_id }, system, `${ACTOR}.approver`);
        expect(approved).toMatchObject({ supplier_payable_amount: 11000, total_amount: 11500 });
        expect(approved.payment_terms?.map((term) => term.amount)).toEqual([11000]);
        expect(approved.charge_breakdown).toMatchObject({ third_party: { amount: 500 }, landed_cost: { amount: 10500 }, input_vat: { amount: 1000 } });
        const row = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug } });
        expect(row.supplier_payable_amount.toFixed(2)).toBe("11000.00");
        expect(thirdPartyId).toBeGreaterThan(0);
        expect(vatId).toBeGreaterThan(0);
    });

    async function orderedPo() {
        const po = await submitted();
        const preview = await previewPurchaseOrderApproval(po.slug, system);
        const approved = await approvePurchaseOrder(po.slug, { expected_version: preview.version, expected_exchange_rate_history_id: preview.exchange_rate_history_id }, system, `${ACTOR}.approver`);
        const item = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po: { slug: po.slug } } });
        const term = await prisma.purchaseOrderPaymentTerm.findFirstOrThrow({ where: { po: { slug: po.slug } } });
        return { slug: po.slug, version: approved.version, item, term };
    }

    test("cancel remainder recomputes with charges: PPN follows the new subtotal, fixed charge stays", async () => {
        const po = await orderedPo();
        const cancelled = await cancelPurchaseOrder(po.slug, {
            expected_version: po.version, reason: "Kurangi",
            cancellations: [{ item_slug: po.item.slug, cancel_qty: 5, allocation_cancellations: [], manual_cancel_qty: 5 }],
        }, system, ACTOR);
        // subtotal 5000; PPN 10% = 500; Bea Masuk 500 → supplier payable 5500, total 6000
        expect(cancelled).toMatchObject({ subtotal_amount: 5000, supplier_payable_amount: 5500, total_amount: 6000 });
        // Charge rows are rewritten so detail/breakdown/print agree with the totals; terms are left alone.
        expect(cancelled.charges?.map((charge) => [charge.label, charge.amount])).toEqual([["PPN", 500], ["Bea Masuk", 500]]);
        expect(cancelled.charge_breakdown).toMatchObject({ third_party: { amount: 500 }, input_vat: { amount: 500 }, landed_cost: { amount: 5500 } });
        expect(cancelled.payment_terms?.map((term) => term.amount)).toEqual([11000]);
        expect(cancelled.payment_status).toBe("UNPAID");
    });

    test("cancelling the whole remainder (CANCELLED) keeps terms and leaves the mismatch stored", async () => {
        const po = await orderedPo();
        const cancelled = await cancelPurchaseOrder(po.slug, {
            expected_version: po.version, reason: "Batal semua",
            cancellations: [{ item_slug: po.item.slug, cancel_qty: 10, allocation_cancellations: [], manual_cancel_qty: 10 }],
        }, system, ACTOR);
        // subtotal 0; PPN 0; Bea Masuk 500 stays (fixed, third party)
        expect(cancelled).toMatchObject({ status: "CANCELLED", subtotal_amount: 0, supplier_payable_amount: 0, total_amount: 500 });
        expect(cancelled.charges?.map((charge) => charge.amount)).toEqual([0, 500]);
        expect(cancelled.payment_terms?.map((term) => term.amount)).toEqual([11000]);
    });

    test("cancel after a PAID term keeps the paid term and payment status untouched", async () => {
        const po = await orderedPo();
        // Follow the payPurchaseOrderPaymentTerm call shape used in amend/amend.service.test.ts.
        const paid = await payPurchaseOrderPaymentTerm(po.slug, po.term.slug, { expected_version: po.version }, system, ACTOR);
        const cancelled = await cancelPurchaseOrder(po.slug, {
            expected_version: paid.version, reason: "Kurangi setelah bayar",
            cancellations: [{ item_slug: po.item.slug, cancel_qty: 5, allocation_cancellations: [], manual_cancel_qty: 5 }],
        }, system, ACTOR);
        expect(cancelled).toMatchObject({ supplier_payable_amount: 5500, payment_status: "PAID" });
        expect(cancelled.payment_terms?.[0]).toMatchObject({ amount: 11000, status: "PAID" });
    });

    test("fractional rate: Σ term IDR equals supplier payable IDR (per-part rounding)", async () => {
        const draft = await createDraft({
            supplier_slug: "po-payable-supplier", po_date: poDate, currency: "USD", exchange_rate: 1.5, exchange_rate_date: poDate,
            items: [{ rm_slug: RM_ID, ordered_qty: 1, manual_qty: 1, unit_price: 1.01, allocations: [], override_reason: "Harga USD" }],
            charges: [{ label: "Admin", charge_type: "FIXED", fixed_amount: 0.01, category_slug: LEGACY_CHARGE_CATEGORY_SLUG }],
            payment_terms: [{ percent_of_total: 50, due_date: new Date("2026-12-01T00:00:00.000Z") }, { percent_of_total: 50, due_date: new Date("2027-01-01T00:00:00.000Z") }],
        }, system, undefined, ACTOR);
        expect(draft.supplier_payable_amount_idr).toBe(1.54);
        expect(draft.payment_terms?.reduce((sum, term) => sum + term.amount_idr, 0)).toBe(1.54);
    });
});
```
Jika `createDraft` menolak `payment_terms` pada bentuk ini, ikuti bentuk yang dipakai `amend.service.test.ts` helper `ordered()`. Untuk test kurs pecahan, bentuk body draft USD mengikuti `po.service.test.ts` describe currency draft (field `override_reason` wajib per baris saat mata uang PO ≠ supplier).

Run: `cd apps/api && NODE_ENV=test bun test src/test/purchase/po/po.routes.test.ts src/test/purchase/po/po.supplier-payable.test.ts` → FAIL (typecheck/field).

- [ ] **Step 2: Tipe baris dan mapping sudah di Task 4 Step 4b**

Tidak ada pekerjaan; pastikan `supplier_payable_*` dan `category/treatment/billed_by` sudah dipetakan (Task 4). Lanjut.

- [ ] **Step 3: `charge_breakdown` di detail**

`mapPurchaseOrderDetail` — setelah `charges:` tambah `charge_breakdown: chargeBreakdownFromRows(payload.charges, payload.po.subtotal_amount, payload.po.subtotal_amount_idr),`. `previewPurchaseOrderApproval` — ganti nilai kompatibilitas Task 4 menjadi `supplier_payable_amount: toMoneyNumber(totals.supplierPayableAmount), supplier_payable_amount_idr: toMoneyNumber(totals.supplierPayableAmountIdr), third_party_amount: toMoneyNumber(totals.thirdPartyAmount), third_party_amount_idr: toMoneyNumber(totals.thirdPartyAmountIdr)`.

- [ ] **Step 4: Jalur tulis — resolve kategori + basis termin + kolom baru**

Pola yang sama di setiap jalur: `body.charges` (wire) → `await resolveChargeCategories(tx, body.charges ?? [], poIdBilaAda)` → `calculatePurchaseOrderTotals(..., chargeInputs)` → termin dari `totals.supplierPayableAmount` → tulis `supplier_payable_amount(_idr)`.

`createDraft` (±2544):
```ts
        const chargeInputs = await resolveChargeCategories(tx, body.charges ?? []);
        const totals = calculatePurchaseOrderTotals(validated.map((item) => ({ orderedQty: item.orderedQty, unitPrice: item.unitPrice })), exchangeRate, chargeInputs);
        assertPurchaseTotalsWithinBounds(totals);
        const terms = calculatePurchaseOrderPaymentTerms({ amount: totals.supplierPayableAmount, amountIdr: totals.supplierPayableAmountIdr }, body.payment_terms ?? []);
```
dan `data` create bertambah `supplier_payable_amount: totals.supplierPayableAmount, supplier_payable_amount_idr: totals.supplierPayableAmountIdr,`.

`replaceDraft` (±3432): sama, dengan `resolveChargeCategories(tx, body.charges ?? [], po.id)`; `updateMany.data` bertambah dua kolom.

`updateDraftFinancials` (±1107):
```ts
    const charges = body.charges === undefined
        ? chargeInputsFromRows(await tx.purchaseOrderCharge.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } }))
        : await resolveChargeCategories(tx, body.charges, po.id);
```
kedua pemanggil `calculatePurchaseOrderPaymentTerms(totals.totalAmount, po.exchange_rate, …)` → `calculatePurchaseOrderPaymentTerms({ amount: totals.supplierPayableAmount, amountIdr: totals.supplierPayableAmountIdr }, …)`; `update.data` bertambah dua kolom.

`submitPurchaseOrder` (±2635): `chargeInputsFromRows(...)` sudah membawa kategori; `updateMany.data` bertambah dua kolom.

`computeLockedAmounts` (±2744): `calculatePurchaseOrderPaymentTerms({ amount: totals.supplierPayableAmount, amountIdr: totals.supplierPayableAmountIdr }, …)`. `replaceDraft` (±3441) sama dengan create.

`previewPurchaseOrderApproval`: tambah ke objek parse
```ts
            supplier_payable_amount: toMoneyNumber(totals.supplierPayableAmount),
            supplier_payable_amount_idr: toMoneyNumber(totals.supplierPayableAmountIdr),
            third_party_amount: toMoneyNumber(totals.thirdPartyAmount),
            third_party_amount_idr: toMoneyNumber(totals.thirdPartyAmountIdr),
```
`approvePurchaseOrder` update data: `supplier_payable_amount: locked.totals.supplierPayableAmount, supplier_payable_amount_idr: locked.totals.supplierPayableAmountIdr,`.

`amend/amend.service.ts` (hanya agar compile; semantik lengkap di Task 8): ganti `const chargeInputs: ChargeInput[] = body.charges ?? chargeInputsFromRows(chargeRows);` menjadi `const chargeInputs: ChargeInput[] = body.charges === undefined ? chargeInputsFromRows(chargeRows) : await resolveChargeCategories(tx, body.charges, po.id);` dan `createMany` charges memakai `category_id: charge.categoryId, treatment: charge.treatment, billed_by: charge.billedBy` (hapus pemakaian `legacyChargeCategoryId`). Hapus helper sementara `legacyChargeCategoryId` dari `po.service.ts` — `createChargesAndPaymentTerms` kini menulis snapshot dari `ResolvedCharge`.

`cancelPurchaseOrder` (±3290): ambil charge rows sebelum menghitung
```ts
        const chargeRows = await tx.purchaseOrderCharge.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } });
        const totals = calculatePurchaseOrderTotals(items.map(...), po.exchange_rate, chargeInputsFromRows(chargeRows));
```
lalu, sebelum `updateMany`, tulis ulang baris charge agar konsisten dengan total (Codex F2):
```ts
        // Keep stored charge rows consistent with the recomputed totals: PERCENT follows the new subtotal, FIXED is unchanged.
        await tx.purchaseOrderCharge.deleteMany({ where: { po_id: po.id } });
        await createChargesAndPaymentTerms(tx, po.id, totals.resolvedCharges, []);
```
(`createChargesAndPaymentTerms` dengan `terms = []` hanya menulis charge; termin **tidak disentuh**, UNPAID maupun PAID — selisih diselesaikan lewat amend, sama seperti hari ini; cancel tidak pernah ditolak karena termin lunas.) `updateMany.data` bertambah `subtotal_amount: totals.subtotalAmount, subtotal_amount_idr: totals.subtotalAmountIdr, supplier_payable_amount: totals.supplierPayableAmount, supplier_payable_amount_idr: totals.supplierPayableAmountIdr,`. Slug charge berubah saat ditulis ulang; tidak ada FK ke `purchase_order_charges` selain koreksi approval yang menunjuk `anchor_sort_order` (tetap stabil karena urutan dipertahankan).

- [ ] **Step 5: Fixture sudah di Task 4 Step 4c**

Cek sisa: `grep -rn "charge_type: \"" apps/api/src/test --include=*.ts | grep -v "category_slug\|category_id\|treatment"` → kosong. Test yang membandingkan `audit.snapshot` keys (`po.routes.test.ts:681`) tidak berubah.

- [ ] **Step 6: Typecheck penuh + suite PO**

Run: `cd apps/api && bun run typecheck` → exit 0 (satu-satunya sisa compile error yang boleh ada: tidak ada; `candidates.service.ts` hanya butuh perubahan runtime di Task 9).
Run: `cd apps/api && NODE_ENV=test bun test src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.routes.test.ts src/test/purchase/po/po.supplier-payable.test.ts src/test/purchase/po/po.correction.test.ts src/test/purchase/po/po.charges.test.ts src/test/purchase/po/po.charge-categories.test.ts src/test/purchase/receipt` → PASS. Test `amend/` memakai kategori hanya lewat fixture legacy dan tetap hijau sampai Task 8 menambah test baru; `candidates/` sudah hijau sejak Task 4 (mapping `category_slug`).

- [ ] **Step 7: Commit (Task 6 + Task 7)**

```bash
TURBO_CONCURRENCY=1 git add apps/api/prisma/seed.ts apps/api/src/modules/application/purchase/po apps/api/src/test/purchase
TURBO_CONCURRENCY=1 git commit -m "feat(api): compute and persist supplier payable with charge categories

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

### Task 8: Amend — basis tagihan supplier, kategori, audit

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/amend/amend.utils.ts`
- Modify: `apps/api/src/modules/application/purchase/po/amend/amend.service.ts`
- Modify: `apps/api/src/test/purchase/po/amend/amend.terms.test.ts`, `amend/amend.service.test.ts`

**REQUIRED SKILL:** `backend-service`, `backend-testing`, `backend-type-safety`

**Verification:** `cd apps/api && NODE_ENV=test bun test src/test/purchase/po/amend` → PASS.

- [ ] **Step 1: Test (RED)**

`amend.terms.test.ts`: ganti pesan yang diharapkan `"Total termin tidak sama dengan total Purchase Order"` → `"Total termin tidak sama dengan tagihan supplier"` dan `"Nominal termin melebihi total Purchase Order"` → `"Nominal termin melebihi tagihan supplier"` (kode error tetap). Parameter fungsi tetap bernama `totalAmount` (semantik: basis = tagihan supplier; tambahkan komentar).

`amend.service.test.ts`, describe baru:
```ts
describe("amendPurchaseOrder — charge categories & supplier payable", () => {
    let thirdPartyId = 0;
    beforeEach(async () => {
        thirdPartyId = (await prisma.purchaseChargeCategory.upsert({ where: { slug: "amend-bea-masuk" }, update: {}, create: { slug: "amend-bea-masuk", name: "Amend Bea Masuk", treatment: "LANDED_COST", billed_by: "THIRD_PARTY" } })).id;
    });
    afterEach(async () => { await prisma.purchaseOrderCharge.deleteMany({ where: { category_id: thirdPartyId } }); await prisma.purchaseChargeCategory.deleteMany({ where: { slug: "amend-bea-masuk" } }); });

    test("adding a third-party charge changes total but not supplier payable, so terms may stay", async () => {
        const po = await ordered({ terms: [{ percent_of_total: 100, due_date: due("2026-12-01") }] });
        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Bea masuk",
            charges: [{ label: "Bea Masuk", charge_type: "FIXED", fixed_amount: 750, category_slug: "amend-bea-masuk" }] });
        expect(data.supplier_payable_amount).toBe(20000);
        expect(data.total_amount).toBe(20750);
        expect(data.payment_terms?.map((term) => term.amount)).toEqual([20000]);
        expect(data.charges?.[0]).toMatchObject({ category: { slug: "amend-bea-masuk" }, billed_by: "THIRD_PARTY" });
        const audit = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po: { slug: po.slug }, type: "AMENDED" } });
        expect(audit.after).toMatchObject({ total_amount: 20750, supplier_payable_amount: 20000,
            charges: [{ label: "Bea Masuk", category_name: "Amend Bea Masuk", treatment: "LANDED_COST", billed_by: "THIRD_PARTY" }] });
    });

    test("a supplier-billed charge change without payment_terms is rejected when terms exist", async () => {
        const po = await ordered({ terms: [{ percent_of_total: 100, due_date: due("2026-12-01") }] });
        await expect(amend(po.slug, { expected_version: po.version, reason: "PPN",
            charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: 11, category_slug: LEGACY_CHARGE_CATEGORY_SLUG }] }))
            .rejects.toMatchObject({ statusCode: 400, code: "AMEND_PAYMENT_TERMS_REQUIRED" });
    });

    test("nominal terms must sum to supplier payable, not total", async () => {
        const po = await ordered({ terms: [{ percent_of_total: 100, due_date: due("2026-12-01") }] });
        await expect(amend(po.slug, { expected_version: po.version, reason: "Bea masuk + termin",
            charges: [{ label: "Bea Masuk", charge_type: "FIXED", fixed_amount: 750, category_slug: "amend-bea-masuk" }],
            payment_terms: [{ slug: po.terms[0]!.slug, amount: 20750, due_date: "2026-12-01" }] }))
            .rejects.toMatchObject({ code: "PAYMENT_TERMS_EXCEED_TOTAL" });
    });

    test("an inactive category already on this PO is accepted on a price-only amend that resends charges", async () => {
        const po = await ordered({ charges: [{ label: "Bea Masuk", charge_type: "FIXED", fixed_amount: 100, category_slug: "amend-bea-masuk" }] });
        await prisma.purchaseChargeCategory.update({ where: { id: thirdPartyId }, data: { is_active: false } });
        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Harga", items: [{ item_slug: po.items[0]!.slug, unit_price: 1100 }],
            charges: [{ label: "Bea Masuk", charge_type: "FIXED", fixed_amount: 100, category_slug: "amend-bea-masuk" }] });
        expect(data.version).toBe(po.version + 1);
    });
});
```
Import `LEGACY_CHARGE_CATEGORY_SLUG`. Run: `cd apps/api && NODE_ENV=test bun test src/test/purchase/po/amend` → FAIL.

- [ ] **Step 2: `amend.utils.ts`**

Ganti dua pesan error sesuai Step 1; tambahkan komentar di atas `resolveAmendPaymentTerms`: `// totalAmount here is the supplier payable (goods + supplier-billed charges), not the cash-out total.`

- [ ] **Step 3: `amend.service.ts`**

Impor `resolveChargeCategories` dari `../po.service.js`.

Baris `chargeInputs` dan `createMany` charges sudah diubah di Task 7 Step 4 (agar compile). Lanjutkan dengan semantik:
`amounts` fallback bertambah `supplierPayableAmount: po.supplier_payable_amount, supplierPayableAmountIdr: po.supplier_payable_amount_idr, thirdPartyAmount: new Prisma.Decimal(0), thirdPartyAmountIdr: new Prisma.Decimal(0)` (hanya dipakai saat `computed === null`, nilainya tidak ditulis).

Tambah:
```ts
        const supplierPayableChanged = !amounts.supplierPayableAmount.equals(po.supplier_payable_amount) || !amounts.supplierPayableAmountIdr.equals(po.supplier_payable_amount_idr);
```
`chargesChanged` — tambahkan perbandingan `|| old.category_id !== charge.categoryId || old.treatment !== charge.treatment || old.billed_by !== charge.billedBy`.

Guard termin: `if (supplierPayableChanged && body.payment_terms === undefined && existingTerms.length > 0) throw new BadRequestError("Tagihan supplier berubah; susunan termin pembayaran wajib dikirim", "AMEND_PAYMENT_TERMS_REQUIRED");`

`resolveAmendPaymentTerms({ totalAmount: amounts.supplierPayableAmount, totalAmountIdr: amounts.supplierPayableAmountIdr, ... })`.

`createMany` charges bertambah `category_id: charge.categoryId, treatment: charge.treatment, billed_by: charge.billedBy`.

`updateMany.data` bertambah `supplier_payable_amount: amounts.supplierPayableAmount, supplier_payable_amount_idr: amounts.supplierPayableAmountIdr`.

Audit: `hasMoney` tambah `|| supplierPayableChanged`. Parameter `charges` di `side(...)` bertipe `Array<{ label; charge_type; percent_value: number | null; amount: number; category_name: string; treatment: PurchaseChargeTreatment; billed_by: PurchaseChargeBilledBy }>`; `totals` bertambah `supplierPayable`, `supplierPayableIdr`; spread total menjadi
```ts
                ...(totalChanged || supplierPayableChanged ? { subtotal_amount: totals.subtotal.toNumber(), total_amount: totals.total.toNumber(), total_amount_idr: totals.totalIdr.toNumber(),
                    supplier_payable_amount: totals.supplierPayable.toNumber(), supplier_payable_amount_idr: totals.supplierPayableIdr.toNumber() } : {}),
```
Untuk `before`, nama kategori lama diambil sekali: `const categoryNames = new Map((await tx.purchaseChargeCategory.findMany({ where: { id: { in: [...new Set([...chargeRows.map((row) => row.category_id), ...amounts.resolvedCharges.map((charge) => charge.categoryId)])] } }, select: { id: true, name: true } })).map((row) => [row.id, row.name]));` lalu `category_name: categoryNames.get(row.category_id) ?? ""`.

`parts` activity: tambah `supplierPayableChanged && !totalChanged ? null : null` tidak perlu; cukup pertahankan.

Run: `cd apps/api && NODE_ENV=test bun test src/test/purchase/po/amend` → PASS.

- [ ] **Step 4: Typecheck + commit**

Run: `cd apps/api && bun run typecheck` → exit 0.
```bash
TURBO_CONCURRENCY=1 git add apps/api/src/modules/application/purchase/po/amend apps/api/src/test/purchase/po/amend
TURBO_CONCURRENCY=1 git commit -m "feat(api): amend PO terms against supplier payable with charge categories

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

### Task 9: Verifikasi candidates, gate backend

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts` (±382)
- Verifikasi: seluruh suite purchase + master; security review; code review

**REQUIRED SKILL:** `backend-service`, `backend-security-review`, `backend-code-review`, `verification-before-completion`

**Verification:** `cd apps/api && bun run gate && NODE_ENV=test bun test src/test/purchase src/test/master` → PASS.

- [ ] **Step 1: Mapping replace di candidates**

Mapping `category_slug` sudah dilakukan di Task 4 Step 4b. Verifikasi saja: `NODE_ENV=test bun test src/test/purchase/po/candidates` → PASS, dan pastikan add-to-draft dengan draft yang memakai kategori nonaktif tetap diterima (kategori sudah dipakai PO itu, §4.2).

- [ ] **Step 2: Typecheck + suite backend untuk scope ini**

Run: `cd apps/api && bun run typecheck` → exit 0.
Run: `cd apps/api && NODE_ENV=test bun test src/test/purchase src/test/master`
Expected: PASS. Catat jumlah test di Verification Ledger (slot DB test: owner = executor Task 9).

- [ ] **Step 3: Security review**

Gate tetap: berhenti setelah temuan dipresentasikan, menunggu go-ahead (FULL maupun STEP-BY-STEP). Invoke skill `backend-security-review` atas `master/charge-category/**`, `po.service.ts` (resolveChargeCategories), `amend.service.ts`. Fokus: permission per route, validasi slug (tidak ada interpolasi raw), 409 FK, tidak ada data kategori nonaktif bocor ke PO baru. Tulis bukti ke `docs/superpowers/reviews/2026-10-14-po-charge-category-security-evidence.md` (format README folder itu: `Skills`, `Scope`, `Findings`, `Remediation`, `Re-review`, `Status: PASS`); bagian frontend ditambahkan di Task 16 pada file yang sama.

- [ ] **Step 4: Review backend (spec-compliance dulu, lalu code-quality)**

Gate tetap kedua. Pertama, periksa kepatuhan terhadap spec §4, §6, §7 (AC §12 nomor 1–5b yang menyangkut BE) dan perbaiki gap. Lalu invoke `backend-code-review` untuk diff BE branch ini. Perbaiki temuan; rerun test terdampak.

- [ ] **Step 5: Gate + commit**

Run: `cd apps/api && bun run check` → exit 0.
```bash
TURBO_CONCURRENCY=1 git add -A apps/api docs/superpowers/reviews
TURBO_CONCURRENCY=1 git commit -m "fix(api): carry charge category slug through candidate replace

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

## Phase 3B — Frontend Track (mulai setelah Task 4, paralel dengan 3A)

### Task 10: Data layer master Jenis Biaya (service, queries, hooks, picker, labels)

**Files:**
- Create: `apps/web/src/features/master/charge-category/charge-category.service.ts`
- Create: `apps/web/src/features/master/charge-category/charge-category.queries.ts`
- Create: `apps/web/src/features/master/charge-category/charge-category.labels.ts`
- Create: `apps/web/src/features/master/charge-category/use.charge-category.ts`
- Create: `apps/web/src/features/master/charge-category/use.charge-category-picker.ts`
- Create: `apps/web/src/test/master/charge-category/charge-category.service.test.ts`, `charge-category.queries.test.ts`, `use.charge-category-picker.test.tsx`

**REQUIRED SKILL:** `feature-context-load` (entry track FE: catat neighbor `features/master/unit`, kontrak Task 3–4, ownership di Verification Ledger), `frontend-dev-flow`, `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`, `frontend-testing`, `frontend-type-safety`

**Verification:** `cd apps/web && bun run test:logic -- src/test/master/charge-category` → PASS; `bun run typecheck` → exit 0.

- [ ] **Step 1: Test service + queries (RED)**

`charge-category.service.test.ts`:
```ts
import { beforeEach, describe, expect, test, vi, type Mock } from "vitest";
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
import { apiFetch } from "@/lib/api";
import * as service from "@/features/master/charge-category/charge-category.service";

const apiFetchMock = apiFetch as Mock<typeof apiFetch>;
beforeEach(() => apiFetchMock.mockReset());

describe("charge-category.service", () => {
    test("list passes query as searchParams", async () => {
        apiFetchMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 20, query: {} });
        await service.list({ is_active: true, take: 500 });
        expect(apiFetchMock).toHaveBeenCalledWith("/master/charge-category", { searchParams: { is_active: true, take: 500 } });
    });
    test("create posts JSON and update puts partial body", async () => {
        apiFetchMock.mockResolvedValue({});
        await service.create({ name: "Freight", treatment: "LANDED_COST", billed_by: "THIRD_PARTY" });
        expect(apiFetchMock).toHaveBeenCalledWith("/master/charge-category", { method: "POST", json: { name: "Freight", treatment: "LANDED_COST", billed_by: "THIRD_PARTY" } });
        await service.update(7, { is_active: false });
        expect(apiFetchMock).toHaveBeenCalledWith("/master/charge-category/7", { method: "PUT", json: { is_active: false } });
    });
    test("remove deletes by id", async () => {
        apiFetchMock.mockResolvedValue({ deleted: 1 });
        await expect(service.remove(7)).resolves.toEqual({ deleted: 1 });
        expect(apiFetchMock).toHaveBeenCalledWith("/master/charge-category/7", { method: "DELETE" });
    });
});
```
`charge-category.queries.test.ts`:
```ts
import { describe, expect, test } from "vitest";
import { chargeCategoryQueries } from "@/features/master/charge-category/charge-category.queries";

describe("chargeCategoryQueries", () => {
    test("keys are namespaced and include params", () => {
        expect(chargeCategoryQueries.list({ is_active: true }).queryKey).toEqual(["master.charge-category", { is_active: true }]);
        expect(chargeCategoryQueries.detail(3).queryKey).toEqual(["master.charge-category", 3]);
    });
});
```
Run: `cd apps/web && bun run test:logic -- src/test/master/charge-category` → FAIL.

- [ ] **Step 2: Service, queries, labels (GREEN)**

`charge-category.service.ts`:
```ts
import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type { QueryChargeCategoryDTO, RequestChargeCategoryDTO, ResponseChargeCategoryDTO } from "@erp/shared/master/charge-category/charge-category.schema";

const BASE = "/master/charge-category";

export const list = (params: QueryChargeCategoryDTO = {}): Promise<PaginatedResponse<ResponseChargeCategoryDTO, QueryChargeCategoryDTO>> =>
    apiFetch<PaginatedResponse<ResponseChargeCategoryDTO, QueryChargeCategoryDTO>>(BASE, { searchParams: params });
export const detail = (id: number): Promise<ResponseChargeCategoryDTO> => apiFetch<ResponseChargeCategoryDTO>(`${BASE}/${id}`);
export const create = (body: RequestChargeCategoryDTO): Promise<ResponseChargeCategoryDTO> => apiFetch<ResponseChargeCategoryDTO>(BASE, { method: "POST", json: body });
export const update = (id: number, body: Partial<RequestChargeCategoryDTO>): Promise<ResponseChargeCategoryDTO> => apiFetch<ResponseChargeCategoryDTO>(`${BASE}/${id}`, { method: "PUT", json: body });
export const remove = (id: number): Promise<{ deleted: number }> => apiFetch<{ deleted: number }>(`${BASE}/${id}`, { method: "DELETE" });
```
`charge-category.queries.ts`:
```ts
import { queryOptions } from "@tanstack/react-query";
import * as service from "./charge-category.service";
import type { QueryChargeCategoryDTO } from "@erp/shared/master/charge-category/charge-category.schema";

export const CHARGE_CATEGORY_KEY = "master.charge-category";
export const chargeCategoryQueries = {
    list: (params: QueryChargeCategoryDTO) => queryOptions({ queryKey: [CHARGE_CATEGORY_KEY, params], queryFn: () => service.list(params) }),
    detail: (id: number) => queryOptions({ queryKey: [CHARGE_CATEGORY_KEY, id], queryFn: () => service.detail(id) }),
};
```
`charge-category.labels.ts` (konstanta UI, bukan schema):
```ts
import type { PurchaseChargeBilledByDTO, PurchaseChargeTreatmentDTO } from "@erp/shared";

export const CHARGE_TREATMENT_LABELS: Record<PurchaseChargeTreatmentDTO, { label: string; description: string }> = {
    LANDED_COST: { label: "Landed cost", description: "Masuk harga pokok barang (freight, bea masuk, asuransi)" },
    INPUT_VAT: { label: "PPN masukan", description: "Pajak yang bisa dikreditkan, tidak masuk harga pokok" },
    PREPAID_TAX: { label: "Pajak dibayar di muka", description: "Misal PPh 22 impor; aset pajak, tidak masuk harga pokok" },
    PERIOD_EXPENSE: { label: "Beban periode", description: "Biaya operasional, dibebankan langsung" },
};
export const CHARGE_BILLED_BY_LABELS: Record<PurchaseChargeBilledByDTO, { label: string; description: string }> = {
    SUPPLIER: { label: "Supplier", description: "Masuk tagihan supplier dan basis termin pembayaran" },
    THIRD_PARTY: { label: "Pihak ketiga", description: "Dibayar ke forwarder/DJBC; tidak masuk termin supplier" },
};
```
Run test → PASS.

- [ ] **Step 3: Test hooks + picker (RED)**

`use.charge-category-picker.test.tsx`:
```tsx
// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
const listMock = vi.fn().mockResolvedValue({ items: [
    { id: 1, slug: "freight", name: "Freight", treatment: "LANDED_COST", billed_by: "THIRD_PARTY", default_charge_type: "FIXED", default_percent_value: null, is_active: true, is_system: false, created_at: new Date(), updated_at: new Date() },
    { id: 3, slug: "legacy-other", name: "Biaya lain (legacy)", treatment: "LANDED_COST", billed_by: "SUPPLIER", default_charge_type: null, default_percent_value: null, is_active: true, is_system: true, created_at: new Date(), updated_at: new Date() },
], total: 2, page: 1, take: 500, query: {} });
vi.mock("@/features/master/charge-category/charge-category.service", () => ({ list: (...args: unknown[]) => listMock(...args) }));
import { useChargeCategorySelector } from "@/features/master/charge-category/use.charge-category-picker";

const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;

describe("useChargeCategorySelector", () => {
    test("fetches active categories only and appends the PO's own categories from its charge rows", async () => {
        const { result } = renderHook(() => useChargeCategorySelector({ extraOptions: [{ slug: "retired", name: "Retired", treatment: "INPUT_VAT", billed_by: "SUPPLIER" }] }), { wrapper });
        await waitFor(() => expect(result.current.options.length).toBe(3));
        expect(listMock).toHaveBeenCalledWith({ is_active: true, sortBy: "name", sortOrder: "asc", take: 500 });
        expect(result.current.options.map((option) => option.value)).toEqual(["freight", "legacy-other", "retired"]);
        expect(result.current.options[0]?.description).toBe("Landed cost · Pihak ketiga");
        expect(result.current.bySlug.get("retired")?.billed_by).toBe("SUPPLIER");
    });
    test("does not duplicate an active category that the PO also carries", async () => {
        const { result } = renderHook(() => useChargeCategorySelector({ extraOptions: [{ slug: "freight", name: "Freight", treatment: "LANDED_COST", billed_by: "THIRD_PARTY" }] }), { wrapper });
        await waitFor(() => expect(result.current.options.length).toBe(2));
    });
});
```
Mock `list` di test ini hanya mengembalikan dua baris aktif (`freight`, `legacy-other`), karena server sudah memfilter `is_active: true`; simpan referensi mock sebagai `listMock` (`vi.fn()` yang diekspor dari `vi.mock`) untuk asersi argumen.

Run → FAIL.

- [ ] **Step 4: Hooks (GREEN)**

`use.charge-category-picker.ts`:
```ts
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { chargeCategoryQueries } from "./charge-category.queries";
import { CHARGE_BILLED_BY_LABELS, CHARGE_TREATMENT_LABELS } from "./charge-category.labels";
import type { ResponseChargeCategoryDTO } from "@erp/shared/master/charge-category/charge-category.schema";
import type { PurchaseChargeBilledByDTO, PurchaseChargeTreatmentDTO } from "@erp/shared";

export type ChargeCategoryOption = { value: string; label: string; description: string };

export type ChargeCategoryExtra = { slug: string; name: string; treatment: PurchaseChargeTreatmentDTO; billed_by: PurchaseChargeBilledByDTO };
type PickerCategory = Pick<ResponseChargeCategoryDTO, "slug" | "name" | "treatment" | "billed_by"> & Partial<Pick<ResponseChargeCategoryDTO, "default_charge_type" | "default_percent_value">>;

// Picker for the PO editors: active categories (sorted by name; the server caps active categories at
// 200 — ACTIVE_CHARGE_CATEGORY_LIMIT — so one page of 500 is complete) plus the categories the PO
// already carries, taken from its own charge rows, so a retired category never blocks an amend.
export function useChargeCategorySelector({ extraOptions = [] }: { extraOptions?: readonly ChargeCategoryExtra[] } = {}) {
    const query = useQuery({ ...chargeCategoryQueries.list({ is_active: true, sortBy: "name", sortOrder: "asc", take: 500 }), staleTime: 5 * 60_000 });
    const items = useMemo<PickerCategory[]>(() => {
        const active: PickerCategory[] = query.data?.items ?? [];
        const known = new Set(active.map((item) => item.slug));
        return [...active, ...extraOptions.filter((extra) => !known.has(extra.slug))];
    }, [query.data, extraOptions]);
    const bySlug = useMemo(() => new Map<string, PickerCategory>(items.map((item) => [item.slug, item])), [items]);
    const options = useMemo<ChargeCategoryOption[]>(() => items.map((item) => ({
        value: item.slug, label: item.name,
        description: `${CHARGE_TREATMENT_LABELS[item.treatment].label} · ${CHARGE_BILLED_BY_LABELS[item.billed_by].label}`,
    })), [items]);
    return { options, bySlug, isLoading: query.isLoading, error: query.error };
}
```
Impor `PurchaseChargeBilledByDTO`, `PurchaseChargeTreatmentDTO` dari `@erp/shared`.

`use.charge-category.ts` — salin struktur `use.unit.ts`: `useChargeCategory(params?, id?)`, `useFormChargeCategory()` (`create`, `update` dengan generic `<ResponseChargeCategoryDTO, ApiClientError, RequestChargeCategoryDTO>` / `<ResponseChargeCategoryDTO, ApiClientError, { id: number; body: Partial<RequestChargeCategoryDTO> }>`), `useActionChargeCategory()` (`remove` `<{ deleted: number }, ApiClientError, number>` dengan `onError` → `errorAtom`), `useChargeCategoryTableState()` (ROUTE_ID `/(application)/master/charge-category/`, ROUTE_PATH `/master/charge-category/`, sort default `name`, parse via `QueryChargeCategorySchema`), `useChargeCategoryQuery(params)`. Invalidasi: `qc.invalidateQueries({ queryKey: [CHARGE_CATEGORY_KEY], type: "all" })`. Notifikasi: "Jenis Biaya PO".

Run: `cd apps/web && bun run test:logic -- src/test/master/charge-category && bun run typecheck` → PASS / exit 0.

- [ ] **Step 5: Commit**

```bash
TURBO_CONCURRENCY=1 git add apps/web/src/features/master/charge-category apps/web/src/test/master/charge-category
TURBO_CONCURRENCY=1 git commit -m "feat(web): add charge category data layer and picker hook

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

### Task 11: Halaman master Jenis Biaya (route, tabel, dialog, sidebar)

**Files:**
- Create: `apps/web/src/features/master/charge-category/charge-category.form.schema.ts`, `components/index.tsx`, `components/table/columns.tsx`, `components/charge-category-form-dialog.tsx`
- Create: `apps/web/src/test/master/charge-category/charge-category.form.test.ts`
- Create: `apps/web/src/app/(application)/master/charge-category/index.tsx`
- Modify: `apps/web/src/components/layout/sidebar.config.ts`
- Create: `docs/superpowers/verification/2026-10-14-po-charge-category-ui-verification.md` (bagian master)

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-dev-flow`, `frontend-schema-dto`, `frontend-testing`, `rbac-permissions`, `frontend-type-safety`

**Verification:** `cd apps/web && bun run test:logic -- src/test/master/charge-category && bun run typecheck` → PASS / exit 0; bukti browser: list, tambah dengan persen default, edit kategori PERCENT lalu ganti ke FIXED dan ke "Tanpa default" (submit berhasil, persen tersimpan null), nonaktifkan, baris legacy terkunci, 403 tanpa permission (via role tanpa key).

- [ ] **Step 1: Route**

`app/(application)/master/charge-category/index.tsx` — salin `master/unit/index.tsx`, ganti: `requirePermission(context.store, PERMISSIONS.master.chargeCategoryRead)`, `QueryChargeCategorySchema`, `chargeCategoryQueries.list(deps.search)`, komponen `ChargeCategoryList`.

- [ ] **Step 2: Kolom tabel**

`components/table/columns.tsx` — `ChargeCategoryColumns(props)` dengan kolom: `name` (sortable), `treatment` (`Badge variant="outline"` teks `CHARGE_TREATMENT_LABELS[x].label`), `billed_by` (Badge; `THIRD_PARTY` memakai kelas `border-warning/25 bg-warning/10 text-warning`), `default` (`"Persen 11%"` / `"Nominal"` / `"—"`), `is_active` (Badge "Aktif"/"Nonaktif"), `actions` (Edit via `Can perm={PERMISSIONS.master.chargeCategoryUpdate}`; Hapus via `Can perm={PERMISSIONS.master.chargeCategoryDelete}` + `ConfirmDialog`, **disabled** bila `row.original.is_system`, dengan badge "Sistem" di kolom nama). Deskripsi konfirmasi: `Hapus jenis biaya "${name}"? Ditolak jika sudah dipakai PO; gunakan Nonaktifkan bila ingin memensiunkan.`

- [ ] **Step 3: Dialog form**

Form tidak boleh memakai resolver schema wire langsung: `InputForm` menghasilkan string dan opsi "Tanpa default" bukan anggota enum (Codex F6). Buat `features/master/charge-category/charge-category.form.schema.ts` (`.extend()` dari base shared, F005 terpenuhi) dan konverter murni dengan test.

`charge-category.form.schema.ts`:
```ts
import { z } from "zod";
import { RequestChargeCategoryBaseSchema, type RequestChargeCategoryDTO } from "@erp/shared/master/charge-category/charge-category.schema";

export const ChargeCategoryFormSchema = RequestChargeCategoryBaseSchema.extend({
    default_charge_type: z.enum(["", "PERCENT", "FIXED"]),
    default_percent_value: z.string().trim(),
}).superRefine((value, ctx) => {
    // Only PERCENT validates the percent text; a stale hidden value under FIXED/"" is ignored by the converter.
    if (value.default_charge_type === "PERCENT") {
        const percent = Number(value.default_percent_value.replace(",", "."));
        if (value.default_percent_value === "" || !Number.isFinite(percent) || percent < 0.01 || percent > 100) {
            ctx.addIssue({ code: "custom", path: ["default_percent_value"], message: "Persentase 0,01–100" });
        }
    }
});
export type ChargeCategoryFormValues = z.input<typeof ChargeCategoryFormSchema>;

// Form (strings) → wire body (strict numbers/null). Called after the form schema validated the input.
export function toChargeCategoryRequest(values: ChargeCategoryFormValues): RequestChargeCategoryDTO {
    return {
        name: values.name, treatment: values.treatment, billed_by: values.billed_by, is_active: values.is_active ?? true,
        default_charge_type: values.default_charge_type === "" ? null : values.default_charge_type,
        default_percent_value: values.default_charge_type === "PERCENT" ? Number(values.default_percent_value.replace(",", ".")) : null,
    };
}
```
Test `apps/web/src/test/master/charge-category/charge-category.form.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { ChargeCategoryFormSchema, toChargeCategoryRequest } from "@/features/master/charge-category/charge-category.form.schema";

const base = { name: "PPN Lokal", treatment: "INPUT_VAT" as const, billed_by: "SUPPLIER" as const, is_active: true };
describe("charge category form", () => {
    it("maps a percent default typed as text to a number", () => {
        const parsed = ChargeCategoryFormSchema.parse({ ...base, default_charge_type: "PERCENT", default_percent_value: "11,5" });
        expect(toChargeCategoryRequest(parsed)).toEqual({ ...base, default_charge_type: "PERCENT", default_percent_value: 11.5 });
    });
    it("maps 'Tanpa default' to null/null", () => {
        const parsed = ChargeCategoryFormSchema.parse({ ...base, default_charge_type: "", default_percent_value: "" });
        expect(toChargeCategoryRequest(parsed)).toMatchObject({ default_charge_type: null, default_percent_value: null });
    });
    it("PERCENT → FIXED with a stale hidden percent still submits with percent null", () => {
        const parsed = ChargeCategoryFormSchema.parse({ ...base, default_charge_type: "FIXED", default_percent_value: "11" });
        expect(toChargeCategoryRequest(parsed)).toMatchObject({ default_charge_type: "FIXED", default_percent_value: null });
    });
    it("rejects an empty or out-of-range percent only when the type is PERCENT", () => {
        expect(ChargeCategoryFormSchema.safeParse({ ...base, default_charge_type: "PERCENT", default_percent_value: "" }).success).toBe(false);
        expect(ChargeCategoryFormSchema.safeParse({ ...base, default_charge_type: "PERCENT", default_percent_value: "150" }).success).toBe(false);
    });
});
```
Run: `cd apps/web && bun run test:logic -- src/test/master/charge-category/charge-category.form.test.ts` → RED lalu GREEN.

`components/charge-category-form-dialog.tsx` — pola `unit-form-dialog.tsx` dengan `useForm<ChargeCategoryFormValues>({ resolver: zodResolver(ChargeCategoryFormSchema), defaultValues: { name: "", treatment: "LANDED_COST", billed_by: "THIRD_PARTY", default_charge_type: "", default_percent_value: "", is_active: true } })`; saat edit, `form.reset({ ...row, default_charge_type: row.default_charge_type ?? "", default_percent_value: row.default_percent_value === null ? "" : String(row.default_percent_value) })`. Field:
- `InputForm` nama (read-only bila `is_system`).
- `SelectForm` perlakuan: options dari `CHARGE_TREATMENT_LABELS` (`{ value, label, description }`), disabled bila `is_system`.
- `SelectForm` ditagih oleh: dari `CHARGE_BILLED_BY_LABELS`, disabled bila `is_system`.
- `SelectForm` default tipe: `[{ value: "", label: "Tanpa default" }, { value: "PERCENT", label: "Persentase" }, { value: "FIXED", label: "Nominal" }]`, dengan `onValueChange={(type) => { if (type !== "PERCENT") form.setValue("default_percent_value", ""); }}` agar nilai tersembunyi tidak tertinggal (konverter juga mengabaikannya — dua lapis).
- `InputForm` default persen (`inputMode="decimal"`, `numberAsString`, hanya tampil bila default tipe PERCENT).
- `CheckboxForm` "Aktif".
Submit: `const body = toChargeCategoryRequest(values)` lalu `create.mutateAsync(body)` / `update.mutateAsync({ id, body })`, error via `handleApiFormError(e, form.setError)`.

- [ ] **Step 4: Halaman list**

`components/index.tsx` — `ChargeCategoryList()` meniru `UnitList`: `usePageTitle("Jenis Biaya PO")`, judul "Jenis Biaya PO", subjudul "Perlakuan akuntansi dan pihak penagih untuk biaya tambahan Purchase Order.", tombol Tambah dalam `Can perm={PERMISSIONS.master.chargeCategoryCreate}`, filter `SelectForm`-less: dua tombol toggle "Semua / Aktif" memakai `Button variant` (bukan native), memanggil `table.patch({ is_active: ... })`. Komponen ≤ 400 baris.

- [ ] **Step 5: Sidebar**

`sidebar.config.ts` — setelah entri "Satuan UOM" tambah:
```ts
          {
            title: "Jenis Biaya PO",
            url: "/master/charge-category",
            icon: Database,
            perm: PERMISSIONS.master.chargeCategoryRead,
          },
```

- [ ] **Step 6: Typecheck + bukti browser**

Run: `cd apps/web && bun run typecheck && bun run check` → exit 0.
Jalankan `bun run dev` (apps/web) dengan API dev; buka `/master/charge-category`: catat di `docs/superpowers/verification/2026-10-14-po-charge-category-ui-verification.md` — screenshot/observasi list, tambah "Asuransi Impor" (landed, pihak ketiga), edit ke nonaktif, baris legacy menampilkan badge Sistem dan tombol hapus disabled, hapus kategori baru berhasil, hapus kategori terpakai → toast 409 (gunakan kategori yang sudah dipakai PO di DB dev bila ada, atau catat "tidak tersedia di dev"), keadaan loading/empty, responsif 375px, fokus keyboard pada dialog. Bila browser tidak tersedia, tulis itu secara eksplisit.

- [ ] **Step 7: Commit**

```bash
TURBO_CONCURRENCY=1 git add "apps/web/src/app/(application)/master/charge-category" apps/web/src/features/master/charge-category apps/web/src/components/layout/sidebar.config.ts docs/superpowers/verification
TURBO_CONCURRENCY=1 git commit -m "feat(web): add charge category master page

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

### Task 12: Editor draft — jenis per charge, payload, ringkasan scope

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/form/po.form.schema.ts`, `po-editor-defaults.ts`, `po-form-payload.ts`, `po-charges-editor.tsx`, `po-subform-drawer.tsx`, `po-editor.tsx`
- Create: `apps/web/src/features/purchase/po/components/form/po-charge-category-select.tsx`
- Create: `apps/web/src/features/purchase/po/components/po-charge-scope-summary.tsx`
- Create: `apps/web/src/features/purchase/po/po-charge-scope.ts`
- Modify tests: `apps/web/src/test/purchase/po/po-form-currency.test.ts`, `components/po-charges-editor.test.tsx`; Create: `apps/web/src/test/purchase/po/po-charge-scope.test.ts`

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-schema-dto`, `frontend-testing`, `frontend-type-safety`, `component-refactoring` (jika `po-subform-drawer.tsx` melewati 400 baris)

**Verification:** `cd apps/web && bun run test:logic -- src/test/purchase/po/po-charge-scope.test.ts src/test/purchase/po/po-form-currency.test.ts && bun run test:ui -- src/test/purchase/po/components/po-charges-editor.test.tsx` → PASS.

- [ ] **Step 1: Logika scope murni (RED → GREEN)**

`po-charge-scope.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { summarizeChargeScopes } from "@/features/purchase/po/po-charge-scope";

describe("summarizeChargeScopes", () => {
    it("splits supplier payable and third party with server rounding", () => {
        expect(summarizeChargeScopes(10000, [
            { charge_type: "PERCENT", percent_value: 11, billed_by: "SUPPLIER" },
            { charge_type: "FIXED", fixed_amount: 500, billed_by: "THIRD_PARTY" },
        ], 2200)).toEqual({ subtotal: 10000, supplierPayable: 11100, thirdParty: 500, total: 11600, subtotalIdr: 22000000, supplierPayableIdr: 24420000, thirdPartyIdr: 1100000, totalIdr: 25520000 });
    });
    it("treats a charge without billed_by as supplier-billed (unknown category yet)", () => {
        expect(summarizeChargeScopes(100, [{ charge_type: "FIXED", fixed_amount: 5 }], 1).supplierPayable).toBe(105);
    });
});
```
`po-charge-scope.ts`:
```ts
import type { PurchaseChargeBilledByDTO } from "@erp/shared";
import { round2 } from "./po-amend-calc";

export type ScopeCharge = { charge_type: "PERCENT" | "FIXED"; percent_value?: number; fixed_amount?: number; billed_by?: PurchaseChargeBilledByDTO };
export type ChargeScopes = { subtotal: number; supplierPayable: number; thirdParty: number; total: number; subtotalIdr: number; supplierPayableIdr: number; thirdPartyIdr: number; totalIdr: number };

// Preview only; mirrors calculatePurchaseOrderTotals (subtotal rounded once, each charge rounded, IDR per part).
export function summarizeChargeScopes(subtotalRaw: number, charges: readonly ScopeCharge[], rate: number): ChargeScopes {
    const subtotal = round2(subtotalRaw);
    const amounts = charges.map((charge) => ({
        amount: round2(charge.charge_type === "PERCENT" ? subtotal * (charge.percent_value ?? 0) / 100 : charge.fixed_amount ?? 0),
        thirdParty: charge.billed_by === "THIRD_PARTY",
    }));
    const sum = (rows: typeof amounts) => round2(rows.reduce((total, row) => total + row.amount, 0));
    const sumIdr = (rows: typeof amounts) => round2(rows.reduce((total, row) => total + round2(row.amount * rate), 0));
    const supplier = amounts.filter((row) => !row.thirdParty);
    const third = amounts.filter((row) => row.thirdParty);
    const subtotalIdr = round2(subtotal * rate);
    return {
        subtotal, supplierPayable: round2(subtotal + sum(supplier)), thirdParty: sum(third), total: round2(subtotal + sum(amounts)),
        subtotalIdr, supplierPayableIdr: round2(subtotalIdr + sumIdr(supplier)), thirdPartyIdr: sumIdr(third), totalIdr: round2(subtotalIdr + sumIdr(amounts)),
    };
}
```
Run → PASS.

- [ ] **Step 2: Form schema, defaults, payload**

`po.form.schema.ts`, `po-editor-defaults.ts`, `po-form-payload.ts`, `po-subform-drawer.tsx` `toChargesPayload`: passthrough `category_slug` sudah di Task 4 Step 4d. Di sini hanya verifikasi dan test berikut.
Test `po-form-currency.test.ts`: tambah kasus
```ts
    it("sends category_slug on every charge", () => {
        const parsed = PurchaseOrderFormSchema.parse({ ...base, items: [{ ...base.items[0], override_reason: "Harga USD" }], charges: [{ label: "Freight", charge_type: "FIXED", percent_value: "", fixed_amount: "10", category_slug: "freight" }] });
        expect(toPurchaseOrderRequest(parsed).charges).toEqual([{ label: "Freight", charge_type: "FIXED", fixed_amount: 10, category_slug: "freight" }]);
    });
```
Run: `bun run test:logic -- src/test/purchase/po/po-form-currency.test.ts` → PASS.

- [ ] **Step 3: Komponen picker jenis**

`components/form/po-charge-category-select.tsx`:
```tsx
import { SelectForm } from "@/components/ui/form/select";
import type { Control, FieldValues, Path } from "react-hook-form";
import type { ChargeCategoryOption } from "@/features/master/charge-category/use.charge-category-picker";

export function PoChargeCategorySelect<T extends FieldValues>({ name, control, options, isLoading, error, onValueChange, label = "Jenis biaya" }: {
    name: Path<T>; control: Control<T>; options: ChargeCategoryOption[]; isLoading: boolean; error?: { message?: string }; onValueChange?: (slug: string) => void; label?: string;
}) {
    return <SelectForm name={name} control={control} label={label} placeholder="Pilih jenis" options={options} isLoading={isLoading} canSearching error={error} onValueChange={onValueChange} />;
}
```
`SelectForm.control` bertipe `any` di komponen bersama (pre-existing); wrapper ini memberi tipe `Control<T>` di sisi fitur sehingga F001 terpenuhi di `src/features/**`.

- [ ] **Step 4: Komponen ringkasan scope**

`components/po-charge-scope-summary.tsx`:
```tsx
import { Card, CardContent } from "@/components/ui/card";
import { InfoField } from "@/components/ui/info-field";
import { formatCurrencyAmount, formatIdr } from "@/lib/utils";
import type { SupplierCurrencyDTO } from "@erp/shared";
import type { ChargeScopes } from "../po-charge-scope";

export function PoChargeScopeSummary({ scopes, currency }: { scopes: ChargeScopes; currency: SupplierCurrencyDTO }) {
    const row = (label: string, amount: number, idr: number) => <InfoField label={label} className="min-w-0">
        <span className="tabular-nums">{formatCurrencyAmount(amount, currency)}{currency !== "IDR" && <span className="ml-1 text-muted-foreground">({formatIdr(idr)})</span>}</span>
    </InfoField>;
    return <Card className="py-0 rounded-md border-border bg-muted/30 shadow-none" aria-label="Ringkasan scope biaya"><CardContent className="grid gap-3 p-4 sm:grid-cols-3">
        {row("Tagihan supplier", scopes.supplierPayable, scopes.supplierPayableIdr)}
        {row("Pihak ketiga", scopes.thirdParty, scopes.thirdPartyIdr)}
        {row("Total kas keluar", scopes.total, scopes.totalIdr)}
    </CardContent></Card>;
}
```

- [ ] **Step 5: Editor charges draft + subform drawer**

`po-charges-editor.tsx`: props bertambah `rate: number` (1 untuk IDR; `masterRate ?? 1` dari editor) dan `knownCategories: readonly ChargeCategoryExtra[]` (dari `initial?.charges`: `{ slug: c.category.slug, name: c.category.name, treatment: c.treatment, billed_by: c.billed_by }`). Panggil `const picker = useChargeCategorySelector({ extraOptions: knownCategories })`. Grid baris menjadi `sm:grid-cols-[180px_minmax(0,1fr)_140px_120px_auto]` dengan `PoChargeCategorySelect` di kolom pertama (`name={\`charges.${index}.category_slug\`}`), `onValueChange={(slug) => { const cat = picker.bySlug.get(slug); if (!cat) return; if (!row?.label) setValue(\`charges.${index}.label\`, cat.name); if (cat.default_charge_type) { setValue(\`charges.${index}.charge_type\`, cat.default_charge_type); setValue(\`charges.${index}.percent_value\`, cat.default_charge_type === "PERCENT" && cat.default_percent_value !== null ? String(cat.default_percent_value) : ""); setValue(\`charges.${index}.fixed_amount\`, ""); } }}`. Di bawah daftar: `<PoChargeScopeSummary scopes={summarizeChargeScopes(subtotal, charges.map((c) => ({ charge_type: c.charge_type, percent_value: numeric(c.percent_value), fixed_amount: numeric(c.fixed_amount), billed_by: picker.bySlug.get(c.category_slug)?.billed_by })), rate)} currency={currency} />`. `po-editor.tsx`: teruskan `rate={masterRate ?? 1}` dan `knownCategories` (memo dari `initial?.charges`).

`po-subform-drawer.tsx` `ChargesFields`: tambahan yang sama (picker + summary). Bila file melewati 400 baris, ekstrak `ChargesFields` ke `po-subform-charges-fields.tsx` (skill `component-refactoring`).

Test `po-charges-editor.test.tsx`: mock `@/features/master/charge-category/charge-category.service` seperti Task 10 Step 3, bungkus `Harness` dengan `QueryClientProvider`, tambah props `rate={1} knownCategories={[]}`; tambah asersi `expect(await screen.findByText("Tagihan supplier")).toBeDefined()`.

Run: `cd apps/web && bun run test:ui -- src/test/purchase/po/components/po-charges-editor.test.tsx && bun run typecheck` → PASS.

- [ ] **Step 6: Bukti browser + commit**

Catat di file verifikasi: editor draft menampilkan picker, memilih "PPN Lokal 11%" mengisi label dan persen, ringkasan tiga angka berubah, drawer "Kelola Biaya" sama.
```bash
TURBO_CONCURRENCY=1 git add apps/web/src/features/purchase/po apps/web/src/test/purchase/po docs/superpowers/verification
TURBO_CONCURRENCY=1 git commit -m "feat(web): choose a charge category per PO charge in the draft editor

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

### Task 13: Logika amend — kalkulasi scope, payload, state drawer

**Files:**
- Modify: `apps/web/src/features/purchase/po/po-amend-calc.ts`, `po-amend-payload.ts`, `components/actions/amend-form.ts`, `components/actions/use-amend-drawer-state.ts`
- Modify tests: `po-amend-calc.test.ts`, `po-amend-payload.test.ts`, `amend-form.test.ts`, `use-amend-drawer-state.test.ts`, `fixtures.ts`

**REQUIRED SKILL:** `frontend-query-hooks`, `frontend-testing`, `frontend-type-safety`

**Verification:** `cd apps/web && bun run test:logic -- src/test/purchase/po` → PASS.

- [ ] **Step 1: Fixture FE sudah di Task 4 Step 4c**

Cek sisa saja: `fullDraftPoFixture` sudah memuat `supplier_payable_amount: 50000, supplier_payable_amount_idr: 50000`. `buildPurchaseOrder.charges` seed bertambah opsional `billed_by?`, `treatment?`, `category?`; mapping: `{ slug, amount_idr: charge.amount, category: charge.category ?? { slug: "legacy-other", name: "Biaya lain (legacy)" }, treatment: charge.treatment ?? "LANDED_COST", billed_by: charge.billed_by ?? "SUPPLIER", ...charge }`. Tambah override `supplier_payable_amount?: number` yang default ke `total_amount`.

Run: `grep -rn "total_amount_idr:" apps/web/src/test --include=*.ts --include=*.tsx -l` → di setiap literal `ResponsePurchaseOrderDTO` (mis. `po.service.test.ts` `listRow`, `po.queries.test.ts`, `routes*.test.ts`) tambahkan `supplier_payable_amount`/`_idr` = `total_amount`.

- [ ] **Step 2: `po-amend-calc.ts` (RED → GREEN)**

Test tambahan di `po-amend-calc.test.ts`:
```ts
    it("splits supplier payable and third party", () => {
        const totals = calculateAmendTotals([{ effectiveQty: 10, unitPrice: 1000 }], [
            { charge_type: "PERCENT", percent_value: 10, billed_by: "SUPPLIER" }, { charge_type: "FIXED", fixed_amount: 500, billed_by: "THIRD_PARTY" },
        ], 1);
        expect(totals).toMatchObject({ subtotal: 10000, chargeTotal: 1500, supplierPayable: 11000, thirdParty: 500, total: 11500, supplierPayableIdr: 11000 });
    });
```
Perbarui test pertama (`toEqual`) menjadi `toMatchObject` dan tambahkan `billed_by: "SUPPLIER"` pada charge fixture lama.
Implementasi: `AmendCalcCharge` + `billed_by?: PurchaseChargeBilledByDTO`; `AmendTotals` + `supplierPayable`, `supplierPayableIdr`, `thirdParty`, `thirdPartyIdr`; `calculateAmendTotals` menghitungnya dengan pola `summarizeChargeScopes` (pakai fungsi itu agar tidak dobel: `const scopes = summarizeChargeScopes(subtotalRaw, charges, rate)` lalu kembalikan `{ subtotal: scopes.subtotal, chargeTotal: round2(scopes.total - scopes.subtotal), total: scopes.total, totalIdr: scopes.totalIdr, supplierPayable: scopes.supplierPayable, supplierPayableIdr: scopes.supplierPayableIdr, thirdParty: scopes.thirdParty, thirdPartyIdr: scopes.thirdPartyIdr }`). Perhatikan impor melingkar: `po-charge-scope.ts` mengimpor `round2` dari `po-amend-calc.ts`; pindahkan `round2` ke `po-charge-scope.ts` dan re-export dari `po-amend-calc.ts` (`export { round2 } from "./po-charge-scope";`) agar arah impor satu arah.

- [ ] **Step 3: `amend-form.ts` + `po-amend-payload.ts`**

`category_slug` di `AmendState.charges`, `amendStateFromDetail`, `chargesFromState`, `AmendCharge`, `chargeKey`, dan payload sudah di Task 4 Step 4d. Di sini tambahkan `billed_by?: PurchaseChargeBilledByDTO` ke element `AmendState.charges` (nama kategori untuk picker diambil dari `source.charges` di drawer, bukan disimpan di state), `amendStateFromDetail` mengisi `billed_by: charge.billed_by`, `chargesFromState` menyertakan `billed_by`. `RENDERED_FIELD` bertambah `|charges\.\d+\.(label|category_slug|percent_value|fixed_amount)` sehingga error server pada charge dipetakan ke baris drawer (index payload = index drawer karena charges dikirim utuh).

Test: `po-amend-payload.test.ts` fixture charges tambah `category_slug: "legacy-other"`; tambah kasus "category change alone sends charges"; `amend-form.test.ts` ubah asersi `amendFieldPath(["charges", 0, "label"])` menjadi `.toBe("charges.0.label")` dan tambah `["charges", 1, "category_slug"]` → `"charges.1.category_slug"`.

- [ ] **Step 4: `use-amend-drawer-state.ts`**

Basis termin: ganti `before.total`/`after.total` menjadi `before.supplierPayable`/`after.supplierPayable` di `rebalanceAmendTerms`, `rescaleAmendTerms`, `summarizeAmendTerms`. `totalChanged` tetap membandingkan total/IDR **dan** tambah `supplierPayableChanged: after.supplierPayable !== before.supplierPayable || after.supplierPayableIdr !== before.supplierPayableIdr`; kembalikan keduanya. `pricesMissing` tidak berubah. Tambah `categoriesMissing: state.charges.some((charge) => charge.category_slug === "")`.

Test `use-amend-drawer-state.test.ts`: tambah
```ts
    it("rebalances terms against supplier payable, not total, when a third-party charge is added", () => {
        const base = buildPurchaseOrder({ status: "ORDERED", items: [{ rmSlug: "a", qty: 10, price: 1 }], payment_terms: [{ percent_of_total: 100, due_date: "2026-12-01" }] });
        const { result } = renderHook(() => useAmendDrawerState({ open: true, po: base, rates }));
        act(() => result.current.patch({ charges: [{ label: "Bea Masuk", charge_type: "FIXED", value: "5", category_slug: "bea-masuk", billed_by: "THIRD_PARTY" }] }));
        expect(result.current.after.total).toBe(15);
        expect(result.current.after.supplierPayable).toBe(10);
        expect(result.current.state.terms.map((term) => term.amount)).toEqual([10]);
        expect(result.current.supplierPayableChanged).toBe(false);
        expect(result.current.totalChanged).toBe(true);
    });
```
Run: `cd apps/web && bun run test:logic -- src/test/purchase/po && bun run typecheck` → PASS.

- [ ] **Step 5: Commit**

```bash
TURBO_CONCURRENCY=1 git add apps/web/src/features/purchase/po apps/web/src/test/purchase/po
TURBO_CONCURRENCY=1 git commit -m "feat(web): compute supplier payable scopes in the PO amend logic

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

### Task 14: Drawer amend — picker jenis, ringkasan scope, payload termin

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/actions/amend-charges.tsx`, `amend-summary.tsx`, `amend-drawer.tsx`
- Modify tests: `apps/web/src/test/purchase/po/components/amend-summary.test.tsx`, `po-actions.test.tsx`

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `component-refactoring`

**Verification:** `cd apps/web && bun run test:ui -- src/test/purchase/po/components/amend-summary.test.tsx src/test/purchase/po/components/po-actions.test.tsx && bun run typecheck` → PASS; `wc -l amend-drawer.tsx` ≤ 400.

- [ ] **Step 1: `amend-charges.tsx`**

Props bertambah `picker: ReturnType<typeof useChargeCategorySelector>`. Grid `sm:grid-cols-[180px_minmax(0,1fr)_130px_120px_32px]`; kolom pertama `PoChargeCategorySelect name={\`charges.${index}.category_slug\`} control={control} options={picker.options} isLoading={picker.isLoading} onValueChange={(slug) => { const cat = picker.bySlug.get(slug); update(index, { category_slug: slug, billed_by: cat?.billed_by, ...(charge.label === "" && cat ? { label: cat.name } : {}), ...(cat?.default_charge_type ? { charge_type: cat.default_charge_type, value: cat.default_charge_type === "PERCENT" && cat.default_percent_value !== null ? String(cat.default_percent_value) : "" } : {}) }); }}`. Tombol tambah: `{ label: "", charge_type: "FIXED", value: "", category_slug: "" }`. Badge kecil "Pihak ketiga" (kelas warning) di bawah label bila `charge.billed_by === "THIRD_PARTY"`.

- [ ] **Step 2: `amend-summary.tsx`**

Baris menjadi: Subtotal, Biaya, **Tagihan supplier**, **Pihak ketiga**, Total, Total IDR. Test `amend-summary.test.tsx`: fixture `AmendTotals` ditambah `supplierPayable`, `supplierPayableIdr`, `thirdParty`, `thirdPartyIdr`; tambah asersi `screen.getByText("Tagihan supplier")`.

- [ ] **Step 3: `amend-drawer.tsx`**

`const picker = useChargeCategorySelector({ extraOptions: knownCategories })` dengan `knownCategories` memo dari `source.charges` (`{ slug: c.category.slug, name: c.category.name, treatment: c.treatment, billed_by: c.billed_by }`); teruskan ke `AmendCharges`. Guard submit: `if (categoriesMissing) return setFormError("Semua biaya wajib memilih jenis");`. `buildPurchaseOrderAmendPayload({ ..., totalChanged: supplierPayableChanged })` — termin hanya wajib dikirim bila basis termin berubah (server menolak bila tidak). Teks alert currency: "Periksa biaya nominal." tetap. Pastikan `wc -l` ≤ 400; bila lewat, pindahkan blok alert currency ke `amend-currency-notice.tsx`.

`po-actions.test.tsx`: mock service kategori seperti Task 10, bungkus render dengan `QueryClientProvider` bila belum; asersi `body.charges` (±281) tambah `category_slug: "legacy-other"`.

- [ ] **Step 4: Bukti browser + commit**

Catat: drawer amend PO ORDERED, tambah charge "Bea Masuk" pihak ketiga, ringkasan Tagihan supplier tetap, Total naik, termin tidak berubah; tambah charge supplier → termin wajib dikirim ulang (payload).
```bash
TURBO_CONCURRENCY=1 git add apps/web/src/features/purchase/po/components/actions apps/web/src/test/purchase/po/components docs/superpowers/verification
TURBO_CONCURRENCY=1 git commit -m "feat(web): pick charge categories and show supplier payable in the amend drawer

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

### Task 15: Detail PO, print, timeline, approve dialog

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/po-lines-table.tsx`, `po-detail.tsx`, `po-print.ts`, `po-timeline.tsx`, `actions/approve-dialog.tsx`
- Create: `apps/web/src/features/purchase/po/components/po-charge-breakdown-card.tsx`
- Modify tests: `components/po-timeline.test.tsx`, `components/po-print.test.ts`, `components/po-detail.test.tsx`

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `frontend-testing` (po-print.ts adalah string builder murni: TDD)

**Verification:** `cd apps/web && bun run test:ui -- src/test/purchase/po/components && bun run test:logic -- src/test/purchase/po/components/po-print.test.ts && bun run typecheck` → PASS.

- [ ] **Step 1: Print (RED → GREEN)**

Test `po-print.test.ts`: fixture `charges` (±56) tambah `category: { slug: "ppn", name: "PPN" }, treatment: "INPUT_VAT", billed_by: "SUPPLIER"` dan `supplier_payable_amount(_idr)`; tambah test:
```ts
    test("prints supplier payable as TOTAL and third-party charges in their own section", () => {
        const po = buildPurchaseOrder({ status: "ORDERED", items: [{ rmSlug: "a", qty: 1, price: 1000 }],
            charges: [{ label: "Bea Masuk", charge_type: "FIXED", percent_value: null, amount: 200, billed_by: "THIRD_PARTY", treatment: "LANDED_COST", category: { slug: "bea-masuk", name: "Bea Masuk" } }],
            supplier_payable_amount: 1000 });
        const html = renderPurchaseOrderPrintHtml({ ...po, total_amount: 1200, total_amount_idr: 1200 });
        expect(html).toContain("TOTAL TAGIHAN SUPPLIER");
        expect(html).toContain("Biaya Impor / Pihak Ketiga");
        expect(html).toContain("Rp1.000");
        expect(html.indexOf("Termin Pembayaran")).toBeLessThan(html.indexOf("Biaya Impor / Pihak Ketiga"));
    });
```
Implementasi di `po-print.ts`: `const supplierCharges = (po.charges ?? []).filter((c) => c.billed_by !== "THIRD_PARTY"); const thirdPartyCharges = (po.charges ?? []).filter((c) => c.billed_by === "THIRD_PARTY");` `chargesHtml` memakai `supplierCharges` dan kolom tambahan `<th>Jenis</th>` (`charge.category.name`); baris TOTAL: label `TOTAL TAGIHAN SUPPLIER`, nilai `po.supplier_payable_amount` (IDR `po.supplier_payable_amount_idr`); seksi baru setelah `paymentTermsHtml`:
```ts
  const thirdPartyHtml = thirdPartyCharges.length > 0
    ? `<section class="financial-section"><h2>Biaya Impor / Pihak Ketiga</h2><table><thead><tr><th>Biaya</th><th>Jenis</th><th>Jumlah</th></tr></thead><tbody>${thirdPartyCharges.map((charge) => `<tr><td>${escapeHtml(charge.label)}</td><td>${escapeHtml(charge.category.name)}</td><td class="num">${escapeHtml(formatCurrencyAmount(charge.amount, po.currency))}</td></tr>`).join("")}</tbody><tfoot><tr class="total-row"><td colspan="2" class="total-label">TOTAL PIHAK KETIGA</td><td class="num">${escapeHtml(formatCurrencyAmount(thirdPartyCharges.reduce((sum, c) => sum + c.amount, 0), po.currency))}</td></tr></tfoot></table></section>`
    : "";
```
Label termin: `Termin ${index + 1} (${escapeHtml(term.percent_of_total)}% dari tagihan supplier)`.

- [ ] **Step 2: Tabel baris (footer)**

`po-lines-table.tsx`: `totals` bertambah `supplier_payable_amount`, `supplier_payable_amount_idr`. Footer: baris charge supplier dulu, lalu baris "Tagihan supplier" (bold), lalu baris charge pihak ketiga (teks `text-warning`), lalu "Total kas keluar" (ganti label "Total PO"). `po-detail.test.tsx` ±325/352: ubah asersi `"Total PO"` → `"Total kas keluar"` dan tambah `within(footer).getByText("Tagihan supplier")`. `po-detail.tsx` ±278 meneruskan dua field baru.

- [ ] **Step 3: Kartu rincian**

`po-charge-breakdown-card.tsx`:
```tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { InfoField } from "@/components/ui/info-field";
import { formatCurrencyAmount, formatIdr } from "@/lib/utils";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

export function PoChargeBreakdownCard({ po }: { po: ResponsePurchaseOrderDTO }) {
    const breakdown = po.charge_breakdown;
    if (!breakdown) return null;
    const money = (amount: number, idr: number) => <span className="tabular-nums">{formatCurrencyAmount(amount, po.currency)}{po.currency !== "IDR" && <span className="ml-1 text-muted-foreground">({formatIdr(idr)})</span>}</span>;
    return <Card className="rounded-md border-border shadow-none">
        <CardHeader><CardTitle className="text-sm font-bold">Rincian Akuntansi</CardTitle></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <InfoField label="Tagihan supplier">{money(po.supplier_payable_amount, po.supplier_payable_amount_idr)}</InfoField>
            <InfoField label="Biaya pihak ketiga">{money(breakdown.third_party.amount, breakdown.third_party.amount_idr)}</InfoField>
            <InfoField label="Total kas keluar">{money(po.total_amount, po.total_amount_idr)}</InfoField>
            <InfoField label="Landed cost">{money(breakdown.landed_cost.amount, breakdown.landed_cost.amount_idr)}</InfoField>
            <InfoField label="PPN masukan">{money(breakdown.input_vat.amount, breakdown.input_vat.amount_idr)}</InfoField>
            <InfoField label="Pajak dibayar di muka">{money(breakdown.prepaid_tax.amount, breakdown.prepaid_tax.amount_idr)}</InfoField>
            {breakdown.period_expense.amount > 0 && <InfoField label="Beban periode">{money(breakdown.period_expense.amount, breakdown.period_expense.amount_idr)}</InfoField>}
        </CardContent>
        {termsMismatch && <CardContent className="pt-0"><Alert className="rounded-md border-warning/25 bg-warning/10 text-warning"><TriangleAlert aria-hidden="true" /><AlertDescription className="text-xs text-warning">Jumlah termin ({formatCurrencyAmount(termsTotal, po.currency)}) berbeda dari tagihan supplier. Sesuaikan lewat Amend bila PO masih ORDERED/PARTIALLY_RECEIVED dan termin lunas belum melebihi tagihan.</AlertDescription></Alert></CardContent>}
    </Card>;
}
```
dengan `const termsTotal = round2((po.payment_terms ?? []).reduce((sum, term) => sum + term.amount, 0)); const termsMismatch = (po.payment_terms ?? []).length > 0 && termsTotal !== po.supplier_payable_amount;` (impor `Alert`, `AlertDescription`, `TriangleAlert`, `round2` dari `../po-charge-scope`). Catatan ini menampilkan keadaan tersimpan setelah cancel sisa (spec §4.4) tanpa aksi.
Render di `po-detail.tsx` tepat setelah kartu "Baris PO". Jika `po-detail.tsx` melewati 400 baris, ini sudah komponen terpisah; tidak perlu refactor tambahan.

- [ ] **Step 4: Timeline**

`po-timeline.tsx` `charges()` helper: `rows.map((row) => \`${row.category_name ? \`${row.category_name}: \` : ""}${row.label} ${money(row.amount, currency)}\`)`; tipe parameter bertambah `category_name?: string`. Tambah baris setelah Total: `{entry.after.supplier_payable_amount !== undefined && entry.before.supplier_payable_amount !== entry.after.supplier_payable_amount && <p>{\`Tagihan supplier: ${money(entry.before.supplier_payable_amount ?? 0, entry.before.currency ?? currency)} → ${money(entry.after.supplier_payable_amount, entry.after.currency ?? currency)}\`}</p>}`.
Test `po-timeline.test.tsx`: tambah kasus dengan `category_name: "Bea Masuk"` dan `supplier_payable_amount` berubah → `screen.getByText(/Tagihan supplier: /)`; kasus lama tetap lulus (tanpa field baru).

- [ ] **Step 5: Approve dialog**

`approve-dialog.tsx` ±92–123: tambah baris "Tagihan supplier" (`preview.data?.supplier_payable_amount ?? po.supplier_payable_amount`) dan "Pihak ketiga" bila `preview.data?.third_party_amount > 0`. Test `approve-dialog.test.tsx`: fixture preview ditambah empat field baru.

- [ ] **Step 6: Bukti browser + commit**

Catat: detail PO dengan charge pihak ketiga menampilkan footer dua total dan kartu rincian; PO yang sudah cancel sisa menampilkan catatan selisih termin; print membuka jendela dengan dua seksi; timeline menampilkan jenis.
```bash
TURBO_CONCURRENCY=1 git add apps/web/src/features/purchase/po apps/web/src/test/purchase/po docs/superpowers/verification
TURBO_CONCURRENCY=1 git commit -m "feat(web): show supplier payable, third-party charges and accounting breakdown on PO

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

### Task 16: Gate frontend — security review, suite, code review

**REQUIRED SKILL:** `frontend-security-review`, `frontend-code-review`, `verification-before-completion`

**Verification:** `cd apps/web && bun run gate && bun run test:ui` → PASS.

- [ ] **Step 1: Security review (gate tetap, berhenti menunggu go-ahead)** — invoke `frontend-security-review` atas fitur `master/charge-category` dan perubahan PO (tidak ada token/redirect baru; konten user hanya `name`/`label` yang dirender sebagai teks; print memakai `escapeHtml`). Tambahkan bagian frontend ke `docs/superpowers/reviews/2026-10-14-po-charge-category-security-evidence.md` (satu file, `Skills: backend-security-review, frontend-security-review`, `Status: PASS` hanya setelah kedua bagian selesai).
- [ ] **Step 2: Gate** — `cd apps/web && bun run gate` (konvensi F001–F007, arsitektur, typecheck, logic tests) → exit 0; `bun run test:ui` → PASS.
- [ ] **Step 3: Review (spec-compliance → code-quality; gate tetap kedua)** — periksa kepatuhan terhadap spec §8 dan AC §12 nomor 1, 3, 5a–5b, 7 (bagian FE), perbaiki gap; lalu invoke `frontend-code-review` untuk diff FE; perbaiki temuan; rerun test terdampak.
- [ ] **Step 4: Commit** perbaikan review: `fix(web): address frontend review findings for charge categories`.

---

## Phase 4 — Dokumentasi & Integrasi

### Task 17: Dokumentasi domain, API, dan spec

**Files:**
- Modify: `docs/App/purchase/business-flow.md`, `docs/App/purchase/PRD.md`
- Modify: `apps/api/docs/application/purchase/po/README.md`, `apps/api/docs/application/purchase/po/frontend-integration.md`
- Modify: `apps/api/docs/application/master/README.md`; Create: `apps/api/docs/application/master/charge-category/README.md`
- Modify: `docs/superpowers/specs/2026-10-14-po-charge-category-design.md` (§13 temuan cancel; §3 PATCH; §5.3 breakdown optional)

**REQUIRED SKILL:** `module-documentation`

**Verification:** `git diff --stat` hanya menyentuh file docs; tautan relatif valid (`grep -o "](\./[^)]*)" apps/api/docs/application/master/README.md` → file ada).

- [ ] **Step 1: `business-flow.md`** — tambah §"Jenis biaya dan scope perhitungan (2026-10-14)" di bawah §4.3: tabel scope dari spec §4.3, aturan kategori aktif/pengecualian, basis termin = tagihan supplier, catatan cancel ikut menghitung charge. Revisi kalimat §4.3 "charge mengubah total, dan total adalah basis nominal termin" → "charge supplier mengubah tagihan supplier, yang menjadi basis nominal termin".
- [ ] **Step 2: `PRD.md`** — kemampuan baru (master Jenis Biaya oleh Accounting; scope angka di PO) dan non-goals (currency per charge = fitur lanjutan; alokasi landed cost per RM; pembayaran pihak ketiga).
- [ ] **Step 3: README PO + frontend-integration** — field response baru (`supplier_payable_amount`, `charge_breakdown`, charge `category/treatment/billed_by`), `category_slug` wajib pada semua input charge, kode error `CHARGE_CATEGORY_*`, preview approval. Contoh payload amend diperbarui.
- [ ] **Step 4: README master** — baris sub-modul "Charge Category | `/api/app/master/charge-category` | … | ✅ Done | [charge-category/README.md]" dan file README baru mengikuti format `unit/README.md` (endpoint + permission, kontrak, aturan 409, seed awal).
- [ ] **Step 5: Spec** — tambah ke §13: temuan cancel tanpa charge (diperbaiki di Task 7); koreksi §3 PATCH dan §5.3 `charge_breakdown` optional detail-only; status "Approved — implemented in plan 2026-10-14-po-charge-category".
- [ ] **Step 6: Commit** — `docs(purchase): document charge categories and supplier payable scopes`.

### Task 18: Review whole-branch + gate final

**REQUIRED SKILL:** `requesting-code-review`, `verification-before-completion`, `finishing-a-development-branch`

**Verification:** Fresh: `cd packages/shared && bun test && bun run check` ; `cd apps/api && bun run check && NODE_ENV=test bun test` (DB test, satu runner) ; `cd apps/web && bun run gate && bun run test:ui` → semua PASS; `bun run build` di `apps/web` dan `apps/api` → exit 0.

- [ ] **Step 1: Spec-compliance review** — invoke `requesting-code-review` dengan spec §12 acceptance criteria sebagai checklist; mapping AC → bukti (test/route/browser). Perbaiki gap.
- [ ] **Step 2: Gate final** — jalankan perintah Verification di atas, catat hasil (jumlah test, durasi, slot DB) di Verification Ledger. Jangan menggabungkan output run yang gagal/terputus.
- [ ] **Step 3: Finishing** — invoke `finishing-a-development-branch`: PR ke `main` dengan ringkasan, bukti verifikasi, catatan deploy: **migrasi lalu seed (kategori awal + permission `master:charge_category:read` untuk role purchase) sebelum web baru dirilis.**

---

## Verification Ledger

Kolom tetap per `docs/ai-development-flow.md` §7: owner, mode, base `798e3cdc`, contract commit (diisi Task 4), file yang disentuh dicatat di commit; baris di bawah memuat perintah, hasil, dan slot DB.

| Task | Perintah | Hasil | Slot DB/Redis test (owner, mulai–selesai) |
|---|---|---|---|
| 1 | `bun test src/purchase src/rbac` (shared) | PENDING | — |
| 1 | `NODE_ENV=test bun test src/test/purchase/po src/test/master/unit` (api) | PENDING | PENDING |
| 1 | `bun run test:logic -- src/test/purchase/po` (web) | PENDING | — |
| 2 | `scripts/prisma-test-target.sh migrate deploy` + `migrate diff --exit-code` + `bun run typecheck` + `bun run test` (API penuh) + `bun run test:migration` | PENDING | PENDING |
| 3–4 | `bun test src/master/charge-category src/rbac src/purchase` + `check:conventions` (shared); Task 4 juga: api typecheck + suite purchase, web typecheck + logic/ui PO | PENDING | PENDING (Task 4) |
| 5 | `NODE_ENV=test bun test src/test/master/charge-category` | PENDING | PENDING |
| 6 | `NODE_ENV=test bun test src/test/purchase/po/po.charges.test.ts src/test/purchase/po/po.charge-categories.test.ts` | PENDING | PENDING |
| 5 | context record BE (`feature-context-load`): neighbor, kontrak, ownership | PENDING | — |
| 6–7 | `bun run typecheck` + suite po/routes/supplier-payable/correction/charges/charge-categories/receipt (satu commit) | PENDING | PENDING |
| 8 | `NODE_ENV=test bun test src/test/purchase/po/amend` | PENDING | PENDING |
| 9 | `bun run gate` + `NODE_ENV=test bun test src/test/purchase src/test/master` + security evidence (reviews/) | PENDING | PENDING |
| 10 | context record FE (`feature-context-load`) | PENDING | — |
| 10 | `bun run test:logic -- src/test/master/charge-category` | PENDING | — |
| 11 | typecheck + bukti browser master | PENDING | — |
| 12 | logic + ui test charges editor + bukti browser | PENDING | — |
| 13 | `bun run test:logic -- src/test/purchase/po` | PENDING | — |
| 14 | ui test amend-summary/po-actions + bukti browser | PENDING | — |
| 15 | ui test components + po-print + bukti browser | PENDING | — |
| 16 | `bun run gate` + `bun run test:ui` + security evidence | PENDING | — |
| 18 | fresh full gates (shared, api, web, build) | PENDING | PENDING |

## Self-Review (plan vs spec)

**Spec coverage**
- §4.1 master + aturan sistem/hapus → Task 5 (service: `CHARGE_CATEGORY_SYSTEM`, `CHARGE_CATEGORY_IN_USE`), seed Task 2.
- §4.2 `category_slug` wajib, resolve dalam transaksi, pengecualian nonaktif, charge lama dipakai ulang → Task 4 (schema), Task 6 (`resolveChargeCategories`), Task 7–8 (semua jalur), Task 9 (candidates).
- §4.3 scope + invarian → Task 6 (`calculatePurchaseOrderTotals`, `chargeBreakdownFromRows`, test invarian), FE Task 12 (`summarizeChargeScopes`), Task 13.
- §4.4 termin & status bayar basis tagihan supplier → Task 7 (create/replace/financials/approve), Task 8 (amend + pesan), Task 13 (FE rebalance).
- §5 kontrak → Task 3–4 (termasuk preview approval, audit, permission, kapabilitas draft).
- §6 database & migrasi 7 langkah → Task 2 (langkah 1–6 di SQL, langkah 7 seed) + verifikasi backfill.
- §7 struktur BE, urutan guard, kode error, controller log → Task 5–8. Kode HTTP kategori tidak valid = 422 (`ValidationError` proyek), bukan 400 seperti tabel spec §7.5; dicatat untuk Task 17 Step 5.
- §8 FE data layer, logika murni, UI master, editor, drawer, detail, print, timeline → Task 10–15. Komponen `po-charge-category-select.tsx` menggantikan rencana "picker di dalam editor" agar dipakai dua tempat.
- §9 testing per lapisan → setiap task memuat RED/GREEN atau bukti browser; §10 dokumentasi → Task 17; §11 rollout → Task 18 catatan deploy; §12 AC → Task 18 Step 1 checklist; §14 risiko drawer > 400 baris → Task 14 Step 3.

**Placeholder scan** — tidak ada "TBD/TODO/implement later"; setiap test di Task 7 Step 1 punya fixture lengkap di file baru `po.supplier-payable.test.ts`. Satu langkah bersyarat (Task 5 `.partial()` di Zod 4) memberi dua jalur eksplisit.

**Type consistency** — `ChargeInput.category: ChargeCategorySnapshot` (Task 6) dipakai `resolveChargeCategories`, `chargeInputsFromRows`, amend (Task 8). `PurchaseOrderTotals.supplierPayableAmount(_Idr)`, `thirdPartyAmount(_Idr)` dipakai Task 7–8. FE `AmendTotals.supplierPayable/supplierPayableIdr/thirdParty/thirdPartyIdr` dipakai Task 13–14; `ChargeScopes` (Task 12) dipakai `PoChargeScopeSummary` dan `calculateAmendTotals`. Permission key `chargeCategoryRead/Create/Update/Delete` konsisten Task 3, 5, 10, 11. Query key `"master.charge-category"` konsisten Task 10. Slug legacy `legacy-other` konsisten Task 2, 5, 6, 7, 13.

**Skill annotation audit** — setiap task punya REQUIRED SKILL, Files, Verification. Task 1 dan 16–18 tanpa file kode (gate/review/docs) memakai skill proses yang sesuai.

## Review Codex ronde 1 (b99dab59) — disposisi

| ID | Verifikasi | Disposisi |
|---|---|---|
| F1 `.partial()` pada objek ber-refine | Dicek dengan Zod 4.4.3 lokal: melempar `cannot be used on object schemas containing refinements` | Diterima: `RequestChargeCategoryBaseSchema` + validasi gabungan di service (Task 3, 5; spec §5.2, §7.5) |
| F2 cancel meninggalkan baris charge lama | Benar sebagai konsekuensi desain | Diterima: cancel menulis ulang baris charge; termin tidak disentuh dan cancel tidak pernah ditolak karena PAID; test detail/breakdown/termin (Task 7; spec §4.4) |
| F3 IDR termin dari `round(total × kurs)` | Dicek `po.service.ts:401`: benar | Diterima: helper menerima `{ amount, amountIdr }`; regresi kurs pecahan unit + service (Task 6, 7; spec §4.4) |
| F4 klaim rollback aman | Benar: kolom NOT NULL tanpa default | Diterima: spec §11 ditulis ulang dengan `down.sql` dan batasan |
| F5 typecheck hijau di Task 2–3 (digantikan ronde 3) | Sebagian: `check` pre-commit = conventions + arch (tanpa typecheck), jadi commit tidak terblokir; klaim typecheck memang salah | Diterima: typecheck dinyatakan merah sampai Task 7 Step 5; seed dipindah ke Task 7 Step 0 |
| F6 resolver wire menolak string form | Benar (`InputForm` string, opsi `""`) | Diterima: `charge-category.form.schema.ts` + `toChargeCategoryRequest()` + test (Task 11) |
| F7 picker satu halaman + filter setelah fetch | Benar secara prinsip (kategori < 500 di praktik, tetapi aturan harus tahan) | Diterima dengan pendekatan berbeda dari saran: fetch `is_active: true` saja dan gabungkan kategori terpakai dari baris charge PO (sudah ada di response), tanpa fetch kedua (Task 10, 12, 14) |

## Review Codex ronde 2 (e00093b8) — disposisi

| ID | Verifikasi | Disposisi |
|---|---|---|
| F5 (lanjutan) typecheck Task 5 dan urutan Task 7 (digantikan ronde 3) | Benar: `tsconfig` API tanpa `include` → file test ikut; amend/candidates juga memakai `ChargeInput` | Gate typecheck hijau dipindah ke Task 9 Step 2 dengan dependency eksplisit; Task 5/7/8 memakai cek parsial (`grep`) dan `bun test`; Global Constraints menyatakannya |
| F7 (lanjutan) 501 kategori aktif | Benar secara teori | Ditolak paginasi picker (YAGNI untuk master < 50 baris); diganti **batas server 200 kategori aktif** (`CHARGE_CATEGORY_LIMIT`, create/aktifkan 409, test), picker `take 500` dijamin lengkap; spec §4.1 |
| F8 klaim pemulihan lewat amend | Benar: `amend.service.ts:29` hanya ORDERED/PARTIALLY_RECEIVED; `AMEND_TOTAL_BELOW_PAID` | Klaim dibatasi (spec §4.4), selisih = keadaan tersimpan + catatan di detail (Task 15), penyelesaian finansial di non-goals (§3), AC 5a–5b, test cancel seluruh sisa dan cancel setelah PAID (Task 7) |
| F9 persen tersembunyi memblokir submit | Benar | Dua lapis: `onValueChange` mengosongkan persen saat tipe ≠ PERCENT, refine form hanya memvalidasi saat PERCENT, konverter meng-null-kan; test transisi PERCENT→FIXED (Task 11) |
| F10 fixture PPN memakai legacy (LANDED_COST) | Benar, kesalahan saya | Fixture `payable-ppn` INPUT_VAT/SUPPLIER di `po.supplier-payable.test.ts`; asersi route test Task 7 Step 1 diperbaiki (`landed_cost = supplier_payable + 500`, `input_vat = 0` untuk legacy) |

Penyelarasan tambahan dengan `docs/ai-development-flow.md`: entry track `feature-context-load` (Task 5, 10) dengan context record di ledger; semantik mode (announce line, dua gate tetap) di Global Constraints; urutan review spec-compliance → code-quality (Task 9, 16); bukti security dipindah ke `docs/superpowers/reviews/` dengan marker `Status: PASS`; arsip review Codex di `docs/superpowers/reviews/2026-10-14-po-charge-category-plan-review-r<N>.md`.

## Review Codex ronde 3 (09312b07) — disposisi

| ID | Verifikasi | Disposisi |
|---|---|---|
| F5 (lanjutan) hook monorepo mem-build API | **Benar**: `lefthook.yml` `turbo run check --filter=...[HEAD]` (dependents ikut), `turbo.json` `check.dependsOn ^build`, `@erp/web` bergantung `@erp/api`, build API = `prisma generate && tsc -p tsconfig.build.json`; `@erp/web#check` menjalankan `tsc` termasuk test | Tahap kompatibilitas: Task 2 mengisi kolom baru dengan nilai legacy di semua jalur tulis (typecheck + suite hijau di commit DB); Task 4 memuat mapping response BE + fixture BE/FE di contract commit; Task 6–7 satu commit; semua teks "merah sampai Task 7/9" dihapus; typecheck API hijau di tiap commit BE |
| F11 race batas 200 | Benar (READ COMMITTED) | `pg_advisory_xact_lock` sebelum `count` dalam transaksi yang sama (raw SQL tagged template, konstanta bigint); test dua create bersamaan pada 199 → tepat satu 409 |
| F12 arsip ringkasan | Benar (`.agents/prompt-review.md` meminta balasan utuh + commit + reviewer + disposisi per temuan, nama `…-plan-review-r<N>.md`) | Tiga file `2026-10-14-po-charge-category-plan-review-r1/r2/r3.md` berisi balasan utuh dan disposisi; file ringkasan dihapus |

## Review Codex ronde 4 (461c4924) — disposisi dan sapuan kelas masalah

| ID | Verifikasi | Disposisi |
|---|---|---|
| F5 (lanjutan) fixture Prisma langsung + candidates | Benar; sapuan `grep` menemukan **20** `prisma.purchaseOrder.create` di test lintas modul (forecast, exchange-rate, receipt, candidates, po.*) + 1 INSERT SQL mentah ke tabel ter-migrasi (`purchase-index-plans.test.ts:205`), bukan hanya dua contoh Codex | Semua masuk Task 2 Step 7b dengan verifikasi `bun run test` (API penuh) + `test:migration`. Mapping candidates + passthrough `category_slug` di **semua** pembangun charge FE (5 file) + 3 test FE masuk Task 4 (Step 4b, 4d). Task 7/9/12/13 dikurangi sesuai |
| F11 (lanjutan) update membaca sebelum lock, menulis ulang `is_active` | Benar | `acquireCapacityLock` dipanggil di awal transaksi create/update/remove sebelum `findUnique`; `is_active` hanya ditulis bila dikirim; dua test regresi (sequential deactivate→create→rename, dan race update+create) |

Pelajaran proses: ronde 1–3 memperbaiki hanya titik yang disebut reviewer. Mulai ronde ini setiap temuan disapu untuk seluruh kelasnya (`grep` lintas `apps/api/src/test`, `apps/api/src/modules`, `apps/web/src/features`, `apps/web/src/test`) sebelum menulis revisi, dan hasil sapuan dicatat di task terkait.
