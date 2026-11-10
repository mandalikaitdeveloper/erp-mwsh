# Forecast FG Total Demand for MODEL (issue #230) — CODE review r1

Date: 2026-11-10
Stage: CODE (branch `bugfix/forecast-model-total-demand`, base `2082aeb8`)
Reviewed commit: e63efbf7
Author: Claude Code (`claude-fable-5-2`)
Reviewer: Codex CLI, `gpt-6-luna`, effort high, `codex exec -s read-only` (user choice 2026-11-10)

## Reply (verbatim)

```text
Verdict: REVISE  
Summary: [Certain] Perhitungan API, detail, CSV, print, dan Others mengikuti aturan yang diminta. Teks bantuan Total Demand pada layar FG memakai metode pengaturan global, sehingga dapat keliru untuk baris MODEL/PERCENTAGE yang berbeda atau periode tanpa baris M1.

Findings:
- id: F1
  severity: medium
  rule: -
  path: apps/web/src/features/forecast/components/columns.tsx:355
  evidence: Teks bantuan dipilih dari `showPercentages`, yang berasal dari `setting.forecast_method` di `components/index.tsx:115,135`. API menentukan Total Demand berdasarkan `model_used` pada baris M1, dan menjumlahkan FC Safety jika baris M1 tidak ada (`forecast.mapper.utils.ts:145-167`). Jadi teks “Total Demand = Total Fc” dapat tampil untuk preview tanpa baris M1 atau baris PERCENTAGE yang difinalisasi; teks penjumlahan dapat tampil untuk baris MODEL yang difinalisasi setelah metode berubah.
  fix: Pilih teks bantuan berdasarkan data per baris atau tampilkan formula yang mencakup kondisi MODEL, PERCENTAGE, dan Others tanpa bergantung pada pengaturan global.

Coverage: Saya meninjau diff dan jalur hitung API untuk daftar, detail, laporan PURE, CSV, dan print; perilaku Others; logika M1, FINALIZED, preview, serta campuran periode; dan teks bantuan UI.  
Limitations: Saya tidak menjalankan tes atau gate; tinjauan ini read-only. Saya memakai bukti eksekusi tes yang tercantum dalam laporan, bukan menjalankannya sendiri.
```

## Dispositions

- F1 (medium, `columns.tsx:355`): **accepted**. `showPercentages` is the method of Forecast Settings;
  the API decides per M1 row. The header now shows one help text with both formulas and says that
  the method follows the M1 row of each FG, and that an FG without an M1 row uses the Percentage formula.

Verdict of the round: REVISE (0 high, 1 medium, 0 low; accepted and fixed).
