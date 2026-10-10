-- Outlet Safety Stock service level (Z) used by Forecast FG/RM/BOM; one global value.
ALTER TABLE "forecast_settings" ADD COLUMN "outlet_service_level" DECIMAL(5,2) NOT NULL DEFAULT 80;
