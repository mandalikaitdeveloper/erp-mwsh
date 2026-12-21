-- QC count from boxes (docs/modules/qc/lot-inspection/data.md → Migrations, quantity slice). It only adds or relaxes, so the
-- old API can run while it is applied. No row changes. The four DROP INDEX lines that Prisma proposed are removed: those
-- partial indexes exist in SQL only (L014).

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "count_id" UUID,
ALTER COLUMN "payment_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "qc_counts" ADD COLUMN     "minimum_opened_box_count" INTEGER,
ADD COLUMN     "opened_box_count" INTEGER,
ADD COLUMN     "opened_box_reason" VARCHAR(500);

-- CreateTable
CREATE TABLE "qc_count_box_lines" (
    "id" UUID NOT NULL,
    "count_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "box_content_qty" DECIMAL(18,2) NOT NULL,
    "box_count" INTEGER NOT NULL,
    "remainder_qty" DECIMAL(18,2),

    CONSTRAINT "qc_count_box_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "qc_count_box_findings" (
    "id" UUID NOT NULL,
    "line_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "box_count" INTEGER NOT NULL,
    "content_qty" DECIMAL(18,2) NOT NULL,
    "tolerance_qty" DECIMAL(18,4),
    "is_remainder_box" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "qc_count_box_findings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "qc_count_box_lines_count_id_position_key" ON "qc_count_box_lines"("count_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "qc_count_box_findings_line_id_position_key" ON "qc_count_box_findings"("line_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "qc_count_box_findings_one_remainder_per_line" ON "qc_count_box_findings"("line_id") WHERE (is_remainder_box);

-- CreateIndex
CREATE INDEX "notifications_count_id_idx" ON "notifications"("count_id");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_account_id_count_id_key" ON "notifications"("account_id", "count_id");

-- AddForeignKey
ALTER TABLE "qc_count_box_lines" ADD CONSTRAINT "qc_count_box_lines_count_id_fkey" FOREIGN KEY ("count_id") REFERENCES "qc_counts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_count_box_findings" ADD CONSTRAINT "qc_count_box_findings_line_id_fkey" FOREIGN KEY ("line_id") REFERENCES "qc_count_box_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_count_id_fkey" FOREIGN KEY ("count_id") REFERENCES "qc_counts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The rules below are in this file only. schema.prisma cannot express a CHECK or a trigger (L261).
-- I1 (BR10): a count from before this release has none of the three values. A new count has both numbers, and fewer opened
-- boxes than the minimum need a reason that is not blank (L131).
ALTER TABLE "qc_counts" ADD CONSTRAINT "qc_counts_opened_boxes_check" CHECK (
  ("opened_box_count" IS NULL AND "minimum_opened_box_count" IS NULL AND "opened_box_reason" IS NULL)
  OR (
    "opened_box_count" IS NOT NULL AND "minimum_opened_box_count" IS NOT NULL
    AND "opened_box_count" >= 0 AND "minimum_opened_box_count" >= 0
    AND ("opened_box_count" >= "minimum_opened_box_count"
      OR ("opened_box_reason" IS NOT NULL AND "opened_box_reason" ~ '[^[:space:]]'))
  )
);

-- I2 (BR12): the lines of a new count explain its difference. A count without opened boxes keeps the rule of 20261123100000.
ALTER TABLE "qc_counts" DROP CONSTRAINT "qc_counts_reason_check";
ALTER TABLE "qc_counts" ADD CONSTRAINT "qc_counts_reason_check" CHECK (
  ("matches_sj" AND "actual_qty" = "expected_qty")
  OR (NOT "matches_sj" AND ("reason" IS NOT NULL OR "actual_qty" = "expected_qty" OR "opened_box_count" IS NOT NULL))
);

-- I3 (BR1, BR5).
ALTER TABLE "qc_count_box_lines" ADD CONSTRAINT "qc_count_box_lines_values_check" CHECK (
  "position" > 0 AND "box_content_qty" > 0 AND "box_count" >= 0
  AND ("remainder_qty" IS NULL OR ("remainder_qty" > 0 AND "remainder_qty" < "box_content_qty" AND "box_count" >= 1))
);

-- I4 (BR3, BR16): a weighed row has a T and one box, and only a weighed row can be the box sisa.
ALTER TABLE "qc_count_box_findings" ADD CONSTRAINT "qc_count_box_findings_values_check" CHECK (
  "position" > 0 AND "box_count" >= 1 AND "content_qty" >= 0
  AND ("tolerance_qty" IS NULL OR ("tolerance_qty" > 0 AND "box_count" = 1))
  AND (NOT "is_remainder_box" OR "tolerance_qty" IS NOT NULL)
);

-- I11 (BR34): a notification has exactly the source of its type.
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_source_check" CHECK (
  ("type" = 'PO_PAYMENT_RECORDED' AND "payment_id" IS NOT NULL AND "count_id" IS NULL)
  OR ("type" = 'QC_COUNT_DIFFERENCE' AND "count_id" IS NOT NULL AND "payment_id" IS NULL)
);

-- I10 (BR13, S13): a saved line never changes. The quality slice puts this guard on its two tables too.
CREATE FUNCTION "qc_inspection_lines_frozen_guard"() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
BEGIN
  RAISE EXCEPTION 'qc_inspection_lines_frozen: row % of % refuses %', OLD."id", TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_inspection_lines_frozen';
END;
$$;

CREATE TRIGGER "qc_count_box_lines_frozen_guard"
BEFORE UPDATE OR DELETE ON "qc_count_box_lines"
FOR EACH ROW EXECUTE FUNCTION "qc_inspection_lines_frozen_guard"();

CREATE TRIGGER "qc_count_box_findings_frozen_guard"
BEFORE UPDATE OR DELETE ON "qc_count_box_findings"
FOR EACH ROW EXECUTE FUNCTION "qc_inspection_lines_frozen_guard"();
