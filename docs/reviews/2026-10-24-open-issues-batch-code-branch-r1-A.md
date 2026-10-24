# CODE review r1 — open issues batch, slice A (branch bugfix/open-issues-batch)

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-opus-5-5). Reviewed commit: `a97bb715` (base `dd016caa`). Slice A: 25 files (`/tmp/open-issues-batch/sliceA.txt`).

Verdict: REVISE
Summary: R010 melewatkan clock SQL yang disusun lewat interpolasi template. Kontributor dapat menulis `sql\`UPDATE t SET updated_at = ${Prisma.raw("NOW()")}\`` tanpa pelanggaran, sehingga aturan UTC tidak mencakup semua raw SQL.

Findings:
- id: F1
  severity: medium
  rule: D04 (R010)
  path: apps/api/scripts/conventions/r010-raw-sql-utc-now.ts:24
  evidence: Checker memeriksa tiap literal template secara terpisah. Contoh `sql\`UPDATE t SET updated_at = ${Prisma.raw("NOW()")}\`` menyimpan `NOW()` pada ekspresi interpolasi, bukan literal, sehingga tidak diperiksa. Tes R010 hanya mencakup clock yang tertulis langsung di literal.
  fix: Periksa ekspresi interpolasi pada tagged template SQL untuk fragmen clock terlarang, atau batasi penggunaan ekspresi SQL agar clock hanya dapat ditulis dalam literal yang diperiksa. Tambahkan tes untuk kasus interpolasi.

Coverage: Dibaca: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, plan lengkap termasuk design note dan N1–N5, semua berkas pada `/tmp/open-issues-batch/sliceA.txt`, diff tersimpan, `backend-dev-flow` rules, `testing-policy.md`, checklist `backend-code-review`, `backend-security-review`, dan seluruh baris `owasp.md`. Isu #133: helper memegang `RBAC_GRANT`, lalu membaca ulang Role dalam transaksi; tiga race test memeriksa status, password, dan hard delete. Perubahan kontrak shared dan batas FG diperiksa. Idempotency: tidak ada endpoint POST baru; kunci FG tetap ada. Race conditions: cek tiga operasi Role dan tesnya; temuan F1 terkait kelengkapan checker R010. N+1: tidak ditemukan; hanya satu pemeriksaan Role per operasi. A01 Access control / API1 / API5 / API7: tidak ditemukan; rute user tidak berubah, Role re-check ditambah, tidak ada URL eksternal. A02 Misconfiguration / API8: n/a, tidak ada perubahan konfigurasi atau rute. A03 Supply chain: n/a, tidak ada dependensi berubah. A04 Cryptography: tidak ditemukan; jalur reset tetap memakai hash password dan pencabutan token. A05 Injection: temuan F1 pada checker SQL; diff SQL mempertahankan tagged templates. A06 Insecure design / API6: tidak ditemukan di kode operasi yang ditinjau; race check dilindungi lock. A07 Authentication / API2: n/a, tidak ada perubahan autentikasi. A08 Data integrity: tidak ditemukan pada perubahan timestamp, desimal, dan batas kuantitas; aturan checker UTC memiliki celah F1. A09 Logging and alerting: n/a, tidak ada perubahan logging; aturan alerting tidak tersedia. A10 Exceptional conditions: tidak ditemukan pada perubahan layanan yang ditinjau; jalur memakai `NotFoundError`/`ForbiddenError`. API3 Object properties: n/a, tidak ada perubahan properti respons. API4 Resource consumption: perubahan menambah satu query per operasi, bukan per baris. API9 Inventory: n/a, tidak ada rute baru atau dihapus. API10 Third-party APIs: n/a, tidak ada panggilan eksternal baru.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Verifikasi hanya memakai diff tersimpan dan konten repo saat ini; tidak memeriksa hasil gate secara langsung. `RTK.md` tidak ditemukan.

## Dispositions

- F1: rejected with evidence; regression test kept. R010 checks every `StringLiteral` in production files, and `Prisma.raw("NOW()")` puts `NOW()` in a `StringLiteral` (the argument inside the interpolation). New test `R010: flags a session-zone clock passed through an interpolated Prisma.raw` passes without a code change (4 pass). Mutation: removing `SyntaxKind.StringLiteral` from the checked kinds makes it fail (2 fail). The test stays as a guard.
