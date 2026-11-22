-- Store the response DTO of each transfer write so an identical replay returns the first result (S11, security review F2).
-- AlterTable
ALTER TABLE "stock_transfer_approval_policy_changes" ADD COLUMN     "response" JSONB;

-- AlterTable
ALTER TABLE "stock_transfer_events" ADD COLUMN     "response" JSONB;

