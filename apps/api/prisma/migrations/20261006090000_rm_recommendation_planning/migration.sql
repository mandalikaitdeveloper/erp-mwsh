-- AlterTable
ALTER TABLE "rm_work_orders" ADD COLUMN "hidden_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "rm_need_overrides" (
    "id" SERIAL NOT NULL,
    "rm_id" VARCHAR(36) NOT NULL,
    "month" SMALLINT NOT NULL,
    "year" SMALLINT NOT NULL,
    "quantity" DECIMAL(18,2) NOT NULL,
    "created_by" VARCHAR(100) NOT NULL,
    "updated_by" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rm_need_overrides_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "rm_need_overrides_rm_id_month_year_key" ON "rm_need_overrides"("rm_id", "month", "year");

-- CreateIndex
CREATE INDEX "rm_need_overrides_year_month_idx" ON "rm_need_overrides"("year", "month");

-- CreateIndex
CREATE INDEX "rm_work_orders_year_month_hidden_at_rm_id_idx" ON "rm_work_orders"("year", "month", "hidden_at", "rm_id");

-- AddForeignKey
ALTER TABLE "rm_need_overrides" ADD CONSTRAINT "rm_need_overrides_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "raw_materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CheckConstraints
ALTER TABLE "rm_need_overrides" ADD CONSTRAINT "rm_need_overrides_month_check" CHECK ("month" BETWEEN 1 AND 12);
ALTER TABLE "rm_need_overrides" ADD CONSTRAINT "rm_need_overrides_year_check" CHECK ("year" BETWEEN 2000 AND 2100);
ALTER TABLE "rm_need_overrides" ADD CONSTRAINT "rm_need_overrides_quantity_check" CHECK ("quantity" >= 0);
