-- S7e migration 1 (ADR 0027 D2): enum values only. Postgres cannot use a value
-- in the transaction that adds it, so every CHECK that names RETURN is in migration 2.
ALTER TYPE "StockCondition" ADD VALUE 'RETURN';
ALTER TYPE "StockDocumentSequenceType" ADD VALUE 'IRT';
ALTER TYPE "StockDocumentSequenceType" ADD VALUE 'IRO';
ALTER TYPE "StockDocumentSequenceType" ADD VALUE 'IPM';
