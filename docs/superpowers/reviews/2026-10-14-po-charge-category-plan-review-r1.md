# Plan review — PO Jenis Biaya & Scope Perhitungan — ronde 1

- Reviewed commit: `b99dab59127c123b04faf9428fb1a6fab3f03078`
- Reviewer CLI: Codex CLI (model tidak disebutkan dalam balasan)
- Artefak: `docs/superpowers/specs/2026-10-14-po-charge-category-design.md`, `docs/superpowers/plans/2026-10-14-po-charge-category.md`
- Arbitrase: `receiving-code-review`; revisi di commit `5298d93d`, `e00093b8`

## Balasan reviewer (utuh)

```text
Verdict: REVISE
Ringkasan: [Certain] Review PLAN pada commit b99dab59127c123b04faf9428fb1a6fab3f03078 menemukan 7 masalah yang perlu diperbaiki sebelum eksekusi. Masalah utama menyangkut konsistensi angka, startup API, dan rollback.

Findings:

- id: F1
  severity: high
  path: docs/superpowers/plans/2026-10-14-po-charge-category.md:1066
  evidence: Route memakai RequestChargeCategorySchema.partial() setelah schema diberi superRefine. Source Zod lokal, baik 4.4.3 maupun 4.6.5, secara eksplisit melempar error untuk .partial() pada objek ber-refinement. Pernyataan pada baris 1071 bahwa refinement dibuang tidak benar; mount route akan gagal saat import.
  fix: Tentukan schema dasar tanpa refinement sebagai jalur utama, lalu terapkan validasi create dan validasi hasil gabungan update secara eksplisit. Tambahkan pemeriksaan startup/import route.
- id: F2
  severity: high
  path: docs/superpowers/plans/2026-10-14-po-charge-category.md:1618
  evidence: Cancel menghitung ulang charge PERCENT tetapi sengaja tidak memperbarui baris charge. Dalam fixture rencana, subtotal turun menjadi 5.000 dan PPN menjadi 500 untuk total supplier 5.500, tetapi response charge tetap menunjukkan PPN tersimpan 1.000. chargeBreakdownFromRows dan print membaca nilai lama tersebut; termin juga tetap 11.000.
  fix: Kunci aturan cancel untuk charge, termin UNPAID, dan termin PAID. Simpan angka yang konsisten dalam transaksi yang sama; uji detail, breakdown, print, dan kondisi sudah dibayar.
- id: F3
  severity: high
  path: docs/superpowers/plans/2026-10-14-po-charge-category.md:1586
  evidence: Termin menerima supplierPayableAmount dan kurs, sedangkan supplierPayableAmountIdr dijumlahkan dari bagian IDR. Helper aktual pada po.service.ts:401 menghitung ulang IDR dari jumlah gabungan. Contoh barang 1,01 + charge supplier 0,01, kurs 1,5: supplier IDR = 1,52 + 0,02 = 1,54; termin IDR = round(1,02 × 1,5) = 1,53. Amend dengan seluruh termin PAID kemudian dapat gagal pemeriksaan kesamaan IDR.
  fix: Berikan basis PO dan IDR yang sudah dihitung kepada helper termin. Tambahkan regresi kurs pecahan untuk create, financials, approve, dan amend seluruhnya PAID.
- id: F4
  severity: high
  path: docs/superpowers/specs/2026-10-14-po-charge-category-design.md:390
  evidence: Klaim rollback ke API lama tanpa membatalkan migrasi tidak berlaku. Migrasi menambah kolom wajib tanpa default pada PO dan charge; API lama tidak mengisinya sehingga create/replace charge gagal. API lama juga tidak memelihara supplier_payable_amount saat mengubah total.
  fix: Dokumentasikan prosedur rollback yang benar, termasuk kompatibilitas penulisan dan penanganan kategori yang sudah digunakan. Jangan menyatakan rollback aman hanya karena kolom baru tidak dibaca API lama.
- id: F5
  severity: medium
  path: docs/superpowers/plans/2026-10-14-po-charge-category.md:362
  evidence: Task 2 mengharapkan typecheck API hijau setelah generate Prisma, tetapi kolom wajib baru belum diisi oleh tx.purchaseOrder.create aktual (po.service.ts:2555) dan penulisan charge. Wiring baru dijadwalkan pada Task 6–7. Task 3 kembali meminta typecheck API sebelum wiring tersebut.
  fix: Susun tahap kompatibilitas minimal agar setiap gate prasyarat dapat lolos, atau ubah batas task dan bukti gate secara eksplisit. Jangan mengandalkan perubahan consumer yang belum dijalankan.
- id: F6
  severity: medium
  path: docs/superpowers/plans/2026-10-14-po-charge-category.md:2004
  evidence: Form langsung memakai resolver schema wire, tetapi default persen diinput sebagai string dan baru dikonversi saat submit. InputForm dengan inputMode="decimal" menghasilkan string; resolver z.number() menolaknya sebelum callback submit berjalan. Opsi default tipe "" juga ditolak enum sebelum pemetaan ke null.
  fix: Gunakan representasi form yang menerima string dan normalisasi sebelum validasi wire, atau ubah nilai controller menjadi number/null saat interaksi. Uji submit persen serta pilihan “Tanpa default”.
- id: F7
  severity: medium
  path: docs/superpowers/plans/2026-10-14-po-charge-category.md:1955
  evidence: Picker hanya mengambil halaman pertama dengan take: 500. Filter includeSlugs dijalankan setelah fetch, sehingga kategori terpakai yang berada di halaman berikutnya tetap hilang. Banyak kategori nonaktif juga dapat memenuhi halaman pertama dan menyembunyikan kategori aktif.
  fix: Ambil seluruh halaman yang diperlukan atau sediakan query aktif ditambah lookup kategori terpakai. Tambahkan kasus kategori terpakai di luar halaman pertama.

Coverage: Spec dan seluruh task plan; kontrak dan migrasi yang direncanakan; kalkulasi PO/termin, amend, cancel, form/payload/state frontend, picker, RBAC, rollout, serta checklist SOP, security, type safety, dan testing yang relevan
```

(Balasan tidak memuat bagian `Limitations`.)

## Disposisi

| ID | Disposisi | Bukti / lokasi |
|---|---|---|
| F1 | Diterima | Diverifikasi: Zod 4.4.3 lokal melempar `.partial() cannot be used on object schemas containing refinements`. `RequestChargeCategoryBaseSchema` + validasi gabungan di service (plan Task 3, 5; spec §5.2, §7.5) |
| F2 | Diterima | Cancel menulis ulang baris charge; termin tidak disentuh (plan Task 7; spec §4.4). Klaim pemulihan dibatasi lagi di ronde 2 (F8) |
| F3 | Diterima | Diverifikasi `po.service.ts:401`. Helper menerima `{ amount, amountIdr }`; regresi kurs pecahan (plan Task 6, 7; spec §4.4) |
| F4 | Diterima | Spec §11 ditulis ulang dengan `down.sql` dan batasan |
| F5 | Diterima sebagian di ronde 1 (pre-commit `check` tanpa typecheck); **dikoreksi di ronde 3**: hook mem-build API lewat dependensi web | Tahap kompatibilitas penuh di plan Task 2, 4, 6–7 (revisi ronde 3) |
| F6 | Diterima | `charge-category.form.schema.ts` + `toChargeCategoryRequest()` + test (plan Task 11) |
| F7 | Diterima dengan pendekatan berbeda | Fetch `is_active: true` + gabung kategori terpakai dari baris charge PO; di ronde 2 ditambah batas server 200 aktif (spec §4.1) |
