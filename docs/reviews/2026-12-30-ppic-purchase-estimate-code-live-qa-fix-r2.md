# CODE review r2 — live QA fix (delta)

- Reviewed commit: 8e9a85bd70 (diff 58fae93279..8e9a85bd70, apps/web and docs/reviews)
- Reviewer: Codex CLI 0.179.0, model gpt-6-luna, effort high, read-only, delta slice
- Author: Claude Code (claude-sonnet-5-5 workers c1fe-evidence1 and c1fe-qa-fix2, orchestrated by claude-opus-5-5)
- Slices: c2qa-qa2
- Commits: 74a545c264 (Re-review lines of three FE security evidence files), 8e9a85bd70 (print: "Belum ada harga" in Harga/Unit, "-" in Supplier Utama)
- Live QA finding fixed: F3 medium (live QA round 3, ST-01: the print put the no-price text under Supplier Utama)
- Result: APPROVED, no finding

## Slice c2qa-qa2

Verdict: APPROVED  
Summary: [Certain] Perbaikan F3 menaruh “Belum ada harga” di kolom Harga/Unit dan “-” di Supplier Utama, Estimasi, serta Setara IDR. Tes memeriksa nilai berdasarkan kolom; CSV tetap mengosongkan field tanpa harga dan tidak menukar kolom.

Findings:
- none

Coverage: Diff dibaca penuh pada rentang 1–200 (84 baris). Dibaca perubahan dan konteks di `purchase-estimate-print.ts`, `purchase-estimate-print.test.ts`, `purchase-estimate.csv.ts`, dan `purchase-estimate.csv.test.ts`; aturan BR4 dan keadaan “Row without a price” pada `README.md` dan `ui.md`; baris T25 dan T43; serta review sebelumnya `c1qa-qa1.out`. Memeriksa escaping melalui `escapeHtml`, pemetaan sel per kolom, CSV tanpa harga, dan tiga bukti keamanan untuk keberadaan satu baris Status, nama skill, Scope, serta Re-review yang memuat hasil scan `security-quality: PASS (324 changed files, 2 security scope(s))`. Mencocokkan aturan frontend, checklist code dan security review, dan DS-P01.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi; bukti runtime mengandalkan laporan worker.