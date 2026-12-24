-- Migration A: enum values that migration B and the new code use. ALTER TYPE ... ADD VALUE runs outside B's transaction (Postgres 12+ allows it in a transaction, but a new value cannot be used in the same transaction).
-- AlterEnum
ALTER TYPE "RMWorkOrderChangeType" ADD VALUE 'PRIORITY_UPDATED';

ALTER TYPE "RecommendationSignOffEndReason" ADD VALUE 'REJECTED';
ALTER TYPE "RecommendationSignOffEndReason" ADD VALUE 'REVISED';
ALTER TYPE "RecommendationSignOffEndReason" ADD VALUE 'EMPTY_ENDED';
