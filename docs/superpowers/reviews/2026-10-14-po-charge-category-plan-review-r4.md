# Plan review — PO Jenis Biaya & Scope Perhitungan — ronde 4

- Reviewed commit: `461c4924338576f233b3181f4b888fab550ecb97`
- Reviewer CLI: Codex CLI (model tidak disebutkan dalam balasan)
- Artefak: spec dan plan `2026-10-14-po-charge-category`
- Arbitrase: `receiving-code-review`; revisi di commit berikutnya pada branch `feature/po-charge-category`

## Balasan reviewer (utuh)

```text
Verdict: REVISE
Ringkasan: [Certain] Review ronde 4 pada commit 461c4924338576f233b3181f4b888fab550ecb97. F12 sudah selesai; perbaikan F5 dan F11 masih menyisakan dua gap konkret.

Findings:

- id: F5
  severity: medium
  path: docs/superpowers/plans/2026-10-14-po-charge-category.md:155
  evidence: Task 2 mengharapkan typecheck dan suite PO hijau, tetapi fixture yang langsung membuat PO belum diperbarui. Contohnya po.lines.service.test.ts:32 dan po.database.test.ts:56 tidak mengisi kolom supplier_payable_* yang baru diwajibkan. Selain itu, suite purchase Task 4 (:708) mencakup candidates: mapping candidates.service.ts:382 belum membawa category_slug, sehingga parse kontrak baru gagal sebelum perbaikan yang dijadwalkan pada Task 9.
  fix: Pindahkan pembaruan seluruh fixture Prisma langsung ke Task 2, dan mapping category_slug candidates ke Task 4. Verifikasi prerequisite commit sebelum melanjutkan consumer.
- id: F11
  severity: medium
  path: docs/superpowers/plans/2026-10-14-po-charge-category.md:949
  evidence: Lock kapasitas sudah melindungi create, tetapi update membaca existing sebelum lock dan hanya mengunci bila payload mengaktifkan kategori yang terbaca nonaktif. Update nama tetap menulis is_active: existing.is_active (:970). Skenario: A aktif pada jumlah 200; update nama membaca A aktif; request lain menonaktifkan A lalu create mengisi slot menjadi 200; update nama menulis snapshot lama dan mengaktifkan A kembali → 201 tanpa pemeriksaan kapasitas.
  fix: Ambil lock bersama sebelum membaca existing pada mutasi master, dan hindari menulis ulang is_active bila tidak dikirim. Tambahkan regresi update nama bersamaan dengan deactivate/create.

Coverage: Revisi ronde 3→4, tahap kompatibilitas database/shared, fixture langsung Prisma, mapping candidates, lock kapasitas, dan arsip balasan lengkap ronde 1–3.

Limitations: Review statis dan read-only; tidak menjalankan test/gate. F12 selesai pada tingkat dokumentasi; implementasi belum diverifikasi
```

## Disposisi

| ID | Disposisi | Bukti / lokasi |
|---|---|---|
| F5 | Diterima, diperluas lewat sapuan: 20 `prisma.purchaseOrder.create` di test lintas modul + 1 INSERT SQL ke tabel ter-migrasi (`purchase-index-plans.test.ts:205`) masuk Task 2 Step 7b dengan gate `bun run test` (API penuh) + `test:migration`; mapping candidates BE + passthrough `category_slug` di 5 pembangun charge FE + 3 test FE masuk Task 4 Step 4b/4d | Plan Task 2, 4, 7, 9, 12, 13; spec §7.1 |
| F11 | Diterima: lock diambil di awal transaksi create/update/remove sebelum membaca `existing`; `is_active` hanya ditulis bila dikirim; regresi sequential (deactivate → create → rename tidak mengaktifkan kembali) dan race update+create | Plan Task 5 Step 3 dan Step 1 |
