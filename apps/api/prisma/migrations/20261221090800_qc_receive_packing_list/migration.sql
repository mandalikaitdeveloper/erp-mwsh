-- Terima Fisik needs a Packing List file, and the Surat Jalan is optional (docs/modules/qc/final-decision/README.md BR24).
-- It changes no row. An arrival that was received before with a Surat Jalan only stays valid (data.md I8).

-- The SJ number and the SJ date can stay empty after the receive. schema.prisma never held this CHECK (L261).
ALTER TABLE "qc_incomings" DROP CONSTRAINT "qc_incomings_sj_after_receipt_check";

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
    -- qc_attachments: an update or a delete can remove the last active file.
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
        IF OLD."document_type" = 'SURAT_JALAN' AND NOT EXISTS (
          SELECT 1 FROM "qc_attachments" WHERE "incoming_id" = target_incoming_id AND "document_type" = 'PACKING_LIST'
        ) THEN
          required_set := 'SURAT_JALAN';
          SELECT EXISTS (
            SELECT 1 FROM "qc_attachments"
            WHERE "incoming_id" = target_incoming_id
              AND "document_type" = 'SURAT_JALAN'
              AND "deleted_at" IS NULL
          ) INTO document_ok;
        END IF;
      END IF;
    END IF;
    IF NOT document_ok THEN
      RAISE EXCEPTION 'qc_arrival_sj_document: arrival % needs at least one active % file', target_incoming_id, required_set
        USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_arrival_sj_document';
    END IF;
  END IF;
  RETURN NULL;
END;
$$;
