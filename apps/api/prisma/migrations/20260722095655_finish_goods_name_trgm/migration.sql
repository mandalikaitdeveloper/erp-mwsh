CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS "finish_goods_name_trgm" ON "finish_goods" USING GIN (name gin_trgm_ops);
