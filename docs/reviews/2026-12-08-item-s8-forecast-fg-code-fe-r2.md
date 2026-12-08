# CODE review fe track r2 — item S8 Forecast FG on items

Reviewed commit: acf69b212 (delta from 2d1f2634c)
Reviewer: Codex gpt-6-luna, effort medium, cli row `codex exec -s read-only` (L343)
Author: Claude Code (claude sonnet worker)
Review worktree `git status` before and after: clean

## Reply

Verdict: APPROVED

Summary: [Certain] Picker kini mencari grup lewat API dan memuat 25 hasil per halaman. Tes baru mengetik “Zebra”, menerima grup yang tidak ada pada hasil awal, lalu memastikan ID-nya masuk ke filter.

Findings: Tidak ada.

Coverage: Delta pada `item-filter-dialog.tsx`, `item-forecast-group-field.tsx`, `item-forecast-group-picker.tsx`, dan `item-filter-forecast.test.tsx`; aturan FD06, FQ07, FA02; DESIGN.md DS-O02 dan DS-N01–N04; hook `useGroups`.

Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. Panggilan API nyata dan tampilan runtime tidak diverifikasi. `team:whoami` gagal karena `origin/staging` tidak terjangkau; review ini tetap terbatas pada pembacaan file.