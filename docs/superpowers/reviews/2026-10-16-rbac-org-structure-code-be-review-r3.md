# RBAC org structure — code review (BE track) round 3

Reviewed commit: 286dc8f4 (unchanged code; r2 disposition re-checked)
Reviewer CLI: codex exec -s read-only (codex-cli 0.162.1)
Model: gpt-6-luna, model_reasoning_effort=high
Author: Claude Code (BE worker, claude-opus-5-5)

## Reviewer reply

Verdict: REVISE  
Ringkasan: **[Certain]** F1 ronde 2 ditolak dengan dasar yang tepat: perlindungan akun di tiga operasi itu sudah ada pada base, dan perubahan di commit ini mengganti relasi tanpa mengubah pemeriksaannya. **[Certain]** Test konkurensi belum membuktikan bahwa endpoint perubahan permission dan hide Divisi sendiri mengambil lock yang diwajibkan.

Findings:
- id: F1
  severity: medium
  path: apps/api/src/test/rbac/account.route.test.ts:159-190
  evidence: Test grant mengunci `RBAC_GRANT` lalu menjalankan `tx.role.update` langsung; test hide juga mengunci sendiri lalu mengubah `deleted_at` langsung. Keduanya hanya membuktikan assign menunggu lock dan membaca state baru. Jika `updateRolePermissions` atau `changeVisibilitiesDivision` berhenti mengambil lock, test ini tetap bisa lulus. Plan Task 9 dan spec §10 mensyaratkan verifikasi konkurensi pada perubahan permission dan assign.
  fix: Tambahkan test yang membuktikan `updateRolePermissions` menunggu `RBAC_GRANT` yang dipegang transaksi lain, dan test bahwa hide Divisi menunggu lock tersebut sebelum assign berjalan. Gunakan service atau route aktual sebagai pihak yang menulis.

Coverage: Spec penuh; keputusan D1–D21 dan Tasks 1–13 pada plan; migrasi dan schema Prisma; kontrak `@erp/shared`; helper lock, pohon, slug, dan delegasi; service, controller, serta route RBAC/User; auth, `me`, master user, seeder, snapshot migrasi, security evidence; test migrasi, delegasi, akses, rank, seed, dan konkurensi terkait. Ronde 1 dan 2, termasuk bukti base untuk disposisi F1 ronde 2, telah dibandingkan.

Limitations: Tidak menjalankan test atau gate sesuai instruksi. Tidak meninjau `apps/web` karena berada di luar scope. Race pada `changeStatus`, `resetPassword`, dan `hardDelete` tetap ada di base; disposisi menyebut follow-up #133, jadi saya tidak menghitungnya sebagai regresi commit ini.
## Disposition (receiving-code-review, coordinator)

| Finding | Decision | Evidence and action |
|---|---|---|
| r2 F1 rejection | Confirmed by the reviewer | Pre-existing at base; follow-up #133. |
| F1 medium — concurrency tests do not prove the writer takes the lock | Accepted | Same gap as plan review r5 F1 (low). Fix dispatch: tests where a test transaction holds `RBAC_GRANT` (or `DIVISION_TREE`) and the real service call (`updateRolePermissions`, `changeVisibilitiesDivision` hide, `createRole`) must stay pending until the test commits; assert pending after a wait, then settled after commit. |
