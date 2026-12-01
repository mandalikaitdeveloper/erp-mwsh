-- CreateEnum
CREATE TYPE "ForecastModelDecisionReason" AS ENUM ('NEW', 'THRESHOLD', 'MARGIN', 'KEPT', 'NO_MAPE', 'MARGIN_OFF', 'MANUAL');

-- prisma migrate diff also proposed DROP INDEX for "prqc_reject_replace_one_per_followup",
-- "prqc_reject_replace_reversal_one_per_followup", and "stock_opnames_one_active_per_warehouse".
-- They are raw-SQL partial indexes of earlier migrations that schema.prisma does not show (L014); kept.

-- AlterTable
ALTER TABLE "forecast_settings" ADD COLUMN     "auto_switch_margin" DECIMAL(5,2) NOT NULL DEFAULT 2,
ADD COLUMN     "model_decisions_since" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Auto switch margin in percentage points; 0 = off (BR6, BR8). The contract also limits it to 2 decimals (AB2).
ALTER TABLE "forecast_settings" ADD CONSTRAINT "forecast_settings_auto_switch_margin_check" CHECK ("auto_switch_margin" BETWEEN 0 AND 100);

-- Release time of BR3 (D-2), written in UTC as Prisma reads TIMESTAMP(3). The column default stays CURRENT_TIMESTAMP,
-- as schema.prisma declares it, so the database does not drift; this statement sets the existing singleton.
UPDATE "forecast_settings" SET "model_decisions_since" = (NOW() AT TIME ZONE 'UTC');

-- CreateTable
CREATE TABLE "rm_forecast_model_decisions" (
    "id" SERIAL NOT NULL,
    "rm_id" VARCHAR(36) NOT NULL,
    "year" SMALLINT NOT NULL,
    "month" SMALLINT NOT NULL,
    "previous_model" "ForecastModel",
    "previous_mape" DECIMAL(9,2),
    "best_model" "ForecastModel",
    "best_mape" DECIMAL(9,2),
    "chosen_model" "ForecastModel" NOT NULL,
    "chosen_mape" DECIMAL(9,2),
    "reason" "ForecastModelDecisionReason" NOT NULL,
    "margin_used" DECIMAL(5,2) NOT NULL,
    "threshold_used" DECIMAL(7,2),
    "updated_by" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rm_forecast_model_decisions_pkey" PRIMARY KEY ("id")
);

-- Decision invariants (D13, data.md → Data rules). Period bounds as "rm_forecasts" (20261114102523_rm_forecast_period_check).
ALTER TABLE "rm_forecast_model_decisions" ADD CONSTRAINT "rm_forecast_model_decisions_month_check" CHECK ("month" BETWEEN 1 AND 12);
ALTER TABLE "rm_forecast_model_decisions" ADD CONSTRAINT "rm_forecast_model_decisions_year_check" CHECK ("year" BETWEEN 2000 AND 2100);
ALTER TABLE "rm_forecast_model_decisions" ADD CONSTRAINT "rm_forecast_model_decisions_margin_used_check" CHECK ("margin_used" BETWEEN 0 AND 100);
-- A decision names a concrete model: never the run options AUTO or PERCENTAGE.
ALTER TABLE "rm_forecast_model_decisions" ADD CONSTRAINT "rm_forecast_model_decisions_concrete_model_check" CHECK (
    "chosen_model" NOT IN ('AUTO', 'PERCENTAGE')
    AND ("previous_model" IS NULL OR "previous_model" NOT IN ('AUTO', 'PERCENTAGE'))
    AND ("best_model" IS NULL OR "best_model" NOT IN ('AUTO', 'PERCENTAGE'))
);
-- MAPE values are percentages rounded to 2 decimals (BR13): NULL or not negative.
ALTER TABLE "rm_forecast_model_decisions" ADD CONSTRAINT "rm_forecast_model_decisions_mape_check" CHECK (
    ("previous_mape" IS NULL OR "previous_mape" >= 0)
    AND ("best_mape" IS NULL OR "best_mape" >= 0)
    AND ("chosen_mape" IS NULL OR "chosen_mape" >= 0)
);

-- CreateIndex
CREATE UNIQUE INDEX "rm_forecast_model_decisions_rm_id_year_month_key" ON "rm_forecast_model_decisions"("rm_id", "year", "month");

-- AddForeignKey
ALTER TABLE "rm_forecast_model_decisions" ADD CONSTRAINT "rm_forecast_model_decisions_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "raw_materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

