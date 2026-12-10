-- Shipment arrival: shipment note, PO remark (`Keterangan`), and ATA = receive date.
-- docs/modules/purchase/shipment-arrival/data.md. Data-preserving: the production database is never reset.
-- The migration updates `arrived_on` and adds objects only.
-- The pre-check (BR16) runs first, before every DDL statement, so a deploy that stops leaves nothing to re-run.

-- PRECHECK: runs first, before every DDL statement, so a stop leaves the schema unchanged.
-- Step 1: stop the deploy when a received incoming has a receive date before the ship date.
-- The CHECK purchase_tracking_shipments_arrival_after_shipping would refuse such a row in step 2.
DO $$
DECLARE
    bad_count INTEGER;
BEGIN
    SELECT count(*) INTO bad_count
    FROM "purchase_tracking_shipments" s
    JOIN "qc_incomings" i ON i."tracking_shipment_id" = s."id"
    WHERE i."received_on" IS NOT NULL
      AND s."shipped_on" IS NOT NULL
      AND i."received_on"::date < s."shipped_on"::date;
    IF bad_count > 0 THEN
        RAISE EXCEPTION 'shipment arrival migration: % shipment(s) have a receive date before the ship date', bad_count;
    END IF;
END $$;

-- AlterTable
ALTER TABLE "purchase_tracking_shipments" ADD COLUMN     "note" VARCHAR(500);

-- CreateTable
CREATE TABLE "purchase_tracking_po_remarks" (
    "po_id" TEXT NOT NULL,
    "remark" VARCHAR(1000) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_by" VARCHAR(100) NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_tracking_po_remarks_pkey" PRIMARY KEY ("po_id")
);

-- AddForeignKey
ALTER TABLE "purchase_tracking_po_remarks" ADD CONSTRAINT "purchase_tracking_po_remarks_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CHECK constraints (Prisma cannot express them).
ALTER TABLE "purchase_tracking_shipments" ADD CONSTRAINT "purchase_tracking_shipments_note_not_blank" CHECK ("note" IS NULL OR btrim("note") <> '');
ALTER TABLE "purchase_tracking_po_remarks" ADD CONSTRAINT "purchase_tracking_po_remarks_version_positive" CHECK ("version" >= 1);

-- DATA: BR16. The ATA of a shipment is the receive date of its incoming.
-- Step 2: a shipment with a received incoming gets arrived_on = received_on.
UPDATE "purchase_tracking_shipments" s
SET "arrived_on" = i."received_on"::date
FROM "qc_incomings" i
WHERE i."tracking_shipment_id" = s."id"
  AND i."status" IN ('QUANTITY_CHECK', 'QUALITY_CHECK', 'INSPECTION_COMPLETED');

-- Step 3: every other shipment (no incoming, AWAITING_RECEIPT, CANCELLED) has no ATA.
-- The old `Tandai Tiba` date stays in purchase_tracking_changes (after.arrived_on).
UPDATE "purchase_tracking_shipments" s
SET "arrived_on" = NULL
WHERE s."arrived_on" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "qc_incomings" i
    WHERE i."tracking_shipment_id" = s."id"
      AND i."status" IN ('QUANTITY_CHECK', 'QUALITY_CHECK', 'INSPECTION_COMPLETED')
  );
