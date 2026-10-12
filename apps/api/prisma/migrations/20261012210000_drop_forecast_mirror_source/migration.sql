-- The PERCENTAGE engine gives Vials their own pool, so the mirror-source link
-- was removed from the contract, validation and UI (PR #94). Drop the orphaned
-- column together with its foreign key and index. Only this column is touched.
ALTER TABLE "finish_good_forecast_params" DROP CONSTRAINT "finish_good_forecast_params_mirror_source_fg_id_fkey";
DROP INDEX "finish_good_forecast_params_mirror_source_fg_id_idx";
ALTER TABLE "finish_good_forecast_params" DROP COLUMN "mirror_source_fg_id";
