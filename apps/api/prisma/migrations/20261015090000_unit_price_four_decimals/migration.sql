-- Unit prices accept 4 decimals (0.0001). Widening the scale keeps every stored value unchanged.
ALTER TABLE "supplier_materials" ALTER COLUMN "unit_price" SET DATA TYPE DECIMAL(18,4);
ALTER TABLE "purchase_order_items"
    ALTER COLUMN "unit_price" SET DATA TYPE DECIMAL(18,4),
    ALTER COLUMN "unit_price_idr" SET DATA TYPE DECIMAL(18,4);
