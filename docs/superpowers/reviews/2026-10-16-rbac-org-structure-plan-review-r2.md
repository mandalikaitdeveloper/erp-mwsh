# RBAC org structure — plan review round 2

Reviewed commit: 8f5e6a8c (plan content from 3603fcef)
Reviewer CLI: codex exec -s read-only (codex-cli 0.162.1)
Model: gpt-6-luna, model_reasoning_effort=high
Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE
Ringkasan: Plan perlu menetapkan perlindungan hide untuk Divisi System dan menyelaraskan lock hide dengan lock assign. Keduanya dapat menghasilkan keadaan yang bertentangan dengan aturan akses.

Findings:
- id: F1
  severity: medium
  path: docs/superpowers/plans/2026-10-16-rbac-org-structure.md:304, 3810–3815
  evidence: D10 menyebut hide hanya tertahan oleh Account system. Implementasi Task 7 memeriksa sub-divisi dan Account, tetapi tidak memeriksa apakah Divisi memiliki slug `system`; tanpa Account, Divisi System dapat disembunyikan.
  fix: Tetapkan aturan hide Divisi System di spec dan plan. Tolak hide secara eksplisit jika Divisi memiliki slug `system`.

- id: F2
  severity: medium
  path: docs/superpowers/plans/2026-10-16-rbac-org-structure.md:2352–2355, 3803–3815, 5461–5464
  evidence: Hide mengambil lock `DIVISION_TREE`, sedangkan assign mengambil lock `RBAC_GRANT`. Assign dapat membaca Divisi masih aktif, lalu hide menghitung nol Account dan menyembunyikan Divisi sebelum assign menyimpan Account. Hasilnya melanggar aturan `ROLE_DIVISION_HIDDEN` di spec §8.
  fix: Serialkan hide dan semua jalur assign dengan strategi lock bersama. Tambahkan uji konkurensi yang memastikan salah satu operasi gagal dan tidak ada Account pada Divisi tersembunyi.

Coverage: `AGENTS.md`, `CLAUDE.md`, `.claude/CLAUDE.md`, alur pengembangan, konteks produk, spec penuh, plan Task 0–23, keputusan coordinator, dan review ronde pertama. Saya juga memeriksa SOP, kebijakan testing, DESIGN.md, checklist skill yang relevan, serta layanan dan route RBAC/User terkait.
Limitations: Tidak ada diff kode pada tahap PLAN. Saya tidak menjalankan test atau gate sesuai instruksi; ringkasan data produksi di spec tidak diverifikasi ulang.
## Disposition (receiving-code-review)

| Finding | Decision | Evidence and change |
|---|---|---|
| F1 medium — System Division can be hidden when it has no Account | Accepted | Task 7 `changeVisibilitiesDivision` now rejects hide for slug `system` (409) with a route test; spec §8 row and D10 updated. Commit c912f3ad. |
| F2 medium — hide (DIVISION_TREE) and assign (RBAC_GRANT) do not serialize | Accepted | Hide now takes `DIVISION_TREE` then `RBAC_GRANT` (assign takes only `RBAC_GRANT`, so no lock-order deadlock). Task 9 adds the deterministic test "hide ‖ assign" (assign waits, then 409 `ROLE_DIVISION_HIDDEN`, zero Accounts in the hidden Division). Spec §8 and D6 updated. Commit c912f3ad. |
