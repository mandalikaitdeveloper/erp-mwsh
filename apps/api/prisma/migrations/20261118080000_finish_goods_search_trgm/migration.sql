-- CreateIndex
CREATE INDEX "finish_goods_name_trgm_idx" ON "finish_goods" USING GIN ("name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "finish_goods_code_trgm_idx" ON "finish_goods" USING GIN ("code" gin_trgm_ops);
