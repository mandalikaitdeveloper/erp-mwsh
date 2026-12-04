-- Hand-written SQL: the data check of docs/modules/warehouse/item-stock-live/data.md → Data rules 4, step 1.
-- For every key (item, Warehouse, condition), the row of the latest month must equal the sum of the signed
-- movements of the key (IN = +qty, OUT = -qty). A key with no balance row counts as 0. The first difference
-- stops the migration, and Postgres rolls the whole migration back (README BR8, AC13).
DO $$
DECLARE
  diff RECORD;
BEGIN
  SELECT keys.item_id, keys.warehouse_id, keys.stock_condition,
         COALESCE(latest.qty, 0) AS balance_qty,
         COALESCE(moved.signed_qty, 0) AS movement_qty
    INTO diff
  FROM (
    SELECT "item_id", "warehouse_id", "stock_condition" FROM "item_stock_balances"
    UNION
    SELECT "item_id", "warehouse_id", "stock_condition" FROM "item_stock_movements"
  ) AS keys
  LEFT JOIN (
    SELECT DISTINCT ON ("item_id", "warehouse_id", "stock_condition")
           "item_id", "warehouse_id", "stock_condition", "qty"
    FROM "item_stock_balances"
    ORDER BY "item_id", "warehouse_id", "stock_condition", "period_month" DESC
  ) AS latest USING ("item_id", "warehouse_id", "stock_condition")
  LEFT JOIN (
    SELECT "item_id", "warehouse_id", "stock_condition",
           SUM(CASE "movement_type" WHEN 'IN' THEN "qty" WHEN 'OUT' THEN -"qty" ELSE 0 END) AS signed_qty
    FROM "item_stock_movements"
    GROUP BY "item_id", "warehouse_id", "stock_condition"
  ) AS moved USING ("item_id", "warehouse_id", "stock_condition")
  WHERE COALESCE(latest.qty, 0) <> COALESCE(moved.signed_qty, 0)
  ORDER BY keys.item_id, keys.warehouse_id, keys.stock_condition
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION 'item stock live migration stopped: key item_id=%, warehouse_id=%, stock_condition=% has latest month qty % and movement sum %',
      diff.item_id, diff.warehouse_id, diff.stock_condition, diff.balance_qty, diff.movement_qty;
  END IF;
END
$$;

-- Hand-written SQL: data.md → Data rules 4, step 2. Keep only the latest month row of each key.
DELETE FROM "item_stock_balances" AS b
WHERE EXISTS (
  SELECT 1 FROM "item_stock_balances" AS newer
  WHERE newer."item_id" = b."item_id"
    AND newer."warehouse_id" = b."warehouse_id"
    AND newer."stock_condition" = b."stock_condition"
    AND newer."period_month" > b."period_month"
);

-- DropIndex
DROP INDEX "item_stock_balances_item_id_warehouse_id_stock_condition_pe_key";

-- DropIndex
DROP INDEX "item_stock_balances_period_month_item_id_idx";

-- DropIndex
DROP INDEX "item_stock_balances_warehouse_id_period_month_idx";

-- AlterTable
ALTER TABLE "item_stock_balances" DROP COLUMN "period_month";

-- AlterTable
ALTER TABLE "item_stock_movements" DROP COLUMN "period_month",
ALTER COLUMN "created_at" SET DEFAULT (clock_timestamp() AT TIME ZONE 'UTC');

-- CreateIndex
CREATE INDEX "item_stock_balances_warehouse_id_idx" ON "item_stock_balances"("warehouse_id");

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_balances_item_id_warehouse_id_stock_condition_key" ON "item_stock_balances"("item_id", "warehouse_id", "stock_condition");

-- CreateIndex
CREATE INDEX "item_stock_movements_item_id_warehouse_id_stock_condition_c_idx" ON "item_stock_movements"("item_id", "warehouse_id", "stock_condition", "created_at", "id");
