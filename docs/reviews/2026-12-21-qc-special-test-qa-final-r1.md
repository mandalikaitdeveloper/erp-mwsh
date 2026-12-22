# Review — qc special test, QA final review r1

- Reviewed SHA: 935916f09 (branch `feature/qc-special-test`; QA report `docs/qa/2026-12-21-qc-special-test.md` at 4ede0e832; diff `ed062d6ff..935916f09`)
- Reviewer: codex (Orca 1.4.314), model gpt-6.3-astra, effort high, detached review worktree `jawfish-review`
- Team mode: QA position (Kujangga) with the agent reviewer under it (`.agents/prompt-review.md` → Team mode)
- Verdict: REVISE (2 medium, 5 low) — round 1 of the cap 2
- Transport: `worker_done`, SHA match, `git status --short` empty before and after

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] Semua 66 BB dan 33 WB tersedia, tetapi bukti izin belum cukup untuk menyatakan semuanya PASS. Saya juga menemukan data simulasi yang berbeda dari respons API dan beberapa rujukan yang perlu diperbaiki.

Findings:
- id: Q2
  severity: medium
  rule: L235, AC35, BR19, S05
  path: docs/qa/2026-12-21-qc-special-test.md:97
  evidence: [Certain] README.md:232 mensyaratkan koreksi oleh pengguna dengan `qc:incoming:correct`. Tes BB35 di apps/api/src/test/qc/incoming/incoming.special-test-followup.test.ts:261 memakai `correctDecisionOf`. incoming.decision-lot.fixture.ts:51–55 menjalankan koreksi sebagai SYSTEM_ACTOR dengan perms kosong dan is_system=true (incoming.fixture.ts:19–21). qc/internal/qc.shared.ts:72 melewati pemeriksaan kunci untuk aktor itu. Tes tetap hijau jika pengguna biasa dengan izin koreksi ditolak. Saldo 987 dan status POSTED sudah diuji.
  fix: Jalankan koreksi AC25 dengan akun non-sistem yang memiliki izin koreksi dan akses baca kategori PO. Pertahankan bukti alasan, status, saldo, dan Riwayat. Perbarui BB35 setelah tes lulus.
- id: Q3
  severity: medium
  rule: BR11, AC27, L235
  path: docs/qa/2026-12-21-qc-special-test.md:149
  evidence: [Certain] BR11 menyatakan `qc:incoming:decide` cukup bersama akses kategori. apps/api/src/test/qc/incoming/incoming.special-test-issue.test.ts:44,111–117 membuktikan ketiadaan `qc:issue`, tetapi DECIDE_KEYS juga memberi release, correct, count dan izin lain (incoming.fixture.ts:28–33). Tes langsung memanggil service. Kontrol positif rute AC26 juga memakai semua kunci tersebut (incoming.special-test.routes.test.ts:43–44,120–136). Syarat release tambahan pada Cek ulang akan lolos dari kedua tes.
  fix: Uji permintaan AC25 melalui rute dengan token non-sistem berisi incomingDecide dan purchase.localRead saja. Pastikan respons 201, satu Goods Issue 13 dan sisa 987. Rujuk tes itu di BB27 dan WB11.
- id: Q4
  severity: low
  rule: AC40, BR16, L235, C8
  path: apps/web/src/test/qc/incoming/incoming-detail-decision.test.tsx:613–632
  evidence: [Certain] Tes layar BB40 mewarisi `special_tests: [bocor]` dari baris 538 dan mengharuskan teks RELEASE sebelum keputusan akhir. Respons lanjutan sebenarnya berisi `special_tests: []` dan menunjuk HOLD melalui sample_decision_slug (special-test/api.md:135–136, incoming.decision-view.test.ts:324). Sebelum keputusan akhir, good_qty masih nol sehingga quality_status null (incoming.decision.service.ts:292, decision-calculation.ts:220–224). Tes API terpisah membuktikan saldo 987. Pola penyalinan serupa ada pada tes WB18 untuk held rest di ba-hold-print.test.ts:109–112,161.
  fix: Kosongkan special_tests pada kedua referensi. Gunakan quality_status null untuk AC40. Periksa sisa 987, jumlah keluar 13 dan satu nomor Goods Issue tanpa mensyaratkan label RELEASE.
- id: Q5
  severity: low
  rule: AC31, BR17, L235
  path: docs/qa/2026-12-21-qc-special-test.md:93
  evidence: [Certain] Bukti rute daftar BB31 di apps/api/src/test/qc/issue/issue.routes.test.ts:96–109 membuat loanBody dan mengharapkan special_test null. Tes UI menyuntikkan angka 13 sendiri. Tes API AC31 di incoming.final-decision.test.ts:531–546 memeriksa Riwayat dan Keputusan Akhir tanpa membaca daftar. Tes daftar aktual di incoming.special-test-followup.test.ts:495–517 memeriksa nama dan lot, tanpa memeriksa jumlah keluar.
  fix: Baca daftar Goods Issue untuk lot AC31. Cocokkan nomor dengan Riwayat, nama uji, kode lot dan summary.issued_qty 13 pada baris yang sama. Rujuk tes itu di BB31.
- id: Q6
  severity: low
  rule: L235, N4, N8, BR7
  path: docs/qa/2026-12-21-qc-special-test.md:127
  evidence: [Certain] BB65 menyebut kedua jenis uji pada satu lot. Tes AC44 di po.reject-followup.test.ts:542 dan tes UI di po-reject-followups.test.tsx:66 memakai dua lot berbeda. Kasus gabungan tersedia di po.reject-followup.test.ts:556–581. WB10 baris 148 menyebut replay, tetapi tes N4 di incoming.special-test.test.ts:345–358 hanya menguji penolakan permintaan baru. WB7 baris 145 menunjuk baris 191 yang membentuk plan, sedangkan chosen_reason disimpan pada baris 190.
  fix: Tambahkan tes AB11 gabungan ke BB65 dan tes AB26 di incoming.decision-defects.test.ts:518–545 ke WB10. Arahkan WB7 ke incoming-decision-rules.shared.ts:188–190.
- id: Q7
  severity: low
  rule: AC8, L235
  path: docs/qa/2026-12-21-qc-special-test.md:70
  evidence: [Certain] BB8 mencatat HTTP 422 untuk Total Issue yang hilang. apps/api/src/test/qc/incoming/incoming.special-test.routes.test.ts:108–111 hanya membandingkan jalur details dan status penyimpanan. Respons 400 dengan jalur yang sama juga lolos.
  fix: Periksa status 422 dan kode VALIDATION_ERROR bersama jalur field, atau batasi hasil BB8 pada penolakan yang terbukti.
- id: Q8
  severity: low
  rule: -
  path: docs/qa/2026-12-21-qc-special-test.md:182–189
  evidence: [Certain] Bagian accepted low risks mengelompokkan B3 sebagai low. docs/reviews/2026-12-21-qc-special-test-code-be-r1.md:27–28,99 dan ledger:291 mencatat medium yang ditolak untuk cabang ini karena sudah ada sebelumnya. Reviewer menerima penolakan itu di code-be-r2.md:36,69. Catatan tersebut tidak menunjukkan penurunan tingkat risiko.
  fix: Pertahankan B3 sebagai tindak lanjut terpisah. Cantumkan tingkat medium awal dan keputusan penolakan yang diterima pada r2 tanpa membuka kembali B3.

Coverage: [Certain] HEAD 935916f09, diff ed062d6ff..935916f09, seluruh ID BB1–BB66 dan WB1–WB33, sembilan pasangan N8, serta lokasi kode WB. Sampel Given dan Then mencakup AC1–AC45, AB1–AB12, BR1–BR4, BR6–BR24 dan kasus N8. Saya mencocokkan empat self-review pada ledger:247,258,278,285, seluruh 21 catatan review, SHA perbaikan dan empat risiko. Perintah, exit dan jumlah yang tercatat sesuai ledger:305,310–312. Ketiga berkas tes dengan kegagalan lama di luar diff. Status implemented, sembilan changed by, PRD qa dan POST Postman set-special-default tersedia. Tidak ada perubahan apps atau packages setelah 60619ee33.
Limitations: [Certain] Tinjauan baca-saja berdasarkan sumber, diff dan catatan hasil. Saya tidak menjalankan tes, gate atau browser. Tata letak cetak AC34 tidak diverifikasi sesuai keputusan pengguna.

## Dispositions

| Finding | Disposition | Owner |
|---|---|---|
| Q2 medium | accepted — a correction test with a non-system actor that holds `qc:incoming:correct` and the PO category read; BB35 and WB19 cite it | BE (test), QA (report) |
| Q3 medium | accepted — a route test of the AC25 save with a token of `qc:incoming:decide` and the PO category read only (201, one Goods Issue 13, rest 987); BB27 and WB11 cite it | BE (test), QA (report) |
| Q4 low | accepted — follow-up fixtures with `special_tests: []` and `sample_decision_slug`, `quality_status` null before the final decision | FE (test) |
| Q5 low | accepted — read the Goods Issue list of the AC31 lot and match number, test name, lot code, and `summary.issued_qty` 13 in one row | BE (test), QA (report) |
| Q6 low | accepted — BB65 cites the combined AB11 test, WB10 cites the AB26 replay test, WB7 points at lines 188–190 | QA (report) |
| Q7 low | accepted — assert 422 and `VALIDATION_ERROR` with the field path | BE (test), QA (report) |
| Q8 low | accepted — B3 listed as a medium that the be r1 review rejected as pre-existing and r2 accepted, kept as a separate follow-up | QA (report) |

Order: BE and FE test fixes in parallel, merge, a CODE review round on the delta, then the QA report update and QA final review r2.
