-- CreateTable
CREATE TABLE "item_stock_balances" (
    "id" SERIAL NOT NULL,
    "item_id" TEXT NOT NULL,
    "item_type" "ItemType" NOT NULL,
    "warehouse_id" TEXT NOT NULL,
    "stock_condition" "StockCondition" NOT NULL,
    "period_month" DATE NOT NULL,
    "qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "item_stock_balances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_stock_movements" (
    "id" SERIAL NOT NULL,
    "item_id" TEXT NOT NULL,
    "item_type" "ItemType" NOT NULL,
    "warehouse_id" TEXT NOT NULL,
    "stock_condition" "StockCondition" NOT NULL,
    "period_month" DATE NOT NULL,
    "movement_type" "MovementType" NOT NULL,
    "qty" DECIMAL(18,2) NOT NULL,
    "qty_before" DECIMAL(18,2) NOT NULL,
    "qty_after" DECIMAL(18,2) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "actor" VARCHAR(100) NOT NULL,
    "posting_group_id" UUID NOT NULL,
    "idempotency_scope" VARCHAR(64),
    "idempotency_key" UUID,
    "request_hash" VARCHAR(64),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "item_stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "item_stock_balances_period_month_item_id_idx" ON "item_stock_balances"("period_month", "item_id");

-- CreateIndex
CREATE INDEX "item_stock_balances_warehouse_id_period_month_idx" ON "item_stock_balances"("warehouse_id", "period_month");

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_balances_item_id_warehouse_id_stock_condition_pe_key" ON "item_stock_balances"("item_id", "warehouse_id", "stock_condition", "period_month");

-- CreateIndex
CREATE INDEX "item_stock_movements_item_id_created_at_idx" ON "item_stock_movements"("item_id", "created_at");

-- CreateIndex
CREATE INDEX "item_stock_movements_warehouse_id_created_at_idx" ON "item_stock_movements"("warehouse_id", "created_at");

-- CreateIndex
CREATE INDEX "item_stock_movements_created_at_idx" ON "item_stock_movements"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_movements_posting_group_id_item_id_warehouse_id__key" ON "item_stock_movements"("posting_group_id", "item_id", "warehouse_id", "stock_condition");

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_movements_idempotency_scope_idempotency_key_key" ON "item_stock_movements"("idempotency_scope", "idempotency_key");

-- AddForeignKey
ALTER TABLE "item_stock_balances" ADD CONSTRAINT "item_stock_balances_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "item_stock_balances" ADD CONSTRAINT "item_stock_balances_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_stock_movements" ADD CONSTRAINT "item_stock_movements_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "item_stock_movements" ADD CONSTRAINT "item_stock_movements_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written SQL (D13): Prisma cannot express a CHECK. Names follow <table>_<column>_check
-- (docs/modules/warehouse/item-stock/data.md → Data rules 1, 2, 5, 6).

-- Rule 1 (BR5): no negative balance. The service checks first; the CHECK is the backstop.
ALTER TABLE "item_stock_balances" ADD CONSTRAINT "item_stock_balances_qty_check" CHECK ("qty" >= 0);

-- Rule 2 (BR3): FG whole numbers, RM two decimals (the column scale).
ALTER TABLE "item_stock_balances" ADD CONSTRAINT "item_stock_balances_fg_whole_qty_check" CHECK (
    "item_type" = 'RM' OR "qty" = trunc("qty")
);

ALTER TABLE "item_stock_movements" ADD CONSTRAINT "item_stock_movements_fg_whole_qty_check" CHECK (
    "item_type" = 'RM' OR ("qty" = trunc("qty") AND "qty_before" = trunc("qty_before") AND "qty_after" = trunc("qty_after"))
);

-- Rule 5 (BR4): movement arithmetic. CORRECTION fails the arithmetic CHECK, so no S7a, S7b, or S7d code writes it.
ALTER TABLE "item_stock_movements" ADD CONSTRAINT "item_stock_movements_qty_check" CHECK ("qty" > 0);

ALTER TABLE "item_stock_movements" ADD CONSTRAINT "item_stock_movements_arithmetic_check" CHECK (
    ("movement_type" = 'IN' AND "qty_after" = "qty_before" + "qty")
    OR
    ("movement_type" = 'OUT' AND "qty_after" = "qty_before" - "qty")
);

ALTER TABLE "item_stock_movements" ADD CONSTRAINT "item_stock_movements_after_check" CHECK ("qty_before" >= 0 AND "qty_after" >= 0);

-- Rule 6 (BR9, S11): the idempotency scope, key, and request hash are set together or not at all.
ALTER TABLE "item_stock_movements" ADD CONSTRAINT "item_stock_movements_idempotency_check" CHECK (
    ("idempotency_scope" IS NULL) = ("idempotency_key" IS NULL)
    AND ("idempotency_key" IS NULL) = ("request_hash" IS NULL)
);

-- Hand-written SQL: a role that holds an old inventory stock key also gets the matching item stock key (A3).
-- Idempotent: a role that already holds the new key is skipped.
UPDATE "roles" SET "permissions" = array_append("permissions", 'warehouse:item-stock:fg:read')
WHERE 'inventory:fg-stock:read' = ANY("permissions") AND NOT 'warehouse:item-stock:fg:read' = ANY("permissions");

UPDATE "roles" SET "permissions" = array_append("permissions", 'warehouse:item-stock:fg:write')
WHERE 'inventory:fg-stock:write' = ANY("permissions") AND NOT 'warehouse:item-stock:fg:write' = ANY("permissions");

UPDATE "roles" SET "permissions" = array_append("permissions", 'warehouse:item-stock:fg:reject')
WHERE 'inventory:fg-stock:reject' = ANY("permissions") AND NOT 'warehouse:item-stock:fg:reject' = ANY("permissions");

UPDATE "roles" SET "permissions" = array_append("permissions", 'warehouse:item-stock:fg:reverse-reject')
WHERE 'inventory:fg-stock:reverse-reject' = ANY("permissions") AND NOT 'warehouse:item-stock:fg:reverse-reject' = ANY("permissions");

UPDATE "roles" SET "permissions" = array_append("permissions", 'warehouse:item-stock:rm:read')
WHERE 'inventory:rm-stock:read' = ANY("permissions") AND NOT 'warehouse:item-stock:rm:read' = ANY("permissions");

UPDATE "roles" SET "permissions" = array_append("permissions", 'warehouse:item-stock:rm:write')
WHERE 'inventory:rm-stock:write' = ANY("permissions") AND NOT 'warehouse:item-stock:rm:write' = ANY("permissions");

