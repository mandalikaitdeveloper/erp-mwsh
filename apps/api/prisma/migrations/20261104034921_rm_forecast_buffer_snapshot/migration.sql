-- AlterTable
ALTER TABLE "rm_forecasts" ADD COLUMN     "buffer_percentage_snapshot" DECIMAL(5,2);

-- Snapshot is NULL (no buffer applied) or within the same bounds as rm_forecast_buffers.percentage.
ALTER TABLE "rm_forecasts"
    ADD CONSTRAINT "rm_forecasts_buffer_percentage_snapshot_check"
    CHECK ("buffer_percentage_snapshot" IS NULL OR ("buffer_percentage_snapshot" > 0 AND "buffer_percentage_snapshot" <= 999.99));
