-- Hand-written SQL (D13): Prisma cannot express a CHECK.
-- Upper bounds of item_suppliers (BR5, security F2). The lower bounds exist since 20261129130000_item_purchase_data.
ALTER TABLE "item_suppliers" ADD CONSTRAINT "item_suppliers_unit_price_max_check" CHECK ("unit_price" <= 1000000000);
ALTER TABLE "item_suppliers" ADD CONSTRAINT "item_suppliers_min_buy_max_check" CHECK ("min_buy" IS NULL OR "min_buy" <= 1000000000);
ALTER TABLE "item_suppliers" ADD CONSTRAINT "item_suppliers_lead_time_max_check" CHECK ("lead_time" IS NULL OR "lead_time" <= 36500);
