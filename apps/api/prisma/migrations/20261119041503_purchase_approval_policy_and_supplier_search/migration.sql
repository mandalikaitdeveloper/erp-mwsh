-- CreateTable
CREATE TABLE "purchase_order_approval_policies" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "po_approval_enabled" BOOLEAN NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_order_approval_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_approval_policy_changes" (
    "id" TEXT NOT NULL,
    "policy_id" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL,
    "before_enabled" BOOLEAN NOT NULL,
    "after_enabled" BOOLEAN NOT NULL,
    "actor_id" VARCHAR(36) NOT NULL,
    "actor_email" VARCHAR(100) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_order_approval_policy_changes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_approval_policy_changes_policy_id_revision_key" ON "purchase_order_approval_policy_changes"("policy_id", "revision");

-- CreateIndex
CREATE INDEX "suppliers_name_trgm_idx" ON "suppliers" USING GIN ("name" gin_trgm_ops);

-- AddForeignKey
ALTER TABLE "purchase_order_approval_policy_changes" ADD CONSTRAINT "purchase_order_approval_policy_changes_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "purchase_order_approval_policies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Policy identity and history invariants that Prisma cannot express.
ALTER TABLE "purchase_order_approval_policies"
    ADD CONSTRAINT "purchase_order_approval_policies_singleton_check" CHECK ("id" = 1),
    ADD CONSTRAINT "purchase_order_approval_policies_revision_check" CHECK ("revision" >= 1);

ALTER TABLE "purchase_order_approval_policy_changes"
    ADD CONSTRAINT "purchase_order_approval_policy_changes_revision_check" CHECK ("revision" >= 1),
    ADD CONSTRAINT "purchase_order_approval_policy_changes_mode_check" CHECK ("before_enabled" <> "after_enabled"),
    ADD CONSTRAINT "purchase_order_approval_policy_changes_reason_check" CHECK ("reason" ~ '[^[:space:]]');
