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
