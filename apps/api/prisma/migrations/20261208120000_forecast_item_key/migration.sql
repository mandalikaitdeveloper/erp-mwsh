-- S8 Forecast FG on items: item key on the three forecast tables (ADR 0029).
--
-- Purpose: forecasts, finish_good_forecast_params, and fg_safety_stocks get a nullable item_id and item_type.
-- An FG item owns a row through (item_id, item_type) -> items (id, type). An old FG row keeps fg_id.
--
-- Data-preserving (BR4, AC6): the migration has no UPDATE, INSERT, or DELETE and drops no data.
-- Every old row keeps its values. Its item_id and item_type stay NULL. The old rows pass all three CHECKs.
--
-- Hand-written CHECKs (D13): Prisma cannot declare them. The schema comments name them.
--   <t>_owner_check      exactly one owner per row: fg_id or item_id.
--   <t>_item_pair_check  item_id and item_type are set together or empty together.
--   <t>_item_type_check  only an FG item owns a row.

-- AlterTable
ALTER TABLE "fg_safety_stocks" ADD COLUMN     "item_id" VARCHAR(36),
ADD COLUMN     "item_type" "ItemType",
ALTER COLUMN "fg_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "finish_good_forecast_params" DROP CONSTRAINT "finish_good_forecast_params_pkey",
ADD COLUMN     "id" SERIAL NOT NULL,
ADD COLUMN     "item_id" VARCHAR(36),
ADD COLUMN     "item_type" "ItemType",
ALTER COLUMN "fg_id" DROP NOT NULL,
ADD CONSTRAINT "finish_good_forecast_params_pkey" PRIMARY KEY ("id");

-- AlterTable
ALTER TABLE "forecasts" ADD COLUMN     "item_id" VARCHAR(36),
ADD COLUMN     "item_type" "ItemType",
ALTER COLUMN "fg_id" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "fg_safety_stocks_item_id_month_year_key" ON "fg_safety_stocks"("item_id", "month", "year");

-- CreateIndex
CREATE UNIQUE INDEX "finish_good_forecast_params_fg_id_key" ON "finish_good_forecast_params"("fg_id");

-- CreateIndex
CREATE UNIQUE INDEX "finish_good_forecast_params_item_id_key" ON "finish_good_forecast_params"("item_id");

-- CreateIndex
CREATE UNIQUE INDEX "forecasts_item_id_month_year_key" ON "forecasts"("item_id", "month", "year");

-- AddForeignKey
ALTER TABLE "finish_good_forecast_params" ADD CONSTRAINT "finish_good_forecast_params_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "forecasts" ADD CONSTRAINT "forecasts_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "fg_safety_stocks" ADD CONSTRAINT "fg_safety_stocks_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddCheck (hand-written, D13): finish_good_forecast_params
ALTER TABLE "finish_good_forecast_params" ADD CONSTRAINT "fg_forecast_params_owner_check" CHECK (num_nonnulls("fg_id", "item_id") = 1);
ALTER TABLE "finish_good_forecast_params" ADD CONSTRAINT "fg_forecast_params_item_pair_check" CHECK (("item_id" IS NULL) = ("item_type" IS NULL));
ALTER TABLE "finish_good_forecast_params" ADD CONSTRAINT "fg_forecast_params_item_type_check" CHECK ("item_type" IS NULL OR "item_type" = 'FG');

-- AddCheck (hand-written, D13): forecasts
ALTER TABLE "forecasts" ADD CONSTRAINT "forecasts_owner_check" CHECK (num_nonnulls("fg_id", "item_id") = 1);
ALTER TABLE "forecasts" ADD CONSTRAINT "forecasts_item_pair_check" CHECK (("item_id" IS NULL) = ("item_type" IS NULL));
ALTER TABLE "forecasts" ADD CONSTRAINT "forecasts_item_type_check" CHECK ("item_type" IS NULL OR "item_type" = 'FG');

-- AddCheck (hand-written, D13): fg_safety_stocks
ALTER TABLE "fg_safety_stocks" ADD CONSTRAINT "fg_safety_stocks_owner_check" CHECK (num_nonnulls("fg_id", "item_id") = 1);
ALTER TABLE "fg_safety_stocks" ADD CONSTRAINT "fg_safety_stocks_item_pair_check" CHECK (("item_id" IS NULL) = ("item_type" IS NULL));
ALTER TABLE "fg_safety_stocks" ADD CONSTRAINT "fg_safety_stocks_item_type_check" CHECK ("item_type" IS NULL OR "item_type" = 'FG');
