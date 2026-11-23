-- CreateEnum
CREATE TYPE "RecommendationSignOffScope" AS ENUM ('RM_GROUP', 'PRODEV', 'DISCONTINUE');

-- CreateEnum
CREATE TYPE "RecommendationSignOffEndReason" AS ENUM ('REVOKED', 'REPLACED_STALE');

-- AlterTable
ALTER TABLE "rm_work_orders" ADD COLUMN     "approved_by_name" VARCHAR(200),
ADD COLUMN     "approved_signature_id" TEXT;

-- CreateTable
CREATE TABLE "recommendation_sign_offs" (
    "id" TEXT NOT NULL,
    "scope" "RecommendationSignOffScope" NOT NULL,
    "month" SMALLINT NOT NULL,
    "year" SMALLINT NOT NULL,
    "planning_group" "RmPlanningGroup",
    "prodev_projection_id" VARCHAR(36),
    "fingerprint" VARCHAR(64) NOT NULL,
    "signer_account_id" TEXT NOT NULL,
    "signer_email" VARCHAR(100) NOT NULL,
    "signer_name" VARCHAR(200) NOT NULL,
    "user_signature_id" TEXT,
    "signed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMP(3),
    "ended_by" VARCHAR(100),
    "end_reason" "RecommendationSignOffEndReason",

    CONSTRAINT "recommendation_sign_offs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "recommendation_sign_offs_scope_year_month_idx" ON "recommendation_sign_offs"("scope", "year", "month");

-- CreateIndex
CREATE INDEX "recommendation_sign_offs_prodev_projection_id_idx" ON "recommendation_sign_offs"("prodev_projection_id");

-- CreateIndex
CREATE INDEX "recommendation_sign_offs_user_signature_id_idx" ON "recommendation_sign_offs"("user_signature_id");

-- CreateIndex
CREATE UNIQUE INDEX "recommendation_sign_offs_rm_group_active_key" ON "recommendation_sign_offs"("planning_group", "year", "month") WHERE (scope = 'RM_GROUP' AND ended_at IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "recommendation_sign_offs_prodev_active_key" ON "recommendation_sign_offs"("prodev_projection_id", "year", "month") WHERE (scope = 'PRODEV' AND ended_at IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "recommendation_sign_offs_discontinue_active_key" ON "recommendation_sign_offs"("year", "month") WHERE (scope = 'DISCONTINUE' AND ended_at IS NULL);

-- CreateIndex
CREATE INDEX "rm_work_orders_approved_signature_id_idx" ON "rm_work_orders"("approved_signature_id");

-- AddForeignKey
ALTER TABLE "rm_work_orders" ADD CONSTRAINT "rm_work_orders_approved_signature_id_fkey" FOREIGN KEY ("approved_signature_id") REFERENCES "user_signatures"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recommendation_sign_offs" ADD CONSTRAINT "recommendation_sign_offs_prodev_projection_id_fkey" FOREIGN KEY ("prodev_projection_id") REFERENCES "prodev_projections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recommendation_sign_offs" ADD CONSTRAINT "recommendation_sign_offs_user_signature_id_fkey" FOREIGN KEY ("user_signature_id") REFERENCES "user_signatures"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddCheck: one scope, one unit shape (data.md -> Data rules)
ALTER TABLE "recommendation_sign_offs" ADD CONSTRAINT "recommendation_sign_offs_scope_shape_check" CHECK (
    (scope = 'RM_GROUP' AND planning_group IS NOT NULL AND prodev_projection_id IS NULL)
    OR (scope = 'PRODEV' AND prodev_projection_id IS NOT NULL AND planning_group IS NULL)
    OR (scope = 'DISCONTINUE' AND planning_group IS NULL AND prodev_projection_id IS NULL)
);

-- AddCheck: the three end columns are all null or all set
ALTER TABLE "recommendation_sign_offs" ADD CONSTRAINT "recommendation_sign_offs_end_check" CHECK (
    (ended_at IS NULL AND ended_by IS NULL AND end_reason IS NULL)
    OR (ended_at IS NOT NULL AND ended_by IS NOT NULL AND end_reason IS NOT NULL)
);

-- AddCheck: period range, as rm_planning_notes
ALTER TABLE "recommendation_sign_offs" ADD CONSTRAINT "recommendation_sign_offs_month_check" CHECK (month BETWEEN 1 AND 12);
ALTER TABLE "recommendation_sign_offs" ADD CONSTRAINT "recommendation_sign_offs_year_check" CHECK (year BETWEEN 2000 AND 2100);

-- AddCheck: a DRAFT Work Order carries no approval snapshot (BR13); old APPROVED rows keep null columns (BR14)
ALTER TABLE "rm_work_orders" ADD CONSTRAINT "rm_work_orders_approval_snapshot_check" CHECK (
    status <> 'DRAFT' OR (approved_signature_id IS NULL AND approved_by_name IS NULL)
);
