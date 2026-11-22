-- CreateEnum
CREATE TYPE "StockTransferStatus" AS ENUM ('DRAFT', 'PACKING_LIST', 'PREPARED', 'PENDING_SEND_APPROVAL', 'READY_TO_SEND', 'IN_TRANSIT', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "StockTransferReceiptStatus" AS ENUM ('PENDING_APPROVAL', 'ACCEPTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "StockTransferResolutionKind" AS ENUM ('RETURN', 'LOSS');

-- CreateEnum
CREATE TYPE "StockTransferResolutionStatus" AS ENUM ('PENDING', 'DONE', 'REJECTED', 'CANCELLED');



-- CreateTable
CREATE TABLE "stock_transfers" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "document_number" VARCHAR(30) NOT NULL,
    "entity_type" "MovementEntityType" NOT NULL,
    "status" "StockTransferStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "source_warehouse_id" VARCHAR(255) NOT NULL,
    "destination_warehouse_id" VARCHAR(255) NOT NULL,
    "notes" VARCHAR(2000),
    "send_approval_required" BOOLEAN,
    "send_posting_group_id" UUID,
    "sent_by_id" VARCHAR(36),
    "sent_by" VARCHAR(100),
    "sent_at" TIMESTAMP(3),
    "cancel_reason" VARCHAR(500),
    "cancelled_by_id" VARCHAR(36),
    "cancelled_by" VARCHAR(100),
    "cancelled_at" TIMESTAMP(3),
    "created_by_id" VARCHAR(36) NOT NULL,
    "created_by" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stock_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_transfer_items" (
    "id" UUID NOT NULL,
    "transfer_id" UUID NOT NULL,
    "rm_id" TEXT,
    "fg_id" TEXT,
    "stock_condition" "StockCondition" NOT NULL,
    "requested_qty" DECIMAL(18,2) NOT NULL,
    "prepared_qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "sent_qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "received_qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "returned_qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "lost_qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "pending_qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stock_transfer_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_transfer_receipts" (
    "id" UUID NOT NULL,
    "transfer_id" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "status" "StockTransferReceiptStatus" NOT NULL,
    "approval_required" BOOLEAN NOT NULL,
    "checked_by_id" VARCHAR(36) NOT NULL,
    "checked_by" VARCHAR(100) NOT NULL,
    "decided_by_id" VARCHAR(36),
    "decided_by" VARCHAR(100),
    "decided_at" TIMESTAMP(3),
    "reject_reason" VARCHAR(500),
    "posting_group_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stock_transfer_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_transfer_receipt_items" (
    "id" UUID NOT NULL,
    "receipt_id" UUID NOT NULL,
    "transfer_item_id" UUID NOT NULL,
    "qty" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "stock_transfer_receipt_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_transfer_resolutions" (
    "id" UUID NOT NULL,
    "transfer_id" UUID NOT NULL,
    "transfer_item_id" UUID NOT NULL,
    "kind" "StockTransferResolutionKind" NOT NULL,
    "status" "StockTransferResolutionStatus" NOT NULL DEFAULT 'PENDING',
    "qty" DECIMAL(18,2) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "recorded_by_id" VARCHAR(36) NOT NULL,
    "recorded_by" VARCHAR(100) NOT NULL,
    "decided_by_id" VARCHAR(36),
    "decided_by" VARCHAR(100),
    "decided_at" TIMESTAMP(3),
    "reject_reason" VARCHAR(500),
    "posting_group_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stock_transfer_resolutions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_transfer_events" (
    "id" UUID NOT NULL,
    "transfer_id" UUID NOT NULL,
    "action" VARCHAR(50) NOT NULL,
    "status_before" "StockTransferStatus",
    "status_after" "StockTransferStatus",
    "reason" VARCHAR(500),
    "actor_id" VARCHAR(36) NOT NULL,
    "actor_email" VARCHAR(100) NOT NULL,
    "actor_name" VARCHAR(255) NOT NULL,
    "idempotency_scope" VARCHAR(64) NOT NULL,
    "idempotency_key" UUID NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_transfer_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_transfer_approval_policies" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "send_approval_enabled" BOOLEAN NOT NULL,
    "receive_approval_enabled" BOOLEAN NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stock_transfer_approval_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_transfer_approval_policy_changes" (
    "id" UUID NOT NULL,
    "policy_id" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL,
    "before_send_enabled" BOOLEAN NOT NULL,
    "after_send_enabled" BOOLEAN NOT NULL,
    "before_receive_enabled" BOOLEAN NOT NULL,
    "after_receive_enabled" BOOLEAN NOT NULL,
    "actor_id" VARCHAR(36) NOT NULL,
    "actor_email" VARCHAR(100) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "idempotency_scope" VARCHAR(64) NOT NULL,
    "idempotency_key" UUID NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_transfer_approval_policy_changes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfers_slug_key" ON "stock_transfers"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfers_document_number_key" ON "stock_transfers"("document_number");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfers_send_posting_group_id_key" ON "stock_transfers"("send_posting_group_id");

-- CreateIndex
CREATE INDEX "stock_transfers_source_warehouse_id_created_at_idx" ON "stock_transfers"("source_warehouse_id", "created_at");

-- CreateIndex
CREATE INDEX "stock_transfers_destination_warehouse_id_created_at_idx" ON "stock_transfers"("destination_warehouse_id", "created_at");

-- CreateIndex
CREATE INDEX "stock_transfers_status_created_at_idx" ON "stock_transfers"("status", "created_at");

-- CreateIndex
CREATE INDEX "stock_transfers_document_number_trgm_idx" ON "stock_transfers" USING GIN ("document_number" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "stock_transfer_items_transfer_id_idx" ON "stock_transfer_items"("transfer_id");

-- CreateIndex
CREATE INDEX "stock_transfer_items_rm_id_idx" ON "stock_transfer_items"("rm_id");

-- CreateIndex
CREATE INDEX "stock_transfer_items_fg_id_idx" ON "stock_transfer_items"("fg_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfer_items_transfer_id_rm_id_stock_condition_key" ON "stock_transfer_items"("transfer_id", "rm_id", "stock_condition");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfer_items_transfer_id_fg_id_stock_condition_key" ON "stock_transfer_items"("transfer_id", "fg_id", "stock_condition");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfer_receipts_posting_group_id_key" ON "stock_transfer_receipts"("posting_group_id");

-- CreateIndex
CREATE INDEX "stock_transfer_receipts_transfer_id_created_at_idx" ON "stock_transfer_receipts"("transfer_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfer_receipts_transfer_id_sequence_key" ON "stock_transfer_receipts"("transfer_id", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfer_receipts_one_pending_key" ON "stock_transfer_receipts"("transfer_id") WHERE (status = 'PENDING_APPROVAL');

-- CreateIndex
CREATE INDEX "stock_transfer_receipt_items_transfer_item_id_idx" ON "stock_transfer_receipt_items"("transfer_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfer_receipt_items_receipt_id_transfer_item_id_key" ON "stock_transfer_receipt_items"("receipt_id", "transfer_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfer_resolutions_posting_group_id_key" ON "stock_transfer_resolutions"("posting_group_id");

-- CreateIndex
CREATE INDEX "stock_transfer_resolutions_transfer_id_status_idx" ON "stock_transfer_resolutions"("transfer_id", "status");

-- CreateIndex
CREATE INDEX "stock_transfer_resolutions_transfer_item_id_idx" ON "stock_transfer_resolutions"("transfer_item_id");

-- CreateIndex
CREATE INDEX "stock_transfer_events_transfer_id_created_at_idx" ON "stock_transfer_events"("transfer_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfer_events_idempotency_key" ON "stock_transfer_events"("idempotency_scope", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfer_approval_policy_changes_policy_id_revision_key" ON "stock_transfer_approval_policy_changes"("policy_id", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfer_approval_policy_changes_idempotency_key" ON "stock_transfer_approval_policy_changes"("idempotency_scope", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "warehouses_one_in_transit_key" ON "warehouses"("stock_role") WHERE (stock_role = 'IN_TRANSIT');

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_source_warehouse_id_fkey" FOREIGN KEY ("source_warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_destination_warehouse_id_fkey" FOREIGN KEY ("destination_warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "stock_transfers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "raw_materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_fg_id_fkey" FOREIGN KEY ("fg_id") REFERENCES "finish_goods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfer_receipts" ADD CONSTRAINT "stock_transfer_receipts_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "stock_transfers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfer_receipt_items" ADD CONSTRAINT "stock_transfer_receipt_items_receipt_id_fkey" FOREIGN KEY ("receipt_id") REFERENCES "stock_transfer_receipts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfer_receipt_items" ADD CONSTRAINT "stock_transfer_receipt_items_transfer_item_id_fkey" FOREIGN KEY ("transfer_item_id") REFERENCES "stock_transfer_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfer_resolutions" ADD CONSTRAINT "stock_transfer_resolutions_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "stock_transfers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfer_resolutions" ADD CONSTRAINT "stock_transfer_resolutions_transfer_item_id_fkey" FOREIGN KEY ("transfer_item_id") REFERENCES "stock_transfer_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfer_events" ADD CONSTRAINT "stock_transfer_events_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "stock_transfers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfer_approval_policy_changes" ADD CONSTRAINT "stock_transfer_approval_policy_changes_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "stock_transfer_approval_policies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- BEGIN reserved-slug rename (transfer data.md -> Slug rename, A20; read by warehouse-transfer-scope-supply.migration.test.ts)
-- Reserved slugs: the path /warehouse/transfer and the system Warehouse need them (data.md, ADR 0009).
-- Rename any existing Warehouse that holds one of them, before the system row is inserted.
-- The new slug is <slug>-<left(md5(id), 8)>: no collision with an old "<slug>-1" row. The system row is never renamed.
-- Roles first: the old slug is gone after the Warehouse update. Per affected Role, every key
-- "warehouse:read:<old slug>" becomes "warehouse:read:<new slug>", the order stays, a duplicate goes.
UPDATE "roles" AS r
SET "permissions" = rebuilt."permissions"
FROM (
    SELECT mapped_keys."role_id", array_agg(mapped_keys."mapped" ORDER BY mapped_keys."min_ord") AS "permissions"
    FROM (
        SELECT mapped_rows."role_id", mapped_rows."mapped", min(mapped_rows."ord") AS "min_ord"
        FROM (
            SELECT r2."id" AS "role_id", t."ord",
                   COALESCE('warehouse:read:' || w."slug" || '-' || left(md5(w."id"), 8), t."perm") AS "mapped"
            FROM "roles" AS r2
            CROSS JOIN LATERAL unnest(r2."permissions") WITH ORDINALITY AS t("perm", "ord")
            LEFT JOIN "warehouses" AS w
                ON w."slug" IN ('transfer', 'dalam-perjalanan')
               AND w."stock_role" <> 'IN_TRANSIT'
               AND t."perm" = 'warehouse:read:' || w."slug"
            WHERE EXISTS (
                SELECT 1 FROM "warehouses" AS a
                WHERE a."slug" IN ('transfer', 'dalam-perjalanan')
                  AND a."stock_role" <> 'IN_TRANSIT'
                  AND 'warehouse:read:' || a."slug" = ANY (r2."permissions")
            )
        ) AS mapped_rows
        GROUP BY mapped_rows."role_id", mapped_rows."mapped"
    ) AS mapped_keys
    GROUP BY mapped_keys."role_id"
) AS rebuilt
WHERE r."id" = rebuilt."role_id";

UPDATE "warehouses"
SET "slug" = "slug" || '-' || left(md5("id"), 8)
WHERE "slug" IN ('transfer', 'dalam-perjalanan')
  AND "stock_role" <> 'IN_TRANSIT';
-- END reserved-slug rename

-- One direction only: legacy rows may have an empty type; the system row must have one.
ALTER TABLE "warehouses" ADD CONSTRAINT "warehouses_in_transit_type_check"
    CHECK ("stock_role" <> 'IN_TRANSIT' OR cardinality("type") = 0);

-- System Warehouse that holds the stock in transit (ADR 0009).
INSERT INTO "warehouses" ("id", "slug", "name", "type", "stock_role", "created_at", "updated_at")
VALUES (gen_random_uuid()::text, 'dalam-perjalanan', 'Dalam Perjalanan', '{}', 'IN_TRANSIT',
        NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC');

-- stock_transfers (data.md -> Data rules)
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_warehouses_check"
    CHECK ("source_warehouse_id" <> "destination_warehouse_id");
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_version_positive_check"
    CHECK ("version" > 0);
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_send_check"
    CHECK ("status" NOT IN ('IN_TRANSIT', 'COMPLETED')
       OR ("send_posting_group_id" IS NOT NULL AND "sent_by_id" IS NOT NULL AND "sent_at" IS NOT NULL));
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_cancel_check"
    CHECK ("status" <> 'CANCELLED'
       OR ("cancel_reason" IS NOT NULL AND "cancelled_by_id" IS NOT NULL AND "cancelled_at" IS NOT NULL));

-- stock_transfer_items
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_entity_check"
    CHECK (("rm_id" IS NULL) <> ("fg_id" IS NULL));
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_condition_check"
    CHECK ("stock_condition" <> 'HOLD');
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_requested_qty_positive_check"
    CHECK ("requested_qty" > 0);
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_counters_nonnegative_check"
    CHECK ("prepared_qty" >= 0 AND "sent_qty" >= 0 AND "received_qty" >= 0
       AND "returned_qty" >= 0 AND "lost_qty" >= 0 AND "pending_qty" >= 0);
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_prepared_check"
    CHECK ("prepared_qty" <= "requested_qty");
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_sent_check"
    CHECK ("sent_qty" <= "prepared_qty");
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_outcome_check"
    CHECK ("received_qty" + "returned_qty" + "lost_qty" + "pending_qty" <= "sent_qty");

-- stock_transfer_receipts
ALTER TABLE "stock_transfer_receipts" ADD CONSTRAINT "stock_transfer_receipts_accepted_check"
    CHECK ("status" <> 'ACCEPTED' OR "posting_group_id" IS NOT NULL);
ALTER TABLE "stock_transfer_receipts" ADD CONSTRAINT "stock_transfer_receipts_rejected_check"
    CHECK ("status" <> 'REJECTED' OR ("reject_reason" IS NOT NULL AND length(btrim("reject_reason")) > 0));
ALTER TABLE "stock_transfer_receipts" ADD CONSTRAINT "stock_transfer_receipts_decider_check"
    CHECK ("decided_by_id" IS NULL OR "decided_by_id" <> "checked_by_id");

-- stock_transfer_receipt_items
ALTER TABLE "stock_transfer_receipt_items" ADD CONSTRAINT "stock_transfer_receipt_items_qty_positive_check"
    CHECK ("qty" > 0);

-- stock_transfer_resolutions
ALTER TABLE "stock_transfer_resolutions" ADD CONSTRAINT "stock_transfer_resolutions_qty_positive_check"
    CHECK ("qty" > 0);
ALTER TABLE "stock_transfer_resolutions" ADD CONSTRAINT "stock_transfer_resolutions_reason_check"
    CHECK (length(btrim("reason")) > 0);
ALTER TABLE "stock_transfer_resolutions" ADD CONSTRAINT "stock_transfer_resolutions_done_check"
    CHECK ("status" <> 'DONE' OR ("posting_group_id" IS NOT NULL AND "decided_by_id" IS NOT NULL));
ALTER TABLE "stock_transfer_resolutions" ADD CONSTRAINT "stock_transfer_resolutions_rejected_check"
    CHECK ("status" <> 'REJECTED' OR ("reject_reason" IS NOT NULL AND length(btrim("reject_reason")) > 0));
ALTER TABLE "stock_transfer_resolutions" ADD CONSTRAINT "stock_transfer_resolutions_decider_check"
    CHECK ("decided_by_id" IS NULL OR "decided_by_id" <> "recorded_by_id");

-- stock_transfer_approval_policies and changes
ALTER TABLE "stock_transfer_approval_policies" ADD CONSTRAINT "stock_transfer_approval_policies_singleton_check"
    CHECK ("id" = 1);
ALTER TABLE "stock_transfer_approval_policies" ADD CONSTRAINT "stock_transfer_approval_policies_revision_positive_check"
    CHECK ("revision" > 0);
ALTER TABLE "stock_transfer_approval_policy_changes" ADD CONSTRAINT "stock_transfer_approval_policy_changes_reason_check"
    CHECK (length(btrim("reason")) > 0);

-- Both approval switches are on at the first deploy (BR21).
INSERT INTO "stock_transfer_approval_policies"
    ("id", "send_approval_enabled", "receive_approval_enabled", "revision", "created_at", "updated_at")
VALUES (1, TRUE, TRUE, 1, NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC');
