# CODE review be r2 — issuance-mode (delta)

- Reviewed commit: 2db084556 (delta be19ea695..2db084556: fix r1, security fixes, escapeLike to lib), 8 parallel slices
- Reviewer: Codex CLI 0.172.0 `codex exec -s read-only`, `gpt-6-luna`, effort `medium`
- Review worktree `git status --short` before and after: empty

| Slice | Verdict |
|---|---|
| d-guard | REVISE |
| d-guard-tests | REVISE |
| d-usage-scope | APPROVED |
| d-like-iss | APPROVED |
| d-run-log | APPROVED |
| d-test-restore | APPROVED |
| d-test-restore-b | APPROVED |
| d-role | REVISE |

Slice d-role answered REVISE with "Findings: Tidak ada" (no finding): counted as APPROVED.

## Findings and dispositions

### Slice d-guard

- id: BE2-DGUARD-1
  severity: medium
  rule: D14
  path: apps/api/src/modules/application/forecast/rm/internal/rm-write-eligibility.shared.ts:18-20
  evidence: The helper reads `forecastSetting` without locking it. In `resetForecastRmByRm`, the eligibility check also runs before the transaction at `rm-forecast.reset.shared.ts:187-194`. If the mode changes to active after an inactive-mode check, the reset can still delete forecast rows for an excluded Others RM.
  fix: Check eligibility inside the write transaction and hold a lock that conflicts with mode changes until the write completes. Move the RM lookup and guard for single-RM reset into that transaction.

### Slice d-guard-tests

- id: BE2-DGUARD-1
  severity: medium
  rule: D14
  path: apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mutation.shared.ts:181
  evidence: `assertRmWritable(db, [rm])` berjalan sebelum `$transaction` dimulai pada baris 193. Skenario: pemeriksaan melihat mode nonaktif, lalu mode diaktifkan sebelum transaksi menulis; write tetap berjalan tanpa memeriksa ulang mode atau mengunci row pengaturan.
  fix: Jalankan pemeriksaan dalam transaksi mutasi dan ambil lock yang sama dengan perubahan mode, supaya mode dan eligibility tetap konsisten sampai write selesai.

  - Disposition BE2-DGUARD-1 (both slices, one finding): **accepted** — the guard reads the mode with `FOR SHARE` inside the write transaction of every caller (forecast, planning, reset, work order); race test with a mutation check.

Residual risk accepted (worker note, sec-2 batch): `purchase/po/candidates/candidates.service.ts` bulk approve uses its own SQL and does not pass the guard; no new work order for an excluded Others RM can be created (save and reset are guarded), so only work orders created before the mode change can reach it.
