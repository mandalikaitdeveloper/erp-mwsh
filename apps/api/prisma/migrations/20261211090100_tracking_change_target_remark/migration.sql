-- BR21: the change journal records a PO remark change with target REMARK (operation SET).
-- Values match PURCHASE_TRACKING_CHANGE_TARGET in @erp/shared.
ALTER TABLE "purchase_tracking_changes" DROP CONSTRAINT "purchase_tracking_changes_target_valid";

ALTER TABLE "purchase_tracking_changes" ADD CONSTRAINT "purchase_tracking_changes_target_valid" CHECK ("target" IN ('PRODUCTION', 'SHIPMENT', 'REMARK'));
