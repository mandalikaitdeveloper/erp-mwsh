# RBAC org structure — plan review round 1

Reviewed commit: 80bcbb4e
Reviewer CLI: codex exec -s read-only (codex-cli 0.162.1)
Model: gpt-6-luna, model_reasoning_effort=high
Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE
Ringkasan: Plan memuat dua konflik yang perlu diselesaikan sebelum persetujuan. Keduanya memengaruhi kontrak respons dan kepatuhan UI.

Findings:
- id: F1
  severity: medium
  path: docs/superpowers/specs/2026-10-16-rbac-org-structure-design.md:242; docs/superpowers/plans/2026-10-16-rbac-org-structure.md:28
  evidence: Spec menyatakan respons login/me mengganti `position` dan `division` dengan objek `role`. Plan menyatakan bentuk login/refresh tidak berubah, lalu D2 menetapkan hanya `/api/app/me` yang berubah.
  fix: Tetapkan bentuk respons per endpoint secara konsisten di spec dan plan. Selaraskan kontrak shared, handler, dan pemeriksaan API serta FE dengan keputusan itu.

- id: F2
  severity: medium
  path: docs/superpowers/plans/2026-10-16-rbac-org-structure.md:315
  evidence: D21 mempertahankan `<details>` saat komponen dipindahkan ke fitur RBAC. [DESIGN.md](/Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/DESIGN.md:361) melarang kontrol browser native di `src/features/**` dan menetapkan `Collapsible` sebagai pengganti. Komponen saat ini memakai `<details>` di [permission-change-summary.tsx](/Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/features/rbac/position/components/permission-change-summary.tsx:31).
  fix: Ubah langkah pemindahan agar memakai komponen shadcn `Collapsible`, lalu sertakan pemeriksaan UI untuk ringkasan perubahan izin.

Coverage: Instruksi repo dan alur AI; product context; spec penuh; plan Task 0–23 dan keputusan coordinator; SOP backend/frontend, testing policy, DESIGN.md, serta checklist skill review yang relevan; komponen ringkasan izin dan schema auth/me terkait.
Limitations: Tidak ada diff kode pada target review, jadi implementasi yang direncanakan belum dapat diperiksa. Test dan gate tidak dijalankan sesuai instruksi.
## Disposition (receiving-code-review)

| Finding | Decision | Evidence and change |
|---|---|---|
| F1 medium — spec §7 and plan disagree on the login/me shape | Accepted | The plan keeps the auth `user` shape to avoid breaking cached sessions (`role` is a string used by `SUPER_ADMIN_ROLES`). Spec §4.1, §7, §9 and §11 now state the shape per endpoint; plan D2 lists it. Commit 3603fcef. |
| F2 medium — D21 keeps native `<details>` | Accepted | `docs/DESIGN.md` bans native disclosure in `src/features/**`. Task 15 Step 1 now replaces it with `Collapsible`; D21 and the File Structure row updated; #115 closes with this PR. Commit 3603fcef. |
