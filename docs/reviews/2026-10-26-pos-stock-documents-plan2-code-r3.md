# CODE review r3 — POS stock documents plan 2 (branch feature/pos-stock-documents-plan2)

Reviewer: Codex CLI `gpt-6.1-sol`, effort medium, `codex exec -s read-only` (user roster choice). Builder: Claude Code (claude-opus-5-5). Reviewed commit: `778e9491` (fix commit `85fa7454`; earlier reviewed commit `17199480`, base `79e860fe`). Scope: the r2 fix diff, 2 files.

Verdict: REVISE
Summary: [Certain] Import QTY 0 pada bulan berikutnya akan memperbaiki saldo secara matematis, tetapi API menolak periode tersebut. Perbaikan belum menyediakan langkah cutover yang dapat dijalankan.

Findings:
- id: F1
  severity: medium
  rule: BR10, flow.md#cutover-runbook
  path: docs/integration/README.md:225
  evidence: Panduan meminta “import QTY 0 juga untuk bulan itu”; flow.md:81 memberi instruksi sama. Namun, import/import.service.ts:193–194 memanggil assertWithinCorrectionWindow. inventory/fg/stock/stock.service.ts:76–78 menolak bulan depan. Skenario: sekarang Oktober, saldo Oktober dan November masing-masing 42. Import Oktober menghasilkan 0; import November ditolak. Jika operator melanjutkan, delta POS +50 menghasilkan Oktober 50 dan November 92 (stock-ledger.ts:256–260).
  fix: Perbaiki kedua panduan. Hentikan cutover jika saldo bulan berikutnya belum dinolkan. Jelaskan batas import dan prosedur koreksi yang tersedia sebelum assignment serta relay.

Round-2 dispositions: r2 F1 -> open, karena instruksi baru bergantung pada import bulan depan yang ditolak API.

Coverage: Membaca seluruh fix diff dan kedua berkas perubahan. Memeriksa cutover, ketiga review sebelumnya, bagian plan terkait, validasi periode import, worker, bulk upsert, dan propagasi delta postStockEntries. Tidak menemukan defek baru lainnya dalam cakupan ini.

Limitations: Pemeriksaan statis berdasarkan berkas tersedia. Tidak menjalankan tes, gates, git, atau perubahan berkas sesuai instruksi. Identitas commit 778e9491 tidak diverifikasi melalui git.

## Dispositions

- F1 (r2 F1 still open): accepted, fixed in `b72afd54`. Confirmed: `execute` calls `assertWithinCorrectionWindow`, which refuses a month after the current UTC month; FG adjust uses the same check. So no ERP writer creates such a row: it comes only from a stock document dated in a later month (plan 1 had no future limit). The consumer guide and `flow.md` runbook step 4 now check for a later-month row before the outlet is set and stop the cutover when one exists; `flow.md` holds the SQL check. Documentation only. Lesson L046.
