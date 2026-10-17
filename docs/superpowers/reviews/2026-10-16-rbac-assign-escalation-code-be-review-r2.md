# RBAC assign escalation (#108) — code review round 2

Reviewed commit: 3ca42f8e (diff 787097ed..3ca42f8e)
Reviewer CLI: codex exec -s read-only (codex-cli 0.162.1)
Model: gpt-6-luna, model_reasoning_effort=high
Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: APPROVED  
Ringkasan: [Certain] Perubahan mencegah aktor non-system mengubah akun sendiri, menetapkan Position terlindungi, atau melewati pemeriksaan melalui perubahan bersamaan. Test service dan route mencakup perilaku utama; satu celah kecil tersisa pada sinkronisasi test race.

Findings:
- id: F1
  severity: low
  path: apps/api/src/test/rbac/account-position.route.test.ts:263-276
  evidence: Test memakai jeda tetap 300 ms, tetapi tidak memastikan request sudah mencapai lock sebelum transaksi pengunci commit. Jika request baru berjalan setelah commit, test tetap mendapat 403 tanpa membuktikan perilaku saat menunggu lock.
  fix: Sinkronkan test dengan bukti bahwa request sudah menunggu lock sebelum transaksi pengunci commit.

Coverage: Seluruh enam file dalam diff; `assignPositionToAccount`, controller, route RBAC, skema Position, helper proteksi pada `user.service.ts`, test route dan service, security evidence, disposisi ronde pertama, serta SOP, testing policy, dan checklist backend, security, type safety, dan RBAC.  
Limitations: Issue GitHub #108 tidak dapat dibuka; cakupan tersedia dari ringkasan permintaan dan security evidence. Test dan gate tidak dijalankan sesuai instruksi.
## Disposition (receiving-code-review)

| Finding | Decision | Evidence |
|---|---|---|
| F1 low — race test does not prove the request waits on the lock | Accepted risk (low, loop exit) | The test is still a valid regression test: before the fix it returned 200 (RED run 12:09:52, `108-progress.log`), because the old code read the Position before the parallel transaction committed. After the fix, both orders return 403. A stricter version would poll `pg_stat_activity` for a lock wait before commit; not required for this bugfix. |
