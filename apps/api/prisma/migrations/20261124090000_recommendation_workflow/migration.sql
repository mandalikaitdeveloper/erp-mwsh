-- CreateEnum
CREATE TYPE "RecommendationSignOffRole" AS ENUM ('MAKER', 'APPROVER');

-- DropIndex
DROP INDEX "recommendation_sign_offs_discontinue_active_key";

-- DropIndex
DROP INDEX "recommendation_sign_offs_prodev_active_key";

-- DropIndex
DROP INDEX "recommendation_sign_offs_rm_group_active_key";

-- AlterTable
ALTER TABLE "recommendation_sign_offs" ADD COLUMN     "role" "RecommendationSignOffRole" NOT NULL DEFAULT 'MAKER';

-- CreateTable
CREATE TABLE "recommendation_release_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "released_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "recommendation_release_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "recommendation_sign_offs_rm_group_active_key" ON "recommendation_sign_offs"("planning_group", "year", "month", "role") WHERE (scope = 'RM_GROUP' AND ended_at IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "recommendation_sign_offs_prodev_active_key" ON "recommendation_sign_offs"("prodev_projection_id", "year", "month", "role") WHERE (scope = 'PRODEV' AND ended_at IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "recommendation_sign_offs_discontinue_active_key" ON "recommendation_sign_offs"("year", "month", "role") WHERE (scope = 'DISCONTINUE' AND ended_at IS NULL);

-- AddCheck: only a maker sign-off ends as stale; an approver sign-off ends by a revoke (BR21, BR26).
ALTER TABLE "recommendation_sign_offs" ADD CONSTRAINT "recommendation_sign_offs_end_reason_role_check"
  CHECK (end_reason IS DISTINCT FROM 'REPLACED_STALE' OR role = 'MAKER');

-- AddCheck: the release setting is a one-row table.
ALTER TABLE "recommendation_release_settings" ADD CONSTRAINT "recommendation_release_settings_one_row_check"
  CHECK (id = 1);

-- Seed the one row. released_at is a UTC wall time like every TIMESTAMP(3) column; plain NOW() would store the session zone (BR30).
INSERT INTO "recommendation_release_settings" ("id", "released_at") VALUES (1, NOW() AT TIME ZONE 'UTC');

