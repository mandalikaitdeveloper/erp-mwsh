# CODE review r4 — item S12c-2 be (r3 fixes)

Reviewer: codex:gpt-6-luna, effort high, read-only, 4 parallel delta slices. Reviewed commit: `3bcc4800d` (delta `d49eeda31..3bcc4800d`).

## Slice 1

```text
Verdict: REVISE
Summary: [Certain] Delta menambahkan bukti stok terbawa dan batas rekomendasi, tetapi Rule C masih menerima open PO yang berbeda 0,01 sebagai sama. Ini dapat menghapus GAP meski open PO ikut mengubah rekomendasi.

Findings:
- id: F1
  severity: medium
  rule: BR21
  path: apps/api/scripts/item-gate/intended-relations.ts:439
  evidence: `close()` masih memakai toleransi `0.011` untuk membandingkan open PO. Karena rekomendasi tiap sisi juga dihitung memakai open PO masing-masing, selisih open PO sebesar 0,01 dapat lolos meski bukan penyebab stok terbawa.
  fix: Bandingkan open PO setelah normalisasi nilai ekspor yang sama, tanpa toleransi 0,011. Tambahkan kasus kept dengan selisih open PO sebesar 0,01.

Coverage: Memeriksa delta slice 0, Rule C, aturan toleransi, label laporan, kontrol hash stok per kunci dan tes swap, serta tes Rule C untuk selisih rekomendasi dan open PO.
Limitations: Tidak menjalankan tes sesuai instruksi. Review dibatasi pada slice 0; tidak menilai slice delta lain.
```

## Slice 2

```text
Verdict: APPROVED  
Summary: [Certain] The delta fixes the carried-stock relation and tolerance issues in this slice. Per-key hashes include mapped item, location, condition, and quantity; the SQL uses tagged templates and set-based queries.

Findings:
- None.

Coverage: Reviewed the provided delta slice, including Rule C’s equal-open-PO and carried-only-stock checks, recommendation matching, carried-only stock queries, report label, and stock control hash implementation. Checked SQL against D04, D05, and D09.
Limitations: Did not run tests, as instructed. This review covers only slice 1 of 4; the swap and kept-case tests are outside this slice.
```

## Slice 3

```text
Verdict: APPROVED
Summary: [Certain] Delta memperbaiki temuan r3 yang relevan: Rule C memeriksa open PO dan saldo terbawa, toleransi rekomendasi dibatasi ke batas 0,005, dan kontrol stok memakai hash per kunci. Kasus kept untuk Rule C dan label laporan juga sudah diperbarui.

Findings:
- none

Coverage: Memeriksa slice delta dan konteks terkait untuk Rule C, toleransi, hash stok, tes swap, tes carried stock yang hilang di side B, label laporan, serta aturan SQL D04/D05/D09. Tidak menemukan gate yang menghapus terlalu banyak atau hash yang dapat menyamarkan data keliru.

Limitations: Tidak menjalankan tes sesuai instruksi. Review dibatasi pada delta slice 2; slice lain tidak diperiksa.
```

## Slice 4

```text
Verdict: REVISE
Summary: [Certain] Perbaikan rule C, hash stok per kunci, label laporan, dan tes swap terlihat pada delta. Namun `close()` masih menerima selisih 0,01 pada pemeriksaan faktor rule C, sehingga open PO atau saldo carried yang berbeda dapat dianggap sama.

Findings:
- id: F1
  severity: medium
  rule: BR20, Q41
  path: apps/api/scripts/item-gate/intended-relations.ts:209
  evidence: `TOLERANCE` tetap `0.011` dan dipakai untuk menyamakan open PO serta memeriksa `stok naik - Di QC = carried-only stock`. Contoh selisih 0,01 pada faktor-faktor tersebut lolos `close()`, meski komentar menyatakan perbedaan satu sen harus tetap menjadi GAP. `matchesExpected()` membatasi toleransi rekomendasi, tetapi tidak membatasi pemeriksaan faktor rule C ini.
  fix: Gunakan perbandingan yang hanya menerima nilai pembulatan sama atau batas 0,005 yang dibuktikan untuk pemeriksaan faktor rule C. Tambahkan tes kept untuk selisih 0,01 pada open PO atau hubungan saldo carried.

Coverage: Memeriksa delta yang diberikan, disposisi temuan r3, implementasi rule C dan toleransinya, total stok dan hash per kunci, label laporan, serta tes carried stock dan swap.
Limitations: Tidak menjalankan tes sesuai instruksi. Review kode dibatasi pada slice 3 dan berkas terkait untuk memeriksa implementasi delta; bagian diff lainnya tidak diperiksa.
```

## Dispositions

| Findings | Severity | Disposition |
|---|---|---|
| s1 F1, s4 F1 (rule C factor checks use the 0.011 tolerance) | medium | Accepted: `sameCents` for the open PO equality and the carried-only stock check; two kept-case tests (open PO off by 0.01, carried-only off by 0.01) RED then GREEN (465 pass); fix `6b14a8aac`; recompare of the 6 final exports: 0 GAP |
