-- AlterTable
-- FinishGoodForecastParam.z_value / lead_time become optional: bulk FG CSV
-- import (bulk.upsert.ts) legitimately writes NULL when the "Z VALUE" /
-- "LEAD TIME" columns are absent from a row, meaning "no override — use the
-- engine's default (1.65 / 30d)". The NOT NULL constraint rejected that,
-- crashing bulk import for any row missing those optional columns.
ALTER TABLE "finish_good_forecast_params" ALTER COLUMN "z_value" DROP NOT NULL,
ALTER COLUMN "lead_time" DROP NOT NULL;
