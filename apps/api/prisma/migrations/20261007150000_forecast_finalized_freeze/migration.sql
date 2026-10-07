-- Additive: finalized-period freeze for Forecast FG.
-- `is_others_snapshot` records the FG classification at finalization so a
-- FINALIZED period keeps its General/Others tab even if the FG master changes.
ALTER TABLE "forecasts" ADD COLUMN "is_others_snapshot" BOOLEAN;

-- Backfill only existing FINALIZED engine results from what users see today.
UPDATE "forecasts" AS f
SET "is_others_snapshot" = fg."is_others"
FROM "finish_goods" AS fg
WHERE fg."id" = f."fg_id" AND f."status" = 'FINALIZED';

-- Freeze the displayed %SAFETY for MODEL rows (PERCENTAGE rows keep their own
-- snapshot semantics; a missing param row freezes as 0, matching the mapper).
UPDATE "forecasts" AS f
SET "safety_percentage_snapshot" = COALESCE(p."safety_percentage", 0)
FROM "finish_goods" AS fg
LEFT JOIN "finish_good_forecast_params" AS p ON p."fg_id" = fg."id"
WHERE fg."id" = f."fg_id"
  AND f."status" = 'FINALIZED'
  AND f."model_used" <> 'PERCENTAGE'
  AND f."safety_percentage_snapshot" IS NULL;
