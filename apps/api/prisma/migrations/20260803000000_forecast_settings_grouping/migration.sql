-- CreateEnum
CREATE TYPE "ForecastMethod" AS ENUM ('MODEL', 'PERCENTAGE');

-- CreateEnum
CREATE TYPE "ForecastRole" AS ENUM ('ANCHOR', 'MIRROR', 'FULL_ATOM', 'INDEPENDENT');

-- CreateEnum
CREATE TYPE "ForecastHistoryEntity" AS ENUM ('SETTINGS', 'GROUP', 'PERCENTAGE', 'BOOTSTRAP');

-- CreateEnum
CREATE TYPE "ForecastHistoryAction" AS ENUM ('CREATE', 'UPDATE', 'DELETE', 'CONFIRM');

-- AlterTable
ALTER TABLE "finish_good_forecast_params" ADD COLUMN     "forecast_group_id" VARCHAR(36),
ADD COLUMN     "forecast_role" "ForecastRole",
ADD COLUMN     "mirror_source_fg_id" VARCHAR(36),
ADD COLUMN     "reference_distribution_percentage" DECIMAL(5,2);

-- AlterTable
ALTER TABLE "forecast_settings" ADD COLUMN     "forecast_method" "ForecastMethod" NOT NULL DEFAULT 'MODEL',
ADD COLUMN     "safety_window_months" INTEGER NOT NULL DEFAULT 4,
ADD COLUMN     "sales_history_months" INTEGER NOT NULL DEFAULT 3;

-- CreateTable
CREATE TABLE "forecast_groups" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "name_key" VARCHAR(100) NOT NULL,
    "is_others" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" VARCHAR(100),
    "updated_by" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "forecast_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "forecast_percentages" (
    "id" SERIAL NOT NULL,
    "year" SMALLINT NOT NULL,
    "month" SMALLINT NOT NULL,
    "value" DECIMAL(7,2) NOT NULL,
    "updated_by" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "forecast_percentages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "forecast_config_histories" (
    "id" SERIAL NOT NULL,
    "entity_type" "ForecastHistoryEntity" NOT NULL,
    "entity_id" VARCHAR(36),
    "action" "ForecastHistoryAction" NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "group_id" VARCHAR(36),
    "actor_email" VARCHAR(100) NOT NULL,
    "reason" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "forecast_config_histories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "forecast_groups_name_key_key" ON "forecast_groups"("name_key");

-- CreateIndex
CREATE INDEX "forecast_groups_is_others_updated_at_idx" ON "forecast_groups"("is_others", "updated_at");

-- CreateIndex
CREATE INDEX "forecast_percentages_year_month_idx" ON "forecast_percentages"("year", "month");

-- CreateIndex
CREATE UNIQUE INDEX "forecast_percentages_year_month_key" ON "forecast_percentages"("year", "month");

-- CreateIndex
CREATE INDEX "forecast_config_histories_created_at_idx" ON "forecast_config_histories"("created_at");

-- CreateIndex
CREATE INDEX "forecast_config_histories_entity_type_created_at_idx" ON "forecast_config_histories"("entity_type", "created_at");

-- CreateIndex
CREATE INDEX "forecast_config_histories_group_id_created_at_idx" ON "forecast_config_histories"("group_id", "created_at");

-- CreateIndex
CREATE INDEX "forecast_config_histories_actor_email_created_at_idx" ON "forecast_config_histories"("actor_email", "created_at");

-- CreateIndex
CREATE INDEX "finish_good_forecast_params_forecast_group_id_idx" ON "finish_good_forecast_params"("forecast_group_id");

-- CreateIndex
CREATE INDEX "finish_good_forecast_params_forecast_role_idx" ON "finish_good_forecast_params"("forecast_role");

-- CreateIndex
CREATE INDEX "finish_good_forecast_params_mirror_source_fg_id_idx" ON "finish_good_forecast_params"("mirror_source_fg_id");

-- CreateIndex
CREATE INDEX "finish_good_forecast_params_forecast_group_id_forecast_role_idx" ON "finish_good_forecast_params"("forecast_group_id", "forecast_role");

-- AddForeignKey
ALTER TABLE "finish_good_forecast_params" ADD CONSTRAINT "finish_good_forecast_params_forecast_group_id_fkey" FOREIGN KEY ("forecast_group_id") REFERENCES "forecast_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finish_good_forecast_params" ADD CONSTRAINT "finish_good_forecast_params_mirror_source_fg_id_fkey" FOREIGN KEY ("mirror_source_fg_id") REFERENCES "finish_good_forecast_params"("fg_id") ON DELETE SET NULL ON UPDATE CASCADE;
