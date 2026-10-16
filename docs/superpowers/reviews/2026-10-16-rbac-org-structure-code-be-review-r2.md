# RBAC org structure — code review (BE track) round 2

Reviewed commit: 286dc8f4 (diff 769a50a6..286dc8f4 -- apps/api packages/shared)
Reviewer CLI: codex exec -s read-only (codex-cli 0.162.1)
Model: gpt-6-luna, model_reasoning_effort=high
Author: Claude Code (BE worker, claude-opus-5-5)

## Reviewer reply

Verdict: REVISE  
Ringkasan: Saya menemukan satu celah konkurensi yang dapat melewati perlindungan Role sistem. Perbaiki pemeriksaan Role agar berjalan di transaksi yang sama dengan perubahan akun.

Findings:
- id: F1
  severity: medium
  path: apps/api/src/modules/application/user/user.service.ts:215-239
  evidence: `changeStatus()` memeriksa Role target melalui `fetchManageable()` sebelum transaksi. Transaksi kemudian membaca status dan mengubah akun tanpa mengunci atau memeriksa ulang Role. Pola serupa ada di `resetPassword()` dan `hardDelete()` pada baris 247–294. Jika aktor sistem menetapkan Role sistem pada target setelah pemeriksaan awal, operasi yang sudah berjalan tetap dapat mengubah atau menghapus akun terlindungi.
  fix: Dalam transaksi, ambil `RBAC_GRANT`, kunci baris Account, lalu periksa Role dan status terbaru sebelum mengubah akun. Terapkan pola yang sama pada `changeStatus()`, `resetPassword()`, dan `hardDelete()`.

Coverage: Spec penuh; keputusan D1–D21 dan Tasks 1–13 pada plan; diff BE dan shared dalam scope, termasuk migration, services, routes, contracts, dan tests; laporan review ronde 1; aturan SOP/testing; checklist backend review, security, type safety, dan RBAC.

Limitations: Saya tidak menjalankan test atau gate sesuai instruksi. Saya tidak memeriksa kode FE atau dump migrasi produksi; keduanya di luar pemeriksaan kode ini.
## Disposition (receiving-code-review, coordinator)

| Finding | Decision | Evidence |
|---|---|---|
| F1 medium — check-then-write in `changeStatus`, `resetPassword`, `hardDelete` | Rejected for #109; follow-up #133 | Pre-existing at base: `git show 769a50a6:apps/api/src/modules/application/user/user.service.ts` lines 326–398 has the same `fetchManageable()`-then-transaction pattern. #109 only renames Position to Role in these functions and adds no new path. The race needs a concurrent system actor. Issue #133 (milestone RBAC Org Structure) holds the fix with lock + re-check + race tests. |
