-- Restore the search index dropped by 20260724102552_add_forecast_module.
-- IF NOT EXISTS keeps this safe for databases where the index was restored manually.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS "finish_goods_name_trgm"
ON "finish_goods" USING GIN (name gin_trgm_ops);
