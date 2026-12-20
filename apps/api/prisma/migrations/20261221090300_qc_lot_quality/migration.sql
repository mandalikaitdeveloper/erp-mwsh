-- Quality slice of lot-inspection and lot-release (docs/modules/qc/lot-inspection/data.md and docs/modules/qc/lot-release/data.md
-- -> Migrations). No row is removed. The two fills at the end set only new columns. The API is stopped while it runs, because
-- the old code does not write the quality status. The four DROP INDEX lines that Prisma proposed are removed: those partial
-- indexes exist in SQL only (L014).

-- CreateEnum
CREATE TYPE "QCLotStockPlace" AS ENUM ('QC_WAREHOUSE', 'DESTINATION');

-- CreateEnum
CREATE TYPE "QCLotQualityStatus" AS ENUM ('HOLD', 'RELEASE', 'REJECT');

-- CreateEnum
CREATE TYPE "QCDecisionResult" AS ENUM ('DECIDED', 'HOLD');

-- CreateEnum
CREATE TYPE "QCDecisionRecommendation" AS ENUM ('ACCEPT', 'HOLD');

-- CreateEnum
CREATE TYPE "QCDefectSource" AS ENUM ('SAMPLE', 'SORTING');

-- AlterTable
ALTER TABLE "qc_attachments" ADD COLUMN     "decision_id" UUID;

-- AlterTable
ALTER TABLE "qc_decisions" ADD COLUMN     "ba_number" VARCHAR(30),
ADD COLUMN     "defect_qty" DECIMAL(18,2),
ADD COLUMN     "deviation_reason" VARCHAR(500),
ADD COLUMN     "held_qty" DECIMAL(18,2),
ADD COLUMN     "recommendation" "QCDecisionRecommendation",
ADD COLUMN     "result" "QCDecisionResult" NOT NULL DEFAULT 'DECIDED',
ADD COLUMN     "sample_decision_id" UUID,
ALTER COLUMN "posting_group_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "qc_issues" ADD COLUMN     "decision_id" UUID;

-- AlterTable
ALTER TABLE "qc_lots" ADD COLUMN     "quality_status" "QCLotQualityStatus",
ADD COLUMN     "stock_place" "QCLotStockPlace";

-- CreateTable
CREATE TABLE "qc_decision_defects" (
    "id" UUID NOT NULL,
    "decision_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "source" "QCDefectSource" NOT NULL,
    "defect_qty" DECIMAL(18,2) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,

    CONSTRAINT "qc_decision_defects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "qc_decision_defect_photos" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "defect_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "file_key" VARCHAR(255) NOT NULL,
    "original_name" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,

    CONSTRAINT "qc_decision_defect_photos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "qc_decision_defects_decision_id_position_key" ON "qc_decision_defects"("decision_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "qc_decision_defect_photos_slug_key" ON "qc_decision_defect_photos"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "qc_decision_defect_photos_defect_id_position_key" ON "qc_decision_defect_photos"("defect_id", "position");

-- CreateIndex
CREATE INDEX "qc_attachments_decision_id_deleted_at_idx" ON "qc_attachments"("decision_id", "deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "qc_decisions_ba_number_key" ON "qc_decisions"("ba_number");

-- CreateIndex
CREATE INDEX "qc_decisions_sample_decision_id_idx" ON "qc_decisions"("sample_decision_id");

-- CreateIndex
CREATE INDEX "qc_issues_decision_id_idx" ON "qc_issues"("decision_id");

-- CreateIndex
CREATE INDEX "qc_lots_handover_list_idx" ON "qc_lots"("quality_status") WHERE (stock_place = 'QC_WAREHOUSE' AND (quality_status = 'HOLD' OR (quality_status = 'RELEASE' AND good_qty > 0)));

-- AddForeignKey
ALTER TABLE "qc_decisions" ADD CONSTRAINT "qc_decisions_sample_decision_lot_fkey" FOREIGN KEY ("sample_decision_id", "lot_id") REFERENCES "qc_decisions"("id", "lot_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_issues" ADD CONSTRAINT "qc_issues_decision_id_fkey" FOREIGN KEY ("decision_id") REFERENCES "qc_decisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_attachments" ADD CONSTRAINT "qc_attachments_decision_id_fkey" FOREIGN KEY ("decision_id") REFERENCES "qc_decisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_decision_defects" ADD CONSTRAINT "qc_decision_defects_decision_id_fkey" FOREIGN KEY ("decision_id") REFERENCES "qc_decisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_decision_defect_photos" ADD CONSTRAINT "qc_decision_defect_photos_defect_id_fkey" FOREIGN KEY ("defect_id") REFERENCES "qc_decision_defects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The rules below are in this file only. schema.prisma cannot express a CHECK or a trigger (L261). A CHECK accepts a result of
-- NULL, so each rule tests an empty value itself (L131).
-- lot-inspection I12 (BR39, BR51): a HOLD moves no quantity and no stock. It keeps the held quantity and the number of its BA.
ALTER TABLE "qc_decisions" DROP CONSTRAINT "qc_decisions_quantity_check";
ALTER TABLE "qc_decisions" ADD CONSTRAINT "qc_decisions_quantity_check" CHECK (
  ("result" = 'DECIDED' AND "good_qty" >= 0 AND "reject_qty" >= 0 AND "good_qty" + "reject_qty" > 0
    AND "posting_group_id" IS NOT NULL AND "held_qty" IS NULL AND "ba_number" IS NULL)
  OR ("result" = 'HOLD' AND "good_qty" = 0 AND "reject_qty" = 0
    AND "posting_group_id" IS NULL AND "held_qty" IS NOT NULL AND "held_qty" > 0 AND "ba_number" IS NOT NULL)
);

-- I7 (BR38): the baris cacat are the reason of a REJECT. A decision from before this release keeps the present rule.
ALTER TABLE "qc_decisions" DROP CONSTRAINT "qc_decisions_reason_check";
ALTER TABLE "qc_decisions" ADD CONSTRAINT "qc_decisions_reason_check" CHECK (
  "reject_qty" = 0 OR "reason" IS NOT NULL OR "defect_qty" IS NOT NULL OR "sample_decision_id" IS NOT NULL
);

-- I5 (BR36, BR44): an own Jumlah cacat or the link to the decision that has it, not both. Only an own one gives a recommendation.
ALTER TABLE "qc_decisions" ADD CONSTRAINT "qc_decisions_defects_check" CHECK (
  ("defect_qty" IS NULL OR ("defect_qty" >= 0 AND "sample_decision_id" IS NULL))
  AND ("recommendation" IS NULL OR "defect_qty" IS NOT NULL)
  AND ("sample_decision_id" IS NULL OR "sample_decision_id" <> "id")
);

-- I12 (BR40, BR49): a HOLD that the system did not recommend has a typed reason, and a typed reason is not blank.
ALTER TABLE "qc_decisions" ADD CONSTRAINT "qc_decisions_deviation_reason_check" CHECK (
  ("deviation_reason" IS NULL OR "deviation_reason" ~ '[^[:space:]]')
  AND ("result" <> 'HOLD' OR "recommendation" IS NOT DISTINCT FROM 'HOLD' OR "deviation_reason" IS NOT NULL)
);

-- I8 (BR45).
ALTER TABLE "qc_decision_defects" ADD CONSTRAINT "qc_decision_defects_values_check" CHECK (
  "position" > 0 AND "defect_qty" > 0 AND "reason" ~ '[^[:space:]]'
);

-- I9 (BR45).
ALTER TABLE "qc_decision_defect_photos" ADD CONSTRAINT "qc_decision_defect_photos_values_check" CHECK (
  "position" > 0 AND "mime_type" IN ('image/jpeg', 'image/png', 'image/webp')
  AND "size_bytes" BETWEEN 1 AND 10485760 AND "sha256" ~ '^[0-9a-f]{64}$'
);

-- I10 (BR41, S13): the guard of the quantity slice (20261216074827_qc_lot_count) also protects these two tables.
CREATE TRIGGER "qc_decision_defects_frozen_guard"
BEFORE UPDATE OR DELETE ON "qc_decision_defects"
FOR EACH ROW EXECUTE FUNCTION "qc_inspection_lines_frozen_guard"();

CREATE TRIGGER "qc_decision_defect_photos_frozen_guard"
BEFORE UPDATE OR DELETE ON "qc_decision_defect_photos"
FOR EACH ROW EXECUTE FUNCTION "qc_inspection_lines_frozen_guard"();

-- I14 (BR52): a decision owns BA files only, and only a decision owns them.
ALTER TABLE "qc_attachments" DROP CONSTRAINT "qc_attachments_owner_check";
ALTER TABLE "qc_attachments" ADD CONSTRAINT "qc_attachments_owner_check" CHECK (
  ("owner_type" = 'INCOMING') = ("incoming_id" IS NOT NULL)
  AND ("owner_type" = 'ISSUE') = ("issue_id" IS NOT NULL)
  AND ("owner_type" = 'HANDOVER') = ("handover_id" IS NOT NULL)
  AND ("owner_type" = 'DECISION') = ("decision_id" IS NOT NULL)
);
ALTER TABLE "qc_attachments" DROP CONSTRAINT "qc_attachments_document_type_owner_check";
ALTER TABLE "qc_attachments" ADD CONSTRAINT "qc_attachments_document_type_owner_check" CHECK (
  ("owner_type" = 'DECISION') = ("document_type" = 'BERITA_ACARA')
  AND ("document_type" IN ('OTHER', 'BERITA_ACARA') OR "owner_type" = 'INCOMING')
);

-- lot-release I3 (BR17): nobody confirms the receipt of a Penyerahan in the system, so a posted document needs no receiver.
ALTER TABLE "qc_handovers" DROP CONSTRAINT "qc_handovers_receive_check";
ALTER TABLE "qc_handovers" ADD CONSTRAINT "qc_handovers_receive_check" CHECK (
  "status" NOT IN ('RECEIVED', 'REVERSED')
  OR ("received_at" IS NOT NULL AND "surrendered_by_id" IS NOT NULL AND "receive_posting_group_id" IS NOT NULL)
);

-- Fill 1 (lot-release BR5): the stock of a DIRECT lot is in its destination, and the stock of every other lot is in Gudang QC.
UPDATE "qc_lots" AS lot
SET "stock_place" = CASE WHEN incoming."coverage_rule" = 'DIRECT' THEN 'DESTINATION' ELSE 'QC_WAREHOUSE' END::"QCLotStockPlace"
FROM "qc_incomings" AS incoming
WHERE incoming."id" = lot."incoming_id";

-- Fill 2 (lot-release BR6): the status of each lot with an active decision. No HOLD exists yet. A lot that is partly REJECT and
-- partly undecided has no status.
UPDATE "qc_lots" AS lot
SET "quality_status" = CASE WHEN lot."reject_qty" = lot."accepted_qty" THEN 'REJECT' ELSE 'RELEASE' END::"QCLotQualityStatus"
FROM (
  SELECT decision."lot_id", SUM(decision."good_qty") AS good
  FROM "qc_decisions" AS decision
  WHERE NOT EXISTS (SELECT 1 FROM "qc_incoming_corrections" AS correction WHERE correction."decision_id" = decision."id")
  GROUP BY decision."lot_id"
) AS active
WHERE active."lot_id" = lot."id" AND lot."accepted_qty" > 0
  AND (lot."reject_qty" = lot."accepted_qty"
    OR (active.good > 0 AND lot."accepted_qty" > lot."hold_qty" + lot."reject_qty"));

-- I13 (BR50).
ALTER TABLE "qc_lots" ADD CONSTRAINT "qc_lots_quality_status_check" CHECK (
  "quality_status" IS NULL
  OR ("quality_status" = 'HOLD' AND "hold_qty" > 0)
  OR ("quality_status" = 'REJECT' AND "accepted_qty" > 0 AND "reject_qty" = "accepted_qty")
  OR ("quality_status" = 'RELEASE' AND "accepted_qty" > "hold_qty" + "reject_qty")
);

-- lot-release I6 (BR5): a lot of the direct flow has no Penyerahan. An empty place stays possible until every writer names it.
ALTER TABLE "qc_lots" ADD CONSTRAINT "qc_lots_stock_place_check" CHECK (
  "stock_place" IS NULL OR "stock_place" = 'QC_WAREHOUSE' OR "handed_over_qty" = 0
);
