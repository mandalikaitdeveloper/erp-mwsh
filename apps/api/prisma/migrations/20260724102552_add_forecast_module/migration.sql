-- CreateEnum
CREATE TYPE "ForecastTrend" AS ENUM ('UP', 'DOWN', 'STABLE');

-- CreateEnum
CREATE TYPE "ForecastStatus" AS ENUM ('DRAFT', 'FINALIZED', 'ADJUSTED');

-- CreateEnum
CREATE TYPE "ForecastModel" AS ENUM ('SIMPLE_MOVING_AVERAGE', 'WEIGHTED_MOVING_AVERAGE', 'EXPONENTIAL_SMOOTHING', 'HOLT_WINTERS', 'LINEAR_REGRESSION', 'AUTO');

-- DropIndex
DROP INDEX "finish_goods_name_trgm";

-- AlterTable
ALTER TABLE "finish_good_forecast_params" ALTER COLUMN "lead_time" SET DEFAULT 30;

-- CreateTable
CREATE TABLE "forecasts" (
    "id" SERIAL NOT NULL,
    "fg_id" VARCHAR(36) NOT NULL,
    "month" SMALLINT NOT NULL,
    "year" SMALLINT NOT NULL,
    "trend" "ForecastTrend" NOT NULL DEFAULT 'STABLE',
    "model_used" "ForecastModel" NOT NULL DEFAULT 'LINEAR_REGRESSION',
    "status" "ForecastStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "is_latest" BOOLEAN NOT NULL DEFAULT true,
    "base_forecast" DECIMAL(18,2) NOT NULL,
    "final_forecast" DECIMAL(18,2) NOT NULL,
    "system_ratio" DECIMAL(5,2),
    "additional_ratio" DECIMAL(5,2),
    "absolute_error" DECIMAL(18,2),
    "need_produce" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "is_actionable" BOOLEAN NOT NULL DEFAULT false,
    "forecast_for" DATE NOT NULL,
    "generated_in" DATE NOT NULL,
    "adjusted_at" TIMESTAMP(3),
    "updated_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "forecasts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fg_safety_stocks" (
    "id" SERIAL NOT NULL,
    "fg_id" VARCHAR(36) NOT NULL,
    "month" SMALLINT NOT NULL,
    "year" SMALLINT NOT NULL,
    "mean_absolute_error" DECIMAL(18,2) NOT NULL,
    "safety_stock_quantity" DECIMAL(18,2) NOT NULL,
    "safety_stock_ratio" DECIMAL(18,2) NOT NULL,
    "z_value_used" DECIMAL(5,2) NOT NULL,
    "lead_time_used" INTEGER,
    "additional_ratio" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "avg_forecast" DECIMAL(18,2),
    "total_forecast" DECIMAL(18,2),
    "need_produce" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fg_safety_stocks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "forecast_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "use_lead_time" BOOLEAN NOT NULL DEFAULT false,
    "updated_by" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "forecast_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "forecasts_is_latest_status_year_month_idx" ON "forecasts"("is_latest", "status", "year", "month");

-- CreateIndex
CREATE INDEX "forecasts_year_month_need_produce_idx" ON "forecasts"("year", "month", "need_produce");

-- CreateIndex
CREATE UNIQUE INDEX "forecasts_fg_id_month_year_key" ON "forecasts"("fg_id", "month", "year");

-- CreateIndex
CREATE UNIQUE INDEX "fg_safety_stocks_fg_id_month_year_key" ON "fg_safety_stocks"("fg_id", "month", "year");

-- AddForeignKey
ALTER TABLE "forecasts" ADD CONSTRAINT "forecasts_fg_id_fkey" FOREIGN KEY ("fg_id") REFERENCES "finish_goods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fg_safety_stocks" ADD CONSTRAINT "fg_safety_stocks_fg_id_fkey" FOREIGN KEY ("fg_id") REFERENCES "finish_goods"("id") ON DELETE CASCADE ON UPDATE CASCADE;
