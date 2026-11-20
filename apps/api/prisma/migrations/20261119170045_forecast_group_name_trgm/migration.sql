-- CreateIndex
CREATE INDEX "forecast_groups_name_trgm_idx" ON "forecast_groups" USING GIN ("name" gin_trgm_ops);

