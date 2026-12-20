-- The boxes of a lot as the Packing List states them (docs/modules/qc/final-decision/data.md -> Migrations). A new table only:
-- it changes no row, and a lot that was received before has no lines.

-- CreateTable
CREATE TABLE "qc_lot_box_lines" (
    "id" UUID NOT NULL,
    "lot_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "box_content_qty" DECIMAL(18,2) NOT NULL,
    "box_count" INTEGER NOT NULL,

    CONSTRAINT "qc_lot_box_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "qc_lot_box_lines_lot_id_position_key" ON "qc_lot_box_lines"("lot_id", "position");

-- AddForeignKey
ALTER TABLE "qc_lot_box_lines" ADD CONSTRAINT "qc_lot_box_lines_lot_id_fkey" FOREIGN KEY ("lot_id") REFERENCES "qc_lots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The rule below is in this file only. schema.prisma cannot express a CHECK (L261).
ALTER TABLE "qc_lot_box_lines" ADD CONSTRAINT "qc_lot_box_lines_values_check" CHECK ("position" > 0 AND "box_content_qty" > 0 AND "box_count" > 0);

-- I6 (S13): a saved line never changes, as the lines of a count.
CREATE TRIGGER "qc_lot_box_lines_frozen_guard"
BEFORE UPDATE OR DELETE ON "qc_lot_box_lines"
FOR EACH ROW EXECUTE FUNCTION "qc_inspection_lines_frozen_guard"();
