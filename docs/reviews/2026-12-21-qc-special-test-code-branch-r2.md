# Review — qc special test, CODE branch r2

- Reviewed SHA: 60619ee33 (branch `feature/qc-special-test`; delta `4c82342e1..60619ee33 -- apps packages docs/modules docs/product-context.md`, 27 files)
- Reviewer: codex (Orca 1.4.314), model gpt-6.3-astra, effort high, detached review worktree `jawfish-review`
- Team mode: coordinated by the QA holder (Kujangga)
- Verdict: APPROVED (4 low, docs only) — round 2 of the cap 2
- Transport: `worker_done`, SHA match, `git status --short` empty before and after

## Reply (verbatim)

Verdict: APPROVED
Summary: [Certain] C1 sudah menutup masalah cache detail Goods Issue. Tidak ada temuan high atau medium yang terbuka. Empat catatan low tersisa pada dokumentasi, termasuk dua bagian dari C7 dan C8.

Findings:
- id: C7
  severity: low
  rule: module-documentation 2, BR7, BR22
  path: docs/modules/qc/special-test/ui.md:74-76,86,150-152
  evidence: [Certain] Matriks dan api.md sudah benar. Tabel Elements masih mencantumkan sampling-choose saja untuk pemilih dan release saja untuk tindak lanjut HOLD. Dengan choose tanpa sampling-standard:read, pemilih tetap tersembunyi dan centang tanpa default tetap mati. Lihat apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx:66 dan special-test-card.tsx:86,99,163.
  fix: Rujuk matriks dari ketiga baris Elements. Sebutkan kedua izin pemilih dan syarat decide bersama release untuk tindak lanjut HOLD.
- id: C8
  severity: low
  rule: module-documentation 2
  path: docs/modules/qc/special-test/api.md:26-42,128-136
  evidence: [Certain] Respons dan kedua fixtur kini sesuai. Tabel permintaan masih menyalin ketujuh bidang QCSpecialTestFieldsSchema dari packages/shared/src/qc/incoming/incoming-decision.schema.ts:90-101. Aturan 2 melarang salinan tersebut.
  fix: Rujuk QCSpecialTestFieldsSchema dan QCDecisionItemInputSchema. Pertahankan aturan bisnis, izin, dan kasus kesalahan di api.md.
- id: C12
  severity: low
  rule: module-documentation 2, S11
  path: docs/modules/qc/special-test/flow.md:24-27
  evidence: [Certain] Diagram menempatkan penulisan baris audit bersama hasil setelah penyegaran status. storeDecision sudah menulis INCOMING_DECIDED sebelum createSpecialTests di apps/api/src/modules/application/qc/incoming/incoming.decision.service.ts:289-304 dan internal/incoming-decision-posting.shared.ts:111-122. Pada akhir transaksi, apps/api/src/modules/application/qc/internal/qc.shared.ts:278-281 membaca baris itu dan menambahkan hasil ke payload.
  fix: Tempatkan pembuatan audit bersama keputusan sebelum uji khusus. Sebutkan pembaruan hasil pada baris audit sebelum commit.
- id: C13
  severity: low
  rule: module-documentation 2, BR10, AC22
  path: docs/modules/qc/final-decision/ui.md:176, docs/modules/qc/final-decision/README.md:367
  evidence: [Certain] Pesan baru menyebut “per uji”, tetapi petunjuk masih mematikan semua tombol pada “5 photos in the whole check”. AC71 juga masih menolak foto keenam tanpa membatasi skenarionya pada satu uji. AC22 mengizinkan lima foto visual dan lima foto khusus. apps/web/src/features/qc/incoming/components/decision-defect-lines.tsx:45-47,113-115 menghitung per daftar uji.
  fix: Batasi contoh AC71 dan penonaktifan tombol pada satu uji. Nyatakan bahwa uji lain tetap dapat menerima foto.

Fixed check: [Certain] C1–C5 fixed. C7 not fixed (Elements belum selaras dengan matriks). C8 not fixed (salinan skema permintaan masih ada). C9 fixed (foto, rencana, Goods Issue, baris cacat, commit, dan log saat replay sudah sesuai, lihat C12 untuk langkah audit baru). C10 dan C11 fixed. C6 tetap menjadi risiko low yang diterima untuk tindak lanjut ARC.
Coverage: [Certain] HEAD 60619ee33 sesuai. SHA-256 diff tersimpan cocok dengan git diff 4c82342e1..60619ee33 pada cakupan yang diminta. Saya memeriksa 27 berkas delta, konteks langsung, pengujian regresi, ledger baris 306–308, dan bukti keamanan FE. Ledger mencatat 5.268 tes logika dan 1.117 tes UI QC serta pengulangan AC35.

### Coverage (owasp.md)
- Idempotency: not found. Pemeriksaan ukuran berjalan sebelum submit. Pengiriman ulang tetap memakai kunci dan isi yang sama.
- Race conditions: not found. Saya memeriksa referensi jalur foto dan daftar setelah await serta dua skenario penghapusan kartu saat penyalinan.
- N+1: not found. Invalidasi memakai kelompok kunci. Tes cache memeriksa satu panggilan detail saat kembali.
- A01 Access control / API1 / API5 / API7: found C7 pada dokumentasi. Saya mencocokkan izin pemilih, keputusan, kategori PO, dan keputusan akhir. S09 n/a.
- A02 Misconfiguration / API8: not found. Batas multipart pada controller dan batas JSON frontend memakai konstanta yang sama.
- A03 Supply chain: n/a. Tidak ada perubahan dependensi.
- A04 Cryptography: n/a. Tidak ada perubahan kriptografi.
- A05 Injection: not found. Nama uji tersimpan dirender sebagai teks JSX.
- A06 Insecure design / API6: not found. Saya memeriksa FIRST, LATER, rekomendasi sampel awal, serta perubahan LOT_DECIDED dua arah.
- A07 Authentication / API2: n/a. Delta tidak mengubah autentikasi.
- A08 Data integrity: not found. Saya memeriksa pemilik sampel, respons lanjutan tanpa uji baru, riwayat, dan cetak.
- A09 Logging and alerting: found C12 pada dokumentasi. Saya menelusuri pembuatan audit, penyimpanan hasil, log setelah commit, dan replay.
- A10 Exceptional conditions: not found. Saya memeriksa pesan validasi, isian setelah penolakan ukuran, dan refreshQueryKeys saat pembacaan ulang gagal.
- API3 Object properties: not found. Rekomendasi LATER memakai data tersimpan tanpa menambah special_tests pada permintaan.
- API4 Resource consumption: found C13 pada dokumentasi. Saya membandingkan batas foto per uji dan ukuran UTF-8 pada 262.144 serta 262.145 byte.
- API9 Inventory: found C8 pada dokumentasi. Saya mencocokkan skema permintaan, full_inspection, dan sample_decision_slug.
- API10 Third-party APIs: n/a. Delta tidak menambah integrasi.

Limitations: [Certain] Ulasan statis hanya pada delta dan konteks langsung. Sesuai mandat, saya tidak mengubah berkas atau menjalankan tes, gate, browser, maupun basis data. Hasil eksekusi berasal dari catatan pembuat.

## Dispositions

| Finding | Disposition |
|---|---|
| C7 (rest) | accepted — fixed in `54c10cb65`: the three Elements rows name both picker keys and decide + release, with a link to the matrix |
| C8 (rest) | accepted — fixed in `54c10cb65`: the request table is replaced by a reference to `QCSpecialTestFieldsSchema` and `QCDecisionItemInputSchema`; the rules, keys, and error cases stay |
| C12 | accepted — fixed in `54c10cb65`: the audit row is written with the decision and gets the result before the commit |
| C13 | accepted — fixed in `54c10cb65`: final-decision AC71 and the "Tambah Foto" row count 5 photos per test |

The fixes are documentation only; no code changed after 60619ee33. The QA final review round reads the head.
