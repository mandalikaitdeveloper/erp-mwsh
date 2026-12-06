-- Contract final: drop the global warehouse safety stock percentage (replaced by the six scope columns).
ALTER TABLE "forecast_settings" DROP CONSTRAINT "forecast_settings_warehouse_safety_stock_percentage_check";

ALTER TABLE "forecast_settings" DROP COLUMN "warehouse_safety_stock_percentage";
