# Review r3: chore/tx-guard-di-adr (DESIGN, docs commit)

- Reviewed commit: 11ac3f42 (diff 6fb1c532..11ac3f42)
- Reviewer: Codex CLI 0.163.0, model gpt-6-luna, effort medium (user choice), `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)
- Spec: /tmp/tx-guard-di-adr/spec-r3.md

## Reviewer reply

```text
Verdict: REVISE  
Summary: **[Certain]** Perubahan untuk aturan review dan batas alias cocok dengan sumbernya. Namun, pelajaran L074 menyatakan aturan harus selalu menyelesaikan tipe lewat type checker, sementara R011 masih mengenali `TransactionClient` dengan mencocokkan teks.

Findings:
- id: F3
  severity: medium
  rule: L074
  path: docs/lessons/L074-convention-rule-resolve-symbols.md:18
  evidence: Rule L074 melarang identifikasi tipe dari teks sumber. Namun, `apps/api/scripts/conventions/r011-transaction-client.ts:9,34` memakai regex pada nama tipe; akibatnya, tipe yang diimpor dengan nama alias dapat terlewat. Klaim di `docs/conventions/check-conventions.md:29` juga berlaku untuk semua aturan yang mengidentifikasi tipe.
  fix: Selesaikan identitas `TransactionClient` melalui type checker di R011, atau persempit aturan L074 agar sesuai dengan perilaku yang benar-benar dijamin.

Coverage: Membaca diff tersimpan dan kelima file yang berubah. Memeriksa template lesson, keberadaan guard, batas 20 kata dan bentuk perintah pada rule L074, aturan 7 dan 9 pada prompt review, catatan ronde sebelumnya, serta `MAX_ALIAS_DEPTH = 5` pada R011. Tidak menjalankan tes atau gate sesuai instruksi.

Limitations: Tidak memeriksa ulang bukti verifikasi penulis.```

## Dispositions

- F3 (medium): **accepted**, fixed in 3dc971ef. R011 now matches the resolved symbol name
  `TransactionClient`, so a renamed import is caught; the text match stays only for an unresolved
  name. Test `R011: follows a TransactionClient type imported under another name` (RED, then
  GREEN). Real-code seed (`applyStockOutlets(prisma, …)`, `toClientDetailDTO(prisma, …)`) gave
  2 R011 errors; file restored. L074 keeps its rule: R011 now follows it.
