-- Initial full composite index used while measuring the Supplier source list.
CREATE INDEX "suppliers_general_active_source_name_idx"
  ON "suppliers"("is_fragrance", "source", "deleted_at", "name");
