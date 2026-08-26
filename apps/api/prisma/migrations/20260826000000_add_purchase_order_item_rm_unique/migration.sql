-- Each raw material may appear only once in a purchase order.
ALTER TABLE "purchase_order_items"
ADD CONSTRAINT "purchase_order_items_po_id_rm_id_key" UNIQUE ("po_id", "rm_id");
