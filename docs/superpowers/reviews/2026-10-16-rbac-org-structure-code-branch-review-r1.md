# RBAC org structure — whole-branch code review round 1

Reviewed commit: aed01369 (diff 787097ed..aed01369)
Reviewer CLI: codex exec -s read-only (codex-cli 0.162.1)
Model: gpt-6-luna, model_reasoning_effort=high
Author: Claude Code (BE worker), AGY CLI (FE worker); coordinator Claude Code

## Reviewer reply

Verdict: REVISE  
Ringkasan: Tes konkurensi belum memastikan layanan perubahan permission dan hide Divisi mengambil kunci `RBAC_GRANT`. Kode layanan mengambil kunci tersebut, tetapi regresi dapat lolos dari tes saat ini.

Findings:
- id: F1
  severity: medium
  path: apps/api/src/test/rbac/account.route.test.ts:159-182
  evidence: Tes mengunci `RBAC_GRANT` sendiri, lalu mengubah permission atau status Divisi langsung lewat `tx.role.update` dan `tx.division.update`. Tes tetap lolos jika `updateRolePermissions` atau `changeVisibilitiesDivision` berhenti mengambil kunci. Keduanya mengambil kunci di kode layanan saat ini, tetapi tes tidak menguji perilaku itu.
  fix: Tahan kunci dalam transaksi terpisah, lalu panggil layanan perubahan permission dan hide Divisi yang sebenarnya. Pastikan panggilan tertunda hingga transaksi pemegang kunci selesai.

Coverage: Spec penuh; keputusan utama dan bagian terkait Task 0–23 pada plan; kontrak shared Role, Account, Division, Position, User, dan Me; migrasi; layanan, route, dan otorisasi RBAC/User; auth; gating FE, parsing respons, invalidasi cache, dan pemakaian Role di modul terkait; tes serta disposition review BE/FE sebelumnya.
Limitations: Tidak menjalankan test atau gate sesuai instruksi. Tidak memeriksa dump migrasi produksi atau interaksi UI langsung. Saya tidak menelaah setiap baris dari seluruh 226 file perubahan.
## Disposition (receiving-code-review, coordinator)

| Finding | Decision | Evidence |
|---|---|---|
| F1 medium — concurrency tests do not prove the real writers take `RBAC_GRANT` | Rejected (already resolved) | `apps/api/src/test/rbac/lock-wait.service.test.ts` (commit d5804b84, code-be r3 fix) holds the lock in a test transaction and calls the real `updateRolePermissions` (line 54) and `changeVisibilitiesDivision` hide (lines 63, 70); each test asserts the call is pending, then settles after commit. Each was proven RED with its `takeLock` line removed (BE fix 2 report). The cited `account.route.test.ts:159-182` tests only check that assign waits; they stay as complementary tests. |
