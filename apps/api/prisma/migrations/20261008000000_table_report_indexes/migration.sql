-- Additive indexes for existing list predicates and stable report ordering.
-- Identifier suffixes support deterministic ordering when the primary sort ties.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX "divisions_name_id_idx" ON "divisions"("name", "id") WHERE "deleted_at" IS NULL;
CREATE INDEX "positions_name_id_idx" ON "positions"("name", "id") WHERE "deleted_at" IS NULL;
CREATE INDEX "positions_division_id_name_id_idx" ON "positions"("division_id", "name", "id") WHERE "deleted_at" IS NULL;
CREATE INDEX "accounts_created_at_id_idx" ON "accounts"("created_at" DESC, "id");
CREATE INDEX "addresses_user_id_created_at_id_idx" ON "addresses"("user_id", "created_at", "id");
CREATE INDEX "forecast_groups_updated_at_id_idx" ON "forecast_groups"("updated_at" DESC, "id");

CREATE INDEX "divisions_name_trgm_idx" ON "divisions" USING GIN ("name" gin_trgm_ops);
CREATE INDEX "positions_name_trgm_idx" ON "positions" USING GIN ("name" gin_trgm_ops);
CREATE INDEX "forecast_groups_name_trgm_idx" ON "forecast_groups" USING GIN ("name" gin_trgm_ops);
