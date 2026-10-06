-- Nullable for legacy records: historical percentages cannot be reconstructed from current master data.
-- AlterTable
ALTER TABLE "forecasts" ADD COLUMN     "distribution_percentage_snapshot" DECIMAL(5,2),
ADD COLUMN     "reference_distribution_percentage_snapshot" DECIMAL(5,2),
ADD COLUMN     "safety_percentage_snapshot" DECIMAL(5,2);
