# CODE review r1 — live QA fix (delta)

- Reviewed commit: 58fae93279 (diff 2a9f1feccd..58fae93279, apps/web and docs/modules)
- Reviewer: Codex CLI 0.179.0, model gpt-6-luna, effort high, read-only, delta slice
- Author: Claude Code (claude-sonnet-5-5 worker c1fe-qa-fix1, orchestrated by claude-opus-5-5)
- Slices: c1qa-qa1
- Fix commits: 1119a645b5 (print header prints `label` once), 9a56110bb0 (Unit filter: fallback options carry only month and year; the trigger shows the selected label), 58fae93279 (ui.md print header example)
- Live QA findings fixed: F1 medium (the Unit trigger joined the labels of every option, React duplicate-key warning), F2 low (the print header repeated the month)
- Result: APPROVED, no finding

## Slice c1qa-qa1

Verdict: APPROVED  
Summary: [Certain] F1 sudah diperbaiki: opsi fallback hanya membawa `month` dan `year`, sedangkan trigger menampilkan label opsi terpilih atau placeholder. F2 memakai `data.label` sekali dan tetap melewatkannya melalui `escapeHtml`; contoh di `ui.md` sesuai.

Findings:
- none

Coverage: Diff dibaca lengkap pada baris 1–200. Dibaca penuh: `T25` dan `T26` di `docs/plans/2026-12-29-ppic-purchase-estimate.md`; file komponen filter, pembuat HTML print, kedua tes yang disentuh, dan `docs/modules/forecast/purchase-estimate/ui.md`. Dicocokkan dengan README, `api.md`, `data.md`, `flow.md`, serta aturan dan checklist review frontend, keamanan frontend, dan `docs/DESIGN.md`. Menilai fallback, label trigger, placeholder untuk unit yang tidak cocok, perubahan unit, deep link 404, escaping label print, dan konsistensi dokumentasi.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi; bukti RED/GREEN runtime tidak diperiksa.**