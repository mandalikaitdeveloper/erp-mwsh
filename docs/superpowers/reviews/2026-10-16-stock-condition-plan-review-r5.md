# Plan review r5 — inventory stock condition (Amendment A1)

- Reviewed commit: `2076219f`
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6.1-sol`
- Exit: 0
- Round 5 of 5 (review cap reached).

```text
Verdict: REVISE
Ringkasan: [Certain] Amendment mencakup seluruh file pada laporan 15 error source API dan 8 error web. Worktree FE dan integrasi P4 sudah jelas. Namun, kepemilikan test S02B belum cukup untuk meluluskan verifikasinya.

Findings:
- id: F1
  severity: medium
  path: docs/superpowers/plans/2026-10-16-inventory-stock-condition-plan.md:303
  evidence: S02B menjalankan seluruh test inventory API, tetapi tidak memiliki kedua `stock.routes.test.ts`. Test RM pada `apps/api/src/test/inventory/rm/stock/stock.routes.test.ts:96` mengirim adjustment tanpa `idempotency_key` dan mengharapkan 201. Test FG pada `apps/api/src/test/inventory/fg/stock/stock.routes.test.ts:97` melakukan hal sama. Setelah S02 mewajibkan key, validator menolak kedua payload. File tersebut baru dimiliki S05, sehingga P1 tidak dapat memenuhi gate dalam batas ownership S02B.
  fix: Tambahkan kedua test route sebagai Modify S02B. Tambahkan UUID pada payload sukses; pertahankan implementasi dan test replay pada S05.

- id: F2
  severity: low
  path: docs/superpowers/plans/2026-10-16-inventory-stock-condition-plan.md:254
  evidence: Anotasi S02B hanya mencantumkan skill tipe dan testing. Langkah 4 mengubah validasi preview import; langkah 1 mengubah akses saldo melalui Prisma. `backend-dev-flow` mewajibkan `backend-service` untuk service dan `backend-import-pipeline` untuk perubahan pipeline import.
  fix: Tambahkan `backend-service` dan `backend-import-pipeline` pada REQUIRED SKILL S02B serta dispatch P1.

Coverage: Commit 2076219f dan diff efeac73d..2076219f; spec ST-01–ST-15; plan S00–S10; kontrak stok §2–§6 dan §12–§14; approval serta review r1–r4; laporan P1; handoff S10 → QC Q00. Pemeriksaan baseline bersifat selektif pada Prisma, stok RM/FG/outlet, import, forecast, receipt/reversal, Warehouse, RBAC, serta test terkait. Pemeriksaan mencakup aturan repository, checklist skill, bridge, ownership, fork, integrasi P4, dan gate deploy.

Limitations: Implementasi S01/S02 dalam working tree hanya digunakan sebagai bukti pendukung. Review ini tidak menyatakan implementasi bridge aman atau lulus runtime. Tidak ada test, gate, atau browser verification yang dijalankan. Indeks CodeGraph tidak tersedia. Tidak ada file yang diubah, dibuat, atau dihapus.
```

## Disposition (coordinator, receiving-code-review)

- F1 (medium) — Accepted. Evidence verified: `apps/api/src/test/inventory/rm/stock/stock.routes.test.ts:94-99` posts an adjustment without `idempotency_key` and expects 201; the FG route test is the same. Fix: S02B owns both route tests and adds a UUID to the success payloads; replay tests stay in S05.
- F2 (low) — Accepted. Fix: S02B REQUIRED SKILL adds `backend-service` and `backend-import-pipeline`.
- Cap status: the cap is reached with F1 (medium) fixed but not re-reviewed. Per the review-loop stop rule, the coordinator stops to the user for the decision to continue.
