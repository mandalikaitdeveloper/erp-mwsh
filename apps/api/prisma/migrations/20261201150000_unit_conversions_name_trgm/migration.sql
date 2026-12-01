-- CreateIndex
CREATE INDEX "unit_conversions_name_trgm_idx" ON "unit_conversions" USING GIN ("name" gin_trgm_ops);

