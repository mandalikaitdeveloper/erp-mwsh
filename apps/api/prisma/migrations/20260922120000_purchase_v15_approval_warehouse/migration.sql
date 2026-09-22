-- Purchase V1.5 approval lifecycle, destination warehouse, and correction history.
-- This migration preserves existing master and transactional rows; the
-- disposable Purchase reset is an explicit implementation operation.

ALTER TYPE "PurchaseOrderStatus" ADD VALUE IF NOT EXISTS 'PENDING_APPROVAL';

DO $$
BEGIN
  CREATE TYPE "PurchaseApprovalDecision" AS ENUM ('PENDING', 'APPROVED', 'CORRECTION_REQUESTED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  CREATE TYPE "PurchaseApprovalCorrectionScope" AS ENUM ('PO_HEADER', 'PO_ITEM', 'PAYMENT_TERM', 'CHARGE');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  CREATE TYPE "PurchaseApprovalCorrectionStatus" AS ENUM ('OPEN', 'ADDRESSED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "purchase_orders"
  ADD COLUMN "destination_warehouse_id" VARCHAR(255);

ALTER TABLE "purchase_order_items"
  ADD COLUMN "manual_reason" VARCHAR(500);

CREATE INDEX "purchase_orders_destination_warehouse_id_status_idx"
  ON "purchase_orders" ("destination_warehouse_id", "status");

ALTER TABLE "purchase_orders"
  ADD CONSTRAINT "purchase_orders_destination_warehouse_id_fkey"
  FOREIGN KEY ("destination_warehouse_id") REFERENCES "warehouses"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "purchase_approvals" (
  "id" VARCHAR(36) NOT NULL,
  "purchase_order_id" VARCHAR(36) NOT NULL,
  "submission_no" INTEGER NOT NULL,
  "po_version" INTEGER NOT NULL,
  "submitted_by" VARCHAR(100) NOT NULL,
  "submitted_at" TIMESTAMP(3) NOT NULL,
  "decision" "PurchaseApprovalDecision" NOT NULL DEFAULT 'PENDING',
  "decided_by" VARCHAR(100),
  "decided_at" TIMESTAMP(3),
  "reason" VARCHAR(500),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "purchase_approvals_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "purchase_approvals_purchase_order_id_fkey"
    FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "purchase_approvals_purchase_order_id_submission_no_key"
  ON "purchase_approvals" ("purchase_order_id", "submission_no");
CREATE INDEX "purchase_approvals_purchase_order_id_created_at_idx"
  ON "purchase_approvals" ("purchase_order_id", "created_at");

CREATE TABLE "purchase_approval_corrections" (
  "id" VARCHAR(36) NOT NULL,
  "purchase_approval_id" VARCHAR(36) NOT NULL,
  "scope" "PurchaseApprovalCorrectionScope" NOT NULL,
  "target_id" VARCHAR(255),
  "field" VARCHAR(100),
  "previous_value" JSONB,
  "suggested_value" JSONB,
  "reason" VARCHAR(500) NOT NULL,
  "status" "PurchaseApprovalCorrectionStatus" NOT NULL DEFAULT 'OPEN',
  "addressed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "purchase_approval_corrections_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "purchase_approval_corrections_purchase_approval_id_fkey"
    FOREIGN KEY ("purchase_approval_id") REFERENCES "purchase_approvals"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "purchase_approval_corrections_purchase_approval_id_status_idx"
  ON "purchase_approval_corrections" ("purchase_approval_id", "status");
