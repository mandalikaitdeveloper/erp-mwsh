# CODE review fe track r3 — item S8 Forecast FG on items

Reviewed commit: ec5b173ca (delta from acf69b212)
Reviewer: Codex gpt-6-luna, effort medium, cli row `codex exec -s read-only` (L343)
Author: Claude Code (claude sonnet worker)
Review worktree `git status` before and after: clean

## Reply

Verdict: REVISE  
Summary: [Certain] Delta menambahkan `forecast_group` pada pemetaan kolom FG dan mempertahankan daftar kolom RM tanpa key tersebut. Satu tes menyebut kolom tersembunyi, tetapi daftar kolom acuannya tidak memuat `forecast_group`, sehingga tes itu tidak membuktikan perilaku tersebut.

Findings:
- id: F1
  severity: medium
  rule: FQ01
  path: apps/web/src/test/item/report/item-report-keys.test.ts:7
  evidence: `FG_ALL` tidak menyertakan `forecast_group`, sehingga tes “holds no forecast_group key when the column is hidden” selalu menguji daftar tanpa key itu, terlepas dari perilaku pemetaan. Tes daftar UI membuktikan key ikut saat kolom terlihat, tetapi tidak membuktikan key hilang saat kolom disembunyikan.
  fix: Tambahkan `forecast_group` ke `FG_ALL`, lalu uji `fgPrintKeys(FG_ALL)` menyertakannya dan daftar yang memfilter key tersebut tidak menyertakannya.

Coverage: `/tmp/item-s8-forecast-fg/review-fe-r3.diff`; `item-report-keys.ts`; `item-report-columns.ts`; `item-report-keys.test.ts`; bagian laporan dan kolom forecast di `item-list.fg.test.tsx`; `table/columns.tsx`; aturan frontend terkait; `docs/modules/forecast/fg-items/ui.md`.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak meninjau commit atau menjalankan Git.

## Dispositions

- F1 (medium, FQ01): accepted; fixed in fe fix 4 a83b6fd47 (RED recorded by breaking the mapping).
