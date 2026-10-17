-- SEC-BE-08: warehouse stock_role lock checks read balances by location_id.
-- stock_movements already has "stock_movements_location_id_idx".
CREATE INDEX "rm_stocks_location_id_idx" ON "rm_stocks"("location_id");
CREATE INDEX "fg_stocks_location_id_idx" ON "fg_stocks"("location_id");

-- SEC-BE-09: condition document lists filter and sort by occurred_on, often with entity_type.
CREATE INDEX "stock_condition_documents_occurred_on_idx" ON "stock_condition_documents"("occurred_on");
CREATE INDEX "stock_condition_documents_entity_type_occurred_on_idx" ON "stock_condition_documents"("entity_type", "occurred_on");
