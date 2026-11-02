# Design review r21 — wo-single-approval

Reviewed commit: 1c486b8d · Reviewer: codex-cli 0.163.0 · Model: gpt-6-luna · Effort: high · Mode: read-only

Verdict: REVISE  
Summary: Satu temuan medium masih terbuka: kontrak flag berbeda antara draft create dan replace. Temuan r20 sudah tertutup; implementasi dan gate tidak diperiksa.

Findings:
- id: F1
  severity: medium
  rule: H01
  path: docs/modules/purchase/wo-single-approval/api.md:29,89-90
  evidence: Baris 29 menetapkan flag opsional dengan default `false` untuk satu schema draft create dan replace. Baris 89–90 menetapkan omission pada replace mempertahankan nilai tersimpan. Default schema mengubah omission menjadi `false`, sehingga replace tidak dapat membedakan omission dari nilai eksplisit.
  fix: Pisahkan schema create dan replace, atau hapus default dari field bersama. Tetapkan default `false` hanya saat create; pertahankan omission pada replace.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; lima dokumen target; purchase approval hierarchy; legacy `business-flow.md` §§2, 4, 5, 6; aturan backend dan frontend, termasuk SOP decisions; review r1–r20 dan disposisinya; klaim Codebase findings pada Prisma schema, Work Order helper, candidate route/service, approval service, PO service, amend route, shared PO schema, dan permission registry; idempotensi, race, N+1, status, permission, dan kriteria penerimaan.

Limitations: Implementasi belum tersedia untuk ditinjau; deployment topology tidak tercatat di repo. Tes dan gate tidak dijalankan sesuai instruksi.

## Dispositions

- F1 accepted (H01): the shared fields have no Zod default; create writes `false` through the column default, replace keeps the stored value on omission.
