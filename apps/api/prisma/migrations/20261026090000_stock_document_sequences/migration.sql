-- #135: monthly counter for stock condition document numbers (RJF reject, RJR reversal).
-- The allocator runs `INSERT ... ON CONFLICT DO UPDATE ... WHERE next_value <= 99999` in its own
-- short transaction, so the CHECK below is the last guard of the 5-digit number format.

-- CreateEnum
CREATE TYPE "StockDocumentSequenceType" AS ENUM ('RJF', 'RJR');

-- CreateTable
CREATE TABLE "stock_document_sequences" (
    "document_type" "StockDocumentSequenceType" NOT NULL,
    "period_key" VARCHAR(6) NOT NULL,
    "next_value" INTEGER NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stock_document_sequences_pkey" PRIMARY KEY ("document_type","period_key")
);

ALTER TABLE "stock_document_sequences"
    ADD CONSTRAINT "stock_document_sequences_next_value_check" CHECK ("next_value" BETWEEN 1 AND 100000);

-- Backfill: continue each type and month after the highest number already posted.
-- The type and period come from the number prefix (RJF-YYYYMM-NNNNN, RJR-YYYYMM-NNNNN).
INSERT INTO "stock_document_sequences" ("document_type", "period_key", "next_value", "updated_at")
SELECT
    substr("document_number", 1, 3)::"StockDocumentSequenceType",
    substr("document_number", 5, 6),
    max(substr("document_number", 12)::int) + 1,
    NOW() AT TIME ZONE 'UTC'
FROM "stock_condition_documents"
WHERE "document_number" ~ '^RJ[FR]-[0-9]{6}-[0-9]{5}$'
GROUP BY 1, 2;
