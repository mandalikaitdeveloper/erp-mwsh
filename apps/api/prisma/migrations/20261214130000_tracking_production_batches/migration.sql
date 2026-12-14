-- Production batches (purchase tracking). Data-preserving: one new table, its constraints and trigger, two wider journal
-- CHECKs, and one batch 1 per existing production row. The drift DROP INDEX lines that `migrate dev` printed are removed:
-- those indexes (notifications, PRQC reject, stock opname) are raw SQL that schema.prisma does not model, and they stay.

-- CreateTable
CREATE TABLE "purchase_tracking_production_batches" (
    "id" TEXT NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "po_id" TEXT NOT NULL,
    "po_item_id" TEXT NOT NULL,
    "batch_no" INTEGER NOT NULL,
    "quantity" DECIMAL(18,2) NOT NULL,
    "stage" "PurchaseTrackingProductionStage" NOT NULL DEFAULT 'WAITING',
    "planned_start_date" DATE,
    "planned_finish_date" DATE,
    "actual_start_date" DATE,
    "actual_finish_date" DATE,
    "production_days" INTEGER,
    "check_required" BOOLEAN NOT NULL DEFAULT false,
    "blocker_note" VARCHAR(500),
    "revision" INTEGER NOT NULL DEFAULT 1,
    "created_by" VARCHAR(100) NOT NULL,
    "updated_by" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_tracking_production_batches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "purchase_tracking_production_batches_slug_key" ON "purchase_tracking_production_batches"("slug");

-- CreateIndex
CREATE INDEX "purchase_tracking_production_batches_po_id_idx" ON "purchase_tracking_production_batches"("po_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_tracking_production_batches_po_item_id_batch_no_key" ON "purchase_tracking_production_batches"("po_item_id", "batch_no");

-- AddForeignKey
ALTER TABLE "purchase_tracking_production_batches" ADD CONSTRAINT "purchase_tracking_production_batches_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_tracking_production_batches" ADD CONSTRAINT "purchase_tracking_production_batches_po_item_id_po_id_fkey" FOREIGN KEY ("po_item_id", "po_id") REFERENCES "purchase_order_items"("id", "po_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Constraints (same rules as purchase_tracking_productions, plus the quantity bounds).
ALTER TABLE "purchase_tracking_production_batches" ADD CONSTRAINT "purchase_tracking_production_batches_batch_no_positive" CHECK ("batch_no" >= 1);
ALTER TABLE "purchase_tracking_production_batches" ADD CONSTRAINT "purchase_tracking_production_batches_quantity_valid" CHECK ("quantity" > 0 AND "quantity" <= 1000000000);
ALTER TABLE "purchase_tracking_production_batches" ADD CONSTRAINT "purchase_tracking_production_batches_revision_positive" CHECK ("revision" >= 1);
ALTER TABLE "purchase_tracking_production_batches" ADD CONSTRAINT "purchase_tracking_production_batches_planned_dates_coherent" CHECK ("planned_start_date" IS NULL OR "planned_finish_date" IS NULL OR "planned_finish_date" >= "planned_start_date");
ALTER TABLE "purchase_tracking_production_batches" ADD CONSTRAINT "purchase_tracking_production_batches_actual_dates_coherent" CHECK ("actual_start_date" IS NULL OR "actual_finish_date" IS NULL OR "actual_finish_date" >= "actual_start_date");
ALTER TABLE "purchase_tracking_production_batches" ADD CONSTRAINT "purchase_tracking_production_batches_days_range" CHECK ("production_days" IS NULL OR "production_days" BETWEEN 1 AND 999);
ALTER TABLE "purchase_tracking_production_batches" ADD CONSTRAINT "purchase_tracking_production_batches_days_coherent" CHECK ("production_days" IS NULL OR ("planned_start_date" IS NOT NULL AND "planned_finish_date" IS NOT NULL AND "planned_finish_date" = "planned_start_date" + "production_days"));

-- PB-BR2 (D13): at every batch write the batches of one PO Item add up to at most the net ordered quantity
-- (ordered - cancelled). The item row is locked first so two writers cannot both pass. A PO amendment does not fire it.
CREATE OR REPLACE FUNCTION "purchase_tracking_batch_quantity_guard"() RETURNS trigger AS $$
DECLARE
    net_qty numeric;
    batch_total numeric;
BEGIN
    SELECT "ordered_qty" - "cancelled_qty" INTO net_qty FROM "purchase_order_items" WHERE "id" = NEW."po_item_id" FOR UPDATE;
    SELECT COALESCE(SUM("quantity"), 0) INTO batch_total FROM "purchase_tracking_production_batches" WHERE "po_item_id" = NEW."po_item_id";
    IF net_qty IS NULL OR batch_total > net_qty THEN
        RAISE EXCEPTION 'purchase_tracking_batch_quantity_exceeds_net' USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "purchase_tracking_batch_quantity_guard"
AFTER INSERT OR UPDATE OF "quantity", "po_item_id" ON "purchase_tracking_production_batches"
FOR EACH ROW EXECUTE FUNCTION "purchase_tracking_batch_quantity_guard"();

-- Change journal: the target PRODUCTION_BATCH and the operation DELETE (L525: the CHECK lists are rewritten whole).
ALTER TABLE "purchase_tracking_changes" DROP CONSTRAINT "purchase_tracking_changes_target_valid";
ALTER TABLE "purchase_tracking_changes" ADD CONSTRAINT "purchase_tracking_changes_target_valid" CHECK ("target" IN ('PRODUCTION', 'SHIPMENT', 'REMARK', 'PRODUCTION_BATCH'));
ALTER TABLE "purchase_tracking_changes" DROP CONSTRAINT "purchase_tracking_changes_operation_valid";
ALTER TABLE "purchase_tracking_changes" ADD CONSTRAINT "purchase_tracking_changes_operation_valid" CHECK ("operation" IN ('SET', 'CREATE', 'UPDATE', 'AUTO_START', 'DELETE'));

-- PB-BR6: batch 1 for every production row whose PO Item has a net quantity above 0. A row of a fully cancelled item gets
-- none. The NOT EXISTS makes a second run add nothing. The production row stays as the item level summary.
INSERT INTO "purchase_tracking_production_batches" (
    "id", "slug", "po_id", "po_item_id", "batch_no", "quantity", "stage", "planned_start_date", "planned_finish_date",
    "actual_start_date", "actual_finish_date", "production_days", "check_required", "blocker_note", "revision",
    "created_by", "updated_by", "created_at", "updated_at"
)
SELECT
    gen_random_uuid()::text, 'pbt-' || substr(md5(p."id"), 1, 16), p."po_id", p."po_item_id", 1,
    i."ordered_qty" - i."cancelled_qty", p."stage", p."planned_start_date", p."planned_finish_date",
    p."actual_start_date", p."actual_finish_date", p."production_days", p."check_required", p."blocker_note", p."revision",
    p."created_by", p."updated_by", p."created_at", p."updated_at"
FROM "purchase_tracking_productions" p
JOIN "purchase_order_items" i ON i."id" = p."po_item_id" AND i."po_id" = p."po_id"
WHERE i."ordered_qty" - i."cancelled_qty" > 0
  AND NOT EXISTS (SELECT 1 FROM "purchase_tracking_production_batches" b WHERE b."po_item_id" = p."po_item_id");
