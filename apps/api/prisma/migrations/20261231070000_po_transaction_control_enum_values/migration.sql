-- PU3 transaction control: the new enums and enum values in their own migration, before a CHECK names them (data.md → Migrations).
-- CreateEnum
CREATE TYPE "PurchaseOrderSignedDocumentSource" AS ENUM ('APPROVE', 'PUBLISH', 'REVISION', 'SPLIT_ORIGIN', 'SPLIT_CHILD');

-- CreateEnum
CREATE TYPE "PurchaseOrderRevisionType" AS ENUM ('AMEND', 'SPLIT', 'CANCEL_REMAINDER');

-- CreateEnum
CREATE TYPE "PurchaseOrderRevisionStatus" AS ENUM ('PENDING', 'APPLIED', 'RETURNED', 'WITHDRAWN');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'RECOMMENDATION_WO_RETURNED';
ALTER TYPE "NotificationType" ADD VALUE 'DRAFT_PO_ADJUSTED';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "PurchaseOrderChangeType" ADD VALUE 'REVISION_REQUESTED';
ALTER TYPE "PurchaseOrderChangeType" ADD VALUE 'REVISION_RETURNED';
ALTER TYPE "PurchaseOrderChangeType" ADD VALUE 'REVISION_WITHDRAWN';
ALTER TYPE "PurchaseOrderChangeType" ADD VALUE 'SPLIT_APPLIED';
ALTER TYPE "PurchaseOrderChangeType" ADD VALUE 'SPLIT_CREATED';
ALTER TYPE "PurchaseOrderChangeType" ADD VALUE 'WORK_ORDERS_RETURNED';
ALTER TYPE "PurchaseOrderChangeType" ADD VALUE 'DRAFT_ADJUSTED';

-- AlterEnum
ALTER TYPE "RMWorkOrderChangeType" ADD VALUE 'PO_RETURNED';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "RecommendationUnitEventType" ADD VALUE 'DRAFT_PO_WO_RETURNED';
ALTER TYPE "RecommendationUnitEventType" ADD VALUE 'DRAFT_PO_ADJUSTED';
