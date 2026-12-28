-- purchase-payment (PU5). Data-preserving: new nullable columns, a new table, CHECKs that every old row passes (A4).
-- The new enum value was added in 20261231050000; a new value cannot be used in the transaction that adds it.

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "reminder_id" TEXT;

-- AlterTable
ALTER TABLE "purchase_order_payment_term_documents" ADD COLUMN     "idempotency_key" UUID,
ADD COLUMN     "invoice_date" DATE,
ADD COLUMN     "invoice_number" VARCHAR(100),
ADD COLUMN     "request_hash" VARCHAR(64);

-- CreateTable
CREATE TABLE "purchase_order_payment_reminders" (
    "id" TEXT NOT NULL,
    "po_id" TEXT NOT NULL,
    "term_slug" VARCHAR(255) NOT NULL,
    "term_number" INTEGER NOT NULL,
    "due_date" DATE NOT NULL,
    "offset_days" INTEGER NOT NULL,
    "remaining_amount" DECIMAL(18,2) NOT NULL,
    "currency" "SupplierCurrency" NOT NULL,
    "missing_invoice" BOOLEAN NOT NULL,
    "category" VARCHAR(20) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_order_payment_reminders_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_payment_reminders_po_id_term_slug_due_date_o_key" ON "purchase_order_payment_reminders"("po_id", "term_slug", "due_date", "offset_days");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_payment_reminders_id_po_id_key" ON "purchase_order_payment_reminders"("id", "po_id");

-- CreateIndex
CREATE INDEX "notifications_reminder_id_po_id_idx" ON "notifications"("reminder_id", "po_id");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_account_id_reminder_id_key" ON "notifications"("account_id", "reminder_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_payment_term_documents_po_id_uploaded_by_ide_key" ON "purchase_order_payment_term_documents"("po_id", "uploaded_by", "idempotency_key");

-- AddForeignKey
ALTER TABLE "purchase_order_payment_reminders" ADD CONSTRAINT "purchase_order_payment_reminders_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
-- D13, BR13: the reminder belongs to the PO of the notification.
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_reminder_po_id_fkey" FOREIGN KEY ("reminder_id", "po_id") REFERENCES "purchase_order_payment_reminders"("id", "po_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CHECKs of purchase_order_payment_reminders (data.md → Data rules).
-- Offsets the job can write: H-7, H-3, H-1, H, and H+1, H+8, H+15, ... (BR12, L458).
ALTER TABLE "purchase_order_payment_reminders" ADD CONSTRAINT "purchase_order_payment_reminders_offset_check" CHECK (
  "offset_days" IN (-7, -3, -1, 0) OR ("offset_days" >= 1 AND ("offset_days" - 1) % 7 = 0)
);
ALTER TABLE "purchase_order_payment_reminders" ADD CONSTRAINT "purchase_order_payment_reminders_remaining_check" CHECK (
  "remaining_amount" > 0
);
ALTER TABLE "purchase_order_payment_reminders" ADD CONSTRAINT "purchase_order_payment_reminders_term_number_check" CHECK (
  "term_number" >= 1
);
ALTER TABLE "purchase_order_payment_reminders" ADD CONSTRAINT "purchase_order_payment_reminders_category_check" CHECK (
  "category" IN ('FRAGRANCE', 'IMPORT', 'LOCAL')
);

-- notifications_source_check widened: a notification has exactly the source of its type. Same name, so the tests that
-- list it keep passing. Every old row has reminder_id NULL, so each old branch still passes.
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_source_check";
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_source_check" CHECK (
  ("type" = 'PO_PAYMENT_RECORDED' AND "payment_id" IS NOT NULL AND "count_id" IS NULL AND "receipt_id" IS NULL AND "reminder_id" IS NULL)
  OR ("type" = 'QC_COUNT_DIFFERENCE' AND "count_id" IS NOT NULL AND "payment_id" IS NULL AND "receipt_id" IS NULL AND "reminder_id" IS NULL)
  OR ("type" = 'QC_RECEIVE_DIFFERENCE' AND "receipt_id" IS NOT NULL AND "payment_id" IS NULL AND "count_id" IS NULL AND "reminder_id" IS NULL)
  OR ("type" = 'PO_PAYMENT_TERM_REMINDER' AND "reminder_id" IS NOT NULL AND "payment_id" IS NULL AND "count_id" IS NULL AND "receipt_id" IS NULL)
);

-- CHECKs of purchase_order_payment_term_documents (data.md → Data rules). Old rows have all four new columns NULL and pass.
-- No NOT VALID: the soft delete of an old invoice (UPDATE of deleted_at, AC10) re-checks the row.
ALTER TABLE "purchase_order_payment_term_documents" ADD CONSTRAINT "purchase_order_payment_term_documents_invoice_pair_check" CHECK (
  ("invoice_number" IS NULL) = ("invoice_date" IS NULL)
);
-- BR11: no invoice fields on other types.
ALTER TABLE "purchase_order_payment_term_documents" ADD CONSTRAINT "purchase_order_payment_term_documents_invoice_type_check" CHECK (
  "document_type" = 'SUPPLIER_INVOICE' OR ("invoice_number" IS NULL AND "invoice_date" IS NULL)
);
ALTER TABLE "purchase_order_payment_term_documents" ADD CONSTRAINT "purchase_order_payment_term_documents_invoice_number_check" CHECK (
  "invoice_number" IS NULL OR length(btrim("invoice_number")) > 0
);
-- "Not after today" is a service check under jakartaDay: a CHECK cannot use a moving day.
ALTER TABLE "purchase_order_payment_term_documents" ADD CONSTRAINT "purchase_order_payment_term_documents_invoice_date_check" CHECK (
  "invoice_date" IS NULL OR "invoice_date" >= DATE '2000-01-01'
);
-- S11: every new upload of any type has both; old rows have neither.
ALTER TABLE "purchase_order_payment_term_documents" ADD CONSTRAINT "purchase_order_payment_term_documents_idempotency_pair_check" CHECK (
  ("idempotency_key" IS NULL) = ("request_hash" IS NULL)
);
-- BR11, A4: the requirement is keyed on the idempotency key, so an old SUPPLIER_INVOICE row (null key) stays valid.
ALTER TABLE "purchase_order_payment_term_documents" ADD CONSTRAINT "purchase_order_payment_term_documents_invoice_required_check" CHECK (
  NOT ("document_type" = 'SUPPLIER_INVOICE' AND "idempotency_key" IS NOT NULL)
  OR ("invoice_number" IS NOT NULL AND "invoice_date" IS NOT NULL)
);
