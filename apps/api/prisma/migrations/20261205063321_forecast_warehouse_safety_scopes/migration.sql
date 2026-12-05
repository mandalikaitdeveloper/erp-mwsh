-- AlterTable: add the six warehouse safety stock scope columns with their defaults.
ALTER TABLE "forecast_settings" ADD COLUMN     "warehouse_safety_others_application_months" SMALLINT NOT NULL DEFAULT 3,
ADD COLUMN     "warehouse_safety_others_percentage" SMALLINT NOT NULL DEFAULT 0,
ADD COLUMN     "warehouse_safety_others_sales_window_months" SMALLINT NOT NULL DEFAULT 1,
ADD COLUMN     "warehouse_safety_top6_application_months" SMALLINT NOT NULL DEFAULT 6,
ADD COLUMN     "warehouse_safety_top6_percentage" SMALLINT NOT NULL DEFAULT 0,
ADD COLUMN     "warehouse_safety_top6_sales_window_months" SMALLINT NOT NULL DEFAULT 1;

-- Backfill: both scopes start from the old single percentage, so no stored value changes meaning.
UPDATE "forecast_settings"
SET "warehouse_safety_top6_percentage" = "warehouse_safety_stock_percentage",
    "warehouse_safety_others_percentage" = "warehouse_safety_stock_percentage";

-- Constraint: Top 6 percentage is one of the allowed steps.
ALTER TABLE "forecast_settings" ADD CONSTRAINT "fs_wsafety_top6_pct_check"
    CHECK ("warehouse_safety_top6_percentage" IN (0, 10, 20, 30, 40, 50, 60, 70));

-- Constraint: Top 6 sales window is 1 to 12 months.
ALTER TABLE "forecast_settings" ADD CONSTRAINT "fs_wsafety_top6_window_check"
    CHECK ("warehouse_safety_top6_sales_window_months" BETWEEN 1 AND 12);

-- Constraint: Top 6 application months are 1 to 12.
ALTER TABLE "forecast_settings" ADD CONSTRAINT "fs_wsafety_top6_months_check"
    CHECK ("warehouse_safety_top6_application_months" BETWEEN 1 AND 12);

-- Constraint: Others percentage is one of the allowed steps.
ALTER TABLE "forecast_settings" ADD CONSTRAINT "fs_wsafety_others_pct_check"
    CHECK ("warehouse_safety_others_percentage" IN (0, 10, 20, 30, 40, 50, 60, 70));

-- Constraint: Others sales window is 1 to 12 months.
ALTER TABLE "forecast_settings" ADD CONSTRAINT "fs_wsafety_others_window_check"
    CHECK ("warehouse_safety_others_sales_window_months" BETWEEN 1 AND 12);

-- Constraint: Others application months are 1 to 12.
ALTER TABLE "forecast_settings" ADD CONSTRAINT "fs_wsafety_others_months_check"
    CHECK ("warehouse_safety_others_application_months" BETWEEN 1 AND 12);
