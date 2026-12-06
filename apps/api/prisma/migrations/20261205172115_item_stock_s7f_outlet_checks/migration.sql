-- S7f migration 2 (ADR 0028; item-stock data.md → S7f): the Warehouse ends become optional and the CHECKs fix the location rules.
-- `prisma migrate diff` also proposed to drop three hand-written partial indexes (L261). Those statements are removed on purpose.

-- AlterTable
ALTER TABLE "item_stock_balances" ALTER COLUMN "warehouse_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "item_stock_condition_documents" ALTER COLUMN "warehouse_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "item_stock_movements" ALTER COLUMN "warehouse_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "stock_transfers" ALTER COLUMN "source_warehouse_id" DROP NOT NULL,
ALTER COLUMN "destination_warehouse_id" DROP NOT NULL;

-- S7f CHECKs, hand-written SQL (D13, ADR 0028). Existing rows have a Warehouse and no outlet, so every CHECK holds.
-- A balance or movement sits in exactly one location. An outlet holds FG in GOOD or RETURN only (BR76).
ALTER TABLE "item_stock_balances" ADD CONSTRAINT "item_stock_balances_one_location_check" CHECK (num_nonnulls("warehouse_id", "outlet_id") = 1);
ALTER TABLE "item_stock_balances" ADD CONSTRAINT "item_stock_balances_outlet_condition_check" CHECK ("outlet_id" IS NULL OR ("item_type" = 'FG' AND "stock_condition" IN ('GOOD', 'RETURN')));
-- An outlet reserves only RETURN stock (BR78).
ALTER TABLE "item_stock_balances" ADD CONSTRAINT "item_stock_balances_outlet_reserved_check" CHECK ("outlet_id" IS NULL OR "stock_condition" = 'RETURN' OR "reserved_qty" = 0);

ALTER TABLE "item_stock_movements" ADD CONSTRAINT "item_stock_movements_one_location_check" CHECK (num_nonnulls("warehouse_id", "outlet_id") = 1);
ALTER TABLE "item_stock_movements" ADD CONSTRAINT "item_stock_movements_outlet_condition_check" CHECK ("outlet_id" IS NULL OR ("item_type" = 'FG' AND "stock_condition" IN ('GOOD', 'RETURN')));

-- A condition document sits in one location. At an outlet it moves GOOD to RETURN, or back (BR80).
ALTER TABLE "item_stock_condition_documents" ADD CONSTRAINT "item_stock_cd_one_location_check" CHECK (num_nonnulls("warehouse_id", "outlet_id") = 1);
ALTER TABLE "item_stock_condition_documents" ADD CONSTRAINT "item_stock_cd_outlet_direction_check" CHECK (
  "outlet_id" IS NULL
  OR ("operation" = 'RECLASSIFY' AND "from_condition" = 'GOOD' AND "to_condition" = 'RETURN')
  OR ("operation" = 'REVERSAL' AND "from_condition" = 'RETURN' AND "to_condition" = 'GOOD')
);

-- A transfer has one source and one destination, at most one of them an outlet, and an outlet end moves ITEM FG only (BR76 to BR79).
-- The existing stock_transfers_warehouses_check (source <> destination) stays; NULL ends pass it.
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_one_source_check" CHECK (num_nonnulls("source_warehouse_id", "source_outlet_id") = 1);
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_one_destination_check" CHECK (num_nonnulls("destination_warehouse_id", "destination_outlet_id") = 1);
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_one_outlet_end_check" CHECK ("source_outlet_id" IS NULL OR "destination_outlet_id" IS NULL);
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_outlet_item_check" CHECK (("source_outlet_id" IS NULL AND "destination_outlet_id" IS NULL) OR ("stock_domain" = 'ITEM' AND "entity_type" = 'FG'));
