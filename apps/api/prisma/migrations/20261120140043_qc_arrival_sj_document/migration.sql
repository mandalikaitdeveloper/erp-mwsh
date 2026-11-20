-- CreateEnum
CREATE TYPE "QCAttachmentDocumentType" AS ENUM ('SURAT_JALAN', 'PACKING_LIST', 'OTHER');

-- AlterTable
ALTER TABLE "qc_attachments" ADD COLUMN     "document_type" "QCAttachmentDocumentType" NOT NULL DEFAULT 'OTHER';

-- AlterTable
ALTER TABLE "qc_incomings" ADD COLUMN     "sj_document_required" BOOLEAN NOT NULL DEFAULT false;

-- Arrival with Surat Jalan document (docs/modules/qc/arrival-sj-document/data.md -> Data rules).
-- Prisma cannot express the CHECK or the constraint trigger below, so schema.prisma does not show them.
-- Every present attachment row gets OTHER from the column default; present arrivals keep false.

-- Only an INCOMING attachment can be a Surat Jalan or a Packing List file.
ALTER TABLE "qc_attachments" ADD CONSTRAINT "qc_attachments_document_type_owner_check"
  CHECK ("document_type" = 'OTHER' OR "owner_type" = 'INCOMING');

-- D13 backstop of BR6: an arrival with sj_document_required = true keeps at least one active
-- SURAT_JALAN file. The services check first, under the owner row lock. The trigger is deferred, so the
-- create can insert the arrival before its attachments. It also refuses sj_document_required true -> false.
CREATE OR REPLACE FUNCTION "qc_arrival_sj_document_check"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  target_incoming_id UUID;
  required_flag BOOLEAN;
BEGIN
  IF TG_TABLE_NAME = 'qc_incomings' THEN
    IF TG_OP = 'UPDATE' AND OLD."sj_document_required" AND NOT NEW."sj_document_required" THEN
      RAISE EXCEPTION 'qc_arrival_sj_document: sj_document_required of arrival % cannot go back to false', NEW."id"
        USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_arrival_sj_document';
    END IF;
    target_incoming_id := NEW."id";
    required_flag := NEW."sj_document_required";
  ELSE
    -- qc_attachments: an update or a delete can remove the last active Surat Jalan file.
    target_incoming_id := OLD."incoming_id";
    IF target_incoming_id IS NULL THEN
      RETURN NULL;
    END IF;
    SELECT "sj_document_required" INTO required_flag FROM "qc_incomings" WHERE "id" = target_incoming_id;
    IF NOT FOUND THEN
      RETURN NULL;
    END IF;
  END IF;

  IF required_flag AND NOT EXISTS (
    SELECT 1 FROM "qc_attachments"
    WHERE "incoming_id" = target_incoming_id
      AND "document_type" = 'SURAT_JALAN'
      AND "deleted_at" IS NULL
  ) THEN
    RAISE EXCEPTION 'qc_arrival_sj_document: arrival % needs at least one active Surat Jalan file', target_incoming_id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_arrival_sj_document';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "qc_arrival_sj_document_incoming"
AFTER INSERT OR UPDATE OF "sj_document_required" ON "qc_incomings"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "qc_arrival_sj_document_check"();

CREATE CONSTRAINT TRIGGER "qc_arrival_sj_document_attachment"
AFTER UPDATE OF "document_type", "deleted_at", "incoming_id" OR DELETE ON "qc_attachments"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "qc_arrival_sj_document_check"();
