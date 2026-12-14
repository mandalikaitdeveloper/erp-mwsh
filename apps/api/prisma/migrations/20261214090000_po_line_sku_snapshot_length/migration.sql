-- S4-1 (BR18, T9 finding): an item line stores the item SKU in rm_code_snapshot; items.sku is VARCHAR(100).
-- Widening a VARCHAR keeps every value and needs no table rewrite in PostgreSQL.
ALTER TABLE "purchase_order_items" ALTER COLUMN "rm_code_snapshot" SET DATA TYPE VARCHAR(100);
