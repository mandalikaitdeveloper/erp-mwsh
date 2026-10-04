-- Rename ForecastRole values in place so existing finish_good_forecast_params
-- rows keep their role: ANCHOR -> MAIN_BOTTLE, MIRROR -> VIAL,
-- FULL_ATOM -> ATOMIZER, INDEPENDENT -> SINGLE.
ALTER TYPE "ForecastRole" RENAME VALUE 'ANCHOR' TO 'MAIN_BOTTLE';
ALTER TYPE "ForecastRole" RENAME VALUE 'MIRROR' TO 'VIAL';
ALTER TYPE "ForecastRole" RENAME VALUE 'FULL_ATOM' TO 'ATOMIZER';
ALTER TYPE "ForecastRole" RENAME VALUE 'INDEPENDENT' TO 'SINGLE';

-- Immutable audit snapshots (GROUP and BOOTSTRAP) embed the role as a JSON
-- string. The shared Zod schema now rejects the old names, so rewrite them.
-- jsonb::text renders keys as `"role": "VALUE"`; an escaped quote inside a
-- string value (`\"role\"`) never matches these patterns.
UPDATE "forecast_config_histories"
SET
  "before" = CASE WHEN "before" IS NULL THEN NULL ELSE (
    replace(replace(replace(replace("before"::text,
      '"role": "ANCHOR"', '"role": "MAIN_BOTTLE"'),
      '"role": "MIRROR"', '"role": "VIAL"'),
      '"role": "FULL_ATOM"', '"role": "ATOMIZER"'),
      '"role": "INDEPENDENT"', '"role": "SINGLE"')
  )::jsonb END,
  "after" = CASE WHEN "after" IS NULL THEN NULL ELSE (
    replace(replace(replace(replace("after"::text,
      '"role": "ANCHOR"', '"role": "MAIN_BOTTLE"'),
      '"role": "MIRROR"', '"role": "VIAL"'),
      '"role": "FULL_ATOM"', '"role": "ATOMIZER"'),
      '"role": "INDEPENDENT"', '"role": "SINGLE"')
  )::jsonb END
WHERE "before"::text ~ '"role": "(ANCHOR|MIRROR|FULL_ATOM|INDEPENDENT)"'
   OR "after"::text ~ '"role": "(ANCHOR|MIRROR|FULL_ATOM|INDEPENDENT)"';
