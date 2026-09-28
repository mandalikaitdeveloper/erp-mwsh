-- Restrict the source/name index to active non-fragrance Suppliers so the
-- source-scoped picker query can use ordered index scans without duplicating
-- the general active master rows in a broad composite index.
DROP INDEX IF EXISTS "suppliers_general_active_source_name_idx";

CREATE INDEX "suppliers_general_active_source_name_idx"
  ON "suppliers"("source", "name")
  WHERE "is_fragrance" = FALSE AND "deleted_at" IS NULL;
