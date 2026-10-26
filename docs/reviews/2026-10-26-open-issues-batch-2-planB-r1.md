# PLAN review r1 — open issues batch 2 §B (#110, #111)

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Author: Claude Code (claude-opus-5-5). Reviewed commit: `7e06a8b3`.

## Reviewer reply

Verdict: REVISE  
Summary: §B punya celah verifikasi untuk konsistensi Division, respons route AC3, dan blokir prerequisite RBAC. Skill, verifikasi, dependensi contract-first, dan kepemilikan file lainnya sesuai.

Findings:
- id: F1
  severity: medium
  rule: D14, T07
  path: docs/plans/2026-10-26-open-issues-batch-2.md:198
  evidence: BR7 menjamin keputusan melihat Division tree konsisten dengan pemindahan Division. N7 hanya membaca baris Division; TB3 dan TB4 tidak meminta race test untuk pemindahan tersebut. Transaksi pemindahan memakai `DIVISION_TREE` lock di `apps/api/src/modules/application/rbac/division/division.service.ts:175-192`.
  fix: Tentukan sinkronisasi keputusan dengan `DIVISION_TREE` lock dan urutan lock-nya. Tambahkan race test yang membuktikan keputusan memakai tree yang konsisten.
- id: F2
  severity: medium
  rule: T01, T11
  path: docs/plans/2026-10-26-open-issues-batch-2.md:190
  evidence: AC3 meminta service dan route test (`docs/modules/purchase/README.md:80`), tetapi TB4 hanya mencantumkan `po.approval.test.ts` dan `po.correction.test.ts`. Verifikasi tidak mencakup `app.request` yang memastikan route mengembalikan 403 `PURCHASE_APPROVAL_HIERARCHY`.
  fix: Tambahkan route test untuk approve yang memeriksa status 403 dan kode error; cantumkan file test serta perintahnya di TB4.
- id: F3
  severity: medium
  rule: S14
  path: docs/plans/2026-10-26-open-issues-batch-2.md:194
  evidence: BR5 mewajibkan prerequisite yang tidak dapat didelegasikan tampil sebagai blocked (`docs/modules/rbac/README.md:57`). Verifikasi TB8 menguji auto-add dan konfirmasi dependents, tetapi tidak menguji tampilan blocked. AC4 menguji penambahan prerequisite, bukan keadaan ketika aktor tidak memiliki hak delegasi.
  fix: Tambahkan verifikasi UI untuk prerequisite blocked saat aktor tidak dapat mendelegasikannya, dan verifikasi save tetap ditolak backend sesuai AB1.

Coverage: Membaca AGENTS.md, CLAUDE.md, product context, kedua folder modul, §B plan, rule catalogs backend/frontend, testing policy, feature-plan checklist, dan seluruh kode yang diminta. Memeriksa BR/AC, D09, D14, S05, S14, T07, urutan dependensi, skill, verifikasi, serta ownership.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Review terikat pada commit `7e06a8b3`. Untracked review file dibiarkan.

## Dispositions

- F1 (medium, D14/T07): accepted. N7 and BR7 now start a decision with `pg_advisory_xact_lock_shared(DIVISION_TREE)`; a Division move takes the exclusive form (`division.service.ts:177`). TB4 adds a held-lock race test for a Division move. `locks.ts` gains `takeSharedLock` and joins the be ownership row.
- F2 (medium, T01/T11): accepted. TB4 adds `po.routes.test.ts`: approve and request correction by a non-eligible approver token → 403 `PURCHASE_APPROVAL_HIERARCHY`.
- F3 (medium, S14): accepted. TB8 verifies the blocked display of an auto-added key the actor does not hold; the backend refusal stays covered by the existing delegation test in `role.route.test.ts` (AB1).
