/*
  Warnings:

  - You are about to drop the column `is_others` on the `forecast_groups` table. All the data in the column will be lost.

*/
-- DropIndex
DROP INDEX "forecast_groups_is_others_updated_at_idx";

-- AlterTable
ALTER TABLE "finish_goods" ADD COLUMN     "is_others" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "forecast_groups" DROP COLUMN "is_others";

-- CreateIndex
CREATE INDEX "finish_goods_is_others_deleted_at_idx" ON "finish_goods"("is_others", "deleted_at");
