# RBAC org structure — code review (BE track) round 4

Reviewed commit: d5804b84 (diff 769a50a6..d5804b84 -- apps/api packages/shared)
Reviewer CLI: codex exec -s read-only (codex-cli 0.162.1)
Model: gpt-6-luna, model_reasoning_effort=high
Author: Claude Code (BE worker, claude-opus-5-5)

## Reviewer reply

Verdict: REVISE  
Ringkasan: Implementasi yang diperiksa mengikuti keputusan utama tentang izin, delegasi dari DB, urutan lock, dan migrasi. Dua dokumen integrasi masih menjelaskan kontrak lama dan perlu diperbarui.

Findings:
- id: F1
  severity: medium
  path: apps/api/docs/application/rbac/permission/frontend-integration.md:222-223
  evidence: Dokumen menyebut permission disimpan pada Position melalui `/api/app/rbac/positions`. Kontrak baru menempatkan permission pada Role melalui `PUT /rbac/roles/:id/permissions` (plan D1; spec §6).
  fix: Perbarui panduan agar menjelaskan Role sebagai pemilik permission dan mencantumkan endpoint baru.
- id: F2
  severity: medium
  path: apps/api/docs/application/me/frontend-integration.md:64-68,90-94
  evidence: Contoh response menyebut `account.position` dengan `division.name`. Kontrak baru memakai `account.role` berisi `slug`, `name`, `division` dengan `name` dan `slug`, serta `position` dengan `name` dan `slug` (`packages/shared/src/me/me.schema.ts:21-26`; plan D2).
  fix: Perbarui contoh BE dan FE agar sesuai schema shared terbaru.
- id: F3
  severity: low
  path: packages/shared/src/rbac/permissions.ts:6
  evidence: Deskripsi `system:account:assign` masih menyebut “Assign posisi ke akun”, sedangkan kontrak baru mengatur penetapan Account ke Jabatan (spec §6).
  fix: Ubah deskripsi agar menyebut penetapan Account ke Jabatan.

Coverage: Spec penuh; plan dan keputusan D1–D21; perubahan backend dan kontrak shared yang diperiksa, termasuk migrasi, seeder, otorisasi, delegasi, lock, route, serta tes; bukti keamanan dan disposisi review ronde 1–3.  
Limitations: Saya tidak menjalankan test atau gate sesuai instruksi. Saya tidak meninjau `apps/web` karena track FE berada di luar cakupan.
## Disposition (receiving-code-review, coordinator)

| Finding | Decision | Action |
|---|---|---|
| F1 medium — permission FE-integration doc still describes Position | Accepted | Fix dispatch: Role owns permissions; `PUT /rbac/roles/:id/permissions`. |
| F2 medium — me FE-integration doc shows `account.position` | Accepted | Fix dispatch: `account.role` per `me.schema.ts`. Sweep every `apps/api/docs/**` file for stale Position-as-Jabatan contract text. |
| F3 low — `system:account:assign` description says "posisi" | Accepted | Fix dispatch: "Assign akun ke jabatan" (description string only; coordinator authorizes this shared edit). |
