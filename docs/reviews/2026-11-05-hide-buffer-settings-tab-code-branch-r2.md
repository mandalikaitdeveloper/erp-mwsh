# CODE review — hide-buffer-settings-tab, round 2

Reviewed commit: 8b1d3707 (scope-limited: git diff ade7dbee..8b1d3707, docs/testing/forecast-buffer-fe-uit.md)
Reviewer: Codex CLI 0.163.0, model gpt-6-luna, effort medium (user choice 2026-11-05), `codex exec -s read-only`
Builder: Claude Code (claude-opus-5-5)
Stage: CODE, Bug tier (hotfix), review cap 2 (this round is the cap)

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] U-01 mencantumkan F0 dan U-18 menguji fallback yang sesuai implementasi serta AA12. U-02 sampai U-08 memakai bagian pengaturan tanpa mencantumkan F0 pada langkah tiap kasus.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/testing/forecast-buffer-fe-uit.md:38
  evidence: U-02 berbunyi `"Tambah Buffer": ...` tanpa langkah F0. Pola yang sama ada di U-03–U-08 (baris 39–44), meski semuanya memerlukan bagian pengaturan dan F0 hanya disebut di tabel Fixtures.
  fix: Tambahkan `F0;` pada langkah setiap kasus U-02 sampai U-08.

Coverage: Diff round 2; seluruh `docs/testing/forecast-buffer-fe-uit.md`; `ForecastSettingsPage` di `settings-page.tsx`; AA12 dan keputusan terkait di `apply.md`; aturan tabel dan penulisan di `writing-standard.md`.

Limitations: Tidak menjalankan Git, tes, atau gate sesuai instruksi.
## Dispositions

- F1: accepted. The F0 fixture row names U-01 to U-08, but each case step should state the precondition. User decision 2026-11-05: fix F1 and continue the loop with review cap 5 on the same hotfix branch (bug-fix §7). Fixed: every step of U-02 to U-08 starts with "F0;". Same class, found by the author: the Forecast RM chip shows only while FG Forecast is inactive (AA12), so U-09 to U-13 also start with "F0;" and the F0 row names U-01 to U-13.
