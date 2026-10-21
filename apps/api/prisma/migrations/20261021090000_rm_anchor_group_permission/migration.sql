-- Positions that already manage the RM recommendation horizon keep managing anchor groups.
-- Data only: no schema change. Safe to run twice.
UPDATE "positions"
SET "permissions" = array_append("permissions", 'forecast:rm:anchor-groups')
WHERE "permissions" @> ARRAY['forecast:rm:horizon-settings']::TEXT[]
  AND NOT ("permissions" @> ARRAY['forecast:rm:anchor-groups']::TEXT[]);
