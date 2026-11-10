# Forecast FG safety stock docs — DESIGN review r2 (fix-only)

Date: 2026-11-10
Stage: DESIGN, round 2, scope: fix-only
Reviewed commit: a87bbaf7 (branch `docs/forecast-fg-safety-sop-alignment`); code read at `579d112a`
Author: Claude Code (`claude-fable-5-2`)
Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort high, `codex exec -s read-only`
Target: the fixes of round 1 in `docs/modules/forecast/fg-safety-stock/README.md`, `api.md`, and the SOP audit record.

## Reply (verbatim)

```text
Verdict: REVISE  
Summary: **[Certain]** F1 dan F2 sudah ditutup. Penolakan F4 didukung template dan checklist, tetapi baris laporan Recipe masih menghilangkan error 413 dan 422 yang dihasilkan route.

Findings:
- id: F3
  severity: low
  rule: module-documentation 2
  path: docs/modules/forecast/fg-safety-stock/api.md:24
  evidence: Baris laporan hanya mencantumkan 400, 401, 403, 409. Route menerapkan batas body yang melempar `PayloadTooLargeError` (413) dan validasi JSON yang menghasilkan 422. Lihat `apps/api/src/modules/application/forecast/recipe/recipe.route.ts:22-23`, `apps/api/src/lib/errors.ts:65-68`, dan `apps/api/src/lib/validator.ts:7-16`.
  fix: Tambahkan 413 dan 422 ke daftar error endpoint laporan Recipe.

Coverage: Membandingkan BR3 dan BR4 dengan implementasi, memeriksa endpoint Recipe, `reportRows`, ekspor resep, serta template data dan checklist module-documentation untuk F4.  
Limitations: Tidak menjalankan tes; review ini memakai pembacaan snapshot kode pada `579d112a` dan dokumen pada `a87bbaf7`.
```

## Dispositions

- F3 (low, `api.md:24`): **accepted**, and applied to every row with the same gap. Each report
  POST of FG, Others, RM, and Recipe has the same `bodyLimit` (413, `PAYLOAD_TOO_LARGE`) and
  `validate("json", …)` (422): `forecast.route.ts:35-39`, `rm-forecast.route.ts:55-56`,
  `recipe.route.ts:22-23`. Each read row has `validate("query" | "param", …)` with the default
  status 422 (`src/lib/validator.ts`). The endpoint table now lists 422 on every validated row and
  413 on the report POST rows; the error table has a 413 row.
- F1, F2: closed by the reviewer. F4: the reviewer agrees with the rejection.

Verdict of the round: REVISE (0 high, 0 medium, 1 low; accepted and fixed).
