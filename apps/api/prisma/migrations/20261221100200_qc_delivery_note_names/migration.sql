-- English names of the QC delivery note objects (docs/plans/2026-12-21-back-merge-qc-final-decision.md BR15, AC13).
-- Rename only: every row and value is kept. Prisma would generate DROP COLUMN and ADD COLUMN, so this file is written by hand (D13).
-- CHECK bodies, index definitions, and trigger WHEN and UPDATE OF lists follow the column and enum renames by themselves.
-- UI text stays Indonesian ("Surat Jalan", "SJ").

-- Columns.
ALTER TABLE "qc_incomings" RENAME COLUMN "sj_number" TO "delivery_note_number";
ALTER TABLE "qc_incomings" RENAME COLUMN "sj_date" TO "delivery_note_date";
ALTER TABLE "qc_incomings" RENAME COLUMN "sj_document_required" TO "delivery_note_document_required";
ALTER TABLE "qc_incoming_items" RENAME COLUMN "sj_qty" TO "delivery_note_qty";
ALTER TABLE "qc_counts" RENAME COLUMN "matches_sj" TO "matches_delivery_note";

-- Enum value.
ALTER TYPE "QCAttachmentDocumentType" RENAME VALUE 'SURAT_JALAN' TO 'DELIVERY_NOTE';

-- Indexes (Prisma `map` and the default index name of the date column).
ALTER INDEX "qc_incomings_sj_date_idx" RENAME TO "qc_incomings_delivery_note_date_idx";
ALTER INDEX "qc_incomings_sj_number_trgm_idx" RENAME TO "qc_incomings_delivery_note_number_trgm_idx";

-- Named NOT NULL constraints (PostgreSQL 18) and the CHECK that migration 20261221090800 dropped. Each exists only on some servers.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'qc_incomings_sj_document_required_not_null'
             AND conrelid = '"qc_incomings"'::regclass) THEN
    ALTER TABLE "qc_incomings" RENAME CONSTRAINT "qc_incomings_sj_document_required_not_null"
      TO "qc_incomings_delivery_note_document_required_not_null";
  END IF;
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'qc_incoming_items_sj_qty_not_null'
             AND conrelid = '"qc_incoming_items"'::regclass) THEN
    ALTER TABLE "qc_incoming_items" RENAME CONSTRAINT "qc_incoming_items_sj_qty_not_null"
      TO "qc_incoming_items_delivery_note_qty_not_null";
  END IF;
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'qc_counts_matches_sj_not_null'
             AND conrelid = '"qc_counts"'::regclass) THEN
    ALTER TABLE "qc_counts" RENAME CONSTRAINT "qc_counts_matches_sj_not_null"
      TO "qc_counts_matches_delivery_note_not_null";
  END IF;
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'qc_incomings_sj_after_receipt_check'
             AND conrelid = '"qc_incomings"'::regclass) THEN
    ALTER TABLE "qc_incomings" RENAME CONSTRAINT "qc_incomings_sj_after_receipt_check"
      TO "qc_incomings_delivery_note_after_receipt_check";
  END IF;
END
$$;

-- The arrival document check. The function keeps its oid, so the three constraint triggers keep pointing at it after the
-- rename. The body is then replaced: the body of 20261221090800_qc_receive_packing_list with the new names.
ALTER FUNCTION "qc_arrival_sj_document_check"() RENAME TO "qc_arrival_delivery_note_document_check";

CREATE OR REPLACE FUNCTION "qc_arrival_delivery_note_document_check"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  target_incoming_id UUID;
  required_flag BOOLEAN;
  current_status "QCIncomingStatus";
  document_ok BOOLEAN;
  required_set TEXT;
BEGIN
  IF TG_TABLE_NAME = 'qc_incomings' THEN
    IF TG_OP = 'UPDATE' AND OLD."delivery_note_document_required" AND NOT NEW."delivery_note_document_required" THEN
      RAISE EXCEPTION 'qc_arrival_delivery_note_document: delivery_note_document_required of arrival % cannot go back to false', NEW."id"
        USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_arrival_delivery_note_document';
    END IF;
    target_incoming_id := NEW."id";
  ELSE
    -- qc_attachments: an update or a delete can remove the last active file.
    target_incoming_id := OLD."incoming_id";
    IF target_incoming_id IS NULL THEN
      RETURN NULL;
    END IF;
  END IF;

  SELECT "delivery_note_document_required", "status" INTO required_flag, current_status
  FROM "qc_incomings" WHERE "id" = target_incoming_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF required_flag THEN
    IF current_status IN ('AWAITING_RECEIPT', 'CANCELLED') THEN
      required_set := 'DELIVERY_NOTE or PACKING_LIST';
      SELECT EXISTS (
        SELECT 1 FROM "qc_attachments"
        WHERE "incoming_id" = target_incoming_id
          AND "document_type" IN ('DELIVERY_NOTE', 'PACKING_LIST')
          AND "deleted_at" IS NULL
      ) INTO document_ok;
    ELSE
      required_set := 'PACKING_LIST';
      SELECT EXISTS (
        SELECT 1 FROM "qc_attachments"
        WHERE "incoming_id" = target_incoming_id
          AND "document_type" = 'PACKING_LIST'
          AND "deleted_at" IS NULL
      ) INTO document_ok;
      -- An arrival that was received before this rule can have a Surat Jalan only. A change of its files keeps the old rule.
      -- OLD has no document_type on qc_incomings, so the two conditions stay in separate statements.
      IF NOT document_ok AND TG_TABLE_NAME = 'qc_attachments' THEN
        IF OLD."document_type" = 'DELIVERY_NOTE' AND NOT EXISTS (
          SELECT 1 FROM "qc_attachments" WHERE "incoming_id" = target_incoming_id AND "document_type" = 'PACKING_LIST'
        ) THEN
          required_set := 'DELIVERY_NOTE';
          SELECT EXISTS (
            SELECT 1 FROM "qc_attachments"
            WHERE "incoming_id" = target_incoming_id
              AND "document_type" = 'DELIVERY_NOTE'
              AND "deleted_at" IS NULL
          ) INTO document_ok;
        END IF;
      END IF;
    END IF;
    IF NOT document_ok THEN
      RAISE EXCEPTION 'qc_arrival_delivery_note_document: arrival % needs at least one active % file', target_incoming_id, required_set
        USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_arrival_delivery_note_document';
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

-- Constraint triggers. ALTER TRIGGER ... RENAME renames only the pg_trigger row: the pg_constraint row of a constraint
-- trigger keeps the old name. So each trigger is dropped and created again under the new name; the definitions are the
-- ones of the catalog before this migration, with the new column and enum names.
DROP TRIGGER "qc_arrival_sj_document_incoming_insert" ON "qc_incomings";
DROP TRIGGER "qc_arrival_sj_document_incoming_update" ON "qc_incomings";
DROP TRIGGER "qc_arrival_sj_document_attachment" ON "qc_attachments";

CREATE CONSTRAINT TRIGGER "qc_arrival_delivery_note_document_incoming_insert"
  AFTER INSERT ON "qc_incomings"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW."delivery_note_document_required")
  EXECUTE FUNCTION "qc_arrival_delivery_note_document_check"();

CREATE CONSTRAINT TRIGGER "qc_arrival_delivery_note_document_incoming_update"
  AFTER UPDATE OF "delivery_note_document_required", "status" ON "qc_incomings"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (
    (OLD."delivery_note_document_required" OR NEW."delivery_note_document_required")
    AND (
      OLD."delivery_note_document_required" IS DISTINCT FROM NEW."delivery_note_document_required"
      OR (OLD."status" = 'AWAITING_RECEIPT' AND NEW."status" NOT IN ('AWAITING_RECEIPT', 'CANCELLED'))
    )
  )
  EXECUTE FUNCTION "qc_arrival_delivery_note_document_check"();

CREATE CONSTRAINT TRIGGER "qc_arrival_delivery_note_document_attachment"
  AFTER DELETE OR UPDATE OF "document_type", "deleted_at", "incoming_id" ON "qc_attachments"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (
    OLD."document_type" IN ('DELIVERY_NOTE', 'PACKING_LIST') AND OLD."deleted_at" IS NULL AND OLD."incoming_id" IS NOT NULL
  )
  EXECUTE FUNCTION "qc_arrival_delivery_note_document_check"();
