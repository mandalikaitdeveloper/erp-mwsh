-- The decider of a resolution differs from its recorder for a LOSS only (docs/modules/warehouse/transfer/data.md -> Data rules, BR17).
-- A RETURN is confirmed by the source Warehouse; its recorder may hold that key too. CODE review r1 B1-F2.
ALTER TABLE "stock_transfer_resolutions" DROP CONSTRAINT "stock_transfer_resolutions_decider_check";
ALTER TABLE "stock_transfer_resolutions" ADD CONSTRAINT "stock_transfer_resolutions_decider_check" CHECK ("kind" <> 'LOSS' OR "decided_by_id" IS NULL OR "decided_by_id" <> "recorded_by_id");
