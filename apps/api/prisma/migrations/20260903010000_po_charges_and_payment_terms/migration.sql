CREATE TYPE "PurchaseOrderChargeType" AS ENUM ('PERCENT', 'FIXED');
CREATE TYPE "PurchaseOrderPaymentStatus" AS ENUM ('UNPAID', 'PARTIALLY_PAID', 'PAID');
CREATE TYPE "PurchaseOrderPaymentTermStatus" AS ENUM ('UNPAID', 'PAID');

ALTER TABLE "purchase_orders"
  ADD COLUMN "subtotal_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN "subtotal_amount_idr" DECIMAL(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN "payment_status" "PurchaseOrderPaymentStatus" NOT NULL DEFAULT 'UNPAID';
UPDATE "purchase_orders" SET "subtotal_amount" = "total_amount", "subtotal_amount_idr" = "total_amount_idr";
CREATE INDEX "purchase_orders_payment_status_po_date_idx" ON "purchase_orders" ("payment_status", "po_date");

CREATE TABLE "purchase_order_charges" (
  "id" TEXT NOT NULL, "slug" TEXT NOT NULL, "po_id" TEXT NOT NULL,
  "label" VARCHAR(120) NOT NULL, "charge_type" "PurchaseOrderChargeType" NOT NULL,
  "percent_value" DECIMAL(6,2), "amount" DECIMAL(18,2) NOT NULL, "amount_idr" DECIMAL(18,2) NOT NULL,
  "sort_order" INTEGER NOT NULL, "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "purchase_order_charges_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "purchase_order_charges_slug_key" ON "purchase_order_charges" ("slug");
CREATE UNIQUE INDEX "purchase_order_charges_po_id_sort_order_key" ON "purchase_order_charges" ("po_id", "sort_order");
CREATE INDEX "purchase_order_charges_po_id_idx" ON "purchase_order_charges" ("po_id");
ALTER TABLE "purchase_order_charges" ADD CONSTRAINT "purchase_order_charges_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "purchase_orders" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "purchase_order_payment_terms" (
  "id" TEXT NOT NULL, "slug" TEXT NOT NULL, "po_id" TEXT NOT NULL,
  "percent_of_total" DECIMAL(6,2) NOT NULL, "due_date" DATE NOT NULL,
  "amount" DECIMAL(18,2) NOT NULL, "amount_idr" DECIMAL(18,2) NOT NULL,
  "status" "PurchaseOrderPaymentTermStatus" NOT NULL DEFAULT 'UNPAID',
  "paid_at" TIMESTAMP(3), "paid_by" TEXT, "sort_order" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "purchase_order_payment_terms_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "purchase_order_payment_terms_slug_key" ON "purchase_order_payment_terms" ("slug");
CREATE UNIQUE INDEX "purchase_order_payment_terms_po_id_sort_order_key" ON "purchase_order_payment_terms" ("po_id", "sort_order");
CREATE INDEX "purchase_order_payment_terms_po_id_idx" ON "purchase_order_payment_terms" ("po_id");
CREATE INDEX "purchase_order_payment_terms_po_id_status_idx" ON "purchase_order_payment_terms" ("po_id", "status");
ALTER TABLE "purchase_order_payment_terms" ADD CONSTRAINT "purchase_order_payment_terms_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "purchase_orders" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TYPE "PurchaseOrderChangeType" ADD VALUE IF NOT EXISTS 'PAYMENT_TERMS_AMENDED';
ALTER TYPE "PurchaseOrderChangeType" ADD VALUE IF NOT EXISTS 'PAYMENT_TERM_PAID';
