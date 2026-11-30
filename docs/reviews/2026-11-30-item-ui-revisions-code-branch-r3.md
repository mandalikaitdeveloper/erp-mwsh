# CODE review — item UI revisions, fix-only delta after the live QA

scope: fix-only · Reviewed commit: 5f90659f2 (diff 9fe59f8a4..5f90659f2 -- apps) · Reviewer: codex gpt-6-luna, effort medium, `codex exec -s read-only` · Previous: [r2](2026-11-30-item-ui-revisions-code-branch-r2.md)

Verdict: APPROVED
Summary: [Certain] Perubahan menjaga nama aksesibel “Kolom” dan “Lainnya”, menyembunyikan label visual di bawah `xl`, serta membatasi opsi combobox hanya saat `canCreate` tersedia. Pemanggil tanpa `canCreate` tetap memakai seluruh opsi; label panel Catat tidak lagi mengetik tanda bintang.

Findings:
- None.

Coverage: Diff commit `9fe59f8a4..5f90659f2` untuk `list-report-toolbar.tsx`, `column-settings.tsx`, `createable.combobox.tsx`, `catat-panel.tsx`, dan empat file tes terkait; titik pemanggilan `ColumnSettings` dan `EnhancedCreatableCombobox`; aturan DS-O01, DS-B04, DS-B05, DS-A03, DS-L07, dan FU05.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Verifikasi posisi tim gagal karena `origin/staging` tidak terjangkau; peninjauan tetap read-only.