-- Approval lifecycle events are persisted in the existing Purchase timeline.
ALTER TYPE "PurchaseOrderChangeType" ADD VALUE IF NOT EXISTS 'SUBMITTED';
ALTER TYPE "PurchaseOrderChangeType" ADD VALUE IF NOT EXISTS 'APPROVED';
ALTER TYPE "PurchaseOrderChangeType" ADD VALUE IF NOT EXISTS 'CORRECTION_REQUESTED';
