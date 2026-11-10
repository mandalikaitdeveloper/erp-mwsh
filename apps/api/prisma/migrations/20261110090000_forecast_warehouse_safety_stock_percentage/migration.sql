-- Safety Stock Gudang percentage of Sales M-1 for Forecast FG; one global value. 0 = off, so no forecast number changes at deploy.
ALTER TABLE "forecast_settings" ADD COLUMN "warehouse_safety_stock_percentage" SMALLINT NOT NULL DEFAULT 0;

ALTER TABLE "forecast_settings" ADD CONSTRAINT "forecast_settings_warehouse_safety_stock_percentage_check"
    CHECK ("warehouse_safety_stock_percentage" IN (0, 10, 20, 30, 40, 50, 60, 70));
