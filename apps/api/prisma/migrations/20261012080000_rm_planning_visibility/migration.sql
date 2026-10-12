-- Recommendation hide no longer needs a Work Order: visibility moves from
-- rm_work_orders.hidden_at to its own per RM × period table.
CREATE TABLE "rm_planning_visibilities" (
    "id" SERIAL NOT NULL,
    "rm_id" VARCHAR(36) NOT NULL,
    "month" SMALLINT NOT NULL,
    "year" SMALLINT NOT NULL,
    "hidden_by" VARCHAR(100) NOT NULL,
    "hidden_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rm_planning_visibilities_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "rm_planning_visibilities_year_month_idx" ON "rm_planning_visibilities"("year", "month");

CREATE UNIQUE INDEX "rm_planning_visibilities_rm_id_month_year_key" ON "rm_planning_visibilities"("rm_id", "month", "year");

ALTER TABLE "rm_planning_visibilities" ADD CONSTRAINT "rm_planning_visibilities_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "raw_materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Carry every currently hidden Work Order over before dropping the column.
INSERT INTO "rm_planning_visibilities" ("rm_id", "month", "year", "hidden_by", "hidden_at")
SELECT "rm_id", "month", "year", COALESCE("updated_by", "created_by"), "hidden_at"
FROM "rm_work_orders"
WHERE "hidden_at" IS NOT NULL;

DROP INDEX "rm_work_orders_year_month_hidden_at_rm_id_idx";

ALTER TABLE "rm_work_orders" DROP COLUMN "hidden_at";
