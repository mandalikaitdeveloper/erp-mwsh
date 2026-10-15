# Internal integration API — frontend security evidence

Scope: apps/web — `src/features/integration-client/**`, `src/app/(application)/integration-client/**`, `src/components/layout/sidebar.config.ts` (item "Integrasi API"), dan test terkait.

Skill: frontend-security-review (checklist §1–§7), branch `feature/internal-integration-api`, kode sampai commit `f1513b03` ditambah perbaikan `gcTime: 0` (commit berikutnya).

## Review

| Area | Check | Result |
|---|---|---|
| §1 Authorization | Route `index` dan `$code` memakai `requirePermission(…, system:integration:read)` di `beforeLoad`; semua kontrol tulis (Tambah, Ubah, Tangguhkan/Aktifkan, Buat API Key, Revoke) dibungkus `<Can perm={system:integration:manage}>`; sidebar memakai `perm: system:integration:read`. BE tetap otoritatif (8 route `requirePerm`, diuji 401/403). Browser: user hanya-baca melihat daftar/detail tanpa satu pun tombol tulis. | Pass |
| §2 Token & credential storage | Tidak ada `localStorage`/`sessionStorage`/`document.cookie` di kode baru (grep bersih). Plaintext API key hanya berada di state lokal dialog; `onSuccess` hanya `invalidateQueries` (tidak `setQueryData`); dibuktikan test dan verifikasi browser (key tidak ada di DOM setelah dialog ditutup). | Pass (setelah perbaikan `gcTime: 0`, lihat Findings) |
| §3 Redirect safety | Tidak ada `navigate`/`location`/`href` yang berasal dari input user; satu-satunya `navigate` memperbarui search param list. `domain` ditampilkan sebagai teks, bukan tautan. | Pass |
| §4 Rendering untrusted content | Tidak ada `dangerouslySetInnerHTML`. Teks bebas (nama, domain, deskripsi, label, `created_by`) dirender sebagai teks React. | Pass |
| §5 Client-trust boundary | Zod form hanya UX; semua error mutation ditangani (409 kuota, 400 duplikat, 5xx/jaringan) dan terbukti tampil di browser; tombol disabled pada kuota penuh bukan pengganti cek BE (BE menjawab 409, diuji). | Pass |
| §6 Auth error contract | Seluruh pemanggilan lewat `apiFetch` (refresh 401 satu kali di `requestWithAuth`); tidak ada refresh ad-hoc. | Pass |
| §7 Env / build-time secrets | Tidak ada variabel `VITE_*` baru. | Pass |

Findings:
- **Rendah (ditangani):** plaintext `api_key` tetap berada di mutation cache TanStack Query setelah `createKey.reset()` (default `gcTime` 5 menit); dibuktikan test scratch. Diperbaiki dengan `gcTime: 0` pada mutation `createKey`, dengan test RED→GREEN yang memeriksa mutation cache setelah `reset()`, dan komentar dialog dikoreksi. Skenario browser kemudian diulang pada kode FE final: 29/29 lulus (termasuk Escape/klik-luar tidak menutup dialog dan key tidak ada di DOM setelah ditutup).
- **Catatan UX (bukan keamanan):** kolom Aksi (Revoke) tabel key tersembunyi di layar 375 px sampai tabel digeser; dicatat di `2026-10-15-internal-integration-api-followups.md` atas keputusan user.
- **Informasional:** screenshot evidence dialog secret dimasking sebelum disimpan; screenshot lain hanya memuat prefix key (bagian publik).

Remediation: `gcTime: 0` diterapkan; catatan mobile menjadi follow-up.

Re-review: test integrasi 11 lulus, gate web 188 file / 1281 test lulus, `check` 0 error setelah perbaikan.

Keputusan user (2026-10-15): gate disetujui; terapkan `gcTime: 0`; catatan mobile = follow-up.

Status: PASS
