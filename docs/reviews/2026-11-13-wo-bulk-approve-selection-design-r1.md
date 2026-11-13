# DESIGN review r1 — wo-bulk-approve-selection

Reviewed commit: bfe8b7a1
Reviewer: Codex CLI 0.167.0, model gpt-6-luna, effort high, `codex exec -s read-only`
Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Desain menambahkan bulk approval dan cetak terpilih, tetapi keputusan cetaknya bertentangan dengan L057. Kriteria retensi seleksi juga bertentangan antar dokumen.

Findings:
- id: F1
  severity: medium
  rule: L057
  path: docs/modules/purchase/wo-single-approval/README.md:206
  evidence: Keputusan menyatakan tombol baru “Cetak terpilih” memakai popup lama dan pemindahan ke print host di luar cakupan. `printCandidates` membuka popup lalu menjalankan `document.write` di [candidates-print.ts](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Selected-TOOL-dan-Approvel-BULK/apps/web/src/features/purchase/po/candidates/candidates-print.ts:236). Print-report menyatakan print baru atau berubah harus memakai host, karena popup lama dapat membekukan tab ERP.
  fix: Rencanakan tombol ini memakai noopener print host sesuai L057.
- id: F2
  severity: medium
  rule: AC24
  path: docs/modules/purchase/wo-single-approval/README.md:148
  evidence: AC24 menyatakan seleksi tetap tersedia untuk aksi lain setelah approval. Namun `ui.md:57` menyatakan baris berhasil keluar dari seleksi di Purchase Draft. Kriteria ini menghasilkan perilaku berbeda untuk aksi cetak setelah approval.
  fix: Nyatakan retensi seleksi per layar, lalu selaraskan AC24 dengan perilaku Purchase Draft.
- id: F3
  severity: medium
  rule: DS-F01 / FU10
  path: docs/modules/purchase/wo-single-approval/ui.md:9
  evidence: `ui.md` menjelaskan Recommendation dan Purchase Draft sebagai tabel, tetapi tidak menetapkan floorplan untuk keduanya. DS-F01 mewajibkan setiap layar menyebut satu floorplan, termasuk bagian layar lama yang berubah.
  fix: Tetapkan floorplan tiap layar di `ui.md`.
- id: F4
  severity: low
  rule: -
  path: docs/modules/purchase/wo-single-approval/README.md:63
  evidence: Klaim tentang `DataTable`, `useTableReportSelection`, dan pemakaiannya oleh Recommendation tidak mencantumkan path:line. Contoh sumbernya adalah `data.tsx:40-43`, `use-table-report-selection.ts:5-15`, dan `forecast/rm/components/index.tsx:1,316-318`.
  fix: Tambahkan path:line untuk tiap klaim Codebase findings.
- id: F5
  severity: low
  rule: FU10 / FD04
  path: docs/modules/purchase/wo-single-approval/README.md:204
  evidence: `FU (UI)` bukan ID aturan dalam katalog; aturan pola layar adalah FU10. Baris berikutnya memakai FD04 untuk pilihan mode daftar, padahal FD04 mengatur state daftar di URL.
  fix: Ganti ID dengan aturan yang tepat atau gunakan `-` bila keputusan tidak merujuk aturan.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md; README.md dan ui.md; bagian Bulk WO approval di flow.md; kontrak bulk di api.md; aturan frontend, DESIGN.md, frontend-design, print-report dan L057; berkas kode yang diwajibkan, DataTable selection props, serta versi Recommendation pada commit 74ee3a29.
Limitations: CodeGraph tidak tersedia karena checkout tidak memiliki indeks. Plan belum ada sesuai konteks review; saya tidak menilainya sebagai blocker. Tes dan gate tidak dijalankan sesuai instruksi.
## Dispositions

- F1 accepted. Every Purchase print moves to the noopener print host; the helper moves to `apps/web/src/lib/` (README Scope, Codebase findings, SOP decisions print row, AC47; ui.md Print). The user widened the scope on 2026-11-13: all Purchase prints open a new tab, like Forecast RM.
- F2 accepted. AC24 states the retention per screen; ui.md Purchase Draft matches it.
- F3 accepted. ui.md names the floorplan of each changed screen: list report for both, object page for the PO detail print.
- F4 accepted. Codebase findings cite path:line for DataTable, useTableReportSelection, the Recommendation use, and both prints.
- F5 accepted. The UI row cites FU10 and DS-F01; the list-mode row uses `-`.
