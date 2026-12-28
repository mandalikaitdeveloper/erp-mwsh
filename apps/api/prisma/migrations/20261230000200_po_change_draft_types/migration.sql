-- AlterEnum (alone: a new enum value cannot be used in the transaction that adds it)
ALTER TYPE "PurchaseOrderChangeType" ADD VALUE 'DRAFT_CREATED';
ALTER TYPE "PurchaseOrderChangeType" ADD VALUE 'DRAFT_GENERATED';
ALTER TYPE "PurchaseOrderChangeType" ADD VALUE 'DRAFT_UPDATED';
