CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS "units_name_idx" ON "units"("name");
CREATE INDEX IF NOT EXISTS "units_name_trgm_idx" ON "units" USING GIN ("name" gin_trgm_ops);
