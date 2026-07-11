CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS "warehouses_name_trgm" ON "warehouses" USING GIN (name gin_trgm_ops);