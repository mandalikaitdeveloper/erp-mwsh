-- New value of an existing enum for special-test (BR6, docs/modules/qc/special-test/data.md -> Enums). It is alone in this file:
-- PostgreSQL cannot use a new enum value in the transaction that adds it, and the event states CHECK of the next migration
-- (20261221152205_qc_special_test) names it.
ALTER TYPE "QCSamplingStandardEventType" ADD VALUE 'SPECIAL_DEFAULT_SET';
