-- Additive: two named CHECK constraints on the change journal. Values match
-- PURCHASE_TRACKING_CHANGE_TARGET and PURCHASE_TRACKING_CHANGE_OPERATION in @erp/shared.
ALTER TABLE "purchase_tracking_changes" ADD CONSTRAINT "purchase_tracking_changes_target_valid" CHECK ("target" IN ('PRODUCTION', 'SHIPMENT'));

ALTER TABLE "purchase_tracking_changes" ADD CONSTRAINT "purchase_tracking_changes_operation_valid" CHECK ("operation" IN ('SET', 'CREATE', 'UPDATE'));
