-- CreateEnum
CREATE TYPE "PurchaseOrderPaymentRecordStatus" AS ENUM ('ACTIVE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PurchaseOrderPaymentSource" AS ENUM ('MANUAL', 'LEGACY');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "PurchaseOrderChangeType" ADD VALUE 'PAYMENT_RECORDED';
ALTER TYPE "PurchaseOrderChangeType" ADD VALUE 'PAYMENT_CANCELLED';

-- AlterTable
ALTER TABLE "purchase_order_payment_terms" ADD COLUMN     "paid_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
ADD COLUMN     "paid_amount_idr" DECIMAL(18,2) NOT NULL DEFAULT 0,
ADD COLUMN     "planned_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
ADD COLUMN     "planned_amount_idr" DECIMAL(18,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "purchase_order_payments" (
    "id" TEXT NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "po_id" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "amount_idr" DECIMAL(18,2) NOT NULL,
    "paid_on" DATE NOT NULL,
    "note" VARCHAR(500),
    "status" "PurchaseOrderPaymentRecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "source" "PurchaseOrderPaymentSource" NOT NULL DEFAULT 'MANUAL',
    "legacy_term_id" TEXT,
    "idempotency_key" UUID,
    "request_hash" VARCHAR(64),
    "created_by" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancel_note" VARCHAR(500),
    "cancelled_by" VARCHAR(100),
    "cancelled_at" TIMESTAMP(3),

    CONSTRAINT "purchase_order_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_payments_slug_key" ON "purchase_order_payments"("slug");

-- CreateIndex
CREATE INDEX "purchase_order_payments_po_id_status_paid_on_created_at_idx" ON "purchase_order_payments"("po_id", "status", "paid_on", "created_at");

-- CreateIndex
CREATE INDEX "purchase_order_payments_legacy_term_id_idx" ON "purchase_order_payments"("legacy_term_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_payments_po_id_created_by_idempotency_key_key" ON "purchase_order_payments"("po_id", "created_by", "idempotency_key");

-- AddForeignKey
ALTER TABLE "purchase_order_payments" ADD CONSTRAINT "purchase_order_payments_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_payments" ADD CONSTRAINT "purchase_order_payments_legacy_term_id_fkey" FOREIGN KEY ("legacy_term_id") REFERENCES "purchase_order_payment_terms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Backfill (data.md steps 3-5). No row is deleted; term amounts, paid_at, paid_by and
-- purchase_orders.payment_status do not change.
UPDATE "purchase_order_payment_terms"
SET "planned_amount" = "amount",
    "planned_amount_idr" = "amount_idr",
    "paid_amount" = CASE WHEN "status" = 'PAID' THEN "amount" ELSE 0 END,
    "paid_amount_idr" = CASE WHEN "status" = 'PAID' THEN "amount_idr" ELSE 0 END;

-- One LEGACY payment per PAID term (BR12). paid_at is stored as UTC without a zone.
INSERT INTO "purchase_order_payments"
  ("id", "slug", "po_id", "amount", "amount_idr", "paid_on", "status", "source", "legacy_term_id", "created_by", "created_at")
SELECT
  gen_random_uuid()::text,
  'pay-legacy-' || term."id",
  term."po_id",
  term."amount",
  term."amount_idr",
  ((term."paid_at" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Jakarta')::date,
  'ACTIVE',
  'LEGACY',
  term."id",
  term."paid_by",
  term."paid_at"
FROM "purchase_order_payment_terms" AS term
WHERE term."status" = 'PAID' AND term."amount" > 0;

-- CHECK constraints (data.md Models table)
ALTER TABLE "purchase_order_payments"
  ADD CONSTRAINT "purchase_order_payments_amount_check"
    CHECK ("amount" > 0 AND "amount_idr" >= 0 AND "amount" <> 'NaN'::numeric AND "amount_idr" <> 'NaN'::numeric),
  ADD CONSTRAINT "purchase_order_payments_status_check"
    CHECK (
      ("status" = 'ACTIVE' AND "cancelled_at" IS NULL AND "cancelled_by" IS NULL AND "cancel_note" IS NULL)
      OR ("status" = 'CANCELLED' AND "cancelled_at" IS NOT NULL AND "cancelled_by" IS NOT NULL AND "cancel_note" IS NOT NULL)
    ),
  ADD CONSTRAINT "purchase_order_payments_source_check"
    CHECK (
      ("source" = 'LEGACY' AND "legacy_term_id" IS NOT NULL AND "idempotency_key" IS NULL)
      OR ("source" = 'MANUAL' AND "legacy_term_id" IS NULL AND "idempotency_key" IS NOT NULL)
    );

ALTER TABLE "purchase_order_payment_terms"
  ADD CONSTRAINT "purchase_order_payment_terms_paid_amount_check"
    CHECK (
      "planned_amount" >= 0 AND "planned_amount_idr" >= 0
      AND "paid_amount" >= 0 AND "paid_amount" <= "amount"
      AND "paid_amount_idr" >= 0
      AND (
        ("status" = 'PAID' AND "paid_amount" = "amount")
        OR ("status" = 'UNPAID' AND ("paid_amount" < "amount" OR ("amount" = 0 AND "paid_amount" = 0)))
      )
    );
