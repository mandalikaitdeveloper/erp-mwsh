CREATE TABLE "purchase_order_deletion_audits" (
    "id" TEXT NOT NULL,
    "purchase_order_id" VARCHAR(36) NOT NULL,
    "po_slug" VARCHAR(255) NOT NULL,
    "po_number" VARCHAR(20),
    "supplier_id" INTEGER NOT NULL,
    "po_version" INTEGER NOT NULL,
    "actor_id" VARCHAR(36) NOT NULL,
    "actor_email" VARCHAR(100) NOT NULL,
    "reason" VARCHAR(500),
    "snapshot" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "purchase_order_deletion_audits_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "purchase_order_deletion_audits_purchase_order_id_idx" ON "purchase_order_deletion_audits"("purchase_order_id");
CREATE INDEX "purchase_order_deletion_audits_created_at_idx" ON "purchase_order_deletion_audits"("created_at");
CREATE INDEX "purchase_order_deletion_audits_supplier_id_created_at_idx" ON "purchase_order_deletion_audits"("supplier_id", "created_at");
