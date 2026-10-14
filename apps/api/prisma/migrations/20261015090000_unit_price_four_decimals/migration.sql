-- Unit prices accept 4 decimals (0.0001). Precision grows with the scale (18,2 → 20,4) so the
-- 16 integer digits of the old columns stay available: every stored value is kept as is, and
-- price 1e9 × rate 1e6 still fits unit_price_idr.
ALTER TABLE "supplier_materials" ALTER COLUMN "unit_price" SET DATA TYPE DECIMAL(20,4);
ALTER TABLE "purchase_order_items"
    ALTER COLUMN "unit_price" SET DATA TYPE DECIMAL(20,4),
    ALTER COLUMN "unit_price_idr" SET DATA TYPE DECIMAL(20,4);
