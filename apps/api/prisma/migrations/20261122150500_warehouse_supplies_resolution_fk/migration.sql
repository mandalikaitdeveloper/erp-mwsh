-- DropForeignKey
ALTER TABLE "stock_transfer_resolutions" DROP CONSTRAINT "stock_transfer_resolutions_transfer_item_id_fkey";

-- CreateTable
CREATE TABLE "warehouse_supplies" (
    "warehouse_id" TEXT NOT NULL,
    "supplier_warehouse_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_supplies_pkey" PRIMARY KEY ("warehouse_id","supplier_warehouse_id")
);

-- CreateIndex
CREATE INDEX "warehouse_supplies_supplier_warehouse_id_idx" ON "warehouse_supplies"("supplier_warehouse_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfer_items_id_transfer_id_key" ON "stock_transfer_items"("id", "transfer_id");

-- AddForeignKey
ALTER TABLE "warehouse_supplies" ADD CONSTRAINT "warehouse_supplies_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_supplies" ADD CONSTRAINT "warehouse_supplies_supplier_warehouse_id_fkey" FOREIGN KEY ("supplier_warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfer_resolutions" ADD CONSTRAINT "stock_transfer_resolutions_transfer_item_id_transfer_id_fkey" FOREIGN KEY ("transfer_item_id", "transfer_id") REFERENCES "stock_transfer_items"("id", "transfer_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A Warehouse is never supplied from itself (supply data.md). The CHECK cannot read another row, so the
-- role, type, and trash rules of the relation stay in the service.
ALTER TABLE "warehouse_supplies" ADD CONSTRAINT "warehouse_supplies_not_self_check"
    CHECK ("warehouse_id" <> "supplier_warehouse_id");
