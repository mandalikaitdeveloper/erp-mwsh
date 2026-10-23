-- CreateTable
CREATE TABLE "purchase_candidate_draft_requests" (
    "id" TEXT NOT NULL,
    "idempotency_scope" VARCHAR(64) NOT NULL,
    "idempotency_key" UUID NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "po_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_candidate_draft_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "purchase_candidate_draft_requests_po_id_idx" ON "purchase_candidate_draft_requests"("po_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_candidate_draft_requests_idempotency_scope_idempot_key" ON "purchase_candidate_draft_requests"("idempotency_scope", "idempotency_key");

-- AddForeignKey
ALTER TABLE "purchase_candidate_draft_requests" ADD CONSTRAINT "purchase_candidate_draft_requests_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

