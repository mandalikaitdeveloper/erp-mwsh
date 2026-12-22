-- AlterTable
ALTER TABLE "items" ADD COLUMN     "special_test_required" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "items_archive" ADD COLUMN     "special_test_required" BOOLEAN NOT NULL DEFAULT false;

-- Hand-written SQL (D13): Prisma cannot express a CHECK.
-- With items_plan_purchase_fg_check, an RM item may hold the flag and an FG item only with plan_purchase (BR1).
ALTER TABLE "items" ADD CONSTRAINT "items_special_test_required_purchasable_check"
  CHECK ("special_test_required" = false OR "type" = 'RM' OR "plan_purchase" = true);
