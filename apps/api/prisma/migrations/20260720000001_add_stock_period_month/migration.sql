-- AlterTable: fg_stocks
ALTER TABLE "fg_stocks" ADD COLUMN "period_month" DATE;
UPDATE "fg_stocks" SET "period_month" = date_trunc('month', now())::date;
ALTER TABLE "fg_stocks" ALTER COLUMN "period_month" SET NOT NULL;
ALTER TABLE "fg_stocks" DROP CONSTRAINT IF EXISTS "fg_stocks_fg_id_location_id_key";
ALTER TABLE "fg_stocks" ADD CONSTRAINT "fg_stock_period_unique" UNIQUE ("fg_id", "location_id", "period_month");
DROP INDEX IF EXISTS "fg_stocks_location_id_fg_id_idx";
CREATE INDEX "fg_stocks_period_month_location_id_fg_id_idx" ON "fg_stocks"("period_month", "location_id", "fg_id");
CREATE INDEX "fg_stocks_period_month_fg_id_idx" ON "fg_stocks"("period_month", "fg_id");

-- AlterTable: rm_stocks
ALTER TABLE "rm_stocks" ADD COLUMN "period_month" DATE;
UPDATE "rm_stocks" SET "period_month" = date_trunc('month', now())::date;
ALTER TABLE "rm_stocks" ALTER COLUMN "period_month" SET NOT NULL;
ALTER TABLE "rm_stocks" DROP CONSTRAINT IF EXISTS "rm_stocks_rm_id_location_id_key";
ALTER TABLE "rm_stocks" ADD CONSTRAINT "rm_stock_period_unique" UNIQUE ("rm_id", "location_id", "period_month");
DROP INDEX IF EXISTS "rm_stocks_location_id_rm_id_idx";
CREATE INDEX "rm_stocks_period_month_location_id_rm_id_idx" ON "rm_stocks"("period_month", "location_id", "rm_id");
CREATE INDEX "rm_stocks_period_month_rm_id_idx" ON "rm_stocks"("period_month", "rm_id");

-- AlterTable: stock_movements
ALTER TABLE "stock_movements" ADD COLUMN "period_month" DATE;
UPDATE "stock_movements" SET "period_month" = date_trunc('month', "created_at")::date;
ALTER TABLE "stock_movements" ALTER COLUMN "period_month" SET NOT NULL;
CREATE INDEX "stock_movements_entity_type_entity_id_period_month_idx" ON "stock_movements"("entity_type", "entity_id", "period_month");
