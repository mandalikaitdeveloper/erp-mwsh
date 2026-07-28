-- Task 13b (forecast index verification): the forecast list/search endpoint's
-- code-prefix filter (`code: { startsWith, mode: "insensitive" }`) compiles to
-- `code ILIKE 'prefix%'`, which the existing unique B-tree on `code` cannot
-- service under a non-C locale (en_US.UTF-8) — ILIKE has no B-tree opclass.
-- EXPLAIN ANALYZE at 20k-row representative scale showed Seq Scan + explicit
-- Sort (cost ~573) for this predicate; adding a GIN trigram index (same
-- pattern as finish_goods_name_trgm) drops it to a Bitmap Heap Scan (cost ~72).
--
-- Like finish_goods_name_trgm, Prisma cannot express GIN indexes and will
-- propose dropping this on a future `prisma migrate dev` diff — re-assert
-- idempotently in any migration that touches finish_goods, as already done
-- for the name trgm index.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS "finish_goods_code_trgm" ON "finish_goods" USING GIN (code gin_trgm_ops);
