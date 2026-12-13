-- Termin tracking S2 and S3 contract lock. Data-preserving: only the new columns change.

-- AlterTable
ALTER TABLE "purchase_tracking_productions" ADD COLUMN     "check_required" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "production_days" INTEGER;

-- AlterTable
ALTER TABLE "purchase_tracking_shipments" ADD COLUMN     "transit_days" INTEGER;

-- Backfill BR19: days = planned finish - planned start where both exist and the gap is 1-999.
-- Other rows keep null days and keep their dates. date - date gives an integer.
UPDATE "purchase_tracking_productions"
SET "production_days" = ("planned_finish_date" - "planned_start_date")
WHERE "planned_start_date" IS NOT NULL
  AND "planned_finish_date" IS NOT NULL
  AND ("planned_finish_date" - "planned_start_date") BETWEEN 1 AND 999;

-- Backfill BR27: transit days = ETA - ship date where both exist and the gap is 0-365.
UPDATE "purchase_tracking_shipments"
SET "transit_days" = ("eta_date" - "shipped_on")
WHERE "shipped_on" IS NOT NULL
  AND "eta_date" IS NOT NULL
  AND ("eta_date" - "shipped_on") BETWEEN 0 AND 365;

-- CHECK constraints (BR17, BR19, BR26, BR27). Each accepts every backfilled row (L548).
ALTER TABLE "purchase_tracking_productions" ADD CONSTRAINT "purchase_tracking_productions_days_range" CHECK ("production_days" IS NULL OR "production_days" BETWEEN 1 AND 999);

ALTER TABLE "purchase_tracking_productions" ADD CONSTRAINT "purchase_tracking_productions_days_coherent" CHECK ("production_days" IS NULL OR ("planned_start_date" IS NOT NULL AND "planned_finish_date" IS NOT NULL AND "planned_finish_date" = "planned_start_date" + "production_days"));

ALTER TABLE "purchase_tracking_shipments" ADD CONSTRAINT "purchase_tracking_shipments_transit_days_range" CHECK ("transit_days" IS NULL OR "transit_days" BETWEEN 0 AND 365);

ALTER TABLE "purchase_tracking_shipments" ADD CONSTRAINT "purchase_tracking_shipments_transit_days_coherent" CHECK ("transit_days" IS NULL OR ("shipped_on" IS NOT NULL AND "eta_date" IS NOT NULL AND "eta_date" = "shipped_on" + "transit_days"));

-- Replace the operation CHECK: AUTO_START is new (L546).
ALTER TABLE "purchase_tracking_changes" DROP CONSTRAINT "purchase_tracking_changes_operation_valid";

ALTER TABLE "purchase_tracking_changes" ADD CONSTRAINT "purchase_tracking_changes_operation_valid" CHECK ("operation" IN ('SET', 'CREATE', 'UPDATE', 'AUTO_START'));
