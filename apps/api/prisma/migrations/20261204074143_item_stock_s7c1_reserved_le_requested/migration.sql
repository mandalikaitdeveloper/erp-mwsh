ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_reserved_le_requested_check" CHECK ("reserved_qty" <= "requested_qty");
