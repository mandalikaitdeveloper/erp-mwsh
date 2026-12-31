# PLAN review r1 — Purchase Payment month filter

Reviewed commit: `967abef32` · Reviewer: Codex CLI 0.179.0, `gpt-6.1-sol`, effort high

Verdict: REVISE
Summary: [Certain] Ada dua celah verifikasi dan tiga ketidaksesuaian SOP dalam rencana. Urutan kontrak → backend → frontend sudah benar; keputusan tanggal dan default tetap diterima.
Findings:
- id: F1
  severity: medium
  rule: feature-plan checklist L217, L268
  path: docs/plans/2026-12-31-purchase-payment-month-filter.md:50
  evidence: T9 hanya mencakup AC39–AC42, AC44, dan AC45. AC37–AC38 hanya masuk verifikasi backend T6. Jika payment-page.tsx tidak meneruskan due_month ke summary atau daftar invoice, uji service tetap lulus. Tampilan dan nominal setelah pemilihan bulan belum memiliki uji UI yang diwajibkan checklist.
  fix: Tambahkan kasus UI AC37–AC38 pada T9. Periksa query kedua tab, query summary, dan nilai kartu yang dirender setelah bulan dipilih.
- id: F2
  severity: medium
  rule: BR26, feature-plan checklist L007, L471
  path: docs/plans/2026-12-31-purchase-payment-month-filter.md:47
  evidence: T6 memverifikasi AC37–AC41 dan AC43. AC38 menguji tiga kartu nominal IDR, tetapi BR26 mengubah seluruh enam kartu. Belum ada kasus bernama untuk kartu status, term_count, atau ekuivalen IDR dengan due_month. Skenario: termin November dan Desember sama-sama overdue; kartu Overdue masih menjumlahkan keduanya saat November dipilih. Kasus AC yang disebut dapat tetap lulus.
  fix: Tambahkan verifikasi BR26 untuk ketiga kartu status beserta term_count, ekuivalen IDR dengan kurs terkunci, dan bulan tanpa termin.
- id: F3
  severity: low
  rule: feature-plan Ownership rules
  path: docs/plans/2026-12-31-purchase-payment-month-filter.md:80
  evidence: Ownership memberikan seluruh docs/reviews/ kepada qa. Namun T7 dan T10 mengharuskan track be dan fe menghasilkan berkas security di direktori tersebut. Kedua track tidak memiliki izin menulis berkas bukti yang diwajibkan tugasnya.
  fix: Berikan setiap berkas security kepada track pembuatnya. Batasi ownership qa pada berkas review QA yang spesifik.
- id: F4
  severity: low
  rule: feature-plan step 10, Task rules L477
  path: docs/plans/2026-12-31-purchase-payment-month-filter.md:46
  evidence: T5 hanya mencatat Contract SHA. T3 tidak mencantumkan PRD, sedangkan perubahan status berikutnya baru terdapat pada T12 menjadi qa. Tidak ada tugas untuk status contract-locked dengan Next BE, FE yang diwajibkan saat hand-off kontrak.
  fix: Tambahkan tugas status PRD setelah kontrak terkunci dan sebelum T6. Cantumkan berkas, status, SHA, dan verifikasinya.
- id: F5
  severity: low
  rule: feature-plan step 8
  path: docs/plans/2026-12-31-purchase-payment-month-filter.md:45
  evidence: Satu-satunya self-review ARC berada pada T4, setelah T3. T3 bergantung pada T2 yang sudah mensyaratkan start bundle disetujui. Skill mewajibkan self-review rencana oleh ARC sebelum start bundle.
  fix: Tempatkan self-review rencana sebelum persetujuan start bundle. Bedakan pemeriksaan kontrak setelah T3 bila pemeriksaan tambahan diperlukan.
Coverage: [Delta design.diff dan design-r2.diff; BR25–BR29; AC37–AC45; ui.md; api.md; baris PRD; seluruh rencana; tujuh berkas kode utama; payment.queries.ts; pengujian tersedia yang disebut rencana; konfigurasi runner; katalog backend/frontend; DESIGN.md; feature-plan dan plan-checks; QA README; AGENTS.md; product-context.md.]
Limitations: [Review statis atas berkas tersedia untuk commit yang dinyatakan 967abef32; identitas commit tidak diverifikasi melalui git. payment-page.test.tsx belum tersedia dan diperlakukan sebagai berkas baru T9. Tidak ada perubahan berkas, git, pengujian, gate, atau browser yang dijalankan.]

## Dispositions

- F1: accepted. T9 adds AC37 and AC38 (note N6).
- F2: accepted. T6 adds the BR26 cases of note N5.
- F3: accepted. Each track owns its security evidence file.
- F4: accepted. T5 writes `contract-locked`; the new T18 writes `planned`.
- F5: accepted. T4 runs before the start bundle.
