-- New values of existing enums for lot-inspection (BR52, BR56) and lot-release (BR22). They are alone in this file: PostgreSQL
-- cannot use a new enum value in the transaction that adds it, and the CHECKs of the next migration name them.
ALTER TYPE "QCIssuePurpose" ADD VALUE 'PRODEV';
ALTER TYPE "QCAttachmentOwnerType" ADD VALUE 'DECISION';
ALTER TYPE "QCAttachmentDocumentType" ADD VALUE 'BERITA_ACARA';
ALTER TYPE "QCAuditEventType" ADD VALUE 'LOT_PLACE_DECIDED';
