-- CreateEnum
CREATE TYPE "QCPenyerahanStatus" AS ENUM ('DRAFT', 'POSTED', 'REVERSED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "QCAuditEventType" ADD VALUE 'PENYERAHAN_POSTED';
ALTER TYPE "QCAuditEventType" ADD VALUE 'PENYERAHAN_REVERSED';

-- AlterTable
ALTER TABLE "purchase_receipt_items" ADD COLUMN     "item_stock_movement_id" INTEGER;

-- AlterTable
ALTER TABLE "qc_issue_items" ADD COLUMN     "posting_group_id" UUID,
ADD COLUMN     "reverse_posting_group_id" UUID;

-- AlterTable
ALTER TABLE "qc_loan_settlements" ADD COLUMN     "posting_group_id" UUID;

-- CreateTable
CREATE TABLE "qc_penyerahan" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "penyerahan_number" VARCHAR(30),
    "status" "QCPenyerahanStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "incoming_id" UUID NOT NULL,
    "qc_warehouse_id" VARCHAR(255) NOT NULL,
    "destination_kind" "QCDestinationKind" NOT NULL,
    "destination_warehouse_id" VARCHAR(255),
    "submitted_by" VARCHAR(100),
    "submitted_by_id" VARCHAR(36),
    "submitted_at" TIMESTAMP(3),
    "reversed_by" VARCHAR(100),
    "reversed_by_id" VARCHAR(36),
    "reversed_at" TIMESTAMP(3),
    "reverse_reason" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "qc_penyerahan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "qc_penyerahan_lines" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "penyerahan_id" UUID NOT NULL,
    "lot_id" UUID NOT NULL,
    "qc_warehouse_id" VARCHAR(255) NOT NULL,
    "qty" DECIMAL(18,2),
    "posting_group_id" UUID,
    "reverse_posting_group_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "qc_penyerahan_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "qc_penyerahan_slug_key" ON "qc_penyerahan"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "qc_penyerahan_penyerahan_number_key" ON "qc_penyerahan"("penyerahan_number");

-- CreateIndex
CREATE INDEX "qc_penyerahan_status_created_at_idx" ON "qc_penyerahan"("status", "created_at");

-- CreateIndex
CREATE INDEX "qc_penyerahan_incoming_id_idx" ON "qc_penyerahan"("incoming_id");

-- CreateIndex
CREATE INDEX "qc_penyerahan_destination_warehouse_id_created_at_idx" ON "qc_penyerahan"("destination_warehouse_id", "created_at");

-- CreateIndex
CREATE INDEX "qc_penyerahan_created_at_idx" ON "qc_penyerahan"("created_at");

-- CreateIndex
CREATE INDEX "qc_penyerahan_penyerahan_number_trgm_idx" ON "qc_penyerahan" USING GIN ("penyerahan_number" gin_trgm_ops);

-- CreateIndex
CREATE UNIQUE INDEX "qc_penyerahan_id_qc_warehouse_id_key" ON "qc_penyerahan"("id", "qc_warehouse_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_penyerahan_one_draft_key" ON "qc_penyerahan"("incoming_id", "destination_kind") WHERE (status = 'DRAFT');

-- CreateIndex
CREATE UNIQUE INDEX "qc_penyerahan_lines_slug_key" ON "qc_penyerahan_lines"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "qc_penyerahan_lines_posting_group_id_key" ON "qc_penyerahan_lines"("posting_group_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_penyerahan_lines_reverse_posting_group_id_key" ON "qc_penyerahan_lines"("reverse_posting_group_id");

-- CreateIndex
CREATE INDEX "qc_penyerahan_lines_lot_id_idx" ON "qc_penyerahan_lines"("lot_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_penyerahan_lines_penyerahan_id_lot_id_key" ON "qc_penyerahan_lines"("penyerahan_id", "lot_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipt_items_item_stock_movement_id_key" ON "purchase_receipt_items"("item_stock_movement_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_issue_items_posting_group_id_key" ON "qc_issue_items"("posting_group_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_issue_items_reverse_posting_group_id_key" ON "qc_issue_items"("reverse_posting_group_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_loan_settlements_posting_group_id_key" ON "qc_loan_settlements"("posting_group_id");

-- AddForeignKey
ALTER TABLE "purchase_receipt_items" ADD CONSTRAINT "purchase_receipt_items_item_stock_movement_id_fkey" FOREIGN KEY ("item_stock_movement_id") REFERENCES "item_stock_movements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_penyerahan" ADD CONSTRAINT "qc_penyerahan_incoming_warehouse_fkey" FOREIGN KEY ("incoming_id", "qc_warehouse_id") REFERENCES "qc_incomings"("id", "qc_warehouse_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_penyerahan" ADD CONSTRAINT "qc_penyerahan_destination_warehouse_id_fkey" FOREIGN KEY ("destination_warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_penyerahan_lines" ADD CONSTRAINT "qc_penyerahan_lines_penyerahan_warehouse_fkey" FOREIGN KEY ("penyerahan_id", "qc_warehouse_id") REFERENCES "qc_penyerahan"("id", "qc_warehouse_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_penyerahan_lines" ADD CONSTRAINT "qc_penyerahan_lines_lot_warehouse_fkey" FOREIGN KEY ("lot_id", "qc_warehouse_id") REFERENCES "qc_lots"("id", "qc_warehouse_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written part (data.md: Penyerahan tables, state guard, delete guards, receipt link CHECK)
-- ===== Hand-written part of M2 20261215100000_qc_item_flow_penyerahan (po-qc-items data.md, S4-2) =====
-- Append after the generated part. Data-preserving: CHECKs, functions, and triggers only; no UPDATE, no DROP.
-- The new tables are empty and the new columns are NULL on every old row, so each CHECK passes on existing data.

-- Receipt link (data.md Models, S4-2 receipt row): a receipt row links at most one movement, old or item.
ALTER TABLE "purchase_receipt_items" ADD CONSTRAINT "purchase_receipt_items_movement_one_check"
    CHECK (num_nonnulls("stock_movement_id", "item_stock_movement_id") <= 1);

-- Penyerahan header (data.md Penyerahan tables, BR40, BR42, BR44).
ALTER TABLE "qc_penyerahan" ADD CONSTRAINT "qc_penyerahan_draft_check"
    CHECK (("status" = 'DRAFT') = ("penyerahan_number" IS NULL AND "destination_warehouse_id" IS NULL AND "submitted_at" IS NULL));
ALTER TABLE "qc_penyerahan" ADD CONSTRAINT "qc_penyerahan_submit_check"
    CHECK ("status" = 'DRAFT' OR ("submitted_by_id" IS NOT NULL AND "submitted_by" IS NOT NULL));
ALTER TABLE "qc_penyerahan" ADD CONSTRAINT "qc_penyerahan_reversal_check"
    CHECK (("status" = 'REVERSED') = ("reversed_at" IS NOT NULL AND "reverse_reason" IS NOT NULL AND "reversed_by_id" IS NOT NULL));
ALTER TABLE "qc_penyerahan" ADD CONSTRAINT "qc_penyerahan_warehouses_check"
    CHECK ("destination_warehouse_id" IS NULL OR "destination_warehouse_id" <> "qc_warehouse_id");
ALTER TABLE "qc_penyerahan" ADD CONSTRAINT "qc_penyerahan_version_check"
    CHECK ("version" > 0);

-- Penyerahan lines: a line has a quantity exactly when it has a posting group; a reversal needs a posting.
ALTER TABLE "qc_penyerahan_lines" ADD CONSTRAINT "qc_penyerahan_lines_qty_check"
    CHECK ("qty" IS NULL OR "qty" > 0);
ALTER TABLE "qc_penyerahan_lines" ADD CONSTRAINT "qc_penyerahan_lines_posting_check"
    CHECK (("qty" IS NULL) = ("posting_group_id" IS NULL));
ALTER TABLE "qc_penyerahan_lines" ADD CONSTRAINT "qc_penyerahan_lines_reverse_check"
    CHECK ("reverse_posting_group_id" IS NULL OR "posting_group_id" IS NOT NULL);

-- State guard (data.md Penyerahan state guard). A row CHECK cannot compare a line with its header, so a deferred
-- constraint trigger checks each header at COMMIT:
--   DRAFT: no line has qty, posting_group_id, or reverse_posting_group_id.
--   POSTED: at least one line; every line has qty and posting_group_id, and no reverse_posting_group_id.
--   REVERSED: at least one line; every line has posting_group_id and reverse_posting_group_id.
-- The check takes a transaction advisory lock on the header before it reads (L321), so a DRAFT sync and a submit of
-- the same header never check against each other's old state; read committed then shows the second check the
-- committed state. It refuses another isolation level and waits on no row lock while it holds the lock (L460).
-- A missing header returns at once: a DRAFT and its lines deleted in one transaction.
CREATE FUNCTION "qc_penyerahan_state_check"(p_penyerahan_id UUID) RETURNS void
LANGUAGE plpgsql VOLATILE AS $$
DECLARE
  header_status "QCPenyerahanStatus";
  line_count INTEGER;
  touched_count INTEGER;
  posted_count INTEGER;
  reversed_count INTEGER;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'qc_penyerahan_read_committed: a write of penyerahan % needs read committed, not %',
      p_penyerahan_id, current_setting('transaction_isolation')
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_penyerahan_read_committed';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('qc_penyerahan_state:' || p_penyerahan_id::text));
  SELECT p."status" INTO header_status FROM "qc_penyerahan" p WHERE p."id" = p_penyerahan_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  SELECT count(*)::INTEGER,
         (count(*) FILTER (WHERE l."qty" IS NOT NULL OR l."posting_group_id" IS NOT NULL
                              OR l."reverse_posting_group_id" IS NOT NULL))::INTEGER,
         (count(*) FILTER (WHERE l."qty" IS NOT NULL AND l."posting_group_id" IS NOT NULL
                              AND l."reverse_posting_group_id" IS NULL))::INTEGER,
         (count(*) FILTER (WHERE l."posting_group_id" IS NOT NULL
                              AND l."reverse_posting_group_id" IS NOT NULL))::INTEGER
    INTO line_count, touched_count, posted_count, reversed_count
    FROM "qc_penyerahan_lines" l
   WHERE l."penyerahan_id" = p_penyerahan_id;
  IF (header_status = 'DRAFT' AND touched_count > 0)
     OR (header_status = 'POSTED' AND (line_count = 0 OR posted_count <> line_count))
     OR (header_status = 'REVERSED' AND (line_count = 0 OR reversed_count <> line_count)) THEN
    RAISE EXCEPTION 'qc_penyerahan_state_guard: penyerahan % is % with % lines (% posted, % reversed, % with a posting field)',
      p_penyerahan_id, header_status, line_count, posted_count, reversed_count, touched_count
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_penyerahan_state_guard';
  END IF;
END;
$$;

CREATE FUNCTION "qc_penyerahan_state_guard_header"() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
BEGIN
  PERFORM "qc_penyerahan_state_check"(NEW."id");
  RETURN NULL;
END;
$$;

CREATE FUNCTION "qc_penyerahan_state_guard_line"() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    PERFORM "qc_penyerahan_state_check"(OLD."penyerahan_id");
  END IF;
  IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND NEW."penyerahan_id" <> OLD."penyerahan_id") THEN
    PERFORM "qc_penyerahan_state_check"(NEW."penyerahan_id");
  END IF;
  RETURN NULL;
END;
$$;

-- Header: a new row, and a status change (L236: no event for an update that keeps the status). PostgreSQL refuses
-- OLD in the WHEN clause of an INSERT trigger, so the insert and the status change are two triggers.
CREATE CONSTRAINT TRIGGER "qc_penyerahan_state_guard_insert"
AFTER INSERT ON "qc_penyerahan"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION "qc_penyerahan_state_guard_header"();

CREATE CONSTRAINT TRIGGER "qc_penyerahan_state_guard_status"
AFTER UPDATE OF "status" ON "qc_penyerahan"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
WHEN (OLD."status" IS DISTINCT FROM NEW."status")
EXECUTE FUNCTION "qc_penyerahan_state_guard_header"();

-- Lines: checks the header of NEW or OLD. penyerahan_id is in the column list so that a line cannot move between
-- headers without a check (no writer does it; backstop).
CREATE CONSTRAINT TRIGGER "qc_penyerahan_lines_state_guard"
AFTER INSERT OR DELETE OR UPDATE OF "penyerahan_id", "qty", "posting_group_id", "reverse_posting_group_id" ON "qc_penyerahan_lines"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION "qc_penyerahan_state_guard_line"();

-- Delete guard (D11): a POSTED or REVERSED Penyerahan is never deleted, so the line cascade never removes posted lines.
CREATE FUNCTION "qc_penyerahan_delete_guard_check"() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
BEGIN
  IF OLD."status" <> 'DRAFT' THEN
    RAISE EXCEPTION 'qc_penyerahan_delete_guard: penyerahan % is %; only a DRAFT is deleted',
      OLD."slug", OLD."status"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_penyerahan_delete_guard';
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER "qc_penyerahan_delete_guard"
BEFORE DELETE ON "qc_penyerahan"
FOR EACH ROW
EXECUTE FUNCTION "qc_penyerahan_delete_guard_check"();

-- PROPOSED (not in data.md, ARC decision): a posted line is never deleted on its own. The state guard does not see
-- it when other posted lines remain (POSTED with 2 lines, delete 1: still "every line posted"). A DRAFT line has no
-- posting group, so the DRAFT sync and the DRAFT cascade pass.
CREATE FUNCTION "qc_penyerahan_lines_delete_guard_check"() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
BEGIN
  IF OLD."posting_group_id" IS NOT NULL THEN
    RAISE EXCEPTION 'qc_penyerahan_lines_delete_guard: penyerahan line % is posted; only a DRAFT line is deleted',
      OLD."slug"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_penyerahan_lines_delete_guard';
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER "qc_penyerahan_lines_delete_guard"
BEFORE DELETE ON "qc_penyerahan_lines"
FOR EACH ROW
EXECUTE FUNCTION "qc_penyerahan_lines_delete_guard_check"();
