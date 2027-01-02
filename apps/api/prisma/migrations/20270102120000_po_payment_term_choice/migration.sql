-- po-payment-term (docs/modules/purchase/po-payment-term/data.md): the remainder choice of a payment and the link from a
-- created term to its payment. Both columns are nullable; no stored row changes (BR10).

-- CreateEnum
CREATE TYPE "PurchaseOrderPaymentRemainderChoice" AS ENUM ('KEEP', 'MOVE');

-- AlterTable
ALTER TABLE "purchase_order_payment_terms" ADD COLUMN     "created_by_payment_id" TEXT;

-- AlterTable
ALTER TABLE "purchase_order_payments" ADD COLUMN     "remainder_choice" "PurchaseOrderPaymentRemainderChoice";

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_payment_terms_created_by_payment_id_key" ON "purchase_order_payment_terms"("created_by_payment_id");

-- AddForeignKey
ALTER TABLE "purchase_order_payment_terms" ADD CONSTRAINT "purchase_order_payment_terms_created_by_payment_id_fkey" FOREIGN KEY ("created_by_payment_id") REFERENCES "purchase_order_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- BR7: a LEGACY payment has no remainder choice. Every existing row has remainder_choice NULL, so it passes.
ALTER TABLE "purchase_order_payments"
  ADD CONSTRAINT "purchase_order_payments_remainder_choice_check"
    CHECK ("source" = 'MANUAL' OR "remainder_choice" IS NULL);
