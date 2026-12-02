# QA final review, round 2

Reviewer: Codex `gpt-6.2-sol`, effort `high`, the same reviewer as [round 1](2026-12-01-rm-model-safety-qa-final-r1.md).
Read-only Orca dispatch `ctx_f75a65d69fc3` in the detached review worktree `mackerel-review` at `22149ead7`.
`git status --short` was empty before and after the review. Delta `1e09ae06c..22149ead7`: the QA report (Gemini,
`1dbbe556f`), the module docs `ui.md` and `README.md` (Claude coordinator, `c99947aaa`), the round 1 record, and ledger rows.
This round is also the review of the module docs delta (POLICY manual merge rule, item 3).

## Reviewer verdict as received

The reviewer answered in Indonesian. The text below is verbatim.

```text
Verdict: APPROVED
Summary: [Certain] Bukti tersimpan menutup ketiga temuan medium dari putaran 1. Empat temuan low tersisa pada pencatatan bukti. Result, QA sign-off, dan Black box sign-off tetap PENDING untuk kujangga.

Findings:
- id: QF8
  severity: low
  rule: docs/qa/README.md → White box testing
  path: docs/qa/2026-11-30-rm-model-safety.md:132
  evidence: WB6 menambahkan kutipan rm-planning.anchor.test.ts:211 untuk rumus stok anggota. Fixture di baris 91 memakai pengali 1, sehingga assertion current_stock di baris 224 tetap lulus jika perkalian dihapus. anchor-group.read.test.ts:412–420 menguji stok FG 50 dengan pengali 2 dan hasil 100.
  fix: Tambahkan judul dan lokasi tes anchor-group.read.test.ts:412 sebagai bukti pengali pada WB6.
- id: QF9
  severity: low
  rule: docs/qa/README.md → Black box testing / AC13
  path: docs/qa/2026-11-30-rm-model-safety.md:161
  evidence: Q2 mengatribusikan “AC13 T1–T6 visual/keyboard/narrow-viewport checks” ke Chromium. Log BB16 mencatat redirect ke FFO untuk T1. BB16 di baris 61 mengatribusikan pemeriksaan kolom T1 ke tes komponen.
  fix: Nyatakan di Q2 bahwa Chromium memeriksa redirect T1 dan perilaku T2–T6. Kutip tes komponen untuk teks dan urutan fokus T1.
- id: QF10
  severity: low
  rule: docs/qa/2026-11-30-rm-model-safety.md → Evidence provenance
  path: docs/qa/2026-11-30-rm-model-safety.md:20
  evidence: Baris berikutnya menyebut 557 tes memakai “same isolated DB and Redis”. Setelah delta, rujukan itu mengarah ke rm_safety_qa_r1_test dan Redis 6391 DB 1. Laporan putaran 1 mencatat suite 557 pada rm_safety_qa_sterlet_test dan Redis 6380 DB 12. Ledger baris 242 mencatat rerun HTTP dan Chromium.
  fix: Cantumkan SHA, database, dan Redis asli pada catatan 557 tes. Beri tanggal rerun HTTP pada catatannya sendiri.
- id: QF11
  severity: low
  rule: docs/qa/README.md → Black box testing
  path: docs/qa/2026-11-30-rm-model-safety.md:75
  evidence: Ringkasan menyebut hanya refresh 401 dan GET devtools yang gagal di luar injeksi BB26. browser-qa-results.json:622–625 juga merekam POST devtools yang dibatalkan. Baris 640–643 merekam 404 Materials dari API asli, bagian dari skenario error yang disengaja.
  fix: Ringkas kedua metode devtools dan sebutkan 404 asli bersama respons error BB26 yang diintersep.

Fixed from round 1:
QF1: fixed — BB26 mencatat empty1440Visible dan empty390Visible untuk Materials, dengan teks yang terlihat pada kedua tangkapan layar. BB-AC18B-REG memeriksa HTTP 400, BAD_REQUEST, dan pesan pada empat endpoint.
QF2: fixed — BB-AC19A memeriksa source_need [440,180,190,190], safety_stock 160, net_stock 840, current_stock 1000, total_demand 1160, dan need_produce 440 pada kedua respons. Urutan 500 lalu 440 dan halaman AC19 b 270, 230, 135 juga cocok.
QF3: fixed — Header dan checklist mencerminkan browser selesai serta Q2 tertutup. Ledger baris 238 menggantikan kesimpulan self-review sebelumnya. Result dan kedua sign-off tetap PENDING pada akhir laporan.
QF4: partly fixed — WB1 mengutip skenario tanpa M1 di recipe-bom.shared.test.ts:323. WB6 menunjuk rumus memberStock di rm-planning.source.shared.ts:265–275. WB9 menunjuk pemetaan quantity di rm-forecast.mapper.utils.ts:194. WB12 menunjuk panggilan logActivity di forecast.controller.ts:62. WB6 masih perlu mengutip tes pengali yang tepat (QF8).
QF5: partly fixed — WB9 mencatat BB15 dengan prefill 160 dan 600, Net Stock 840, serta tombol tersembunyi bagi akun read-only. WB10 mencatat pemeriksaan Tab T2/T3/T5/T6 dan caption T4 di empat viewport. BB16 dan WB10 menunjuk tes kolom T1 di columns.test.tsx:403. Ringkasan Q2 masih mengatribusikan T1 ke browser (QF9).
QF6: fixed — Langkah off-screen BB16 merekam scroll 168 → 833, tooltip sempat terbuka, lalu tertutup setelah 350 ms. Q4 menunjuk batas lebar di tooltip.tsx:47 dan tangkapan layar T5.
QF7: fixed — ui.md:35 dan :110–111 mencatat dua teks Forecast FG, T3 dan T6. README.md:225 mencatat BB16 dan menunjuk tes kolom T1 di columns.test.tsx:403.

Coverage: Lima file delta 1e09ae06c..22149ead7, semua rujukan path:line baru, kedua JSON, kedua harness, dan empat tangkapan layar. Tiga sel status yang berubah menjadi PASS didukung oleh BB6 melalui BB-AC5 dan status “Stok tidak cukup” dengan 1.160/−160 di BB16, WB9 melalui BB15, dan WB10 melalui BB16 serta tes komponen T1. BB23 memeriksa kode dan pesan overflow, BB25 mencatat 13 status RBAC dan batas 999.99, dan BB19 mencatat preview 440 serta redirect untuk akun yang ditolak. Ledger hanya menambah lima baris di bawah ## Ledger. Isi kutipan verdict putaran 1 identik dengan pesan worker_done Orca asli. POLICY.md §Manual merge rule item 3 dan aturan sign-off solo juga diperiksa.
Limitations: Review baca saja. Tes dan gate tidak dijalankan ulang. Hitungan suite historis berasal dari laporan dan ledger. Bukti browser Q3 berasal dari snapshot c99947aaa, tanpa reproduksi langsung pada base.
```

## Dispositions

The loop ends at this first `APPROVED` (`feature-execute` §4 step 5). The four low findings change no PASS result. The owner
signs this report, so the coordinator sent them to the QA report owner as a text-only fix (Gemini, `ctx_27d6654080b5`).
A QA report edit after the approval stays inside POLICY manual merge rule item 3 (`docs/qa/` is exempt).

| ID | Severity | Disposition | Owner |
|---|---|---|---|
| QF8 | low | accepted: cite the multiplier test in WB6 | QA report owner (Gemini) |
| QF9 | low | accepted: Q2 names the T1 redirect in Chromium and the T1 component test | QA report owner (Gemini) |
| QF10 | low | accepted: separate the original 557-test run from the 2026-12-01 HTTP rerun | QA report owner (Gemini) |
| QF11 | low | accepted: name both devtools methods and the real Materials 404 | QA report owner (Gemini) |
