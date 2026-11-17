# SSO satellite permissions — CODE review branch r1

- Reviewed commit: 4994e4008
- Reviewer: Codex CLI 0.169.0, gpt-6-luna, effort high, read-only
- Diff: merge-base(origin/main)..HEAD

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Kontrak izin satelit, klaim backend, dan scope web konsisten. Saya menemukan empat ketidaksesuaian pada status PRD, dokumentasi alur BR21, product context, dan cakupan QA BR21.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/prd/README.md:62
  evidence: Baris fitur baru berstatus `implemented` dengan `Next: QA`. Tabel status mendefinisikan `implemented` sebagai merged ke `main` setelah QA PASS dan sign-off.
  fix: Gunakan status `qa` selama QA masih menunggu. Perbarui status menjadi `implemented` setelah syarat rilis terpenuhi.
- id: F2
  severity: medium
  rule: -
  path: docs/modules/sso/flow.md:91
  evidence: Daftar pemicu job hanya menyebut suspend, perubahan Jabatan yang merevokasi akun, dan reset password. Kode juga mengantrekan job akun setelah edit key Jabatan yang mengubah key satelit atau `sso:*:access` (BR21), tanpa merevokasi sesi ERP.
  fix: Tambahkan edit key Jabatan sebagai pemicu tersendiri pada tabel job dan transisi sesi.
- id: F3
  severity: medium
  rule: -
  path: docs/product-context.md:105
  evidence: Ringkasan SSO menyatakan RBAC di aplikasi satelit berada di luar cakupan, tetapi glossary baris 38 dan kontrak `app_permissions` menetapkan pengecualian untuk DRP.
  fix: Nyatakan pengecualian DRP pada ringkasan SSO, selaras dengan glossary dan BR18.
- id: F4
  severity: medium
  rule: -
  path: docs/plans/2026-11-17-sso-satellite-permissions.md:57
  evidence: Verifikasi T16 meminta satu baris white-box untuk BR1–BR20. README menetapkan QA mencakup BR1–BR21, sehingga BR21 tidak diwajibkan masuk laporan white-box.
  fix: Ubah cakupan T16 menjadi BR1–BR21 dan minta path serta tes untuk BR21.

Coverage: Berkas produksi yang diperiksa: `apps/api/src/app.ts`, `config/env.ts`, `lib/logger.ts`, `modules/application/rbac/role/role.service.ts`, berkas discovery/token/OIDC logout dan routing; `packages/shared/src/rbac/permissions.ts`, `permission-levels.ts`, `permission-dependencies.ts`, `satellite.ts`; `apps/web/src/features/rbac/permission/permission-scopes.ts`. Saya juga memeriksa module docs SSO/RBAC, ADR, product context, PRD, plan, ledger, review records, tes terkait, aturan backend/frontend, checklist code review, checklist keamanan backend, dan matriks OWASP.

### Coverage (owasp.md)
- Idempotency: n/a — logout bukan POST stok, uang, atau dokumen; pengulangan ditangani lewat status sesi dan family lock.
- Race conditions: not found — kode memakai account lock dan tes paralel tersedia; tes tidak dijalankan.
- N+1: not found — pemeriksaan manual pada query role/logout; tidak ada query database per akun atau sesi.
- A01 Access control / API1 / API5 / API7: not found — logout publik memakai signed hint dan pemeriksaan client, subject, serta sesi; redirect dibatasi origin. Isolasi tenant n/a (S09).
- A02 Misconfiguration / API8: not found — rate limit, redaksi log, sanitizer, dan konfigurasi secure headers diperiksa.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: not found — verifikasi ES256 memakai JWKS lokal; tidak ada perubahan penyimpanan secret.
- A05 Injection: not found — query tervalidasi, SQL bertag, dan `state` ditambahkan melalui `URLSearchParams`.
- A06 Insecure design / API6: found — dokumentasi alur dan batas produk belum mencakup konsisten BR21 (F2, F3).
- A07 Authentication / API2: not found — hint diverifikasi terhadap tanda tangan, issuer, usia, client, subject, dan sesi; endpoint dibatasi rate.
- A08 Data integrity: not found — enqueue terjadi setelah commit; tes role-edit memeriksa pencabutan sesi satelit.
- A09 Logging and alerting: not found — hint disamarkan di logger dan query OIDC dihapus dari log path; aturan alerting tidak tersedia.
- A10 Exceptional conditions: not found — hint tidak valid diarahkan ke login; kegagalan enqueue ditangani producer.
- API3 Object properties: not found — endpoint logout memvalidasi query dan tidak mengembalikan data sensitif.
- API4 Resource consumption: not found — query dibatasi sanitizer dan endpoint memiliki rate limit.
- API9 Inventory: not found — endpoint logout tercatat di `docs/modules/sso/api.md`.
- API10 Third-party APIs: n/a — perubahan ini tidak menambah panggilan API keluar.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Saya membaca diff yang diberikan dan meninjau tes terkait secara statis.
## Dispositions

- F1 (medium): accepted. PRD row status `qa` with Next QA (`implemented` comes after QA PASS and the merge).
- F2 (medium): accepted. `flow.md` job table names the BR21 trigger.
- F3 (medium): accepted. `product-context.md` SSO summary names BR21 and the DRP exception.
- F4 (medium): accepted. T16 and Execution Context: white box BR1–BR21.
