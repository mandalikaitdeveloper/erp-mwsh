ALTER TABLE "raw_materials" RENAME COLUMN "is_can_forecast" TO "is_others";

ALTER INDEX "raw_materials_is_can_forecast_deleted_at_idx" RENAME TO "raw_materials_is_others_deleted_at_idx";
