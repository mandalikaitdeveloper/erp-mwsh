# RBAC org structure — code review (FE track) round 2

Reviewed commit: 0494e20b (diff 286dc8f4..0494e20b -- apps/web bun.lock)
Reviewer CLI: codex exec -s read-only (codex-cli 0.162.1)
Model: gpt-6-luna, model_reasoning_effort=high
Author: AGY CLI (FE worker, gemini-3.8-flash-high)

## Reviewer reply

Verdict: APPROVED  
Ringkasan: Tidak ada temuan high atau medium yang belum terselesaikan. Picker salin jabatan mengecualikan role dari Division tersembunyi; dua temuan low tersisa.

Findings:
- id: F1
  severity: low
  path: docs/superpowers/reviews/2026-10-16-rbac-org-structure-fe-security-evidence.md:22
  evidence: Bukti menyebut picker hanya mengecualikan role saat ini dan role sistem. Kode kini juga mengecualikan role dari Division tersembunyi melalui `activeDivisionIds` di `copy-role.ts:25-29`.
  fix: Perbarui bukti agar mencatat filter Division aktif dan tes helper yang memverifikasinya.
- id: F2
  severity: low
  path: apps/web/src/features/rbac/position/components/position-picker.tsx:69
  evidence: `PopoverContent` memakai `style={{ width: "var(--radix-popover-trigger-width)" }}`, sementara checklist frontend-code-review melarang inline `style`.
  fix: Pindahkan lebar ke kelas Tailwind, misalnya `w-[var(--radix-popover-trigger-width)]`.

Coverage: Spec penuh; keputusan D1–D21 dan Tasks 14–22; file FE berubah dan tes terkait; gating route, `<Can>`, sidebar dan `READ_ANY`; skema shared tanpa mirror; invalidasi query; kontrol shadcn; batas ukuran komponen; serta screenshot ronde 2.
Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Review BE dan shared berada di luar cakupan track FE.
## Disposition

Verdict APPROVED. The FE track leaves the review loop.

| Finding | Decision | Note |
|---|---|---|
| F1 low — FE security evidence check 5 does not mention the active-Division filter | Accepted risk (low) | Evidence text only; the code and `copy-role.test.ts` cover it. |
| F2 low — inline `style` width on `PopoverContent` in `position-picker.tsx:69` | Accepted risk (low) | Uses the Radix trigger-width variable; no visual defect. Listed in the PR as a follow-up note. |
