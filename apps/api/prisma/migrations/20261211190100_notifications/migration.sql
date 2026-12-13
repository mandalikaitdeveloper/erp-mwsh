-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('PO_PAYMENT_RECORDED');

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "account_id" TEXT NOT NULL,
    "type" "NotificationType" NOT NULL,
    "po_id" TEXT NOT NULL,
    "payment_id" TEXT NOT NULL,
    "category" VARCHAR(20) NOT NULL,
    "read_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "notifications_slug_key" ON "notifications"("slug");

-- CreateIndex
CREATE INDEX "notifications_account_id_created_at_id_idx" ON "notifications"("account_id", "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "notifications_po_id_idx" ON "notifications"("po_id");

-- CreateIndex
CREATE INDEX "notifications_payment_id_idx" ON "notifications"("payment_id");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_account_id_payment_id_type_key" ON "notifications"("account_id", "payment_id", "type");

-- CreateIndex (hand written, invisible to schema.prisma: L546)
-- Partial index for the unread count of the bell.
CREATE INDEX "notifications_account_id_category_unread_idx" ON "notifications"("account_id", "category") WHERE "read_at" IS NULL;

-- AddCheck (hand written): category is the PO category snapshot (PurchaseOrderCategory).
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_category_valid" CHECK ("category" IN ('FRAGRANCE', 'IMPORT', 'LOCAL'));

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "purchase_order_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

