-- CreateEnum
CREATE TYPE "ProdevProjectionStatus" AS ENUM ('OPEN', 'FINISHED');

-- DropIndex
DROP INDEX "rm_work_orders_rm_id_month_year_key";

-- AlterTable
ALTER TABLE "rm_work_orders" ADD COLUMN     "prodev_projection_id" VARCHAR(36);

-- CreateTable
CREATE TABLE "prodev_projections" (
    "id" TEXT NOT NULL,
    "forecast_group_id" VARCHAR(36) NOT NULL,
    "reference_group_id" VARCHAR(36) NOT NULL,
    "launch_month" SMALLINT NOT NULL,
    "launch_year" SMALLINT NOT NULL,
    "horizon" SMALLINT NOT NULL,
    "status" "ProdevProjectionStatus" NOT NULL DEFAULT 'OPEN',
    "version" INTEGER NOT NULL DEFAULT 1,
    "finished_at" TIMESTAMP(3),
    "finished_by" VARCHAR(100),
    "created_by" VARCHAR(100) NOT NULL,
    "updated_by" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "prodev_projections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prodev_projection_members" (
    "fg_id" VARCHAR(36) NOT NULL,
    "projection_id" VARCHAR(36) NOT NULL,
    "reference_fg_id" VARCHAR(36) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prodev_projection_members_pkey" PRIMARY KEY ("fg_id")
);

-- CreateTable
CREATE TABLE "prodev_sales_copies" (
    "id" SERIAL NOT NULL,
    "projection_id" VARCHAR(36) NOT NULL,
    "fg_id" VARCHAR(36) NOT NULL,
    "year" SMALLINT NOT NULL,
    "month" SMALLINT NOT NULL,
    "qty" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prodev_sales_copies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prodev_forecasts" (
    "id" SERIAL NOT NULL,
    "projection_id" VARCHAR(36) NOT NULL,
    "fg_id" VARCHAR(36) NOT NULL,
    "year" SMALLINT NOT NULL,
    "month" SMALLINT NOT NULL,
    "model_used" "ForecastModel" NOT NULL,
    "base_forecast" DECIMAL(18,2) NOT NULL,
    "final_forecast" DECIMAL(18,2) NOT NULL,
    "safety_quantity" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "adjusted_at" TIMESTAMP(3),
    "adjusted_by" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "prodev_forecasts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prodev_recommendation_corrections" (
    "id" TEXT NOT NULL,
    "projection_id" VARCHAR(36) NOT NULL,
    "rm_id" VARCHAR(36) NOT NULL,
    "quantity" DECIMAL(18,2),
    "reason" VARCHAR(500),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" VARCHAR(100) NOT NULL,
    "updated_by" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "prodev_recommendation_corrections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prodev_work_order_batches" (
    "id" TEXT NOT NULL,
    "projection_id" VARCHAR(36) NOT NULL,
    "idempotency_scope" VARCHAR(100) NOT NULL,
    "idempotency_key" UUID NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "result" JSONB NOT NULL,
    "created_by" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prodev_work_order_batches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "prodev_projections_forecast_group_id_key" ON "prodev_projections"("forecast_group_id");

-- CreateIndex
CREATE INDEX "prodev_projections_status_created_at_idx" ON "prodev_projections"("status", "created_at");

-- CreateIndex
CREATE INDEX "prodev_projections_reference_group_id_idx" ON "prodev_projections"("reference_group_id");

-- CreateIndex
CREATE INDEX "prodev_projection_members_projection_id_idx" ON "prodev_projection_members"("projection_id");

-- CreateIndex
CREATE INDEX "prodev_projection_members_reference_fg_id_idx" ON "prodev_projection_members"("reference_fg_id");

-- CreateIndex
CREATE INDEX "prodev_sales_copies_projection_id_idx" ON "prodev_sales_copies"("projection_id");

-- CreateIndex
CREATE UNIQUE INDEX "prodev_sales_copies_fg_id_year_month_key" ON "prodev_sales_copies"("fg_id", "year", "month");

-- CreateIndex
CREATE INDEX "prodev_forecasts_projection_id_year_month_idx" ON "prodev_forecasts"("projection_id", "year", "month");

-- CreateIndex
CREATE UNIQUE INDEX "prodev_forecasts_fg_id_year_month_key" ON "prodev_forecasts"("fg_id", "year", "month");

-- CreateIndex
CREATE INDEX "prodev_recommendation_corrections_rm_id_idx" ON "prodev_recommendation_corrections"("rm_id");

-- CreateIndex
CREATE UNIQUE INDEX "prodev_recommendation_corrections_projection_id_rm_id_key" ON "prodev_recommendation_corrections"("projection_id", "rm_id");

-- CreateIndex
CREATE INDEX "prodev_work_order_batches_projection_id_created_at_idx" ON "prodev_work_order_batches"("projection_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "prodev_work_order_batches_idempotency_scope_idempotency_key_key" ON "prodev_work_order_batches"("idempotency_scope", "idempotency_key");

-- CreateIndex
CREATE INDEX "rm_work_orders_prodev_projection_id_idx" ON "rm_work_orders"("prodev_projection_id");

-- CreateIndex
CREATE UNIQUE INDEX "rm_work_orders_general_period_key" ON "rm_work_orders"("rm_id", "month", "year") WHERE (prodev_projection_id IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "rm_work_orders_prodev_period_key" ON "rm_work_orders"("rm_id", "month", "year", "prodev_projection_id") WHERE (prodev_projection_id IS NOT NULL);

-- AddForeignKey
ALTER TABLE "rm_work_orders" ADD CONSTRAINT "rm_work_orders_prodev_projection_id_fkey" FOREIGN KEY ("prodev_projection_id") REFERENCES "prodev_projections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prodev_projections" ADD CONSTRAINT "prodev_projections_forecast_group_id_fkey" FOREIGN KEY ("forecast_group_id") REFERENCES "forecast_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prodev_projections" ADD CONSTRAINT "prodev_projections_reference_group_id_fkey" FOREIGN KEY ("reference_group_id") REFERENCES "forecast_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prodev_projection_members" ADD CONSTRAINT "prodev_projection_members_projection_id_fkey" FOREIGN KEY ("projection_id") REFERENCES "prodev_projections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prodev_projection_members" ADD CONSTRAINT "prodev_projection_members_fg_id_fkey" FOREIGN KEY ("fg_id") REFERENCES "finish_goods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prodev_projection_members" ADD CONSTRAINT "prodev_projection_members_reference_fg_id_fkey" FOREIGN KEY ("reference_fg_id") REFERENCES "finish_goods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prodev_sales_copies" ADD CONSTRAINT "prodev_sales_copies_projection_id_fkey" FOREIGN KEY ("projection_id") REFERENCES "prodev_projections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prodev_sales_copies" ADD CONSTRAINT "prodev_sales_copies_fg_id_fkey" FOREIGN KEY ("fg_id") REFERENCES "prodev_projection_members"("fg_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prodev_forecasts" ADD CONSTRAINT "prodev_forecasts_projection_id_fkey" FOREIGN KEY ("projection_id") REFERENCES "prodev_projections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prodev_forecasts" ADD CONSTRAINT "prodev_forecasts_fg_id_fkey" FOREIGN KEY ("fg_id") REFERENCES "prodev_projection_members"("fg_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prodev_recommendation_corrections" ADD CONSTRAINT "prodev_recommendation_corrections_projection_id_fkey" FOREIGN KEY ("projection_id") REFERENCES "prodev_projections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prodev_recommendation_corrections" ADD CONSTRAINT "prodev_recommendation_corrections_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "raw_materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prodev_work_order_batches" ADD CONSTRAINT "prodev_work_order_batches_projection_id_fkey" FOREIGN KEY ("projection_id") REFERENCES "prodev_projections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddCheckConstraint
ALTER TABLE "prodev_projections" ADD CONSTRAINT "prodev_projections_horizon_check" CHECK ("horizon" BETWEEN 1 AND 12);
ALTER TABLE "prodev_projections" ADD CONSTRAINT "prodev_projections_launch_month_check" CHECK ("launch_month" BETWEEN 1 AND 12);
ALTER TABLE "prodev_projections" ADD CONSTRAINT "prodev_projections_launch_year_check" CHECK ("launch_year" BETWEEN 2000 AND 2100);


