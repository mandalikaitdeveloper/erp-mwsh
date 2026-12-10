# CODE review r4 (track fe) — qc-sampling-standard-simplify

Reviewed SHA: 899197c80 (delta cb1332119..899197c80, `cusk-fe`)
Reviewer: codex:gpt-6.2-sol, effort high (Orca worker, detached review worktree `cusk-review`, `git status` clean before and after)
Builder: claude:claude-opus-5-5
Run: run_85b2f10a0210

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] Tes baru mengklaim pemulihan 409 umum yang tidak dapat diselesaikan dari dialog di halaman Incoming. Siklus untuk SAMPLING_PLAN_CHANGED kini menunggu detail dan semua rencana. Penerimaan snapshot baru menghapus pilihan gagal dan menormalkan pilihan yang menjadi default.

Findings:
- id: F1
  severity: medium
  rule: FQ01, FQ03, FU04
  path: apps/web/src/test/qc/incoming/incoming-decision-dialog.test.tsx:1076
  evidence: Kasus baru mensimulasikan POST 409 umum, rencana berhasil, lalu detail gagal 503. Wrapper pada baris 53 selalu merender dialog dan memasok detailRead="ready", sehingga Coba Lagi dapat diklik. Pada halaman sebenarnya, acknowledge melepas slot, dan 409 umum tidak menyetel planChanged. Saat detail gagal, incoming-detail.tsx:367–377 dan :396–397 membuat open false. Pengguna kehilangan alur retry di dialog, dan pembukaan berikutnya mereset isian yang belum disimpan.
  fix: Uji urutan itu melalui IncomingDetailPage dengan kode STALE_VERSION. Pertahankan dialog selama pemulihan penolakan yang sementara, lalu pastikan Coba Lagi memakai data terbaru dan mempertahankan isian. Pertahankan penutupan dan penyembunyian data pada 403 atau 404.

- id: F2
  severity: low
  rule: FU04, DS-M04
  path: apps/web/src/features/qc/incoming/components/incoming-decision-status.tsx:38
  evidence: Beri satu-satunya lot pilihan sendiri. Saat peringatan terbuka, pilih versi lain di tingkat dialog dan tahan GET. Tampilkan Rencana Terbaru hilang dan Simpan terkunci. refreshing mengecualikan pembacaan pilihan, dan baris 365 di incoming-decision-dialog.tsx tidak menampilkan status sibuk untuk lot yang punya pilihan sendiri. Pengguna tidak melihat alasan kedua aksi tertahan.
  fix: Tampilkan status pemuatan di pemilih tingkat dialog jika pembacaannya tidak memiliki baris lot yang menampilkan status sibuk.

- id: F3
  severity: low
  rule: FQ02
  path: apps/web/src/test/qc/incoming/incoming-detail-decision.test.tsx:233
  evidence: Varian plan changed menunggu teks peringatan yang juga tampil saat refresh masih berjalan. Coba Lagi baru dirender setelah 503 selesai. Tes dapat mencapai click sebelum tombol tersedia dan gagal sebelum memeriksa penolakan akses.
  fix: Tunggu tombol Coba Lagi tersedia sebelum memasang respons 403 dan mengkliknya.

- id: F4
  severity: low
  rule: FU05, DS-M06
  path: apps/web/src/features/qc/sampling-standard/components/sampling-standard-matrix-edit.tsx:33
  evidence: Enter pada sel matriks memulai penyimpanan dan mengganti elemen input yang sedang fokus. Jika server menolak penyimpanan, sel muncul kembali sebagai elemen baru tanpa fokus operator.
  fix: Pertahankan elemen input saat beralih ke read-only. Sembunyikan pesan dan gaya validasi selama status tersebut.

- id: F5
  severity: low
  rule: FT06
  path: apps/web/src/features/qc/sampling-standard/components/sampling-standard-matrix-edit.tsx:19
  evidence: ReadOnlyCellField mendeklarasikan tipe props inline.
  fix: Gunakan tipe props bernama di file komponen.

- id: F6
  severity: low
  rule: DS-W01
  path: apps/web/src/features/qc/incoming/components/incoming-decision-status.tsx:48
  evidence: Kegagalan pembacaan detail setelah SAMPLING_PLAN_CHANGED sekarang menampilkan Coba Lagi. Bagian States di baseline ui.md:239 masih menentukan Muat Ulang, dan dokumen perubahan belum menyebut penggantian label.
  fix: Catat label Coba Lagi untuk kegagalan refresh di dialog pada T21. Pertahankan Muat Ulang untuk refresh yang gagal setelah keputusan tersimpan.

Coverage: SHA 899197c80 dan kedua artefak diff cocok dengan Git. Diperiksa 13 file delta, termasuk lima file tes dan bukti keamanan T19 beserta kelanjutannya. Acuan mencakup AGENTS.md, CLAUDE.md, konteks produk, kelima dokumen modul, bagian baseline yang berlaku, tabel SOP, plan lengkap dengan T4 dan T16–T19, kontrak @erp/shared, katalog dan checklist frontend, DESIGN.md, dan kebijakan tes. Temuan ronde 3 F1–F4 terverifikasi untuk skenario asalnya. T24.16 tetap memeriksa pelepasan slot, rencana lama, larangan kirim, dan pemulihan setelah retry. T24.21 tetap memeriksa hilangnya data dan peringatan setelah 403 serta hanya satu POST, dengan celah sinkronisasi di F3. Koreksi SOP pencarian dan klarifikasi AC32 dari ronde 1 tetap di T21.

### Coverage (owasp.md)
- Idempotency: not found: slot tetap mencegah kirim bersamaan dan Kirim Ulang memakai key serta payload yang sama.
- Race conditions: not found: respons detail dan rencana yang tertunda menahan penerimaan snapshot. Pilihan lama gugur saat snapshot baru diterima. Lock dan tes paralel server menunggu integrasi.
- N+1: not found: satu pembacaan rencana per versi unik, dijalankan paralel. Tes layanan T16 memeriksa panggilan apiFetch.
- A01 Access control / API1 / API5 / API7: not found: pemeriksaan izin memilih, scope sesi, rute tetap, dan penyembunyian detail pada 403 atau 404 diperiksa. Tenant n/a (S09).
- A02 Misconfiguration / API8: n/a: delta tidak mengubah konfigurasi, header, CORS, atau transport.
- A03 Supply chain: n/a: delta tidak mengubah dependensi atau lockfile.
- A04 Cryptography: n/a: delta tidak mengubah token, cookie, atau pembentukan key.
- A05 Injection: not found: label, pesan, dan nilai dirender melalui React. Delta tidak menambah HTML mentah atau URL dari input.
- A06 Insecure design / API6: not found: keputusan tetap mengirim rencana yang dikonfirmasi dan server memvalidasi plan_key. Pembatasan laju server menunggu integrasi.
- A07 Authentication / API2: not found: pembacaan tetap memakai apiFetch dan scope sesi.
- A08 Data integrity: not found: normalisasi default menghapus slug dan alasan pilihan dari payload. Riwayat dan validasi server menunggu integrasi.
- A09 Logging and alerting: n/a: delta tidak menambah log atau alert keamanan. Activity log server menunggu integrasi.
- A10 Exceptional conditions: found: F1–F3 mencakup kegagalan pembacaan, status menunggu, dan sinkronisasi tes.
- API3 Object properties: not found: field keputusan berasal dari DTO bersama. Delta tidak menambah field otoritas klien.
- API4 Resource consumption: not found: batas pencarian 100 karakter, debounce 300 ms, dan deduplikasi versi tetap berlaku.
- API9 Inventory: not found: delta memakai endpoint yang tercatat di api.md. Postman tetap tugas T21.
- API10 Third-party APIs: n/a: delta hanya memakai API ERP.

Limitations: Review statis dan baca-saja. Saya tidak menjalankan tes, gate, atau browser. Ledger builder melaporkan 723 tes UI lulus dengan dua worker pada load 52–74. Track BE belum tergabung, sehingga route, otorisasi server, activity log, lock, constraint, dan hasil transaksi dinilai dari kontrak.

## Dispositions

| Finding | Disposition | Reason or fix owner |
|---|---|---|
| F1 | accepted | fe fix dispatch r4: keep the dialog open through a temporary detail read failure after a refused POST; close and hide only on 403 or 404; page-level test through IncomingDetailPage with STALE_VERSION |
| F2 | accepted | fe fix dispatch r4: loading status at the dialog-level picker when no lot row shows it |
| F3 | accepted | fe fix dispatch r4: wait for Coba Lagi before the 403 answer |
| F4 | accepted | fe fix dispatch r4: keep the input element when it turns read-only |
| F5 | accepted | fe fix dispatch r4: named props type (FT06) |
| F6 | accepted | T21 records: ui.md States notes "Coba Lagi" for a failed refresh inside the dialog; "Muat Ulang" stays for a failed refresh after a stored decision |
