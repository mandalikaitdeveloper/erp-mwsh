# CODE review fe r2 — rm-model-safety

- Reviewed commit: `506e62c91` (track `bugfix/rm-model-safety-line-fe`); delta `e0f60b8a5..506e62c91`
- Reviewer: Codex CLI 0.172.0 through Orca 1.4.283 `worker-start` (dispatch `ctx_16da182ee83e`), model `gpt-6.2-sol`, effort `high`
- Review worktree: `mackerel-review`, detached at `506e62c91`; `git status --short` empty before and after.
  The reviewer ran `team:whoami`, whose failed `git fetch` touched `.git/FETCH_HEAD` only (no tracked file)
- Verdict: REVISE (2 medium, 4 low)

Summary (verbatim): [Certain] Teks T6 keliru untuk baris Model di luar bulan pertama run. Tes baru untuk FFO membuka T2 di tabel uji, tetapi belum menguji pilihan kolom pada layar Recommendation. Kedua perhitungan C5 sudah ada di fork cc963c0da.

## Dispositions

| ID | Sev | Finding (short) | Disposition and fix |
|---|---|---|---|
| C1 | medium | The FFO test calls the recommendation columns directly; it would pass if `ForecastRmList` chose the Master RM columns for FFO (`rm/components/index.tsx:182`) | Accepted. Fix dispatch: open T2 through `ForecastRmList` with group FFO and FG Forecast active, in `rm/components/index.test.tsx` (plan amendment) |
| C2 | medium | T6 says every Model row uses the safety part; a later month uses Safety Stock FC (AC6: 140, not 105) | Accepted. ui.md T6 and README AC13 now scope the safety part to a regular Model FG on the first month with a Safety Stock FC row, and name Safety Stock FC for a later month. Fix dispatch: the exact text and a four-sentence test |
| C3 | low | `tabTo()` simulates Tab with `focus()` and can stop on a disabled element | Accepted (with this batch). Fix dispatch: exclude `:disabled`, name the simulation honestly; the browser Tab check stays in QA T17 |
| C4 | low | The T3 test lost "Nilai disimpan saat run." | Accepted. Fix dispatch adds it |
| C5 | low | The C5 rejection holds (both computations at the fork); the Open questions bullet joined the previous line; the line moved to `:294` | Accepted. README bullet split, both line numbers named |
| C6 | low | The shadcn `Button` lost `focus-visible:ring-2 focus-visible:ring-ring` | Accepted. Fix dispatch keeps both classes |

Fixed from round 1 (reviewer): C7, C8, C9 fixed; C1–C6 partly fixed (closed by this batch).
