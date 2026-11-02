# Design review r16 — wo-single-approval

Reviewed commit: 41b34742 · Reviewer: codex-cli 0.163.0 · Model: gpt-6-luna · Effort: high · Mode: read-only

Verdict: REVISE

Summary: [Certain] Batas bulk API 100 baris; UI tidak membatasi pilihan atau menetapkan pemecahan batch. Pilihan di atas 100 gagal dengan 400.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/purchase/wo-single-approval/ui.md:7-11
  evidence: UI mengizinkan pilihan baris tanpa batas. API membatasi request ke 1–100 baris (`api.md:67-73`), sementara daftar kandidat dapat memuat 500 (`candidates.service.ts:27`). Pilihan 101 baris tidak punya perilaku yang ditentukan dan ditolak API.
  fix: Batasi pilihan UI hingga 100 atau tentukan pemecahan batch. Tambahkan acceptance criteria untuk pilihan lebih dari 100.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; lima dokumen target; hierarki approval Purchase; legacy `business-flow.md` §§2, 4, 5, 6; aturan backend dan frontend; review r1–r15 beserta disposisi; seluruh klaim Codebase findings pada path yang diminta; SOP decisions dan risiko integritas alur.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Implementasi perubahan dan topologi deployment tidak diverifikasi.

## Dispositions

- F1 accepted: the UI caps the selection at 100 rows with a note; "Pilih semua" selects the first 100; no batch split (AC24).
