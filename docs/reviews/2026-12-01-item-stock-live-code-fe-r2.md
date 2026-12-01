# CODE review r2 — item stock live, track fe

Reviewed SHA: 8a49e6b00 (feature/live-stock-fe) · Delta: dfdb17266..8a49e6b00 -- apps/web (tab-section.tsx and its test) · Reviewer: codex:gpt-6-luna, effort high (Orca worker ctx_4b718400afd6, detached review worktree) · Builder: claude:sonnet · Round: 2
The reviewer ended its turn without `worker_done`; the orchestrator read the verdict from the worker transcript (`orca orchestration worker-read`) and stopped the worker. Review worktree `git status --short` after: clean.

Verdict: REVISE
Summary: [Certain] Judul, jumlah, tombol muat ulang, dan kontrol kolom tampil pada toolbar bersama saat tabel berisi baris. Cabang kosong merender toolbar tanpa kontrol kolom, dan tes belum membuktikan toolbar berada tepat sebelum header kolom.

Findings:
- id: R2-F1
  severity: medium
  rule: DS-B02, DS-B04
  path: apps/web/src/features/warehouse/item-stock/tab/components/tab-section.tsx:170
  evidence: Untuk data kosong, `toolbar()` dipanggil tanpa `columnSettings`; kontrol kolom hanya dibuat dan diberikan oleh `DataTable`, yang tidak dirender pada cabang ini.
  fix: Pastikan kontrol pengaturan kolom tersedia pada keadaan kosong, atau pertegas aturan bahwa toolbar tanpa tabel tidak memerlukan kontrol tersebut.
  disposition: rejected with evidence. The Daftar uses the same pattern: the empty branch calls `toolbar()` without column settings (`apps/web/src/features/warehouse/item-stock/stock/components/stock-daftar.tsx:95-96`). The parent `docs/modules/warehouse/item-stock/ui.md:71` states that an empty case renders no table and keeps the toolbar. Column settings act on table columns, which the empty case does not render.

Coverage: Saya memeriksa delta kode dan tes, komponen `ListReportToolbar`, serta lokasi toolbar dalam `DataTable`.
Limitations: Catatan review FE ronde pertama tidak ditemukan pada commit yang direview (it is on `feature/live-stock` at `5bb2961ef`, not on the fe branch: a spec error of the orchestrator; round 3 passes the file path in /tmp). Tidak menjalankan tes, gate, atau browser.
