-- Existing snapshots predate JPY support and remain available for audit.
-- Application reads only complete snapshots after this migration.
ALTER TABLE "exchange_rate_history"
ADD COLUMN "jpy_sell" DECIMAL(12,2);
