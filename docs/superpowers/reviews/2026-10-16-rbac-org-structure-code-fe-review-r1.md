# RBAC org structure — code review (FE track) round 1

Reviewed commit: 9e7f7659 (diff 286dc8f4..9e7f7659 -- apps/web bun.lock)
Reviewer CLI: codex exec -s read-only (codex-cli 0.162.1)
Model: gpt-6-luna, model_reasoning_effort=high
Author: AGY CLI (FE worker, gemini-3.8-flash-high)

## Reviewer reply

Verdict: REVISE  
Ringkasan: Picker “Salin dari Jabatan…” dapat menampilkan Jabatan dari Divisi tersembunyi. Ini melanggar keputusan D6.

Findings:
- id: F1
  severity: medium
  path: apps/web/src/features/rbac/role/components/copy-role-picker.tsx:20-22
  evidence: Picker memuat `GET /rbac/roles` lalu hanya menyaring Jabatan saat ini dan Jabatan sistem. Keputusan D6 di [plan:301](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/feature-rbac-org-structure/docs/superpowers/plans/2026-10-16-rbac-org-structure.md:301) menyatakan UI tidak boleh menampilkan Divisi tersembunyi. Karena endpoint boleh mengembalikan Jabatan dari Divisi tersembunyi, nama Divisi itu dapat muncul di picker.
  fix: Batasi sumber salin ke Jabatan dari pohon Divisi aktif, atau sediakan status visibilitas agar picker dapat menyaring Jabatan dari Divisi tersembunyi.

Coverage: Spec penuh; keputusan D1–D21 dan Tasks 14–22; aturan FE, testing, dan desain; gating, layanan, hooks, komponen, serta test FE yang relevan.  
Limitations: Saya tidak menjalankan test atau gate sesuai instruksi. Saya tidak memeriksa screenshot browser.
## Disposition (receiving-code-review, coordinator)

| Finding | Decision | Evidence and action |
|---|---|---|
| F1 medium — "Salin dari Jabatan…" lists Roles of hidden Divisions | Accepted | D6: `GET /roles` may include them; the picker must not show them. Fix dispatch: take copy sources from the active Division tree (already loaded for Bagan) or filter by the active Division ids; add a hook/helper test. |
| Coordinator visual 1 — zoom percentage rendered twice (`02-bagan-zoom-pan.png`: "120%" and "100%") | Accepted | Fix dispatch: one zoom label; screenshot. |
| Coordinator visual 2 — sub-division hierarchy never exercised in the browser | Accepted | Fix dispatch: build Supply Chain → PPIC → QC and Supply Chain → Purchase → FFO in `flamboyan_rbac_dev` through the UI; screenshots of lines, collapse/expand of a branch, search keeping ancestors, Division sheet parent select excluding descendants, mobile tree with nesting. |
