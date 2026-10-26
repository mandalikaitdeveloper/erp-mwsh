# CODE review r1 slice fe — open issues batch 2 Part A

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-opus-5-5 execution). Reviewed commit: `8afdc6b4`. Diff: `git diff a1d94e57..8afdc6b4`, slice file list in the prompt.

## Reviewer reply

Verdict: BLOCKED  
Summary: Tidak ada temuan kode pada slice FE. Bukti visual T3 untuk stok RM/FG pada 1024×500 dan 390×844 belum tersedia.

Findings: none

Coverage: Semua 22 file slice, diff FE 640 baris, plan Part A, AGENTS.md, CLAUDE.md, product context, frontend rules, DS-xxx relevan, testing policy, frontend auth/security checklist, security evidence, dan parity output. Cocokkan Division GET/PATCH dengan route dan service API. Periksa idempotency, race, N+1, FQ01/FQ04/FQ07, izin, kontrak shared, serta OWASP.

### Coverage (owasp.md)
- Idempotency: n/a — visibility tidak punya `idempotency_key`; konfirmasi menonaktifkan tombol saat pending. Backend menolak show berulang sebagai no-op.
- Race conditions: tidak ditemukan di slice — aksi show memakai mutation backend; backend service mengunci perubahan visibility.
- N+1: tidak ditemukan — satu list API, tidak ada request per Divisi; service dan hook tests mengunci pemanggilan.
- A01 Access control / API1 / API5 / API7: tidak ditemukan — halaman settings memakai guard; hidden list memakai `canManageDivision` dan `skipToken`; API membatasi visibility tersembunyi serta PATCH.
- A02 Misconfiguration / API8: tidak ditemukan — perubahan hanya menambah pending UI dan layout; tidak mengubah konfigurasi keamanan.
- A03 Supply chain: n/a — tidak ada dependensi baru.
- A04 Cryptography: n/a — tidak ada perubahan token atau kriptografi.
- A05 Injection: tidak ditemukan — nama Divisi dirender sebagai teks; tidak ada HTML mentah, SQL, atau URL buatan pengguna di slice.
- A06 Insecure design / API6: tidak ditemukan — loading, error, retry, dan empty state tersedia; daftar dibatasi `take: 100`.
- A07 Authentication / API2: n/a — alur autentikasi tidak berubah.
- A08 Data integrity: tidak ditemukan di FE — perubahan visibility melewati action hook; API mengatur hasil dan validasi.
- A09 Logging and alerting: n/a — tidak ada perubahan logging atau alerting.
- A10 Exceptional conditions: tidak ditemukan — error stok memakai `RouteError`; kegagalan show tetap di dialog dan mutation error handler.
- API3 Object properties: tidak ditemukan — request hanya membawa ID Divisi dan aksi.
- API4 Resource consumption: tidak ditemukan — daftar hidden memakai batas `take: 100`; tidak ada request per baris.
- API9 Inventory: n/a — tidak ada endpoint baru pada slice.
- API10 Third-party APIs: n/a — tidak ada integrasi pihak ketiga baru.

Limitations: Tidak menjalankan tests/gates sesuai instruksi. Bukti test dan security dari plan/evidence dibaca, tetapi tidak diverifikasi ulang pada commit `8afdc6b4`. Tidak menjalankan browser karena bukti visual belum tersedia dan kebijakan repo meminta izin sebelum browser run.

## Dispositions

- BLOCKED with zero findings: the reviewer asked for the T3 visual evidence. The user approved the browser check (2026-10-26); it needs `E2E_EMAIL` and `E2E_PASSWORD`, which are not set in this session. The FE slice gets a new round with the screenshots once the run is done (L004: BLOCKED is not an approval).
