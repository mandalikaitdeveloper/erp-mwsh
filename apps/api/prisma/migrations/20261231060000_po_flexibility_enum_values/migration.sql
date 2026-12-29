-- PU2 Draft PO flexibility: enum values in their own migration, before a CHECK names them (data.md → Migrations).
-- AlterEnum
ALTER TYPE "PurchaseOrderChangeType" ADD VALUE 'SUPPLIER_CHANGED';
ALTER TYPE "PurchaseOrderChangeType" ADD VALUE 'DRAFT_MERGED';
ALTER TYPE "PurchaseOrderChangeType" ADD VALUE 'DRAFT_SPLIT';

-- AlterEnum
ALTER TYPE "RecommendationUnitEventType" ADD VALUE 'DRAFT_PO_SUPPLIER_CHANGED';
ALTER TYPE "RecommendationUnitEventType" ADD VALUE 'DRAFT_PO_MERGED';
ALTER TYPE "RecommendationUnitEventType" ADD VALUE 'DRAFT_PO_SPLIT';
