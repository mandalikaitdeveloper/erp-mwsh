CREATE TYPE "RMWorkOrderChangeType" AS ENUM (
  'CREATED',
  'QUANTITY_UPDATED',
  'APPROVED',
  'RESET',
  'CORRECTION_UPDATED',
  'CORRECTION_CLEARED',
  'PO_ALLOCATED'
);

ALTER TABLE "rm_work_orders" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;

CREATE TABLE "rm_recommendation_corrections" (
  "id" TEXT NOT NULL,
  "rm_id" VARCHAR(36) NOT NULL,
  "month" SMALLINT NOT NULL,
  "year" SMALLINT NOT NULL,
  "quantity" DECIMAL(18,2),
  "reason" VARCHAR(500),
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" VARCHAR(100) NOT NULL,
  "updated_by" VARCHAR(100),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "rm_recommendation_corrections_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "rm_work_order_changes" (
  "id" TEXT NOT NULL,
  "rm_id" VARCHAR(36) NOT NULL,
  "month" SMALLINT NOT NULL,
  "year" SMALLINT NOT NULL,
  "work_order_id" INTEGER,
  "type" "RMWorkOrderChangeType" NOT NULL,
  "before" JSONB,
  "after" JSONB NOT NULL,
  "reason" VARCHAR(500),
  "created_by" VARCHAR(100) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "rm_work_order_changes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "rm_recommendation_corrections_rm_id_month_year_key"
  ON "rm_recommendation_corrections"("rm_id", "month", "year");
CREATE INDEX "rm_recommendation_corrections_year_month_rm_id_idx"
  ON "rm_recommendation_corrections"("year", "month", "rm_id");
CREATE INDEX "rm_work_order_changes_rm_id_year_month_created_at_id_idx"
  ON "rm_work_order_changes"("rm_id", "year", "month", "created_at", "id");
CREATE INDEX "rm_work_order_changes_work_order_id_created_at_idx"
  ON "rm_work_order_changes"("work_order_id", "created_at");

ALTER TABLE "rm_recommendation_corrections"
  ADD CONSTRAINT "rm_recommendation_corrections_rm_id_fkey"
  FOREIGN KEY ("rm_id") REFERENCES "raw_materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "rm_work_order_changes"
  ADD CONSTRAINT "rm_work_order_changes_rm_id_fkey"
  FOREIGN KEY ("rm_id") REFERENCES "raw_materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Preserve the existing audience while separating Work Order permissions.
UPDATE "positions"
SET "permissions" = array_append("permissions", 'forecast:rm:workorder-write')
WHERE "permissions" @> ARRAY['forecast:rm:adjust']::TEXT[]
  AND NOT ("permissions" @> ARRAY['forecast:rm:workorder-write']::TEXT[]);
UPDATE "positions"
SET "permissions" = array_append("permissions", 'forecast:rm:workorder-approve')
WHERE "permissions" @> ARRAY['forecast:rm:finalize']::TEXT[]
  AND NOT ("permissions" @> ARRAY['forecast:rm:workorder-approve']::TEXT[]);
