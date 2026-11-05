# Review r4: chore/tx-guard-di-adr (DESIGN, fix commit)

- Reviewed commit: 3dc971ef (diff 11ac3f42..3dc971ef)
- Reviewer: Codex CLI 0.163.0, model gpt-6-luna, effort medium (user choice), `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)
- Spec: /tmp/tx-guard-di-adr/spec-r4.md

## Reviewer reply

```text
Verdict: REVISE
Summary: **[Certain]** F3 tertutup untuk import bernama ulang yang dapat di-resolve: pemeriksaan kini memakai nama simbol hasil resolusi. Namun, fallback berbasis teks masih dapat salah menandai tipe lain yang bernama `TransactionClient`.

Findings:
- id: F4
  severity: medium
  rule: L074
  path: apps/api/scripts/conventions/r011-transaction-client.ts:34
  evidence: Saat simbol tidak tersedia, fungsi mencocokkan teks `TransactionClient` tanpa memeriksa asal tipe. Contohnya, parameter bertipe `TransactionClient` dari modul database lain dapat dianggap sebagai klien Prisma; pemanggilan helper tanpa argumen itu lalu menghasilkan pelanggaran R011.
  fix: Hindari fallback teks untuk nama yang simbolnya tidak dapat di-resolve, atau batasi fallback pada bentuk Prisma yang dapat dibuktikan.

Coverage: Membaca record ronde 3, seluruh diff tersimpan, tiga file yang berubah masing-masing dengan satu perintah baca maksimal 150 baris, dan L074.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi; tidak memeriksa ulang bukti verifikasi penulis.```

## Dispositions

- F3 (r3): closed, confirmed by the reviewer.
- F4 (medium): **accepted**, fixed in 6b10b81c. R011 matches only a resolved `TransactionClient`
  declared in the Prisma client (`.prisma/client`, `@prisma/client`) or `src/config/prisma*.ts`;
  the text fallback is gone. Test `R011: ignores a TransactionClient type that is not Prisma's, and
  an unresolved one` (RED with 2 false positives, then GREEN). Real-code seed still gives 2 R011
  errors; `check:conventions` 0 error.
