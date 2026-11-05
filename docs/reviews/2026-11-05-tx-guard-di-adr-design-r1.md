# Review r1: chore/tx-guard-di-adr (DESIGN, workflow docs)

- Reviewed commit: e4a2e2b9 (base main 85dc753b)
- Reviewer: Codex CLI 0.163.0, model gpt-6-luna, effort medium (user choice), `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)
- Spec: /tmp/tx-guard-di-adr/spec-r1.md

## Reviewer reply

```text
Verdict: REVISE
Summary: **[Certain]** R011 menangani callback panah, function expression, callback bertingkat, dan helper yang diimpor. Namun, R011 dapat melewatkan parameter bertipe alias `TransactionClient` dan penggunaan `prisma` melalui alias, sehingga pemeriksaan transaksi belum menjamin cakupan yang dinyatakan.

Findings:
- id: F1
  severity: medium
  rule: D03, A05 (conv:R011)
  path: apps/api/scripts/conventions/r011-transaction-client.ts:9
  evidence: Pemeriksaan tipe mencocokkan teks node dengan `TransactionClient` (baris 9, 81–83), bukan tipe hasil resolusi. Contoh `type Tx = Prisma.TransactionClient; const save = (db: Tx = prisma) => ...; await save()` di callback tidak terdeteksi. Pemeriksaan klien global juga hanya menerima receiver yang teksnya diawali `prisma` (baris 53–58); contoh `const client = prisma; await client.item.create(...)` di callback lolos. ADR 0005 menyatakan R011 memeriksa argumen `TransactionClient` dan penggunaan global `prisma`, tetapi tidak menjelaskan kedua batasan ini.
  fix: Resolusi tipe parameter melalui type checker dan kenali identitas simbol klien Prisma, termasuk alias lokal. Tambahkan tes regresi untuk kedua skenario tersebut dan catat batasan yang masih berlaku di ADR.

Coverage: Membaca `AGENTS.md`, `CLAUDE.md`, diff tersimpan, seluruh 14 berkas yang tercantum, implementasi `_shared.ts`, serta penggunaan `TransactionClient` dan `$transaction` yang ditemukan lewat pencarian baca-saja. Memeriksa referensi R011, pemetaan D03/A05, deklarasi ADR, dan pola tes. Callback function expression serta callback bertingkat termasuk dalam traversal; receiver `prismaX` dan `prisma2` tidak cocok dengan batas kata regex; `advisoryLockPrisma` tidak diawali `prisma`. Bentuk array `$transaction([...])` tidak dicakup karena R011 hanya memproses callback, sesuai ruang lingkup callback yang dinyatakan ADR. Tidak ditemukan sisa rentang R001–R010 pada referensi aktif; hasil pencarian pada catatan historis memang menyebut R010.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa ulang bukti verifikasi penulis.```

## Dispositions

- F1 (medium): **accepted**, fixed in 7534b496. R011 now resolves a `TransactionClient` type alias
  (also inside a union) and a local alias of the `prisma` singleton through the type checker.
  Tests: `R011: follows a type alias of TransactionClient and a local alias of the global client`
  (RED before the fix, GREEN after) and `R011: ignores a client whose name only starts with prisma`.
  Real-code check: a seeded `const client2 = prisma` with a call and a helper argument in
  `integration-client.service.ts` gave 2 R011 errors; the file was restored. ADR 0005 now states
  the remaining limits (object property, function return, helper that does not forward `db`).
