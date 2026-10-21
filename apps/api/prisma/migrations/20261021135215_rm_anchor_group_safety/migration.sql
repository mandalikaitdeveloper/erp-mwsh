-- AlterTable
ALTER TABLE "rm_anchor_groups" ADD COLUMN     "safety_percentage" DECIMAL(5,2) NOT NULL DEFAULT 25;

-- CheckConstraint
ALTER TABLE "rm_anchor_groups" ADD CONSTRAINT "rm_anchor_groups_safety_percentage_check" CHECK ("safety_percentage" >= 0 AND "safety_percentage" <= 200);
