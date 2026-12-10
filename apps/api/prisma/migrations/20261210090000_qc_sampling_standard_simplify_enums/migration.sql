-- QC sampling standard simplified, folder 1 of 2 (docs/modules/qc/sampling-standard-simplify/data.md → Migration).
-- Only the new enum values. PostgreSQL cannot use a new enum value in the transaction that adds it, so the
-- checks and guards of folder 2 that name these values run in the next migration.
-- The file opens and commits its own transaction (precedent 20261113090000_supplier_material_currency_guard), so
-- it runs as one unit whatever the client does. ADD VALUE inside a transaction block needs PostgreSQL 12 or later.

BEGIN;

ALTER TYPE "QCSamplingStandardEventType" ADD VALUE 'DEFAULT_SET';
ALTER TYPE "QCSamplingStandardEventType" ADD VALUE 'ARCHIVED';
ALTER TYPE "QCSamplingStandardEventType" ADD VALUE 'RESTORED';

ALTER TYPE "QCSamplingStandardStatus" ADD VALUE 'ARCHIVED';

COMMIT;
