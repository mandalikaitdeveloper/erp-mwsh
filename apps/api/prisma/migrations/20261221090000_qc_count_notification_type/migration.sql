-- BR34: a count with a Selisih sends a bell notification. The value is alone in this file: PostgreSQL cannot use a new enum
-- value in the transaction that adds it, and the CHECK of the next migration names it.
ALTER TYPE "NotificationType" ADD VALUE 'QC_COUNT_DIFFERENCE';
