-- QC Incoming: arrival, lot custody, count, decision, Goods Issue, loan, handover, approval, attachment, and audit.
-- Adds PurchaseReceiptQuantityCorrection for supplier coverage corrections from QC counts.
-- The migration only adds types, tables, indexes, and constraints. It does not change existing rows.
-- Two unique indexes on purchase_order_items and purchase_receipt_items extend existing primary keys
-- as composite foreign-key targets; they always hold for existing rows.
-- The two raw-SQL indexes that `prisma migrate diff` wants to drop (supplier_materials_one_preferred_per_rm,
-- units_name_trgm_idx) are baseline drift and stay.

-- CreateEnum
CREATE TYPE "QCIncomingStatus" AS ENUM ('AWAITING_RECEIPT', 'QUANTITY_CHECK', 'QUALITY_CHECK', 'INSPECTION_COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "QCIncomingCorrectionKind" AS ENUM ('RECEIVE', 'COUNT', 'DECISION');

-- CreateEnum
CREATE TYPE "QCIssueType" AS ENUM ('CONSUMPTION', 'LOAN');

-- CreateEnum
CREATE TYPE "QCIssuePurpose" AS ENUM ('SAMPLING', 'CUSTOMS', 'OTHER');

-- CreateEnum
CREATE TYPE "QCIssueStatus" AS ENUM ('POSTED', 'PARTIALLY_RETURNED', 'RETURNED', 'SETTLED', 'REVERSED');

-- CreateEnum
CREATE TYPE "QCIssueCorrectionKind" AS ENUM ('ISSUE', 'RETURN', 'SETTLEMENT');

-- CreateEnum
CREATE TYPE "QCHandoverStatus" AS ENUM ('DRAFT', 'PENDING_QC_APPROVAL', 'PENDING_RM_APPROVAL', 'APPROVED', 'RECEIVED', 'REJECTED', 'CANCELLED', 'REVERSED');

-- CreateEnum
CREATE TYPE "QCApprovalStage" AS ENUM ('QC', 'RM');

-- CreateEnum
CREATE TYPE "QCApprovalDecision" AS ENUM ('APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "QCAttachmentOwnerType" AS ENUM ('INCOMING', 'ISSUE', 'HANDOVER');

-- CreateEnum
CREATE TYPE "QCAuditEventType" AS ENUM ('INCOMING_CREATED', 'INCOMING_UPDATED', 'INCOMING_CANCELLED', 'INCOMING_RECEIVED', 'INCOMING_COUNTED', 'INCOMING_DECIDED', 'INCOMING_CORRECTED', 'ISSUE_POSTED', 'ISSUE_RETURNED', 'ISSUE_SETTLED', 'ISSUE_REVERSED', 'ISSUE_RETURN_REVERSED', 'ISSUE_SETTLEMENT_REVERSED', 'HANDOVER_CREATED', 'HANDOVER_REVISED', 'HANDOVER_SUBMITTED', 'HANDOVER_QC_APPROVED', 'HANDOVER_RM_APPROVED', 'HANDOVER_REJECTED', 'HANDOVER_CANCELLED', 'HANDOVER_RECEIVED', 'HANDOVER_REVERSED', 'ATTACHMENT_ADDED', 'ATTACHMENT_DELETED');

-- CreateTable
CREATE TABLE "qc_incomings" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "incoming_number" VARCHAR(30) NOT NULL,
    "po_id" TEXT NOT NULL,
    "qc_warehouse_id" VARCHAR(255) NOT NULL,
    "destination_warehouse_id" VARCHAR(255) NOT NULL,
    "sj_number" VARCHAR(100) NOT NULL,
    "sj_date" DATE NOT NULL,
    "status" "QCIncomingStatus" NOT NULL DEFAULT 'AWAITING_RECEIPT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "received_on" DATE,
    "receipt_id" TEXT,
    "notes" VARCHAR(2000),
    "cancel_reason" VARCHAR(500),
    "cancelled_by" VARCHAR(100),
    "cancelled_at" TIMESTAMP(3),
    "created_by" VARCHAR(100) NOT NULL,
    "created_by_id" VARCHAR(36) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "qc_incomings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "qc_incoming_items" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "incoming_id" UUID NOT NULL,
    "po_id" TEXT NOT NULL,
    "po_item_id" TEXT NOT NULL,
    "rm_id" VARCHAR(36) NOT NULL,
    "uom_snapshot" VARCHAR(100),
    "sj_qty" DECIMAL(18,2) NOT NULL,
    "allocated_qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "received_qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "qc_incoming_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "qc_lots" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "lot_code" VARCHAR(50) NOT NULL,
    "incoming_id" UUID NOT NULL,
    "incoming_item_id" UUID NOT NULL,
    "po_item_id" TEXT NOT NULL,
    "rm_id" VARCHAR(36) NOT NULL,
    "qc_warehouse_id" VARCHAR(255) NOT NULL,
    "destination_warehouse_id" VARCHAR(255) NOT NULL,
    "supplier_batch" VARCHAR(100),
    "receipt_item_id" TEXT NOT NULL,
    "received_qty" DECIMAL(18,2) NOT NULL,
    "accepted_qty" DECIMAL(18,2) NOT NULL,
    "good_qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "hold_qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "reject_qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "allocated_good_qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "issued_permanent_qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "loan_outstanding_qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "handed_over_qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "counted_at" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "qc_lots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "qc_counts" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "incoming_id" UUID NOT NULL,
    "lot_id" UUID NOT NULL,
    "matches_sj" BOOLEAN NOT NULL,
    "expected_qty" DECIMAL(18,2) NOT NULL,
    "previous_qty" DECIMAL(18,2) NOT NULL,
    "actual_qty" DECIMAL(18,2) NOT NULL,
    "delta_qty" DECIMAL(18,2) NOT NULL,
    "reason" VARCHAR(500),
    "posting_group_id" UUID,
    "occurred_on" DATE NOT NULL,
    "created_by" VARCHAR(100) NOT NULL,
    "created_by_id" VARCHAR(36) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "qc_counts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "qc_decisions" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "incoming_id" UUID NOT NULL,
    "lot_id" UUID NOT NULL,
    "good_qty" DECIMAL(18,2) NOT NULL,
    "reject_qty" DECIMAL(18,2) NOT NULL,
    "reason" VARCHAR(500),
    "notes" VARCHAR(2000),
    "posting_group_id" UUID NOT NULL,
    "occurred_on" DATE NOT NULL,
    "created_by" VARCHAR(100) NOT NULL,
    "created_by_id" VARCHAR(36) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "qc_decisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "qc_incoming_corrections" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "incoming_id" UUID NOT NULL,
    "kind" "QCIncomingCorrectionKind" NOT NULL,
    "lot_id" UUID,
    "count_id" UUID,
    "decision_id" UUID,
    "reversal_receipt_item_id" TEXT,
    "reason" VARCHAR(500) NOT NULL,
    "posting_group_id" UUID,
    "occurred_on" DATE NOT NULL,
    "created_by" VARCHAR(100) NOT NULL,
    "created_by_id" VARCHAR(36) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "qc_incoming_corrections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_receipt_quantity_corrections" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "po_id" TEXT NOT NULL,
    "po_item_id" TEXT NOT NULL,
    "receipt_item_id" TEXT NOT NULL,
    "count_id" UUID,
    "incoming_correction_id" UUID,
    "reversal_of_id" UUID,
    "delta_qty" DECIMAL(18,2) NOT NULL,
    "over_receipt_reason" VARCHAR(500),
    "occurred_on" DATE NOT NULL,
    "created_by" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_receipt_quantity_corrections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "qc_issues" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "issue_number" VARCHAR(30) NOT NULL,
    "type" "QCIssueType" NOT NULL,
    "purpose" "QCIssuePurpose" NOT NULL,
    "purpose_detail" VARCHAR(500),
    "status" "QCIssueStatus" NOT NULL DEFAULT 'POSTED',
    "version" INTEGER NOT NULL DEFAULT 1,
    "qc_warehouse_id" VARCHAR(255) NOT NULL,
    "occurred_on" DATE NOT NULL,
    "recipient_name" VARCHAR(255) NOT NULL,
    "custodian_location" VARCHAR(255),
    "due_date" DATE,
    "reason" VARCHAR(500),
    "notes" VARCHAR(2000),
    "reversed_by" VARCHAR(100),
    "reversed_at" TIMESTAMP(3),
    "reverse_reason" VARCHAR(500),
    "created_by" VARCHAR(100) NOT NULL,
    "created_by_id" VARCHAR(36) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "qc_issues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "qc_issue_items" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "issue_id" UUID NOT NULL,
    "lot_id" UUID NOT NULL,
    "qc_warehouse_id" VARCHAR(255) NOT NULL,
    "source_condition" "StockCondition" NOT NULL,
    "issued_qty" DECIMAL(18,2) NOT NULL,
    "returned_qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "settled_qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "qc_issue_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "qc_returns" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "issue_id" UUID NOT NULL,
    "issue_item_id" UUID NOT NULL,
    "qty" DECIMAL(18,2) NOT NULL,
    "notes" VARCHAR(2000),
    "posting_group_id" UUID NOT NULL,
    "occurred_on" DATE NOT NULL,
    "created_by" VARCHAR(100) NOT NULL,
    "created_by_id" VARCHAR(36) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "qc_returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "qc_loan_settlements" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "issue_id" UUID NOT NULL,
    "issue_item_id" UUID NOT NULL,
    "qty" DECIMAL(18,2) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "occurred_on" DATE NOT NULL,
    "created_by" VARCHAR(100) NOT NULL,
    "created_by_id" VARCHAR(36) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "qc_loan_settlements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "qc_issue_corrections" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "issue_id" UUID NOT NULL,
    "kind" "QCIssueCorrectionKind" NOT NULL,
    "return_id" UUID,
    "settlement_id" UUID,
    "reason" VARCHAR(500) NOT NULL,
    "posting_group_id" UUID,
    "occurred_on" DATE NOT NULL,
    "created_by" VARCHAR(100) NOT NULL,
    "created_by_id" VARCHAR(36) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "qc_issue_corrections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "qc_handovers" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "handover_number" VARCHAR(30) NOT NULL,
    "status" "QCHandoverStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "source_warehouse_id" VARCHAR(255) NOT NULL,
    "destination_warehouse_id" VARCHAR(255) NOT NULL,
    "occurred_on" DATE NOT NULL,
    "notes" VARCHAR(2000),
    "cancel_reason" VARCHAR(500),
    "cancelled_by" VARCHAR(100),
    "cancelled_at" TIMESTAMP(3),
    "surrendered_by_id" VARCHAR(36),
    "surrendered_by_name" VARCHAR(255),
    "received_by" VARCHAR(100),
    "received_by_id" VARCHAR(36),
    "received_by_name" VARCHAR(255),
    "received_at" TIMESTAMP(3),
    "receive_posting_group_id" UUID,
    "reversed_by" VARCHAR(100),
    "reversed_by_id" VARCHAR(36),
    "reversed_at" TIMESTAMP(3),
    "reverse_reason" VARCHAR(500),
    "reverse_posting_group_id" UUID,
    "created_by" VARCHAR(100) NOT NULL,
    "created_by_id" VARCHAR(36) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "qc_handovers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "qc_handover_items" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "handover_id" UUID NOT NULL,
    "lot_id" UUID NOT NULL,
    "source_warehouse_id" VARCHAR(255) NOT NULL,
    "destination_warehouse_id" VARCHAR(255) NOT NULL,
    "qty" DECIMAL(18,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "qc_handover_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "qc_approvals" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "handover_id" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "stage" "QCApprovalStage" NOT NULL,
    "decision" "QCApprovalDecision" NOT NULL,
    "reason" VARCHAR(500),
    "actor_id" VARCHAR(36) NOT NULL,
    "actor_email" VARCHAR(100) NOT NULL,
    "actor_name" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "qc_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "qc_attachments" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "owner_type" "QCAttachmentOwnerType" NOT NULL,
    "incoming_id" UUID,
    "issue_id" UUID,
    "handover_id" UUID,
    "title" VARCHAR(120) NOT NULL,
    "file_key" VARCHAR(255) NOT NULL,
    "original_name" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "uploaded_by" VARCHAR(100) NOT NULL,
    "idempotency_key" UUID NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),
    "deleted_by" VARCHAR(100),
    "delete_reason" VARCHAR(500),
    "delete_idempotency_key" UUID,
    "delete_request_hash" VARCHAR(64),

    CONSTRAINT "qc_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "qc_audit_events" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "event_type" "QCAuditEventType" NOT NULL,
    "incoming_id" UUID,
    "issue_id" UUID,
    "handover_id" UUID,
    "lot_id" UUID,
    "source_type" VARCHAR(50),
    "source_id" UUID,
    "posting_group_id" UUID,
    "idempotency_scope" VARCHAR(64),
    "idempotency_key" UUID,
    "request_hash" VARCHAR(64),
    "payload" JSONB,
    "actor_id" VARCHAR(36) NOT NULL,
    "actor_email" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "qc_audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "qc_incomings_slug_key" ON "qc_incomings"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "qc_incomings_incoming_number_key" ON "qc_incomings"("incoming_number");

-- CreateIndex
CREATE UNIQUE INDEX "qc_incomings_receipt_id_key" ON "qc_incomings"("receipt_id");

-- CreateIndex
CREATE INDEX "qc_incomings_status_created_at_idx" ON "qc_incomings"("status", "created_at");

-- CreateIndex
CREATE INDEX "qc_incomings_qc_warehouse_id_created_at_idx" ON "qc_incomings"("qc_warehouse_id", "created_at");

-- CreateIndex
CREATE INDEX "qc_incomings_destination_warehouse_id_created_at_idx" ON "qc_incomings"("destination_warehouse_id", "created_at");

-- CreateIndex
CREATE INDEX "qc_incomings_po_id_created_at_idx" ON "qc_incomings"("po_id", "created_at");

-- CreateIndex
CREATE INDEX "qc_incomings_sj_date_idx" ON "qc_incomings"("sj_date");

-- CreateIndex
CREATE INDEX "qc_incomings_incoming_number_trgm_idx" ON "qc_incomings" USING GIN ("incoming_number" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "qc_incomings_sj_number_trgm_idx" ON "qc_incomings" USING GIN ("sj_number" gin_trgm_ops);

-- CreateIndex
CREATE UNIQUE INDEX "qc_incomings_id_po_id_key" ON "qc_incomings"("id", "po_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_incomings_id_qc_warehouse_id_destination_warehouse_id_key" ON "qc_incomings"("id", "qc_warehouse_id", "destination_warehouse_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_incoming_items_slug_key" ON "qc_incoming_items"("slug");

-- CreateIndex
CREATE INDEX "qc_incoming_items_po_item_id_idx" ON "qc_incoming_items"("po_item_id");

-- CreateIndex
CREATE INDEX "qc_incoming_items_po_id_idx" ON "qc_incoming_items"("po_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_incoming_items_incoming_id_po_item_id_key" ON "qc_incoming_items"("incoming_id", "po_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_incoming_items_id_incoming_id_po_item_id_rm_id_key" ON "qc_incoming_items"("id", "incoming_id", "po_item_id", "rm_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_lots_slug_key" ON "qc_lots"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "qc_lots_lot_code_key" ON "qc_lots"("lot_code");

-- CreateIndex
CREATE UNIQUE INDEX "qc_lots_receipt_item_id_key" ON "qc_lots"("receipt_item_id");

-- CreateIndex
CREATE INDEX "qc_lots_incoming_id_idx" ON "qc_lots"("incoming_id");

-- CreateIndex
CREATE INDEX "qc_lots_incoming_item_id_idx" ON "qc_lots"("incoming_item_id");

-- CreateIndex
CREATE INDEX "qc_lots_po_item_id_idx" ON "qc_lots"("po_item_id");

-- CreateIndex
CREATE INDEX "qc_lots_supplier_batch_idx" ON "qc_lots"("supplier_batch");

-- CreateIndex
CREATE INDEX "qc_lots_qc_warehouse_id_rm_id_idx" ON "qc_lots"("qc_warehouse_id", "rm_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_lots_id_incoming_id_key" ON "qc_lots"("id", "incoming_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_lots_id_qc_warehouse_id_key" ON "qc_lots"("id", "qc_warehouse_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_lots_id_qc_warehouse_id_destination_warehouse_id_key" ON "qc_lots"("id", "qc_warehouse_id", "destination_warehouse_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_counts_slug_key" ON "qc_counts"("slug");

-- CreateIndex
CREATE INDEX "qc_counts_lot_id_created_at_idx" ON "qc_counts"("lot_id", "created_at");

-- CreateIndex
CREATE INDEX "qc_counts_incoming_id_created_at_idx" ON "qc_counts"("incoming_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "qc_counts_id_incoming_id_key" ON "qc_counts"("id", "incoming_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_decisions_slug_key" ON "qc_decisions"("slug");

-- CreateIndex
CREATE INDEX "qc_decisions_lot_id_created_at_idx" ON "qc_decisions"("lot_id", "created_at");

-- CreateIndex
CREATE INDEX "qc_decisions_incoming_id_created_at_idx" ON "qc_decisions"("incoming_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "qc_decisions_id_incoming_id_key" ON "qc_decisions"("id", "incoming_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_incoming_corrections_slug_key" ON "qc_incoming_corrections"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "qc_incoming_corrections_lot_id_key" ON "qc_incoming_corrections"("lot_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_incoming_corrections_count_id_key" ON "qc_incoming_corrections"("count_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_incoming_corrections_decision_id_key" ON "qc_incoming_corrections"("decision_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_incoming_corrections_reversal_receipt_item_id_key" ON "qc_incoming_corrections"("reversal_receipt_item_id");

-- CreateIndex
CREATE INDEX "qc_incoming_corrections_incoming_id_created_at_idx" ON "qc_incoming_corrections"("incoming_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipt_quantity_corrections_slug_key" ON "purchase_receipt_quantity_corrections"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipt_quantity_corrections_count_id_key" ON "purchase_receipt_quantity_corrections"("count_id");

-- CreateIndex
CREATE UNIQUE INDEX "prqc_incoming_correction_id_key" ON "purchase_receipt_quantity_corrections"("incoming_correction_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipt_quantity_corrections_reversal_of_id_key" ON "purchase_receipt_quantity_corrections"("reversal_of_id");

-- CreateIndex
CREATE INDEX "purchase_receipt_quantity_corrections_po_id_idx" ON "purchase_receipt_quantity_corrections"("po_id");

-- CreateIndex
CREATE INDEX "purchase_receipt_quantity_corrections_po_item_id_idx" ON "purchase_receipt_quantity_corrections"("po_item_id");

-- CreateIndex
CREATE INDEX "purchase_receipt_quantity_corrections_receipt_item_id_idx" ON "purchase_receipt_quantity_corrections"("receipt_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_issues_slug_key" ON "qc_issues"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "qc_issues_issue_number_key" ON "qc_issues"("issue_number");

-- CreateIndex
CREATE INDEX "qc_issues_type_status_created_at_idx" ON "qc_issues"("type", "status", "created_at");

-- CreateIndex
CREATE INDEX "qc_issues_status_created_at_idx" ON "qc_issues"("status", "created_at");

-- CreateIndex
CREATE INDEX "qc_issues_qc_warehouse_id_created_at_idx" ON "qc_issues"("qc_warehouse_id", "created_at");

-- CreateIndex
CREATE INDEX "qc_issues_recipient_name_idx" ON "qc_issues"("recipient_name");

-- CreateIndex
CREATE INDEX "qc_issues_due_date_idx" ON "qc_issues"("due_date");

-- CreateIndex
CREATE INDEX "qc_issues_issue_number_trgm_idx" ON "qc_issues" USING GIN ("issue_number" gin_trgm_ops);

-- CreateIndex
CREATE UNIQUE INDEX "qc_issues_id_qc_warehouse_id_key" ON "qc_issues"("id", "qc_warehouse_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_issue_items_slug_key" ON "qc_issue_items"("slug");

-- CreateIndex
CREATE INDEX "qc_issue_items_lot_id_idx" ON "qc_issue_items"("lot_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_issue_items_issue_id_lot_id_source_condition_key" ON "qc_issue_items"("issue_id", "lot_id", "source_condition");

-- CreateIndex
CREATE UNIQUE INDEX "qc_issue_items_id_issue_id_key" ON "qc_issue_items"("id", "issue_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_returns_slug_key" ON "qc_returns"("slug");

-- CreateIndex
CREATE INDEX "qc_returns_issue_item_id_idx" ON "qc_returns"("issue_item_id");

-- CreateIndex
CREATE INDEX "qc_returns_issue_id_created_at_idx" ON "qc_returns"("issue_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "qc_returns_id_issue_id_key" ON "qc_returns"("id", "issue_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_loan_settlements_slug_key" ON "qc_loan_settlements"("slug");

-- CreateIndex
CREATE INDEX "qc_loan_settlements_issue_item_id_idx" ON "qc_loan_settlements"("issue_item_id");

-- CreateIndex
CREATE INDEX "qc_loan_settlements_issue_id_created_at_idx" ON "qc_loan_settlements"("issue_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "qc_loan_settlements_id_issue_id_key" ON "qc_loan_settlements"("id", "issue_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_issue_corrections_slug_key" ON "qc_issue_corrections"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "qc_issue_corrections_return_id_key" ON "qc_issue_corrections"("return_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_issue_corrections_settlement_id_key" ON "qc_issue_corrections"("settlement_id");

-- CreateIndex
CREATE INDEX "qc_issue_corrections_issue_id_created_at_idx" ON "qc_issue_corrections"("issue_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "qc_issue_corrections_one_issue_reversal" ON "qc_issue_corrections"("issue_id") WHERE (kind = 'ISSUE');

-- CreateIndex
CREATE UNIQUE INDEX "qc_handovers_slug_key" ON "qc_handovers"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "qc_handovers_handover_number_key" ON "qc_handovers"("handover_number");

-- CreateIndex
CREATE UNIQUE INDEX "qc_handovers_receive_posting_group_id_key" ON "qc_handovers"("receive_posting_group_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_handovers_reverse_posting_group_id_key" ON "qc_handovers"("reverse_posting_group_id");

-- CreateIndex
CREATE INDEX "qc_handovers_status_created_at_idx" ON "qc_handovers"("status", "created_at");

-- CreateIndex
CREATE INDEX "qc_handovers_source_warehouse_id_created_at_idx" ON "qc_handovers"("source_warehouse_id", "created_at");

-- CreateIndex
CREATE INDEX "qc_handovers_destination_warehouse_id_created_at_idx" ON "qc_handovers"("destination_warehouse_id", "created_at");

-- CreateIndex
CREATE INDEX "qc_handovers_handover_number_trgm_idx" ON "qc_handovers" USING GIN ("handover_number" gin_trgm_ops);

-- CreateIndex
CREATE UNIQUE INDEX "qc_handovers_id_warehouses_key" ON "qc_handovers"("id", "source_warehouse_id", "destination_warehouse_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_handover_items_slug_key" ON "qc_handover_items"("slug");

-- CreateIndex
CREATE INDEX "qc_handover_items_lot_id_idx" ON "qc_handover_items"("lot_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_handover_items_handover_id_lot_id_key" ON "qc_handover_items"("handover_id", "lot_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_approvals_slug_key" ON "qc_approvals"("slug");

-- CreateIndex
CREATE INDEX "qc_approvals_actor_id_created_at_idx" ON "qc_approvals"("actor_id", "created_at");

-- CreateIndex
CREATE INDEX "qc_approvals_created_at_idx" ON "qc_approvals"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "qc_approvals_handover_id_revision_stage_key" ON "qc_approvals"("handover_id", "revision", "stage");

-- CreateIndex
CREATE UNIQUE INDEX "qc_attachments_slug_key" ON "qc_attachments"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "qc_attachments_file_key_key" ON "qc_attachments"("file_key");

-- CreateIndex
CREATE INDEX "qc_attachments_incoming_id_deleted_at_idx" ON "qc_attachments"("incoming_id", "deleted_at");

-- CreateIndex
CREATE INDEX "qc_attachments_issue_id_deleted_at_idx" ON "qc_attachments"("issue_id", "deleted_at");

-- CreateIndex
CREATE INDEX "qc_attachments_handover_id_deleted_at_idx" ON "qc_attachments"("handover_id", "deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "qc_attachments_owner_type_idempotency_key_key" ON "qc_attachments"("owner_type", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "qc_attachments_owner_type_delete_idempotency_key_key" ON "qc_attachments"("owner_type", "delete_idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "qc_audit_events_slug_key" ON "qc_audit_events"("slug");

-- CreateIndex
CREATE INDEX "qc_audit_events_incoming_id_created_at_idx" ON "qc_audit_events"("incoming_id", "created_at");

-- CreateIndex
CREATE INDEX "qc_audit_events_issue_id_created_at_idx" ON "qc_audit_events"("issue_id", "created_at");

-- CreateIndex
CREATE INDEX "qc_audit_events_handover_id_created_at_idx" ON "qc_audit_events"("handover_id", "created_at");

-- CreateIndex
CREATE INDEX "qc_audit_events_lot_id_idx" ON "qc_audit_events"("lot_id");

-- CreateIndex
CREATE INDEX "qc_audit_events_source_type_source_id_idx" ON "qc_audit_events"("source_type", "source_id");

-- CreateIndex
CREATE INDEX "qc_audit_events_posting_group_id_idx" ON "qc_audit_events"("posting_group_id");

-- CreateIndex
CREATE INDEX "qc_audit_events_actor_id_created_at_idx" ON "qc_audit_events"("actor_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "qc_audit_events_idempotency_scope_idempotency_key_key" ON "qc_audit_events"("idempotency_scope", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_items_id_po_id_rm_id_key" ON "purchase_order_items"("id", "po_id", "rm_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipt_items_id_po_item_id_key" ON "purchase_receipt_items"("id", "po_item_id");

-- AddForeignKey
ALTER TABLE "qc_incomings" ADD CONSTRAINT "qc_incomings_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_incomings" ADD CONSTRAINT "qc_incomings_qc_warehouse_id_fkey" FOREIGN KEY ("qc_warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_incomings" ADD CONSTRAINT "qc_incomings_destination_warehouse_id_fkey" FOREIGN KEY ("destination_warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_incomings" ADD CONSTRAINT "qc_incomings_receipt_po_id_fkey" FOREIGN KEY ("receipt_id", "po_id") REFERENCES "purchase_receipts"("id", "po_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_incoming_items" ADD CONSTRAINT "qc_incoming_items_incoming_po_id_fkey" FOREIGN KEY ("incoming_id", "po_id") REFERENCES "qc_incomings"("id", "po_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_incoming_items" ADD CONSTRAINT "qc_incoming_items_po_item_fkey" FOREIGN KEY ("po_item_id", "po_id", "rm_id") REFERENCES "purchase_order_items"("id", "po_id", "rm_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_lots" ADD CONSTRAINT "qc_lots_incoming_warehouses_fkey" FOREIGN KEY ("incoming_id", "qc_warehouse_id", "destination_warehouse_id") REFERENCES "qc_incomings"("id", "qc_warehouse_id", "destination_warehouse_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_lots" ADD CONSTRAINT "qc_lots_incoming_item_fkey" FOREIGN KEY ("incoming_item_id", "incoming_id", "po_item_id", "rm_id") REFERENCES "qc_incoming_items"("id", "incoming_id", "po_item_id", "rm_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_lots" ADD CONSTRAINT "qc_lots_receipt_item_fkey" FOREIGN KEY ("receipt_item_id", "po_item_id") REFERENCES "purchase_receipt_items"("id", "po_item_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_counts" ADD CONSTRAINT "qc_counts_lot_incoming_id_fkey" FOREIGN KEY ("lot_id", "incoming_id") REFERENCES "qc_lots"("id", "incoming_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_decisions" ADD CONSTRAINT "qc_decisions_lot_incoming_id_fkey" FOREIGN KEY ("lot_id", "incoming_id") REFERENCES "qc_lots"("id", "incoming_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_incoming_corrections" ADD CONSTRAINT "qc_incoming_corrections_incoming_id_fkey" FOREIGN KEY ("incoming_id") REFERENCES "qc_incomings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_incoming_corrections" ADD CONSTRAINT "qc_incoming_corrections_lot_fkey" FOREIGN KEY ("lot_id", "incoming_id") REFERENCES "qc_lots"("id", "incoming_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_incoming_corrections" ADD CONSTRAINT "qc_incoming_corrections_count_fkey" FOREIGN KEY ("count_id", "incoming_id") REFERENCES "qc_counts"("id", "incoming_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_incoming_corrections" ADD CONSTRAINT "qc_incoming_corrections_decision_fkey" FOREIGN KEY ("decision_id", "incoming_id") REFERENCES "qc_decisions"("id", "incoming_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_incoming_corrections" ADD CONSTRAINT "qc_incoming_corrections_reversal_receipt_item_id_fkey" FOREIGN KEY ("reversal_receipt_item_id") REFERENCES "purchase_receipt_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt_quantity_corrections" ADD CONSTRAINT "prqc_po_item_po_id_fkey" FOREIGN KEY ("po_item_id", "po_id") REFERENCES "purchase_order_items"("id", "po_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt_quantity_corrections" ADD CONSTRAINT "prqc_receipt_item_fkey" FOREIGN KEY ("receipt_item_id", "po_item_id") REFERENCES "purchase_receipt_items"("id", "po_item_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt_quantity_corrections" ADD CONSTRAINT "prqc_count_id_fkey" FOREIGN KEY ("count_id") REFERENCES "qc_counts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt_quantity_corrections" ADD CONSTRAINT "prqc_incoming_correction_id_fkey" FOREIGN KEY ("incoming_correction_id") REFERENCES "qc_incoming_corrections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt_quantity_corrections" ADD CONSTRAINT "prqc_reversal_of_id_fkey" FOREIGN KEY ("reversal_of_id") REFERENCES "purchase_receipt_quantity_corrections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_issues" ADD CONSTRAINT "qc_issues_qc_warehouse_id_fkey" FOREIGN KEY ("qc_warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_issue_items" ADD CONSTRAINT "qc_issue_items_issue_warehouse_fkey" FOREIGN KEY ("issue_id", "qc_warehouse_id") REFERENCES "qc_issues"("id", "qc_warehouse_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_issue_items" ADD CONSTRAINT "qc_issue_items_lot_warehouse_fkey" FOREIGN KEY ("lot_id", "qc_warehouse_id") REFERENCES "qc_lots"("id", "qc_warehouse_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_returns" ADD CONSTRAINT "qc_returns_issue_item_fkey" FOREIGN KEY ("issue_item_id", "issue_id") REFERENCES "qc_issue_items"("id", "issue_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_loan_settlements" ADD CONSTRAINT "qc_loan_settlements_issue_item_fkey" FOREIGN KEY ("issue_item_id", "issue_id") REFERENCES "qc_issue_items"("id", "issue_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_issue_corrections" ADD CONSTRAINT "qc_issue_corrections_issue_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "qc_issues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_issue_corrections" ADD CONSTRAINT "qc_issue_corrections_return_fkey" FOREIGN KEY ("return_id", "issue_id") REFERENCES "qc_returns"("id", "issue_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_issue_corrections" ADD CONSTRAINT "qc_issue_corrections_settlement_fkey" FOREIGN KEY ("settlement_id", "issue_id") REFERENCES "qc_loan_settlements"("id", "issue_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_handovers" ADD CONSTRAINT "qc_handovers_source_warehouse_id_fkey" FOREIGN KEY ("source_warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_handovers" ADD CONSTRAINT "qc_handovers_destination_warehouse_id_fkey" FOREIGN KEY ("destination_warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_handover_items" ADD CONSTRAINT "qc_handover_items_handover_warehouses_fkey" FOREIGN KEY ("handover_id", "source_warehouse_id", "destination_warehouse_id") REFERENCES "qc_handovers"("id", "source_warehouse_id", "destination_warehouse_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_handover_items" ADD CONSTRAINT "qc_handover_items_lot_warehouses_fkey" FOREIGN KEY ("lot_id", "source_warehouse_id", "destination_warehouse_id") REFERENCES "qc_lots"("id", "qc_warehouse_id", "destination_warehouse_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_approvals" ADD CONSTRAINT "qc_approvals_handover_id_fkey" FOREIGN KEY ("handover_id") REFERENCES "qc_handovers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_attachments" ADD CONSTRAINT "qc_attachments_incoming_id_fkey" FOREIGN KEY ("incoming_id") REFERENCES "qc_incomings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_attachments" ADD CONSTRAINT "qc_attachments_issue_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "qc_issues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_attachments" ADD CONSTRAINT "qc_attachments_handover_id_fkey" FOREIGN KEY ("handover_id") REFERENCES "qc_handovers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_audit_events" ADD CONSTRAINT "qc_audit_events_incoming_id_fkey" FOREIGN KEY ("incoming_id") REFERENCES "qc_incomings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_audit_events" ADD CONSTRAINT "qc_audit_events_issue_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "qc_issues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_audit_events" ADD CONSTRAINT "qc_audit_events_handover_id_fkey" FOREIGN KEY ("handover_id") REFERENCES "qc_handovers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_audit_events" ADD CONSTRAINT "qc_audit_events_lot_id_fkey" FOREIGN KEY ("lot_id") REFERENCES "qc_lots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Quantity, state, source, and owner rules (CHECK).
ALTER TABLE "qc_incomings" ADD CONSTRAINT "qc_incomings_version_positive_check" CHECK ("version" > 0);
ALTER TABLE "qc_incomings" ADD CONSTRAINT "qc_incomings_warehouses_check"
    CHECK ("qc_warehouse_id" <> "destination_warehouse_id");
-- AWAITING_RECEIPT has no receipt; QUANTITY_CHECK and later states have the receipt and received_on.
-- CANCELLED can keep a receipt after a RECEIVE correction.
ALTER TABLE "qc_incomings" ADD CONSTRAINT "qc_incomings_receipt_order_check"
    CHECK (("receipt_id" IS NULL) = ("received_on" IS NULL)
       AND ("status" <> 'AWAITING_RECEIPT' OR "receipt_id" IS NULL)
       AND ("status" NOT IN ('QUANTITY_CHECK', 'QUALITY_CHECK', 'INSPECTION_COMPLETED') OR "receipt_id" IS NOT NULL));
ALTER TABLE "qc_incomings" ADD CONSTRAINT "qc_incomings_received_on_check"
    CHECK ("received_on" IS NULL OR "received_on" >= "sj_date");
ALTER TABLE "qc_incomings" ADD CONSTRAINT "qc_incomings_cancel_check"
    CHECK ("status" <> 'CANCELLED' OR ("cancelled_at" IS NOT NULL AND "cancel_reason" IS NOT NULL));

ALTER TABLE "qc_incoming_items" ADD CONSTRAINT "qc_incoming_items_quantity_check"
    CHECK ("sj_qty" > 0 AND "allocated_qty" >= 0 AND "received_qty" >= 0);

ALTER TABLE "qc_lots" ADD CONSTRAINT "qc_lots_version_positive_check" CHECK ("version" > 0);
ALTER TABLE "qc_lots" ADD CONSTRAINT "qc_lots_quantity_check"
    CHECK ("received_qty" > 0 AND "accepted_qty" >= 0 AND "good_qty" >= 0 AND "hold_qty" >= 0 AND "reject_qty" >= 0
       AND "allocated_good_qty" >= 0 AND "issued_permanent_qty" >= 0 AND "loan_outstanding_qty" >= 0
       AND "handed_over_qty" >= 0);
ALTER TABLE "qc_lots" ADD CONSTRAINT "qc_lots_allocation_check" CHECK ("allocated_good_qty" <= "good_qty");
-- accepted = GOOD + HOLD + REJECT + permanent issue + outstanding loan + handed over to RM.
ALTER TABLE "qc_lots" ADD CONSTRAINT "qc_lots_balance_check"
    CHECK ("good_qty" + "hold_qty" + "reject_qty" + "issued_permanent_qty" + "loan_outstanding_qty" + "handed_over_qty"
         = "accepted_qty");

ALTER TABLE "qc_counts" ADD CONSTRAINT "qc_counts_quantity_check"
    CHECK ("expected_qty" >= 0 AND "previous_qty" >= 0 AND "actual_qty" >= 0
       AND "delta_qty" = "actual_qty" - "previous_qty");
ALTER TABLE "qc_counts" ADD CONSTRAINT "qc_counts_reason_check"
    CHECK (("matches_sj" AND "actual_qty" = "expected_qty") OR (NOT "matches_sj" AND "reason" IS NOT NULL));
ALTER TABLE "qc_counts" ADD CONSTRAINT "qc_counts_posting_check"
    CHECK (("delta_qty" = 0) = ("posting_group_id" IS NULL));

ALTER TABLE "purchase_receipt_quantity_corrections" ADD CONSTRAINT "prqc_delta_check" CHECK ("delta_qty" <> 0);
ALTER TABLE "purchase_receipt_quantity_corrections" ADD CONSTRAINT "prqc_source_check"
    CHECK (num_nonnulls("count_id", "incoming_correction_id") = 1);
ALTER TABLE "purchase_receipt_quantity_corrections" ADD CONSTRAINT "prqc_reversal_check"
    CHECK (("reversal_of_id" IS NULL) = ("incoming_correction_id" IS NULL));

ALTER TABLE "qc_decisions" ADD CONSTRAINT "qc_decisions_quantity_check"
    CHECK ("good_qty" >= 0 AND "reject_qty" >= 0 AND "good_qty" + "reject_qty" > 0);
ALTER TABLE "qc_decisions" ADD CONSTRAINT "qc_decisions_reason_check"
    CHECK ("reject_qty" = 0 OR "reason" IS NOT NULL);

ALTER TABLE "qc_incoming_corrections" ADD CONSTRAINT "qc_incoming_corrections_source_check"
    CHECK (("kind" = 'RECEIVE') = ("lot_id" IS NOT NULL)
       AND ("kind" = 'COUNT') = ("count_id" IS NOT NULL)
       AND ("kind" = 'DECISION') = ("decision_id" IS NOT NULL)
       AND ("kind" = 'RECEIVE') = ("reversal_receipt_item_id" IS NOT NULL));

ALTER TABLE "qc_issues" ADD CONSTRAINT "qc_issues_version_positive_check" CHECK ("version" > 0);
ALTER TABLE "qc_issues" ADD CONSTRAINT "qc_issues_purpose_check"
    CHECK ("purpose" <> 'OTHER' OR "purpose_detail" IS NOT NULL);
ALTER TABLE "qc_issues" ADD CONSTRAINT "qc_issues_consumption_check"
    CHECK ("type" = 'LOAN' OR ("due_date" IS NULL AND "reason" IS NOT NULL AND "status" IN ('POSTED', 'REVERSED')));
ALTER TABLE "qc_issues" ADD CONSTRAINT "qc_issues_due_date_check"
    CHECK ("due_date" IS NULL OR "due_date" >= "occurred_on");
ALTER TABLE "qc_issues" ADD CONSTRAINT "qc_issues_reversal_check"
    CHECK (("status" = 'REVERSED') = ("reversed_at" IS NOT NULL AND "reverse_reason" IS NOT NULL));

ALTER TABLE "qc_issue_items" ADD CONSTRAINT "qc_issue_items_quantity_check"
    CHECK ("issued_qty" > 0 AND "returned_qty" >= 0 AND "settled_qty" >= 0
       AND "returned_qty" + "settled_qty" <= "issued_qty");
ALTER TABLE "qc_returns" ADD CONSTRAINT "qc_returns_qty_positive_check" CHECK ("qty" > 0);
ALTER TABLE "qc_loan_settlements" ADD CONSTRAINT "qc_loan_settlements_qty_positive_check" CHECK ("qty" > 0);
ALTER TABLE "qc_issue_corrections" ADD CONSTRAINT "qc_issue_corrections_source_check"
    CHECK (("kind" = 'RETURN') = ("return_id" IS NOT NULL)
       AND ("kind" = 'SETTLEMENT') = ("settlement_id" IS NOT NULL));

ALTER TABLE "qc_handovers" ADD CONSTRAINT "qc_handovers_version_positive_check"
    CHECK ("version" > 0 AND "revision" > 0);
ALTER TABLE "qc_handovers" ADD CONSTRAINT "qc_handovers_warehouses_check"
    CHECK ("source_warehouse_id" <> "destination_warehouse_id");
ALTER TABLE "qc_handovers" ADD CONSTRAINT "qc_handovers_receive_check"
    CHECK ("status" NOT IN ('RECEIVED', 'REVERSED')
       OR ("received_at" IS NOT NULL AND "received_by_id" IS NOT NULL AND "surrendered_by_id" IS NOT NULL
           AND "receive_posting_group_id" IS NOT NULL));
ALTER TABLE "qc_handovers" ADD CONSTRAINT "qc_handovers_reversal_check"
    CHECK (("status" = 'REVERSED')
         = ("reversed_at" IS NOT NULL AND "reverse_reason" IS NOT NULL AND "reverse_posting_group_id" IS NOT NULL));
ALTER TABLE "qc_handovers" ADD CONSTRAINT "qc_handovers_cancel_check"
    CHECK ("status" <> 'CANCELLED' OR ("cancelled_at" IS NOT NULL AND "cancel_reason" IS NOT NULL));
ALTER TABLE "qc_handover_items" ADD CONSTRAINT "qc_handover_items_qty_positive_check" CHECK ("qty" > 0);

ALTER TABLE "qc_approvals" ADD CONSTRAINT "qc_approvals_revision_positive_check" CHECK ("revision" > 0);
ALTER TABLE "qc_approvals" ADD CONSTRAINT "qc_approvals_reason_check"
    CHECK ("decision" = 'APPROVED' OR "reason" IS NOT NULL);

ALTER TABLE "qc_attachments" ADD CONSTRAINT "qc_attachments_size_check" CHECK ("size_bytes" BETWEEN 1 AND 52428800);
ALTER TABLE "qc_attachments" ADD CONSTRAINT "qc_attachments_owner_check"
    CHECK (("owner_type" = 'INCOMING') = ("incoming_id" IS NOT NULL)
       AND ("owner_type" = 'ISSUE') = ("issue_id" IS NOT NULL)
       AND ("owner_type" = 'HANDOVER') = ("handover_id" IS NOT NULL));
ALTER TABLE "qc_attachments" ADD CONSTRAINT "qc_attachments_delete_check"
    CHECK ("deleted_at" IS NULL OR ("deleted_by" IS NOT NULL AND "delete_reason" IS NOT NULL));

ALTER TABLE "qc_audit_events" ADD CONSTRAINT "qc_audit_events_owner_check"
    CHECK (num_nonnulls("incoming_id", "issue_id", "handover_id") = 1);
ALTER TABLE "qc_audit_events" ADD CONSTRAINT "qc_audit_events_idempotency_check"
    CHECK (("idempotency_scope" IS NULL) = ("idempotency_key" IS NULL)
       AND ("idempotency_key" IS NULL) = ("request_hash" IS NULL));
