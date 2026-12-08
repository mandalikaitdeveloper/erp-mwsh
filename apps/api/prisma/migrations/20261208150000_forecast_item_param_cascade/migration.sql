-- Forecast parameter row follows its item (docs/modules/forecast/fg-items/data.md).
-- Why: the parameter row is item configuration. ON DELETE RESTRICT blocked item deletes.
-- Data-preserving: only the delete rule of one foreign key changes. No row changes.
-- The forecasts FK keeps RESTRICT, so an item with forecast rows stays protected.

-- DropForeignKey
ALTER TABLE "finish_good_forecast_params" DROP CONSTRAINT "finish_good_forecast_params_item_id_item_type_fkey";

-- AddForeignKey
ALTER TABLE "finish_good_forecast_params" ADD CONSTRAINT "finish_good_forecast_params_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE CASCADE ON UPDATE RESTRICT;
