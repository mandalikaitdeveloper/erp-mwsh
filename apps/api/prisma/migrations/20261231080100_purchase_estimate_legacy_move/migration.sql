-- AlterTable
ALTER TABLE "recommendation_legacy_units" ADD COLUMN     "moved_at" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "recommendation_unit_events_legacy_move_rm_group_key" ON "recommendation_unit_events"("planning_group", "year", "month") WHERE (event_type = 'LEGACY_MOVED' AND scope = 'RM_GROUP');

-- CreateIndex
CREATE UNIQUE INDEX "recommendation_unit_events_legacy_move_prodev_key" ON "recommendation_unit_events"("prodev_projection_id", "year", "month") WHERE (event_type = 'LEGACY_MOVED' AND scope = 'PRODEV');

-- CreateIndex
CREATE UNIQUE INDEX "recommendation_unit_events_legacy_move_discontinue_key" ON "recommendation_unit_events"("year", "month") WHERE (event_type = 'LEGACY_MOVED' AND scope = 'DISCONTINUE');

-- AddCheck (R4, hand-written): a LEGACY_MOVED row holds no WO, PO, supplier, sign-off, or note.
ALTER TABLE "recommendation_unit_events" ADD CONSTRAINT "recommendation_unit_events_legacy_move_event_check"
CHECK ("event_type" <> 'LEGACY_MOVED' OR ("work_order_id" IS NULL AND "po_slug" IS NULL AND "po_number" IS NULL
AND "supplier_name" IS NULL AND "sign_off_id" IS NULL AND "note" IS NULL));
