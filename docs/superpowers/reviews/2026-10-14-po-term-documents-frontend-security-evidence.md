# Payment term documents — frontend security evidence

Scope: apps/web — `apps/web/src/features/purchase/po/` (`po.service.ts`, `use.po.ts`, `po-permissions.ts`, `term-document-files.ts`, `components/term-documents/*`, `components/po-detail.tsx`, `components/po-payment-terms-card.tsx`, `components/po-timeline.tsx`) dan test terkait.

Skill: frontend-security-review (checklist §1–§7), branch `feature/po-term-payment-invoice`, commit `6789fb5e`.

## Review

| Area | Check | Result |
|---|---|---|
| §1 Authorization | Aksi tulis (`Tambah dokumen`, `Hapus`) dibungkus `<Can perm={documentPermission}>`; `Bayar` dan `Batalkan Pembayaran` tetap `<Can perm={pay}>`. Guard BE tetap otoritatif. | Pass, dengan temuan rendah di bawah |
| §2 Token storage | Tidak ada `localStorage`/`sessionStorage` baru untuk dokumen. Permintaan lewat `apiFetch` yang sudah ada. | Pass |
| §3 Redirect | URL unduh berasal dari respons API terautentikasi (presign S3), dibuka dengan `tab.location.href`. Tidak ada `navigate` atau `href` yang dikendalikan query string. | Pass, catatan rendah |
| §4 Rendering | Judul, nama file, pengunggah, dan alasan dirender sebagai teks React. Tidak ada `dangerouslySetInnerHTML`. | Pass |
| §5 Client trust | Validasi klien (tipe, ukuran, kosong) hanya untuk UX; server memvalidasi ulang ukuran, MIME, dan magic bytes. Error 4xx dipetakan ke field atau pesan global. | Pass |
| §6 Auth errors | Kontrak refresh/retry `apiFetch` tidak berubah. | Pass |
| §7 Env | Tidak ada `VITE_*` baru. | Pass |

Temuan:
- **Rendah — tab unduh dibuka dengan `opener` di-null setelah `window.open`.** Jendela sempat punya `opener` sebelum di-null. Risiko kecil karena tab berawal `about:blank` lalu diarahkan ke URL presign. Alternatif `noopener` tidak bisa dipakai karena `window.open` kemudian mengembalikan `null`, sehingga tidak bisa diarahkan. Diterima sebagai trade-off.
- **Rendah — URL presign dipercaya dari respons API.** Respons sudah divalidasi `z.string().url()`. Tidak ada input pengguna yang sampai ke URL ini.
- **Menengah (UX, bukan keamanan) — dialog bayar menampilkan dropzone tanpa memeriksa permission `document`.** User yang hanya punya `pay` bisa membayar termin, lalu unggahan gagal dengan 403 setelah pembayaran berhasil. Server tetap menolak dengan benar, tetapi pengalamannya membingungkan. Usul: bungkus bagian dokumen di `PayTermDialog` dengan `<Can perm={documentPermission}>` dan tampilkan dropzone hanya bila permission ada.

Findings: tidak ada temuan blokir; catatan rendah dan satu temuan menengah (UX/permission) dicatat di bagian Review.

Remediation: temuan menengah diperbaiki (`PayTermDialog` membungkus bagian dokumen dengan `<Can perm={documentPermission}>`; test `pay-term-dialog.test.tsx` membuktikan gate: tanpa gate test gagal, dengan gate lulus).

Keputusan user (2026-10-14): perbaiki temuan menengah. Diperbaiki.

Re-review: diperiksa ulang setelah perbaikan code review (`2fe5c578`: unduhan tidak memanggil API saat popup diblokir; dialog termin dipindah ke `po-term-dialogs.tsx`). Tidak menambah sink render atau storage.

Status: PASS
