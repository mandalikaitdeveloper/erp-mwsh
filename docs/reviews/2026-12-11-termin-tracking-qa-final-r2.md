# QA final review r2 (delta after Amendment 1) — termin-tracking S1

- Reviewed SHA: 484ec7c64 (delta from 553e93e4e)
- Reviewer: codex exec -s read-only, gpt-6-luna, effort medium

```text
Verdict: REVISE
Summary: [Certain] Sebagian besar cakupan Amendment 1 ada, judul tes yang dikutip ditemukan, dan loop CODE berakhir APPROVED. Namun BB30 mengutip tes yang menguji total pembayaran 6.000 pada batas 3.000, bukan kasus AC3b yang meminta 3.500; ledger juga tidak mencatat verifikasi web setelah commit kode final `307108d3d`.

Findings:
- id: F1
  severity: medium
  rule: AC3b
  path: docs/qa/2026-12-11-termin-tracking-s1.md:54
  evidence: BB30 menyebut skenario AC3b sebesar 3.500, tetapi judul tes yang dikutip menguji dua pembayaran 3.000 pada total term 3.000. Tes itu membuktikan penolakan overpayment, tetapi tidak membuktikan skenario 3.500 yang dinyatakan dalam AC3b.
  fix: Tambahkan atau kutip tes migrasi yang memasukkan pembayaran aktif dengan jumlah 3.500 pada term total 3.000, lalu selaraskan baris BB30 dengan tes tersebut.

- id: F2
  severity: low
  rule: Ledger
  path: docs/plans/2026-12-11-termin-tracking-s1.md:226
  evidence: Verifikasi final `a3120fe67` mendahului perubahan kode `307108d3d`. Baris fix mencatat web gate dan tes UI, tetapi ledger tidak memiliki baris verifikasi web terpisah pada commit kode final.
  fix: Tambahkan baris ledger verifikasi web pada atau sesudah `307108d3d`, dengan hasil dan bukti yang sesuai.

Coverage: `/tmp/purchase-termin-tracking/qa-final-r2/delta.diff`; `docs/qa/2026-12-11-termin-tracking-s1.md` (dibaca penuh); `docs/plans/2026-12-11-termin-tracking-s1.md` (Amendment 1 dan Ledger); semua `docs/reviews/2026-12-11-termin-tracking-code-a1-*.md` dan `-code-branch-a1-*.md`; `docs/modules/purchase/termin-tracking/README.md`; `docs/modules/purchase/termin-tracking/flow.md`; berkas tes yang dikutip di BB29–BB34.

Limitations: Tidak menjalankan tes sesuai instruksi. Pemeriksaan judul tes dilakukan dengan pencarian teks; hasil runtime dan isi log verifikasi di `/tmp/purchase-termin-tracking/final-verify2/` tidak diperiksa.```

## Dispositions

- F1 (medium) — accepted. AC3b now states the boundary (3.000,01) and the 3.000 + 3.000 case that the migration tests prove; BB30 cites the boundary test, the 6.000 test, and the exact-total test.
- F2 (low) — accepted. The ledger gets the web re-verify row on the final code commit `ab47b7671` when it completes.
