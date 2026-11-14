# Whole-branch CODE review, slice 2 (apps/web) r1: sop-review-findings

Reviewed commit: `ce87df47e` · Reviewer: Codex CLI 0.166.0, `gpt-6-luna`, effort high, `codex exec -s read-only` · Author: Claude Code (`claude-opus-5-5`)

## Reviewer reply

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium. Panggilan frontend cocok dengan route backend, dan tidak ada import tersisa ke file yang dihapus.

Findings:
- None.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, seluruh plan, docs master exchange-rate dan forecast; diff slice; seluruh file frontend berubah/baru beserta test; route backend exchange-rate dan user; middleware route, allowlist global lookup, BI worker. Checklist frontend, auth, security, UI, testing policy, backend auth/security, rule catalog, integritas, dan OWASP diperiksa.

- **Idempotency:** Tidak ditemukan pelanggaran. Tidak ada POST stok, uang, atau dokumen. Refresh kurs memang bisa diulang, dibatasi 5 kali per akun per 60 detik, dan menyimpan satu history row per fetch.
- **Race conditions:** Tidak ditemukan pada perubahan frontend. Tombol refresh dinonaktifkan saat request berjalan; tidak ada mutasi stok, uang, atau status.
- **N+1:** Tidak ditemukan. Rates dan role options masing-masing memakai satu panggilan; test role options memeriksa panggilan `apiFetch` secara persis.
- **A01 Access control / API1 / API5 / API7:** Route aplikasi memakai autentikasi dan `requireActive`; GET kurs memakai pengecualian global lookup terdokumentasi. Refresh memakai `master:exchange_rate:refresh`; role options memakai `user:read`. Tidak ada objek berscope atau URL dari input pengguna.
- **A02 Misconfiguration / API8:** N/A; perubahan tidak menyentuh konfigurasi keamanan atau transport.
- **A03 Supply chain:** N/A; tidak ada perubahan dependency frontend.
- **A04 Cryptography:** N/A; perubahan tidak menyentuh token, cookie, atau kriptografi.
- **A05 Injection:** Tidak ditemukan. UI memakai teks tetap; tidak memakai HTML mentah. Role options divalidasi dengan schema `@erp/shared`.
- **A06 Insecure design / API6:** Tidak ditemukan. Refresh dibatasi backend; error refresh tampil lewat error toast.
- **A07 Authentication / API2:** Tidak ditemukan pada perubahan ini. Kedua endpoint berada di bawah autentikasi aplikasi.
- **A08 Data integrity:** Tidak ditemukan. Refresh backend menulis activity log; frontend tidak mengirim status, pemilik, atau total sebagai otoritas.
- **A09 Logging and alerting:** Tidak ditemukan di frontend; tidak ada log token atau body request.
- **A10 Exceptional conditions:** Tidak ditemukan. 503 menghasilkan empty state; error lain diteruskan; kegagalan refresh menampilkan pesan API.
- **API3 Object properties:** Tidak ditemukan. Role options memakai DTO/schema bersama; tidak ada field otoritas dari klien.
- **API4 Resource consumption:** Tidak ditemukan. Refresh dibatasi 5 per 60 detik; panggilan frontend tidak berulang per baris.
- **API9 Inventory:** N/A; tidak ada route publik baru.
- **API10 Third-party APIs:** Tidak ditemukan. Worker BI memakai URL tetap, timeout 15 detik, batas body 256 KiB, serta parsing dan validasi respons.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Bukti tes, gate, dan UIT berasal dari author; saya tidak memverifikasi ikatan hash commit dengan Git.