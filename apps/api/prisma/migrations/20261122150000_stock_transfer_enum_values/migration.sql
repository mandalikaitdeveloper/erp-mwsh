-- Enum values for the warehouse transfer (docs/modules/warehouse/transfer/data.md).
-- A separate migration: PostgreSQL cannot use a new enum value in the transaction that adds it.
-- AlterEnum
ALTER TYPE "StockDocumentSequenceType" ADD VALUE 'TRF';

-- AlterEnum
ALTER TYPE "WarehouseStockRole" ADD VALUE 'IN_TRANSIT';
