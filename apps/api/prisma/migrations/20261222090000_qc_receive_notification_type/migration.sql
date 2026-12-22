-- receive-quantity-difference BR4: a QC receive with a difference sends a bell notification. The value is alone in this
-- file: PostgreSQL cannot use a new enum value in the transaction that adds it, and the CHECK of the next migration names it.
ALTER TYPE "NotificationType" ADD VALUE 'QC_RECEIVE_DIFFERENCE';
