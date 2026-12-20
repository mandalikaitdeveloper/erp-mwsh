-- A Penyerahan waits for its warehouse between the release and the receipt (final-decision BR37). A new enum value cannot be used in
-- the transaction that adds it, so it has its own migration.
ALTER TYPE "QCHandoverStatus" ADD VALUE 'SENT' BEFORE 'RECEIVED';
