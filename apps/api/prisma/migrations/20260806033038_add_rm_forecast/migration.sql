-- DropIndex
DROP INDEX "finish_goods_code_trgm";

-- DropIndex
DROP INDEX "finish_goods_name_trgm";

-- CreateTable
CREATE TABLE "raw_material_forecast_params" (
    "rm_id" TEXT NOT NULL,
    "z_value" DECIMAL(5,2) DEFAULT 1.65,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "raw_material_forecast_params_pkey" PRIMARY KEY ("rm_id")
);

-- CreateTable
CREATE TABLE "rm_forecasts" (
    "id" SERIAL NOT NULL,
    "rm_id" VARCHAR(36) NOT NULL,
    "month" SMALLINT NOT NULL,
    "year" SMALLINT NOT NULL,
    "trend" "ForecastTrend" NOT NULL DEFAULT 'STABLE',
    "model_used" "ForecastModel" NOT NULL DEFAULT 'LINEAR_REGRESSION',
    "status" "ForecastStatus" NOT NULL DEFAULT 'DRAFT',
    "base_forecast" DECIMAL(18,2) NOT NULL,
    "final_forecast" DECIMAL(18,2) NOT NULL,
    "system_ratio" DECIMAL(7,2),
    "additional_ratio" DECIMAL(7,2),
    "absolute_error" DECIMAL(18,2),
    "need_produce" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "is_actionable" BOOLEAN NOT NULL DEFAULT false,
    "forecast_for" DATE NOT NULL,
    "generated_in" DATE NOT NULL,
    "adjusted_at" TIMESTAMP(3),
    "updated_by" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rm_forecasts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rm_safety_stocks" (
    "id" SERIAL NOT NULL,
    "rm_id" VARCHAR(36) NOT NULL,
    "month" SMALLINT NOT NULL,
    "year" SMALLINT NOT NULL,
    "mean_absolute_error" DECIMAL(18,2) NOT NULL,
    "safety_stock_quantity" DECIMAL(18,2) NOT NULL,
    "safety_stock_ratio" DECIMAL(18,2) NOT NULL,
    "z_value_used" DECIMAL(5,2) NOT NULL,
    "lead_time_used" INTEGER,
    "additional_ratio" DECIMAL(7,2) NOT NULL DEFAULT 0,
    "avg_forecast" DECIMAL(18,2),
    "total_forecast" DECIMAL(18,2),
    "need_produce" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rm_safety_stocks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "rm_forecasts_status_year_month_idx" ON "rm_forecasts"("status", "year", "month");

-- CreateIndex
CREATE INDEX "rm_forecasts_year_month_need_produce_idx" ON "rm_forecasts"("year", "month", "need_produce");

-- CreateIndex
CREATE UNIQUE INDEX "rm_forecasts_rm_id_month_year_key" ON "rm_forecasts"("rm_id", "month", "year");

-- CreateIndex
CREATE UNIQUE INDEX "rm_safety_stocks_rm_id_month_year_key" ON "rm_safety_stocks"("rm_id", "month", "year");

-- AddForeignKey
ALTER TABLE "raw_material_forecast_params" ADD CONSTRAINT "raw_material_forecast_params_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "raw_materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rm_forecasts" ADD CONSTRAINT "rm_forecasts_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "raw_materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rm_safety_stocks" ADD CONSTRAINT "rm_safety_stocks_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "raw_materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;
