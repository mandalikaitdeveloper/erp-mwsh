-- Work Order approval and correction move from Forecast RM to Purchase Candidates.
-- Positions holding the Forecast keys receive the category-scoped Purchase keys
-- for every bucket, then the retired Forecast keys are removed.
UPDATE "positions"
SET "permissions" = array_append("permissions", 'purchase:po:fragrance:candidate-approve')
WHERE "permissions" @> ARRAY['forecast:rm:workorder-approve']::TEXT[]
  AND NOT ("permissions" @> ARRAY['purchase:po:fragrance:candidate-approve']::TEXT[]);
UPDATE "positions"
SET "permissions" = array_append("permissions", 'purchase:po:import:candidate-approve')
WHERE "permissions" @> ARRAY['forecast:rm:workorder-approve']::TEXT[]
  AND NOT ("permissions" @> ARRAY['purchase:po:import:candidate-approve']::TEXT[]);
UPDATE "positions"
SET "permissions" = array_append("permissions", 'purchase:po:local:candidate-approve')
WHERE "permissions" @> ARRAY['forecast:rm:workorder-approve']::TEXT[]
  AND NOT ("permissions" @> ARRAY['purchase:po:local:candidate-approve']::TEXT[]);
UPDATE "positions"
SET "permissions" = array_append("permissions", 'purchase:po:fragrance:candidate-correction')
WHERE "permissions" @> ARRAY['forecast:rm:workorder-correction']::TEXT[]
  AND NOT ("permissions" @> ARRAY['purchase:po:fragrance:candidate-correction']::TEXT[]);
UPDATE "positions"
SET "permissions" = array_append("permissions", 'purchase:po:import:candidate-correction')
WHERE "permissions" @> ARRAY['forecast:rm:workorder-correction']::TEXT[]
  AND NOT ("permissions" @> ARRAY['purchase:po:import:candidate-correction']::TEXT[]);
UPDATE "positions"
SET "permissions" = array_append("permissions", 'purchase:po:local:candidate-correction')
WHERE "permissions" @> ARRAY['forecast:rm:workorder-correction']::TEXT[]
  AND NOT ("permissions" @> ARRAY['purchase:po:local:candidate-correction']::TEXT[]);
UPDATE "positions"
SET "permissions" = array_remove(array_remove("permissions", 'forecast:rm:workorder-approve'), 'forecast:rm:workorder-correction')
WHERE "permissions" && ARRAY['forecast:rm:workorder-approve', 'forecast:rm:workorder-correction']::TEXT[];
