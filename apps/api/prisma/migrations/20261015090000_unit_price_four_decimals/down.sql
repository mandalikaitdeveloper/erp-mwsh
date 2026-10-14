-- Manual rollback for 20261015090000_unit_price_four_decimals. Not run by Prisma.
-- Stop the new API first. Prices with a 3rd or 4th decimal are ROUNDED to 2 (PostgreSQL numeric cast).
ALTER TABLE "supplier_materials" ALTER COLUMN "unit_price" SET DATA TYPE DECIMAL(18,2);
ALTER TABLE "purchase_order_items"
    ALTER COLUMN "unit_price" SET DATA TYPE DECIMAL(18,2),
    ALTER COLUMN "unit_price_idr" SET DATA TYPE DECIMAL(18,2);
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261015090000_unit_price_four_decimals';
