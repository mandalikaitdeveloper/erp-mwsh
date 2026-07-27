-- Harden forecast database contract (additive, never edits prior migrations).
-- 1. Remove revision columns (version, is_latest) — one mutable row per (fg_id, month, year).
-- 2. Widen ratio decimals 5,2 -> 7,2 and updated_by to VARCHAR(100).
-- 3. Replace the [is_latest, status, year, month] index with [status, year, month].
-- 4. Re-assert the GIN trigram search index on finish_goods.name (Prisma cannot
--    express GIN indexes and mistakenly wants to DROP it; recreate idempotently).
-- 5. Add named CHECK constraints Prisma cannot express declaratively.

-- DropIndex (replace is_latest-led composite; the new composite is created below)
DROP INDEX IF EXISTS "forecasts_is_latest_status_year_month_idx";

-- AlterTable: forecasts
ALTER TABLE "forecasts" DROP COLUMN "is_latest";
ALTER TABLE "forecasts" DROP COLUMN "version";
ALTER TABLE "forecasts" ALTER COLUMN "system_ratio" SET DATA TYPE DECIMAL(7,2);
ALTER TABLE "forecasts" ALTER COLUMN "additional_ratio" SET DATA TYPE DECIMAL(7,2);
ALTER TABLE "forecasts" ALTER COLUMN "updated_by" SET DATA TYPE VARCHAR(100);

-- AlterTable: fg_safety_stocks
ALTER TABLE "fg_safety_stocks" ALTER COLUMN "additional_ratio" SET DATA TYPE DECIMAL(7,2);

-- AlterTable: forecast_settings
ALTER TABLE "forecast_settings" ALTER COLUMN "updated_by" SET DATA TYPE VARCHAR(100);

-- CreateIndex: status-led composite for the status+code list branch
CREATE INDEX IF NOT EXISTS "forecasts_status_year_month_idx" ON "forecasts"("status", "year", "month");

-- Search index (idempotent restore; overrides any stray DROP from drift)
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS "finish_goods_name_trgm" ON "finish_goods" USING GIN (name gin_trgm_ops);

-- Named CHECK constraints
ALTER TABLE "forecast_settings" ADD CONSTRAINT "forecast_settings_id_check" CHECK (id = 1);
ALTER TABLE "forecasts" ADD CONSTRAINT "forecasts_month_check" CHECK (month BETWEEN 1 AND 12);
ALTER TABLE "forecasts" ADD CONSTRAINT "forecasts_year_check" CHECK (year BETWEEN 2000 AND 2100);
ALTER TABLE "forecasts" ADD CONSTRAINT "forecasts_additional_ratio_check" CHECK (additional_ratio IS NULL OR (additional_ratio >= -100 AND additional_ratio <= 999.99));
ALTER TABLE "fg_safety_stocks" ADD CONSTRAINT "fg_safety_stocks_month_check" CHECK (month BETWEEN 1 AND 12);
ALTER TABLE "fg_safety_stocks" ADD CONSTRAINT "fg_safety_stocks_year_check" CHECK (year BETWEEN 2000 AND 2100);
ALTER TABLE "fg_safety_stocks" ADD CONSTRAINT "fg_safety_stocks_additional_ratio_check" CHECK (additional_ratio >= -100 AND additional_ratio <= 999.99);
