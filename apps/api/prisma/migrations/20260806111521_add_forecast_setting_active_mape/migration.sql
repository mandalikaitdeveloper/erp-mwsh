-- CreateEnum
CREATE TYPE "ForecastAutoMetric" AS ENUM ('MAE', 'MAPE');

-- AlterTable
ALTER TABLE "forecast_settings" ADD COLUMN     "auto_mape_threshold" DECIMAL(7,2),
ADD COLUMN     "auto_selection_metric" "ForecastAutoMetric" NOT NULL DEFAULT 'MAE',
ADD COLUMN     "fg_forecast_active" BOOLEAN NOT NULL DEFAULT true;
