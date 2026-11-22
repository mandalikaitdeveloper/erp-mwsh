-- CreateEnum
CREATE TYPE "PurchaseTrackingProductionStage" AS ENUM ('WAITING', 'IN_PRODUCTION', 'READY_TO_SHIP');

-- CreateTable
CREATE TABLE "purchase_tracking_productions" (
    "id" TEXT NOT NULL,
    "po_id" TEXT NOT NULL,
    "po_item_id" TEXT NOT NULL,
    "stage" "PurchaseTrackingProductionStage" NOT NULL DEFAULT 'WAITING',
    "planned_start_date" DATE,
    "planned_finish_date" DATE,
    "actual_start_date" DATE,
    "actual_finish_date" DATE,
    "blocker_note" VARCHAR(500),
    "revision" INTEGER NOT NULL DEFAULT 1,
    "created_by" VARCHAR(100) NOT NULL,
    "updated_by" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_tracking_productions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_tracking_shipments" (
    "id" TEXT NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "po_id" TEXT NOT NULL,
    "transport_method" VARCHAR(30) NOT NULL,
    "reference" VARCHAR(100),
    "shipped_on" DATE,
    "eta_date" DATE,
    "arrived_on" DATE,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "created_by" VARCHAR(100) NOT NULL,
    "updated_by" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_tracking_shipments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_tracking_shipment_items" (
    "id" TEXT NOT NULL,
    "shipment_id" TEXT NOT NULL,
    "po_id" TEXT NOT NULL,
    "po_item_id" TEXT NOT NULL,
    "quantity" DECIMAL(18,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_tracking_shipment_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_tracking_changes" (
    "id" TEXT NOT NULL,
    "po_id" TEXT NOT NULL,
    "target" VARCHAR(20) NOT NULL,
    "target_id" VARCHAR(36) NOT NULL,
    "operation" VARCHAR(20) NOT NULL,
    "idempotency_key" UUID NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "actor_id" VARCHAR(36) NOT NULL,
    "created_by" VARCHAR(100) NOT NULL,
    "act_as_target_email" VARCHAR(100),
    "reason" VARCHAR(500),
    "before" JSONB,
    "after" JSONB NOT NULL,
    "response" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_tracking_changes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "purchase_tracking_productions_po_id_idx" ON "purchase_tracking_productions"("po_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_tracking_productions_po_item_id_key" ON "purchase_tracking_productions"("po_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_tracking_productions_po_item_id_po_id_key" ON "purchase_tracking_productions"("po_item_id", "po_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_tracking_shipments_slug_key" ON "purchase_tracking_shipments"("slug");

-- CreateIndex
CREATE INDEX "purchase_tracking_shipments_po_id_created_at_id_idx" ON "purchase_tracking_shipments"("po_id", "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "purchase_tracking_shipments_id_po_id_key" ON "purchase_tracking_shipments"("id", "po_id");

-- CreateIndex
CREATE INDEX "purchase_tracking_shipment_items_po_item_id_idx" ON "purchase_tracking_shipment_items"("po_item_id");

-- CreateIndex
CREATE INDEX "purchase_tracking_shipment_items_po_id_idx" ON "purchase_tracking_shipment_items"("po_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_tracking_shipment_items_shipment_id_po_item_id_key" ON "purchase_tracking_shipment_items"("shipment_id", "po_item_id");

-- CreateIndex
CREATE INDEX "purchase_tracking_changes_po_id_created_at_id_idx" ON "purchase_tracking_changes"("po_id", "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "purchase_tracking_changes_po_id_actor_id_idempotency_key_key" ON "purchase_tracking_changes"("po_id", "actor_id", "idempotency_key");

-- AddForeignKey
ALTER TABLE "purchase_tracking_productions" ADD CONSTRAINT "purchase_tracking_productions_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_tracking_productions" ADD CONSTRAINT "purchase_tracking_productions_po_item_id_po_id_fkey" FOREIGN KEY ("po_item_id", "po_id") REFERENCES "purchase_order_items"("id", "po_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_tracking_shipments" ADD CONSTRAINT "purchase_tracking_shipments_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_tracking_shipment_items" ADD CONSTRAINT "purchase_tracking_shipment_items_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_tracking_shipment_items" ADD CONSTRAINT "purchase_tracking_shipment_items_shipment_id_po_id_fkey" FOREIGN KEY ("shipment_id", "po_id") REFERENCES "purchase_tracking_shipments"("id", "po_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_tracking_shipment_items" ADD CONSTRAINT "purchase_tracking_shipment_items_po_item_id_po_id_fkey" FOREIGN KEY ("po_item_id", "po_id") REFERENCES "purchase_order_items"("id", "po_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_tracking_changes" ADD CONSTRAINT "purchase_tracking_changes_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddCheckConstraints
-- The shared contract bounds the same values (packages/shared/src/purchase/tracking).
ALTER TABLE "purchase_tracking_productions" ADD CONSTRAINT "purchase_tracking_productions_revision_positive" CHECK ("revision" >= 1);

ALTER TABLE "purchase_tracking_productions" ADD CONSTRAINT "purchase_tracking_productions_planned_dates_coherent" CHECK ("planned_start_date" IS NULL OR "planned_finish_date" IS NULL OR "planned_finish_date" >= "planned_start_date");

ALTER TABLE "purchase_tracking_productions" ADD CONSTRAINT "purchase_tracking_productions_actual_dates_coherent" CHECK ("actual_start_date" IS NULL OR "actual_finish_date" IS NULL OR "actual_finish_date" >= "actual_start_date");

ALTER TABLE "purchase_tracking_productions" ADD CONSTRAINT "purchase_tracking_productions_blocker_note_not_blank" CHECK ("blocker_note" IS NULL OR btrim("blocker_note") <> '');

ALTER TABLE "purchase_tracking_shipments" ADD CONSTRAINT "purchase_tracking_shipments_revision_positive" CHECK ("revision" >= 1);

ALTER TABLE "purchase_tracking_shipments" ADD CONSTRAINT "purchase_tracking_shipments_transport_method_valid" CHECK ("transport_method" = btrim("transport_method") AND "transport_method" <> '');

ALTER TABLE "purchase_tracking_shipments" ADD CONSTRAINT "purchase_tracking_shipments_reference_not_blank" CHECK ("reference" IS NULL OR btrim("reference") <> '');

ALTER TABLE "purchase_tracking_shipments" ADD CONSTRAINT "purchase_tracking_shipments_arrival_after_shipping" CHECK ("shipped_on" IS NULL OR "arrived_on" IS NULL OR "arrived_on" >= "shipped_on");

ALTER TABLE "purchase_tracking_shipment_items" ADD CONSTRAINT "purchase_tracking_shipment_items_quantity_valid" CHECK ("quantity" > 0 AND "quantity" <= 1000000000);

ALTER TABLE "purchase_tracking_changes" ADD CONSTRAINT "purchase_tracking_changes_request_hash_valid" CHECK ("request_hash" ~ '^[0-9a-f]{64}$');
