# PLAN review r1 — item stock S7c2

- Stage: PLAN · Round: 1 · Reviewed commit: `821e61f83`
- Reviewer: Codex CLI, `gpt-6-luna`, effort `medium` (user roster), `codex exec -s read-only`
- Slices: A (plan vs stock opname docs), B (plan vs item-stock and transfer docs)
- Run worktree `git status --short`: clean before and after

## Slice A — raw reply

Verdict: REVISE  
Summary: [Certain] HEAD cocok dengan `821e61f83`. T14 belum memenuhi aturan Verification untuk task tes karena tidak menyebut typecheck aplikasi API.

Findings:
- id: F1
  severity: medium
  rule: L319
  path: docs/plans/2026-12-04-item-stock-s7c2.md:51
  evidence: T14 adalah task `Layer tests`, tetapi Verification hanya menjalankan `test:serial`; aturan feature-plan meminta app typecheck pada Verification setiap task tes.
  fix: Tambahkan `bun run --cwd apps/api typecheck` pada Verification T14.

Coverage: Saya membaca aturan AGENTS.md dan feature-plan, seluruh plan, serta bagian S7c2 yang diminta pada dokumen modul. Saya meninjau pemetaan BR/AC, T4, T8–T11, T14, T17–T19, T26–T27, dependensi, kepemilikan, pengujian, dan beberapa path kode yang dirujuk.
Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Path kode yang diperiksa tersedia; saya tidak memeriksa seluruh path yang direncanakan untuk dibuat.

## Slice B — raw reply

Verdict: REVISE
Summary: [Certain] HEAD cocok dengan `821e61f83`. Saya menemukan dua celah verifikasi: satu pada cakupan AC9 dan satu pada tes Alert Detail Gudang.

Findings:
- id: F1
  severity: high
  rule: L007, L268
  path: docs/plans/2026-12-04-item-stock-s7c2.md:42
  evidence: AC9 mencakup adjust legacy FG yang harus ditolak saat opname item aktif, tetapi T7 hanya memverifikasi adjust item dan opname LEGACY yang membekukan penulis item. Tidak ada kasus untuk opname ITEM yang membekukan penulis legacy; AC9 dan BR30 menyatakan kasus itu secara eksplisit di `docs/modules/warehouse/item-stock/README.md:438,494`.
  fix: Tambahkan tes dan verifikasi untuk legacy FG adjust saat opname ITEM aktif, termasuk status aktif dan Warehouse pembanding.
- id: F2
  severity: medium
  rule: L120, L331
  path: docs/plans/2026-12-04-item-stock-s7c2.md:55
  evidence: T20 menyebut tes Warehouse detail, dan komponen memiliki tes di `apps/web/src/test/warehouse/components/detail-header.test.tsx`. Perintah verifikasinya hanya memilih `src/test/warehouse/transfer` dan `src/test/warehouse/item-stock`, sehingga tes Warehouse detail tidak dijalankan.
  fix: Tambahkan jalur tes `src/test/warehouse/components/detail-header.test.tsx` ke perintah verifikasi T20.

Coverage: Memeriksa commit, instruksi AGENTS dan feature-plan, plan lengkap, bagian S7c2 yang diminta, serta jalur kode dan tes yang dirujuk. Membandingkan cakupan T4, T7, dan T12–T14, T20–T21 dengan kriteria terkait.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi.
## Dispositions (ARC, 2026-12-04)

| Finding | Severity | Disposition |
|---|---|---|
| A-F1 T14 Verification lacks the API typecheck | medium | Accepted. T14 adds `bun run --cwd apps/api typecheck` (L319) |
| B-F1 AC9 legacy FG adjust under an ITEM opname has no case | high | Accepted. T7 adds `src/test/warehouse/stock-opname/item-opname.freeze.test.ts`: legacy FG adjust refused in the three active statuses, ok at another Warehouse and after POSTED or CANCELLED; recorded as characterization when green at once |
| B-F2 T20 Verification skips the Warehouse detail test | medium | Accepted. T20 runs `src/test/warehouse/components/detail-header.test.tsx` and lists it in Files |

Candidate lessons: none (plan gaps, fixed before any code).
