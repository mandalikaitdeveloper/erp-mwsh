# DESIGN review r2 — forecast-buffer apply

- Reviewed commit: `ba0bae25`
- Reviewer: agy 1.4.12, model `gemini-3.8-flash-high`, effort high, `--mode plan` (read-only)
- Author: claude-code:claude-opus-5-5
- Previous round: `2026-11-03-forecast-buffer-apply-design-r1.md`

## Reviewer reply

Verdict: APPROVED
Summary: [Certain] Seluruh temuan F1–F6 dari review r1 telah diperbaiki dengan tepat pada commit `ba0bae25`, dan aturan bisnis pada `apply.md` telah selaras penuh dengan jalur baca aktual (`rm-forecast.read.shared.ts`, `rm-planning.read.shared.ts`, `rm-forecast.mapper.utils.ts`) serta keputusan user 2026-11-03. Tidak ditemukan celah arsitektur, double-application, maupun konflik kontrak baru sehingga desain siap dilanjutkan ke tahap pembuatan plan.

Findings:
(Tidak ada)

Coverage:
- Diff: `/tmp/forecast-buffer/review-ba0bae25-apply-design.diff` (git diff `01eae32c..ba0bae25`).
- Review r1 & dispositions: `docs/reviews/2026-11-03-forecast-buffer-apply-design-r1.md`.
- Dokumen modul: `docs/modules/forecast/buffer/` (`apply.md:1-79`, `README.md:1-98`, `data.md:1-53`, `flow.md:1-47`, `api.md:1-50`, `ui.md:1-95`), `docs/modules/forecast/README.md:1-16`.
- Dokumen konteks & tata kelola: `AGENTS.md`, `docs/product-context.md:1-142`.
- Kode baca & mapper backend:
  - `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts` (lines 240–360, 440–570, 570–720 — `getForecastRm`, `getForecastRmDetail`, `sourceMonthly`, mode `FG_BOM` vs `RM_ENGINE`, handling Others RM).
  - `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts` (lines 70–173 — `buildForecastRmResponse`, `monthly_data`, `total_forecast`, `total_need`, `need_produce`, `need_buy`).
  - `apps/api/src/modules/application/forecast/rm/internal/rm-planning.read.shared.ts` (lines 1–225 — `applyRmPlanning`, `calc.totalNeed`, `calc.recommendation`, `need_produce`).
  - `apps/api/src/modules/application/forecast/rm/internal/rm-planning.utils.ts` (lines 1–50 — `calculatePlanning`, `effective` overrides, two months calculation).
  - `apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts` (lines 1–100 — `fetchRmPlanningScope`, sorting).
  - `apps/api/src/modules/application/forecast/rm/internal/rm-planning.report.shared.ts` (lines 30–70, 100–180 — pemanggilan `getForecastRm`, table CSV plan).
  - `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts` (lines 80–140, 500–535 — delegasi `exportCsv`, `detail`, `planningReport`, `reportRows` ke `getForecastRm`).
  - `apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts` (lines 1–100, 230–262 — registrasi endpoint read & mutation).
- Mutasi, engine, formula & DB:
  - `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mutation.shared.ts` (lines 1–260, 400–460 — `finalizeForecastRmPeriod`, `unfinalizeForecastRmPeriod`, `updateManualRmForecast`).
  - `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts` (lines 190–250, 340–445, 450–520 — `processRmRunChunk`, isolasi status `FINALIZED`).
  - `apps/api/src/modules/application/forecast/internal/forecast.formula.utils.ts` (lines 50–89 — `roundForecastQuantity`, `calculateNeedProduce`, `resolveFinalForecast`).
  - `apps/api/src/modules/application/forecast/rm/buffer/buffer.service.ts` (lines 1–135 — aktivasi buffer, transaksi, partial unique index).
  - `apps/api/prisma/schema.prisma` (lines 1650–1750 — model `RMForecast`, `RMSafetyStock`, `RMNeedOverride`).
- Kontrak & frontend:
  - `packages/shared/src/forecast/rm/rm-forecast.schema.ts` (lines 60–160 — non-strict schemas, H06/L034 compatibility).
  - `apps/web/src/features/forecast/rm/components/index.tsx` (lines 95–135, 200–300 — pembacaan `fg_forecast_active`, visibilitas `BufferChip`).
  - `apps/web/src/features/forecast/rm/components/forecast-month-cell.tsx` (lines 1–183 — cell rendering, marker format).
  - `apps/web/src/features/forecast/rm/components/add-ratio-popover.tsx` (lines 1–104 — interaksi form Add Ratio).
- Aturan SOP: `backend-dev-flow` rules (A04, D01, D09, D11, D13, D14, H06, J02, S01, S05) dan `frontend-dev-flow` rules (FA, FT, FD, FF, FU, FS).

Limitations:
- Review dilakukan secara statis menggunakan file-view tools tanpa eksekusi perintah shell (git, linter, typecheck, atau test runner) sesuai batasan no-shell rule.


## Dispositions

No findings. Loop closed at r2 (cap 5).
