# SSO satellite permissions — CODE review be r1

- Reviewed commit: 9be009a95 (branch feature/sso-satellite-permissions-be)
- Reviewer: Codex CLI 0.169.0, gpt-6-luna, effort high, read-only
- Diff: eae0f8814..9be009a95 -- apps packages

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Klaim `app_permissions`, validasi `id_token_hint`, redirect, redaksi log, dan uji 401/403 untuk route RBAC sesuai pemeriksaan. [Likely] Race antara pertukaran kode dan edit hak Jabatan dapat membiarkan sesi DRP dengan hak lama tetap hidup.

Findings:
- id: F1
  severity: medium
  rule: D14, T07, BR21
  path: apps/api/src/modules/application/rbac/role/role.service.ts:39
  evidence: Setelah edit role commit, kode membaca akun lalu menetapkan `revokedAt`. Pertukaran kode dapat membaca hak lama di `token.service.ts:223-230`, tertunda sebelum `createSessionOfLiveFamily`, lalu membuat sesi setelah batas `revokedAt`. Worker hanya mengakhiri sesi dengan `created_at <= revokedAt` (`sso-session.service.ts:175-176`), sehingga sesi itu lolos dan membawa klaim lama.
  fix: Sinkronkan edit permission dan penerbitan sesi dengan lock bersama. Pastikan pertukaran kode membaca hak terbaru di dalam urutan lock yang sama. Tambahkan uji race edit role melawan pertukaran kode.
- id: F2
  severity: low
  rule: -
  path: docs/modules/sso/api.md:29
  evidence: Dokumentasi menyebut endpoint logout selalu menjawab 302. Sanitizer global menolak parameter query lebih dari 2000 karakter dengan 400. Plan N4 secara eksplisit meminta pengecualian ini ditambahkan ke `api.md` dan BR20.
  fix: Dokumentasikan respons 400 untuk query yang melewati batas sanitizer di `api.md` dan BR20.

Coverage:
- Idempotency: N/A untuk operasi stok, uang, atau dokumen. Pengulangan logout dan edit role diperiksa; uji logout paralel memastikan satu baris aktivitas.
- Race conditions: Found F1 untuk edit permission melawan penerbitan sesi. Logout melawan refresh diuji dalam dua urutan; dua logout paralel juga diuji.
- N+1: Not found. Logout tidak memiliki query dalam loop. Edit role menggunakan satu `account.findMany` dan enqueue dalam kelompok 100.
- A01 Access control / API1 / API5 / API7: Not found. Endpoint OIDC memakai hint bertanda tangan; `sid` terikat ke client dan `sub`. Redirect dibatasi ke origin launch URL. Tidak ada SSRF.
- A02 Misconfiguration / API8: Found F2, dokumentasi tidak menyebut respons sanitizer 400. Variabel rate limit divalidasi; header keamanan global tidak berubah; respons logout normal memakai `Cache-Control: no-store`.
- A03 Supply chain: N/A. Tidak ada dependency baru.
- A04 Cryptography: Not found. Verifikasi membatasi algoritma ke ES256, memeriksa `kid` dan `iss`, menerima `exp` lampau, membatasi umur `iat` dengan skew, mewajibkan `nonce`, dan menolak `events`.
- A05 Injection: Not found. Tidak ada raw SQL baru. Redirect dibangun dari URL terurai dan origin yang dibandingkan.
- A06 Insecure design / API6: Found F1. Race invalidasi dapat mempertahankan hak lama pada sesi satelit.
- A07 Authentication / API2: Not found. Hint invalid diarahkan ke `/login`; token endpoint tetap memakai autentikasi client. Logout dibatasi per IP.
- A08 Data integrity: Not found sebagai regresi baru. Enqueue terjadi setelah commit; kegagalan enqueue dicatat. Keterbatasan tanpa outbox J02 tetap berlaku.
- A09 Logging and alerting: Not found untuk kebocoran log. `id_token_hint`, `id_token`, dan `code_verifier` disamarkan; logger HTTP menghapus query `/api/oidc/*`. Tidak ada aturan alerting dalam katalog.
- A10 Exceptional conditions: Not found. Hint malformed ditangani sebagai redirect; kegagalan enqueue ditangkap dan dicatat.
- API3 Object properties: Not found. Klaim ID token berisi daftar persis AC19; `app_permissions` hanya memuat key registry dengan prefix audience.
- API4 Resource consumption: Found F2. Batas query tercatat dalam kode, tetapi pengecualian respons 400 belum tercatat di dokumen. Rate limit memakai alamat koneksi; catatan rollout proxy N4 sudah diperiksa.
- API9 Inventory: Not found. Discovery mengumumkan endpoint logout; endpoint OIDC dicatat di dokumentasi modul, bukan OpenAPI Integration API.
- API10 Third-party APIs: N/A. Perubahan ini tidak menambah outbound call.

Limitations: Saya membaca seluruh 22 berkas yang berubah, dokumentasi modul dan plan terkait, serta bukti security review. Saya tidak menjalankan tes atau gate sesuai instruksi review.
## Dispositions

- F1 (medium): accepted. Confirmed in code: `token.service.ts:223` reads the role permissions outside
  the transaction of `createSessionOfLiveFamily`; `sso-session.service.ts:175` ends only sessions
  with `created_at <= revokedAt`. Fix dispatch to the be owner: read the permissions and create the
  session in one transaction (or a shared lock), plus a race test.
- F2 (low): accepted. The orchestrator adds the sanitizer 400 line to `api.md` and BR20 in T13 (N4).
