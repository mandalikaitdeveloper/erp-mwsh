# CODE review r3 (track fe) — qc-sampling-standard-simplify

Reviewed SHA: cb1332119 (delta 7a73f7ec3..cb1332119, `cusk-fe`)
Reviewer: codex:gpt-6.2-sol, effort high (Orca worker, detached review worktree `cusk-review`, `git status` clean before and after)
Builder: claude:claude-opus-5-5
Run: run_85b2f10a0210

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] Dua perbaikan ronde 2 masih menyisakan kasus pada pemulihan 409 dan percobaan ulang pilihan standar. Penguncian matriks selama pengisian ulang dan setelah pengisian ulang draf lama sudah sesuai BR19.

Findings:
- id: F1
  severity: medium
  rule: BR14, AC18, AC19, FU04
  path: apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx:282
  evidence: Setelah 409 SAMPLING_PLAN_CHANGED, detail Incoming dibaca oleh onPlanChanged, sementara refreshPlans menerima Promise.resolve(true). Jika rencana pilihan selesai lebih dulu, refresh kembali idle dan Simpan aktif saat detail masih dimuat. Peringatan mencegah POST. Jika detail kemudian gagal dengan 503, dialog menampilkan Muat Ulang tanpa pesan kegagalan atau Coba Lagi. Tes 409 umum memberi hasil detail lebih dulu, sedangkan tes SAMPLING_PLAN_CHANGED hanya menahan pembacaan rencana pilihan.
  fix: Teruskan hasil pembacaan detail yang sebenarnya ke refreshPlans. Tunggu detail dan semua rencana dalam satu siklus. Uji rencana berhasil lebih dahulu, detail gagal, lalu Coba Lagi berhasil.

- id: F2
  severity: medium
  rule: BR13, AC16, L461
  path: apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx:230
  evidence: Snapshot dialog memakai A dan detail terbaru memakai B sebagai default. Pengguna memilih B saat peringatan terbuka, tetapi GET rencana B gagal dan menyimpan readFailed. Tampilkan Rencana Terbaru menetapkan B sebagai default dan membiarkan readFailed. Coba Lagi mengirim ulang pilihan B dari snapshot lama. Saat GET berhasil, baris 209 memasang slug B sebagai pilihan tersendiri. Pemicu menampilkan B (Default), tetapi Simpan mewajibkan alasan dan menyertakan slug serta alasan B.
  fix: Bersihkan pilihan gagal saat menerima snapshot baru. Normalisasi pilihan terhadap default yang dikonfirmasi saat menerapkan hasil. Uji respons 503, penerimaan default baru, dan payload setelah percobaan ulang.

- id: F3
  severity: low
  rule: FU04, DS-M04
  path: apps/web/src/features/qc/incoming/components/incoming-sampling-standard-combobox.tsx:73
  evidence: Buka daftar dari cache lalu ketik istilah baru tanpa koneksi. Setelah debounce, kueri tanpa data berstatus pending dan fetchStatus paused. holding mengosongkan opsi dan menyembunyikan pesan kosong. searching menjadi false, sehingga pemilih tinggal berisi kotak pencarian tanpa status atau petunjuk.
  fix: Tampilkan status saat pembacaan istilah aktif dijeda. Pertahankan pemblokiran opsi lama dan uji perubahan status saat koneksi kembali.

- id: F4
  severity: low
  rule: DS-M06
  path: apps/web/src/features/qc/sampling-standard/components/sampling-standard-matrix-edit.tsx:50
  evidence: Isi Ac sama dengan n dan klik Simpan hingga sel menunjukkan kesalahan. Pilih AQL baru, konfirmasi pengisian ulang, lalu tahan respons GET. Sel menjadi read-only, tetapi InputForm masih menampilkan pesan dan warna kesalahan hingga pengisian ulang berhasil.
  fix: Sembunyikan validasi sel selama read-only. Pertahankan kesalahan pada form agar tampil lagi jika pembacaan ISO gagal.

Coverage: SHA cb1332119 dan kedua artefak diff cocok dengan Git. Diperiksa 11 file delta, termasuk tiga file tes dan bukti T19. Acuan mencakup AGENTS.md, CLAUDE.md, konteks produk, dokumen modul dan baseline terkait, keputusan SOP, plan lengkap, catatan T16–T19 dan kelanjutan, kontrak T4, perubahan BR19 di 066f56128, katalog frontend, DESIGN.md, kebijakan tes, dan disposisi ronde 1–2. Ronde 2 F2, F5, F6 dan penyempitan kueri tes Batal terverifikasi. Ronde 2 F1, F3 dan F4 membaik, dengan kasus tersisa pada F1–F3 di atas. Klarifikasi AC32 dan koreksi SOP pencarian tetap tercatat untuk T21.

### Coverage (owasp.md)
- Idempotency: not found: delta mempertahankan slot yang memakai payload dan key yang sama selama hasil belum pasti.
- Race conditions: found: F1 dan F2 mencakup urutan pembacaan dan pergantian snapshot. Lock, constraint, dan tes paralel server menunggu integrasi.
- N+1: not found: pemulihan membaca rencana paralel per versi unik. Pilihan lot memakai pembacaan yang sama. Tes layanan untuk panggilan apiFetch berasal dari T16.
- A01 Access control / API1 / API5 / API7: not found: pembacaan rencana tetap memakai scope sesi, izin memilih, dan rute tetap. Tenant n/a (S09).
- A02 Misconfiguration / API8: n/a: delta tidak mengubah transport, header, CORS, atau konfigurasi.
- A03 Supply chain: n/a: delta tidak mengubah dependensi atau lockfile.
- A04 Cryptography: n/a: delta tidak mengubah token, cookie, atau pembuatan key.
- A05 Injection: not found: label pemicu, hasil pencarian, dan pesan status dirender sebagai teks React.
- A06 Insecure design / API6: found: F2 meminta dan dapat mengirim alasan untuk default. Pembatasan laju dan validasi aturan bisnis server menunggu integrasi.
- A07 Authentication / API2: not found: pembacaan tetap memakai klien API dan scope sesi yang ada.
- A08 Data integrity: found: F2 dapat mengirim slug dan alasan untuk pilihan default. Validasi kunci rencana dan penyimpanan Riwayat menunggu integrasi.
- A09 Logging and alerting: n/a: delta tidak mengubah log atau alert keamanan. Activity log server menunggu integrasi.
- A10 Exceptional conditions: found: F1, F3, dan F4 mencakup respons gagal, pembacaan dijeda, dan status validasi saat menunggu.
- API3 Object properties: not found: struktur DTO keputusan dan sumber kunci rencana tetap dari kontrak. Otorisasi field server menunggu integrasi.
- API4 Resource consumption: not found: pencarian tetap memakai debounce 300 ms dan batas 100 karakter. Pembacaan rencana dideduplikasi per versi.
- API9 Inventory: not found: delta memakai endpoint yang tercantum di api.md. Pembaruan Postman ada di T21.
- API10 Third-party APIs: n/a: delta hanya memakai API ERP.

Limitations: Review statis dan baca-saja. Saya tidak menjalankan tes, gate, atau browser. Bukti orkestrator mencatat file edit lulus 67/67 pada load 4–7. Dua eksekusi suite terdampak mengalami timeout di file edit pada load 16–23 dengan sekitar 56 MB memori bebas. Track BE belum tergabung, sehingga otorisasi rute dan integritas transaksi dinilai dari kontrak.

## Dispositions

| Finding | Disposition | Reason or fix owner |
|---|---|---|
| F1 | accepted | fe fix dispatch r3, structural: one refresh cycle over the detail read and every plan read |
| F2 | accepted | fe fix dispatch r3, structural: one point that applies a confirmed snapshot clears failed choices and normalizes every choice to the confirmed default; a late result is normalized at apply. The server stores no reason for the default slug (be L2), so the impact is a wrong prompt and payload, not a stored reason |
| F3 | accepted | fe fix dispatch r3: paused term read shows a status |
| F4 | accepted | fe fix dispatch r3: hide cell validation while read-only, keep the form errors |
