-- #136: the purge job marks a tombstoned attachment after it deletes the S3 object.
-- The row stays for audit; the index serves the purge batch (deleted_at old, object_purged_at null).

-- AlterTable
ALTER TABLE "stock_document_attachments" ADD COLUMN     "object_purged_at" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "stock_document_attachments_deleted_at_object_purged_at_idx" ON "stock_document_attachments"("deleted_at", "object_purged_at");
