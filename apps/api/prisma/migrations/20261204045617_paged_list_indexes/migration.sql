-- Prisma also proposed DROP INDEX for three raw-SQL partial unique indexes that schema.prisma cannot declare; removed by hand (baseline drift). This migration is add-only.

-- CreateIndex
CREATE INDEX "forecast_config_histories_actor_email_trgm_idx" ON "forecast_config_histories" USING GIN ("actor_email" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "qc_incomings_created_at_idx" ON "qc_incomings"("created_at");

-- CreateIndex
CREATE INDEX "stock_opnames_updated_at_idx" ON "stock_opnames"("updated_at");

-- CreateIndex
CREATE INDEX "stock_opnames_document_number_trgm_idx" ON "stock_opnames" USING GIN ("document_number" gin_trgm_ops);
