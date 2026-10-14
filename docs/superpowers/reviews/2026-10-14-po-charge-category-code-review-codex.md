# Codex code review — PO charge category (bb343366)

Reply pasted by the user, archived verbatim.

```text
Verdict: REVISE
Ringkasan: [Certain] Review CODE terikat ke bb3433662d45cf796c7bed5506357a9b5b883384, dengan base 798e3cdc. Ada pelanggaran aturan snapshot yang dapat mengubah klasifikasi dan tagihan supplier pada PO ORDERED.

Findings:

- id: C1
  severity: high
  path: apps/api/src/modules/application/purchase/po/po.service.ts:410
  evidence: resolveChargeCategories selalu mengambil treatment dan billed_by master terbaru; charge lama hanya dibaca category_id-nya. Jika Accounting mengubah kategori SUPPLIER menjadi THIRD_PARTY, amend yang mengirim ulang charge lama akan mengganti snapshot-nya. Contoh: barang 1.000 + charge supplier 100 semula menghasilkan tagihan 1.100; setelah master diubah, amend label atau penambahan charge lain dapat menurunkannya menjadi 1.000. Dengan termin, request dapat ditolak AMEND_PAYMENT_TERMS_REQUIRED; tanpa termin, perubahan klasifikasi tersimpan. Ini bertentangan dengan spec K3.
  fix: Pertahankan snapshot charge yang tetap menggunakan kategori lama pada PO tersebut. Resolve atribut master untuk kategori baru atau perubahan kategori yang disengaja. Tambahkan regresi reclassification master → amend label/tambah charge lain, termasuk kasus dengan termin.

Coverage: Checklist keenam skill yang diminta; master CRUD/RBAC, shared contract, migrasi/backfill, kalkulasi scope dan termin, approve/cancel/amend, picker/form/payload frontend, detail/print/timeline, serta test dan bukti security/UI terkait.

Limitations: Tidak menjalankan test/gate atau mengubah file. Perubahan uncommitted yang muncul selama review tidak termasuk verdict. Ledger verifikasi masih PENDING, dan bukti security mencantumkan range sampai f66728cc; kelulusan gate untuk commit yang direview belum dapat dikonfirmasi.
```

## Disposition

| ID | Verification | Disposition |
|---|---|---|
| C1 | Correct for `bb343366`. The same gap was raised by the internal whole-branch review; the user chose "PO keeps its snapshot". | Already fixed in `d4d3c07c` (after the reviewed commit): `resolveChargeCategories` reuses the PO's own `treatment`/`billed_by` for a category the PO already carries; new categories take the master values; the picker shows the same snapshot. Regressions: resolver unit test (same PO keeps snapshot, new PO takes master), amend with terms + label change (supplier payable unchanged, no `AMEND_PAYMENT_TERMS_REQUIRED`), and — added for this review — amend without terms that adds another charge (existing charge keeps `THIRD_PARTY`, supplier payable moves only by the new supplier charge). |
| Limitation: ledger PENDING | Evidence lives in `.superpowers/sdd/2026-10-14-po-charge-category/progress.md` (ruling). | Final gates re-run on the final head and recorded there and in the PR. |
| Limitation: security evidence range ends at `f66728cc` | Correct. | Security evidence refreshed for the final head before the PR (`bun run check:security`). |

# Round 2 (5e890da8)

Reply pasted by the user, archived verbatim.

```text
Verdict: REVISE
  Ringkasan: [Certain] Review CODE ronde 2 terikat ke 5e890da8d76bc62f227046c1b4e1475a134ce490. C1 sudah diperbaiki
  pada server dan picker, dengan regresi yang relevan. Tambahan scope harga empat desimal memiliki masalah kapasitas
  kolom.

  Findings:

  • id: C2
    severity: medium
    path: apps/api/prisma/migrations/20261015090000_unit_price_four_decimals/migration.sql:5
    evidence: Mengubah DECIMAL(18,2) menjadi DECIMAL(18,4) mengurangi kapasitas digit integer dari 16 menjadi 14;
    perubahan ini bukan selalu lossless. Input yang masih valid—harga 100.000.000, kurs 1.000.000, qty 0,01—
    menghasilkan total IDR 1.000.000.000.000, masih di bawah MAX_DOCUMENT_TOTAL, tetapi unit_price_idr =
    100.000.000.000.000 tidak muat di kolom baru. Penulisan snapshot gagal meskipun validasi request dan total lolos.
    Migrasi juga gagal jika nilai lama melampaui kapasitas baru.
    fix: Naikkan precision bersama scale, misalnya DECIMAL(20,4) agar rentang integer lama tetap tersedia. Selaraskan
    Prisma dan migrasi, lalu tambahkan regresi batas harga × kurs serta migrasi nilai besar.

  Coverage: Keenam checklist skill; perbaikan C1, snapshot per PO, picker, konkurensi delete, test tambahan RBAC/UI,
  serta perubahan database, shared contract, amend/sync/correction untuk harga empat desimal.

  Limitations: Review read-only; tidak menjalankan test/gate. Bukti author mencatat gate utama lulus, tetapi suite
  migrasi masih memiliki dua kegagalan yang dinyatakan pre-existing. Format tampilan dua desimal dicatat sebagai
  keputusan scope yang ditunda dan tidak dijadikan temuan.
```

## Disposition (round 2)

| ID | Verification | Disposition |
|---|---|---|
| C2 | Correct: (18,4) leaves 14 integer digits; reproduced as `numeric field overflow` for price 1e8 × rate 1e6 × qty 0.01 and for migrating a 16-digit stored value. My "lossless" migration comment was wrong. | Columns are `DECIMAL(20,4)` in Prisma and in the (unreleased) migration, which was edited in place; the test DB was rolled back with `down.sql` and re-migrated. Regressions: `src/test/migration/unit-price-four-decimals.test.ts` (columns are numeric(20,4); migrating 9999999999999999.99 keeps it) and `po.correction.test.ts` "unit price capacity" (unit_price_idr 10^14 stored). All three were RED with `numeric field overflow` before the fix. Docs updated to (20,4). |
| Limitation: 2 migration-suite failures "declared pre-existing" | Verified, not only declared. `purchase-index-plans.test.ts` copies the statements of `list` from `po.service.ts` and runs them in a sandbox that provides only `Prisma`, `prisma`, `GetPagination` and `PERMISSIONS`. Commit `e8d6bd31` (2026-10-13, "share the PO list where builder", an ancestor of base `798e3cdc`) moved the filter into `buildPurchaseOrderListWhere`, which the sandbox lacks → `ReferenceError: buildPurchaseOrderListWhere is not defined`. This branch changes only 9 fixture lines (INSERT columns for supplier payable and charge category) in that file. | Out of scope; reported in the PR as a pre-existing failure. |
| Limitation: display stays at 2 decimals | Deferred by user decision ("database dan zod cukup"). | Listed in the PR as a known gap. |
