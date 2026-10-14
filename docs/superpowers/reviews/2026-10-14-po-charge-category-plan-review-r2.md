# Plan review — PO Jenis Biaya & Scope Perhitungan — ronde 2

- Reviewed commit: `e00093b8eb49779548ce62a5728476c5f147d578`
- Reviewer CLI: Codex CLI (model tidak disebutkan dalam balasan)
- Artefak: spec dan plan `2026-10-14-po-charge-category`
- Arbitrase: `receiving-code-review`; revisi di commit `565832d5`, `09312b07`

## Balasan reviewer (utuh)

```text
Verdict: REVISE
Ringkasan: [Certain] Review ronde 2 pada commit e00093b8eb49779548ce62a5728476c5f147d578. F1, F3, dan F4 sudah ditangani dalam desain; F5 dan F7 belum sepenuhnya selesai, serta terdapat tiga gap pada revisi.

Findings:

- id: F5
  severity: medium
  path: docs/superpowers/plans/2026-10-14-po-charge-category.md:1063
  evidence: Task 5 masih mengharapkan typecheck API exit 0, padahal constraint baru menyatakan merah sampai Task 7. Gate Task 7:1676 juga mendahului pembaruan fixture Step 6, wiring amend Task 8, dan candidates Task 9 yang menggunakan kontrak charge baru.
  fix: Selaraskan seluruh checkpoint. Tempatkan gate typecheck hijau setelah semua pemanggil dan fixture terdampak diperbarui, dengan ownership/dependency yang eksplisit.
- id: F7
  severity: medium
  path: docs/superpowers/plans/2026-10-14-po-charge-category.md:2019
  evidence: Kategori nonaktif terpakai sudah dipulihkan melalui extraOptions, tetapi kategori aktif tetap dibatasi halaman pertama take: 500. Dengan 501 kategori aktif, kategori terakhir tidak tersedia untuk PO baru; spec tidak menetapkan batas jumlah kategori.
  fix: Tambahkan pagination atau pencarian server untuk picker, beserta test kategori aktif di luar halaman pertama.
- id: F8
  severity: medium
  path: docs/superpowers/specs/2026-10-14-po-charge-category-design.md:123
  evidence: Klaim selisih setelah cancel dapat diselesaikan lewat amend tidak berlaku untuk semua kasus. Amend hanya menerima ORDERED/PARTIALLY_RECEIVED (amend.service.ts:29), sehingga PO CANCELLED/RECEIVED tidak bisa diperbaiki melalui jalur itu. Bila termin PAID 11.000 dan tagihan turun menjadi 5.500, penyesuaian termin juga ditolak oleh AMEND_TOTAL_BELOW_PAID.
  fix: Batasi klaim recovery dan dokumentasikan kondisi selisih yang tetap tersimpan. Tambahkan acceptance case cancel seluruh sisa dan cancel setelah lunas; tentukan apakah penyelesaiannya berada di luar scope.
- id: F9
  severity: medium
  path: docs/superpowers/plans/2026-10-14-po-charge-category.md:2129
  evidence: Saat mengedit kategori PERCENT dengan persen "11", memilih FIXED atau “Tanpa default” menyembunyikan input persen tetapi tidak membersihkan nilainya. Refinement pada baris 2087 menolak persen tersebut, sehingga submit terblokir oleh field tersembunyi.
  fix: Kosongkan default_percent_value ketika tipe berubah dari PERCENT, atau normalisasi nilai tersembunyi sebelum validasi. Uji transisi PERCENT → FIXED dan PERCENT → tanpa default.
- id: F10
  severity: medium
  path: docs/superpowers/plans/2026-10-14-po-charge-category.md:1545
  evidence: Fixture submitted() memakai legacy-other untuk PPN (:1527), tetapi kategori legacy ber-treatment LANDED_COST. Karena itu sebelum cancel hasil yang benar adalah input_vat = 0, landed_cost = 11.500; setelah cancel menjadi input_vat = 0, landed_cost = 6.000. Assertion :1545 dan :1564 mengharapkan INPUT_VAT, sehingga implementasi yang sesuai spec akan gagal test.
  fix: Buat kategori fixture PPN dengan INPUT_VAT/SUPPLIER dan gunakan slug tersebut. Pertahankan kategori legacy untuk regresi kompatibilitas historis.

Coverage: Disposisi F5/F7–F10, perubahan spec/plan sejak ronde pertama, schema update, helper termin, cancel, rollback, urutan gate, picker, form master, dan fixture lifecycle terkait.
```

(Balasan tidak memuat bagian `Limitations`.)

## Disposisi

| ID | Disposisi | Bukti / lokasi |
|---|---|---|
| F5 | Diterima; **digantikan ronde 3** (gate typecheck kini hijau di setiap commit lewat tahap kompatibilitas) | Plan Global Constraints, Task 2/4/6–7 |
| F7 | Diterima dengan pendekatan berbeda: batas server 200 kategori aktif (`CHARGE_CATEGORY_LIMIT`) alih-alih paginasi picker (YAGNI untuk master < 50 baris) | Spec §4.1, §7.5; plan Task 5 |
| F8 | Diterima | Diverifikasi `amend.service.ts:29`. Spec §4.4 membatasi klaim; selisih = keadaan tersimpan + catatan di detail; non-goals §3; AC 5a–5b; test cancel seluruh sisa dan setelah PAID (plan Task 7, 15) |
| F9 | Diterima | Dua lapis (kosongkan saat ganti tipe; konverter meng-null-kan) + test transisi (plan Task 11) |
| F10 | Diterima (kesalahan penulis plan) | Fixture `payable-ppn` INPUT_VAT/SUPPLIER; asersi route test diperbaiki (plan Task 7) |
