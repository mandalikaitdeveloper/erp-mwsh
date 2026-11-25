-- User decision 2026-11-25 (plan N7, data.md "Delete strategy"): the registry row follows a hard-deleted PO, so the FK is ON DELETE CASCADE. Partial indexes Prisma cannot model stay untouched (L072).

-- DropForeignKey
ALTER TABLE "purchase_order_numbers" DROP CONSTRAINT "purchase_order_numbers_po_id_fkey";

-- AddForeignKey
ALTER TABLE "purchase_order_numbers" ADD CONSTRAINT "purchase_order_numbers_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
