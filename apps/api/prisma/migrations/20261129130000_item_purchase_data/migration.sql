-- AlterTable
ALTER TABLE "items" ADD COLUMN     "plan_purchase" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "items_archive" ADD COLUMN     "plan_purchase" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "item_suppliers" (
    "id" SERIAL NOT NULL,
    "item_id" TEXT NOT NULL,
    "supplier_id" INTEGER NOT NULL,
    "unit_price" DECIMAL(20,4) NOT NULL,
    "currency" "SupplierCurrency" NOT NULL,
    "min_buy" DECIMAL(18,2),
    "lead_time" INTEGER,
    "is_preferred" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "item_suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "item_suppliers_supplier_id_idx" ON "item_suppliers"("supplier_id");

-- CreateIndex
CREATE UNIQUE INDEX "item_suppliers_item_id_supplier_id_key" ON "item_suppliers"("item_id", "supplier_id");

-- CreateIndex
CREATE UNIQUE INDEX "item_suppliers_one_preferred_per_item" ON "item_suppliers"("item_id") WHERE (is_preferred = TRUE);

-- CreateIndex
CREATE INDEX "items_type_plan_purchase_live_idx" ON "items"("type", "plan_purchase") WHERE (deleted_at IS NULL);

-- AddForeignKey
ALTER TABLE "item_suppliers" ADD CONSTRAINT "item_suppliers_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_suppliers" ADD CONSTRAINT "item_suppliers_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Hand-written SQL (D13): Prisma cannot express a CHECK.
ALTER TABLE "items" ADD CONSTRAINT "items_plan_purchase_fg_check" CHECK ("type" = 'FG' OR "plan_purchase" = false);
ALTER TABLE "item_suppliers" ADD CONSTRAINT "item_suppliers_unit_price_check" CHECK ("unit_price" >= 0);
ALTER TABLE "item_suppliers" ADD CONSTRAINT "item_suppliers_min_buy_check" CHECK ("min_buy" IS NULL OR "min_buy" >= 0);
ALTER TABLE "item_suppliers" ADD CONSTRAINT "item_suppliers_lead_time_check" CHECK ("lead_time" IS NULL OR "lead_time" >= 1);
