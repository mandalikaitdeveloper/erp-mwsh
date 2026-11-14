# DESIGN review r2 — wo-bulk-approve-selection

Reviewed commit: 4be64523
Reviewer: Codex CLI 0.167.0, model gpt-6-luna, effort high, `codex exec -s read-only` (fresh session, r1 record attached)
Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Disposisi r1 untuk F1–F3 sudah ditangani. Dua ambiguitas desain masih terbuka: batas 100 WO pada aksi Purchase Draft dan fallback print host; bukti path:line juga belum lengkap di Codebase findings.

Findings:
- id: F1
  severity: medium
  rule: AC24
  path: docs/modules/purchase/wo-single-approval/ui.md:54
  evidence: Toolbar Purchase Draft menyebut “Approve n WO”, sedangkan dialog hanya menampilkan hingga 100 WO dan mencatat sisanya sebagai tidak diproses (baris 59–60). Rekomendasi secara eksplisit memakai “Review approval WO” bila jumlahnya lebih dari 100 (baris 14–16). Jika 101 WO dipilih lintas halaman, label aksi belum menjelaskan bahwa hanya 100 yang diajukan.
  fix: Tetapkan label dan jumlah yang ditampilkan saat pilihan melebihi 100. Selaraskan perilaku Purchase Draft dengan Recommendation dan tambahkan skenario tersebut ke AC.

- id: F2
  severity: medium
  rule: L057
  path: docs/modules/purchase/wo-single-approval/README.md:97
  evidence: Desain mensyaratkan semua print Purchase memakai host noopener. Namun helper aktif fallback ke `printTableReport` saat `BroadcastChannel` atau `crypto.randomUUID` tidak tersedia (`apps/web/src/features/forecast/components/print-host.ts:49–64`). Fallback itu membuka popup lama (`apps/web/src/lib/utils/table-report.ts:23–37`), yang menurut referensi frontend dapat menjeda tab ERP.
  fix: Tentukan perilaku saat host tidak tersedia. Untuk mempertahankan syarat L057, tampilkan error tanpa fallback ke popup; cantumkan perilaku itu di AC47.

- id: F3
  severity: low
  rule: -
  path: docs/modules/purchase/wo-single-approval/README.md:61
  evidence: Klaim bahwa `enableBulkApprove` default-nya `false` merujuk `candidates-list.tsx:43`, yaitu deklarasi prop opsional. Nilai default ada di `candidates-list.tsx:60`, dan toolbar kondisional ada di baris 172. Klaim riwayat penghapusan pada baris 58–60 hanya memberi hash commit, tanpa path:line.
  fix: Tambahkan path:line yang menunjukkan nilai default, toolbar, serta file dan lokasi perilaku Recommendation yang dihapus.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md; README.md, ui.md, bagian Bulk WO approval di flow.md, dan jalur bulk di api.md; aturan frontend, bagian terkait docs/DESIGN.md, frontend-design, print-report, referensi frontend, dan L057; seluruh kode seleksi dan print yang diminta, DataTable selection props, serta dialog dan hook Recommendation dari commit 74ee3a29. Saya memeriksa setiap disposition r1: F1–F3 terselesaikan; F4 terselesaikan untuk klaim yang disebut, tetapi bukti Codebase findings lain masih kurang.

Limitations: CodeGraph tidak tersedia karena checkout tidak memiliki indeks; saya membaca kode langsung. Plan belum ada sesuai konteks dan tidak dianggap blocker. Tes dan gate tidak dijalankan sesuai instruksi.
## Dispositions

- F1 accepted. AC24 and ui.md give one label rule for both screens: "Approve n WO" for 1–100 eligible WO of one category, else "Review approval WO"; the 101-row case is in AC24.
- F2 accepted. The HTML print path has no popup fallback: it shows "Browser tidak mendukung cetak. Perbarui browser lalu coba lagi." (AC47, SOP decisions print row, ui.md Print). The table report path keeps its fallback, so Forecast RM does not change.
- F3 accepted. Codebase findings cite `candidates-list.tsx:60,172` and the `74ee3a29` paths with lines.
