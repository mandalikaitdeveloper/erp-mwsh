# Design review r22 — wo-single-approval

Reviewed commit: 817f4c81 · Reviewer: codex-cli 0.163.0 · Model: gpt-6-luna · Effort: high · Mode: read-only

Verdict: REVISE  
Summary: [Certain] Satu temuan medium terbuka: aturan rollout `data.md` saling bertentangan dan dapat melewati completeness gate.

Findings:
- id: F1
  severity: medium
  rule: BR5, BR15
  path: docs/modules/purchase/wo-single-approval/data.md:32-38
  evidence: Baris 33–35 mengizinkan instance API lama submit dan approve tanpa gate selama mixed-version window. Baris 36–38 mewajibkan stop-start agar instance lama tidak melayani trafik saat gate berlaku. Jika instance lama menerima request, PO tidak lengkap masih dapat diproses.
  fix: Hapus izin mixed-version itu. Tetapkan urutan rollout tunggal yang memastikan tidak ada request submit atau approve tanpa gate.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; lima dokumen target; approval hierarchy purchase README; legacy business-flow §§2, 4, 5, 6; backend/frontend rules dan SOP decisions; review r1–r21 beserta disposisi; klaim Codebase findings pada semua path yang diminta; state, permission, bulk, completeness, idempotency, race, dan acceptance criteria.

Limitations: Implementasi dan topologi deploy tidak tersedia untuk verifikasi. Tes dan gate tidak dijalankan sesuai instruksi.

## Dispositions

- F1 accepted: data.md rollout is one ordered sequence (migrate, stop old API, start new API with flag true; then flag false). The r7 mixed-version sentence that r8 should have removed is gone; a grep for "mixed" and "old instance" finds only BR15-consistent text.
