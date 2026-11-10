# Forecast FG Total Demand for MODEL (issue #230) — CODE review r2 (fix-only)

Date: 2026-11-10
Stage: CODE, round 2, scope: fix-only (branch `bugfix/forecast-model-total-demand`)
Reviewed commit: c36416ee
Author: Claude Code (`claude-fable-5-2`)
Reviewer: Codex CLI, `gpt-6-luna`, effort high, `codex exec -s read-only`

## Reply (verbatim)

```text
Verdict: APPROVED  
Summary: [Certain] Fix F1: hint kini menjelaskan kedua rumus dan menyatakan bahwa metode mengikuti baris Forecast M1 tiap FG. Saya tidak menemukan masalah baru pada diff.

Findings:
- Tidak ada.

Coverage: Saya memeriksa diff fix, teks bantuan di `apps/web/src/features/forecast/components/columns.tsx:355-358`, dan kondisi `safetyInsideM1` serta `total_demand` di `apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts:165-167` dan baris 193.
Limitations: Saya tidak menjalankan tes atau gate; pemeriksaan dibatasi pada diff fix dan konteks mapper yang diminta.
```

## Dispositions

No finding. The code review gate is closed on `c36416ee`; this record is the only later change.

Verification on `c36416ee`: `apps/api` gate green, `bun run --cwd apps/api test` 4917 pass, `packages/shared` gate
1140 pass (on `e63efbf7`; no shared change after it), `apps/web` gate 2362 pass, `test:ui` 1550 pass (on `e63efbf7`)
and the changed columns test 27 pass, `check:parity` 0 error, `check:security` PASS.
