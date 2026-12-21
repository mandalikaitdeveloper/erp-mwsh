-- Final value set of QCAuditEventType after the back-merge of the QC final decision (#995): main's set plus the dormant
-- S4-2c ISSUE_RELEASED and ISSUE_RELEASE_REVERSED (A1). PENYERAHAN_POSTED and PENYERAHAN_REVERSED go. PostgreSQL cannot
-- drop an enum value in place, so the type is rebuilt. It runs after 20261221100000, which remaps every row that held a
-- removed value (BR12). The cast fails if one row still holds it.

CREATE TYPE "QCAuditEventType_new" AS ENUM (
  'INCOMING_CREATED',
  'INCOMING_UPDATED',
  'INCOMING_CANCELLED',
  'INCOMING_RECEIVED',
  'INCOMING_COUNTED',
  'INCOMING_DECIDED',
  'INCOMING_CORRECTED',
  'ISSUE_POSTED',
  'ISSUE_RETURNED',
  'ISSUE_SETTLED',
  'ISSUE_REVERSED',
  'ISSUE_RETURN_REVERSED',
  'ISSUE_SETTLEMENT_REVERSED',
  'HANDOVER_CREATED',
  'HANDOVER_REVISED',
  'HANDOVER_SUBMITTED',
  'HANDOVER_QC_APPROVED',
  'HANDOVER_RM_APPROVED',
  'HANDOVER_REJECTED',
  'HANDOVER_CANCELLED',
  'HANDOVER_RECEIVED',
  'HANDOVER_REVERSED',
  'ATTACHMENT_ADDED',
  'ATTACHMENT_DELETED',
  'LOT_PLACE_DECIDED',
  'ISSUE_RELEASED',
  'ISSUE_RELEASE_REVERSED'
);

ALTER TABLE "qc_audit_events"
  ALTER COLUMN "event_type" TYPE "QCAuditEventType_new" USING ("event_type"::text::"QCAuditEventType_new");

DROP TYPE "QCAuditEventType";
ALTER TYPE "QCAuditEventType_new" RENAME TO "QCAuditEventType";
