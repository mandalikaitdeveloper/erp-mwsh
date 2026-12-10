-- AlterTable
ALTER TABLE "qc_incomings" ALTER COLUMN "sj_number" DROP NOT NULL,
ALTER COLUMN "sj_date" DROP NOT NULL;

-- Arrival document with an optional SJ (docs/modules/qc/arrival-document/data.md -> Invariants, Trigger change).
-- Prisma cannot express the CHECK or the constraint triggers below, so schema.prisma does not show them.
-- No row is updated: every existing row has both values, so the CHECK validates at once.

-- I1: an incoming past the receive has an SJ number and an SJ date (BR3).
ALTER TABLE "qc_incomings" ADD CONSTRAINT "qc_incomings_sj_after_receipt_check"
  CHECK ("status" IN ('AWAITING_RECEIPT', 'CANCELLED') OR ("sj_number" IS NOT NULL AND "sj_date" IS NOT NULL));

-- I2, I3, I4: an arrival with sj_document_required = true keeps an active SJ file. The required set is
-- SURAT_JALAN or PACKING_LIST in AWAITING_RECEIPT and CANCELLED, SURAT_JALAN in every other status.
-- The function reads status and sj_document_required from the table, not from NEW: a deferred event runs at
-- commit, after later updates of the same row. sj_document_required never goes from true to false.
CREATE OR REPLACE FUNCTION "qc_arrival_sj_document_check"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  target_incoming_id UUID;
  required_flag BOOLEAN;
  current_status "QCIncomingStatus";
  document_ok BOOLEAN;
  required_set TEXT;
BEGIN
  IF TG_TABLE_NAME = 'qc_incomings' THEN
    IF TG_OP = 'UPDATE' AND OLD."sj_document_required" AND NOT NEW."sj_document_required" THEN
      RAISE EXCEPTION 'qc_arrival_sj_document: sj_document_required of arrival % cannot go back to false', NEW."id"
        USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_arrival_sj_document';
    END IF;
    target_incoming_id := NEW."id";
  ELSE
    -- qc_attachments: an update or a delete can remove the last active SJ file.
    target_incoming_id := OLD."incoming_id";
    IF target_incoming_id IS NULL THEN
      RETURN NULL;
    END IF;
  END IF;

  SELECT "sj_document_required", "status" INTO required_flag, current_status
  FROM "qc_incomings" WHERE "id" = target_incoming_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF required_flag THEN
    IF current_status IN ('AWAITING_RECEIPT', 'CANCELLED') THEN
      required_set := 'SURAT_JALAN or PACKING_LIST';
      SELECT EXISTS (
        SELECT 1 FROM "qc_attachments"
        WHERE "incoming_id" = target_incoming_id
          AND "document_type" IN ('SURAT_JALAN', 'PACKING_LIST')
          AND "deleted_at" IS NULL
      ) INTO document_ok;
    ELSE
      required_set := 'SURAT_JALAN';
      SELECT EXISTS (
        SELECT 1 FROM "qc_attachments"
        WHERE "incoming_id" = target_incoming_id
          AND "document_type" = 'SURAT_JALAN'
          AND "deleted_at" IS NULL
      ) INTO document_ok;
    END IF;
    IF NOT document_ok THEN
      RAISE EXCEPTION 'qc_arrival_sj_document: arrival % needs at least one active % file', target_incoming_id, required_set
        USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_arrival_sj_document';
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

-- The insert trigger stays as it is (WHEN NEW.sj_document_required).
-- Incoming update: only a flag change or the receive (AWAITING_RECEIPT to a status past receipt) queues an event.
DROP TRIGGER "qc_arrival_sj_document_incoming_update" ON "qc_incomings";
CREATE CONSTRAINT TRIGGER "qc_arrival_sj_document_incoming_update"
AFTER UPDATE OF "sj_document_required", "status" ON "qc_incomings"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW WHEN (
  (OLD."sj_document_required" OR NEW."sj_document_required")
  AND (
    OLD."sj_document_required" IS DISTINCT FROM NEW."sj_document_required"
    OR (OLD."status" = 'AWAITING_RECEIPT' AND NEW."status" NOT IN ('AWAITING_RECEIPT', 'CANCELLED'))
  )
)
EXECUTE FUNCTION "qc_arrival_sj_document_check"();

-- Attachment: an active SURAT_JALAN or PACKING_LIST file of an arrival can be the last one. The function reads OLD only.
DROP TRIGGER "qc_arrival_sj_document_attachment" ON "qc_attachments";
CREATE CONSTRAINT TRIGGER "qc_arrival_sj_document_attachment"
AFTER UPDATE OF "document_type", "deleted_at", "incoming_id" OR DELETE ON "qc_attachments"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW WHEN (
  OLD."document_type" IN ('SURAT_JALAN', 'PACKING_LIST') AND OLD."deleted_at" IS NULL AND OLD."incoming_id" IS NOT NULL
)
EXECUTE FUNCTION "qc_arrival_sj_document_check"();
