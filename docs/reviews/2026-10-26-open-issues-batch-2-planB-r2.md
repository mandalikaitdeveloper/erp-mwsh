# PLAN review r2 — open issues batch 2 §B (#110, #111)

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Author: Claude Code (claude-opus-5-5). Reviewed commit: `ba6feebe`. Earlier round: `…-planB-r1.md`.

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Commit `ba6feebe` memuat perbaikan F1–F3 r1. Masih ada celah kontrak urutan lock dan verifikasi SoD system account.

Findings:
- id: F1
  severity: medium
  rule: D14, T07
  path: docs/plans/2026-10-26-open-issues-batch-2.md:189-190, 198
  evidence: N7 mewajibkan shared `DIVISION_TREE` lock sebagai statement pertama, lalu PO row lock. Namun TB3 meminta `lockDecisionParties(tx, approverEmail, submitterEmail)`, sementara email submitter baru diketahui dari approval terbaru setelah PO dikunci. TB4 tidak menentukan cara mengambil lock lebih dulu tanpa memakai data submitter yang usang atau mengambil lock dalam urutan berbeda.
  fix: Tentukan alur penguncian yang memenuhi N7 dan tetap membaca approval terbaru secara konsisten. Tambahkan race test yang membuktikan urutan lock tersebut.
- id: F2
  severity: medium
  rule: S14, T11
  path: docs/plans/2026-10-26-open-issues-batch-2.md:190
  evidence: Modul mensyaratkan SoD tetap berlaku untuk system account (`docs/modules/purchase/README.md:94,103`). TB4 hanya menyebut “SoD stays for system accounts”; tidak meminta skenario test bahwa system account yang menjadi creator atau submitter menerima 403 dan PO tidak berubah.
  fix: Tambahkan test service eksplisit untuk system account yang mencoba memutuskan PO sendiri; pastikan respons 403 dan tidak ada perubahan.

Coverage: Commit cocok dengan HEAD. Saya cek AGENTS.md, CLAUDE.md, product context, kedua folder module docs, §B dan review r1, rule catalogs, testing policy, feature-plan checklist, serta semua kode yang diminta. F1–F3 r1 sudah tercakup; ownership dan dependency contract-first diperiksa.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi.

## Dispositions

- F1 (medium, D14/T07): accepted. N7 now lists the five steps: shared `DIVISION_TREE` lock first, PO row lock, latest `PENDING` approval read under the PO lock (submit and resubmit lock the PO row too), then `lockDecisionParties`, then the Division read. `lockDecisionParties` no longer takes the advisory lock itself. TB4 adds a resubmit race test.
- F2 (medium, S14/T11): accepted. TB4 adds an explicit test: a system account that created or submitted the PO gets 403 and nothing changes.
