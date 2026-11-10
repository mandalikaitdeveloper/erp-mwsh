# Forecast FG safety stock docs — DESIGN review r3 (fix-only)

Date: 2026-11-10
Stage: DESIGN, round 3, scope: fix-only
Reviewed commit: 073366ba (branch `docs/forecast-fg-safety-sop-alignment`); code read at `579d112a`
Author: Claude Code (`claude-fable-5-2`)
Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort high, `codex exec -s read-only`
Target: the error-code fix in `docs/modules/forecast/fg-safety-stock/api.md`.

## Reply (verbatim)

```text
Verdict: REVISE
Summary: **[Certain]** F3 tertutup: laporan Recipe kini mencantumkan 413 dan 422, sesuai route. Namun, baris RM dan keterangan umum 422 tidak mencakup validasi query RM yang mengembalikan 400.

Findings:
- id: F1
  severity: low
  rule: module-documentation 2
  path: docs/modules/forecast/fg-safety-stock/api.md:21,31
  evidence: Baris 21 menggabungkan daftar dan detail RM, tetapi hanya mencantumkan 422. Route daftar RM menetapkan `validate("query", QueryForecastRmSchema, 400)` di `apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts:224`; validator meneruskan status itu ke `ValidationError` (`apps/api/src/lib/validator.ts:7-16`, `apps/api/src/lib/errors.ts:37-43`). Karena itu, baris 31 juga keliru menyebut semua kegagalan skema query menghasilkan 422.
  fix: Cantumkan 400 pada baris endpoint RM yang mencakup daftar RM, lalu batasi keterangan 422 agar mengecualikan route dengan status validasi khusus 400.

Coverage: Memeriksa setiap sel Errors yang berubah dan kedua baris tabel Error cases terhadap lima route yang diminta, `validator.ts`, dan `errors.ts`.
Limitations: Tidak menjalankan tes; review hanya mencakup diff fix dan snapshot dokumen serta kode yang ditentukan.
```

## Dispositions

- F1 (low, `api.md:21,31`): **accepted and fixed after the round**. `rm-forecast.route.ts:224-225`
  validates the RM list and the RM export query with status 400; the RM detail (`:252-259`) and the
  RM report POST (`:55-56`) keep the default 422. The RM rows now say which call returns which
  code, and the error table has a 400 `VALIDATION_ERROR` row and names the exception in the 422 row.
- Round-2 F3: closed by the reviewer.

Verdict of the round: REVISE (0 high, 0 medium, 1 low). The loop ends here: only a low finding was
open (`orchestrator/references/review-loop.md`), and its fix is in the next commit. No reviewer
read that last fix; the author checked it against every `validate(..., 400)` call in the forecast
route files.
