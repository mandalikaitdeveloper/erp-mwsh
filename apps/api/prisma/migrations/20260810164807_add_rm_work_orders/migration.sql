CREATE TYPE "RMWorkOrderStatus" AS ENUM ('DRAFT', 'APPROVED');

CREATE TABLE "rm_work_orders" (
    "id" SERIAL NOT NULL,
    "rm_id" VARCHAR(36) NOT NULL,
    "month" SMALLINT NOT NULL,
    "year" SMALLINT NOT NULL,
    "quantity" DECIMAL(18,2) NOT NULL,
    "status" "RMWorkOrderStatus" NOT NULL DEFAULT 'DRAFT',
    "approved_by" VARCHAR(100),
    "approved_at" TIMESTAMP(3),
    "created_by" VARCHAR(100) NOT NULL,
    "updated_by" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "rm_work_orders_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "rm_work_orders_rm_id_month_year_key"
ON "rm_work_orders"("rm_id", "month", "year");

CREATE INDEX "rm_work_orders_year_month_idx"
ON "rm_work_orders"("year", "month");

ALTER TABLE "rm_work_orders"
ADD CONSTRAINT "rm_work_orders_rm_id_fkey"
FOREIGN KEY ("rm_id") REFERENCES "raw_materials"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
