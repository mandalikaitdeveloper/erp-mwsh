-- Shared horizon of the Forecast FG page: one value for every viewer, like the RM Recommendation horizons.
-- Default 4 = the previous page default, so nothing changes at deploy.
ALTER TABLE "forecast_settings" ADD COLUMN "fg_horizon_months" SMALLINT NOT NULL DEFAULT 4;

ALTER TABLE "forecast_settings" ADD CONSTRAINT "forecast_settings_fg_horizon_months_check"
    CHECK ("fg_horizon_months" BETWEEN 1 AND 12);

-- Roles that already adjust the FG forecast keep changing its horizon.
UPDATE "roles"
SET "permissions" = array_append("permissions", 'forecast:horizon-settings')
WHERE "permissions" @> ARRAY['forecast:adjust']::TEXT[]
  AND NOT ("permissions" @> ARRAY['forecast:horizon-settings']::TEXT[]);
