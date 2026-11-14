-- RM forecast period invariant (D13). Same bounds as "forecasts"
-- (20260728000000_harden_forecast_database_contract) and the shared schema year limit.
ALTER TABLE "rm_forecasts" ADD CONSTRAINT "rm_forecasts_month_check" CHECK (month BETWEEN 1 AND 12);
ALTER TABLE "rm_forecasts" ADD CONSTRAINT "rm_forecasts_year_check" CHECK (year BETWEEN 2000 AND 2100);
