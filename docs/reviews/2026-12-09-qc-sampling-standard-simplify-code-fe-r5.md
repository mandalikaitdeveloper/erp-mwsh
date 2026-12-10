# CODE review r5 (track fe) — qc-sampling-standard-simplify

Reviewed SHA: df67743fd (delta 899197c80..df67743fd, `cusk-fe`)
Reviewer: codex:gpt-6.2-sol, effort high (Orca worker, detached review worktree `cusk-review`, `git status` clean before and after)
Builder: claude:claude-opus-5-5
Run: run_85b2f10a0210

## Reply (verbatim)

Verdict: APPROVED
Summary: [Certain] Pemulihan `STALE_VERSION` kini mempertahankan isian setelah 503 dan menutup dialog setelah 403 atau 404. Sel matriks mempertahankan elemen input saat menjadi read-only. Satu temuan rendah tersisa pada penggunaan ulang `InputForm`.

Findings:
- id: F1
  severity: low
  rule: FF01, FU05
  path: apps/web/src/features/qc/sampling-standard/components/sampling-standard-matrix-edit.tsx:22
  evidence: `CellField` menduplikasi konversi angka, label, dan pesan validasi milik `InputForm`. Konversinya melewatkan normalisasi nol di depan pada `apps/web/src/components/ui/form/input.tsx:59`. Handler roda pada baris 30 juga melepas fokus saat sel read-only, padahal roda saat itu tidak dapat mengubah nilainya.
  fix: Gunakan `InputForm` dengan dukungan menyembunyikan validasi saat read-only. Pertahankan elemen input yang sama dan lewati blur roda saat read-only.

Coverage: HEAD `df67743fd` dan kedua artefak diff cocok dengan Git. Saya memeriksa sembilan file delta, termasuk tiga suite UI dan bukti keamanan T19. Acuannya mencakup AGENTS.md, CLAUDE.md, konteks produk, lima dokumen modul, baseline yang relevan, tabel SOP, plan lengkap, kontrak T4, katalog frontend, DESIGN.md, dan kebijakan tes. F1–F5 ronde 4 terverifikasi pada skenario asalnya. Tes menunggu tombol Coba Lagi, memeriksa isi payload setelah retry, dan memastikan fokus bertahan saat server menolak simpan. F6 ronde 4 tetap tercatat untuk T21, termasuk perbedaan label Coba Lagi di dialog dan Muat Ulang setelah simpan.

### Coverage (owasp.md)
- Idempotency: not found: slot mencegah kirim bersamaan. Kirim Ulang memakai key dan payload tersimpan. Retry setelah 409 terkonfirmasi memakai versi detail terbaru.
- Race conditions: not found: Simpan menunggu detail dan semua pembacaan rencana. Penerimaan snapshot tetap membandingkan versi lot dan plan key.
- N+1: not found: refresh membaca detail sekali dan rencana sekali per versi unik. Tes layanan memeriksa panggilan apiFetch secara persis.
- A01 Access control / API1 / API5 / API7: not found: guard, izin aksi, scope sesi, dan penyembunyian detail pada 403/404 diperiksa. Tenant n/a (S09).
- A02 Misconfiguration / API8: n/a: delta tidak mengubah konfigurasi, header, atau transport.
- A03 Supply chain: n/a: delta tidak mengubah dependensi atau lockfile.
- A04 Cryptography: n/a: delta tidak mengubah token, cookie, atau pembentukan key.
- A05 Injection: not found: status dan pesan validasi dirender sebagai teks React. Delta tidak menambah HTML mentah atau tujuan URL.
- A06 Insecure design / API6: not found: keputusan mengirim plan key yang ditampilkan dan versi yang dikonfirmasi. Perhitungan serta pembatasan laju server menunggu integrasi.
- A07 Authentication / API2: not found: pembacaan tetap memakai apiFetch dan scope sesi. Delta tidak mengubah bootstrap atau refresh token.
- A08 Data integrity: not found: delta tidak menambah field otoritas klien. Simpan tetap tertahan saat pembacaan gagal.
- A09 Logging and alerting: n/a: delta tidak menambah log atau alert keamanan. Activity log server menunggu integrasi.
- A10 Exceptional conditions: not found: 503 menyediakan Coba Lagi, sedangkan 403/404 menutup dialog dan menyembunyikan data. Penolakan simpan memulihkan validasi sel.
- API3 Object properties: not found: payload keputusan tetap mengikuti DTO bersama. Nilai matriks read-only tetap tunduk pada validasi server.
- API4 Resource consumption: not found: deduplikasi versi dan debounce pencarian tetap berlaku. Delta tidak menambah panggilan per lot.
- API9 Inventory: not found: delta memakai endpoint yang tercatat di api.md. Postman tetap tugas T21.
- API10 Third-party APIs: n/a: delta hanya memakai API ERP.

Limitations: Review statis dan baca saja. Saya tidak menjalankan tes, gate, atau browser. Ledger builder melaporkan 730 tes UI lulus pada load 24–83 dan security scan PASS. Track BE belum tergabung, sehingga verifikasi otorisasi, log, lock, constraint, dan transaksi server menunggu integrasi.

## Dispositions

| Finding | Disposition | Reason or fix owner |
|---|---|---|
| F1 | accepted risk (low), reported at the end stop | `InputForm` has no read-only mode without its validation display, and `src/components/ui` changes need their own caller check. The leading-zero difference affects only the shown text of a typed number (the parsed value is the same), and the wheel blur on a read-only cell has no data effect. A follow-up can add a read-only mode to `InputForm` and switch `CellField` to it |
