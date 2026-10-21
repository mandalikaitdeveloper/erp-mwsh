-- CreateEnum
CREATE TYPE "RmAnchorRole" AS ENUM ('ANCHOR', 'MEMBER');

-- AlterEnum
ALTER TYPE "RmPlanningGroup" ADD VALUE 'TESTER';

-- CreateTable
CREATE TABLE "rm_anchor_groups" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "anchor_unit_label" VARCHAR(50) NOT NULL,
    "units_per_pack" INTEGER NOT NULL,
    "stock_per_anchor_unit" DECIMAL(18,9) NOT NULL,
    "updated_by" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rm_anchor_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rm_anchor_group_items" (
    "id" SERIAL NOT NULL,
    "group_id" INTEGER NOT NULL,
    "rm_id" VARCHAR(36) NOT NULL,
    "role" "RmAnchorRole" NOT NULL,
    "yield_per_anchor_unit" DECIMAL(18,6),
    "updated_by" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rm_anchor_group_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "rm_anchor_groups_name_key" ON "rm_anchor_groups"("name");

-- CreateIndex
CREATE INDEX "rm_anchor_groups_updated_at_idx" ON "rm_anchor_groups"("updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "rm_anchor_group_items_rm_id_key" ON "rm_anchor_group_items"("rm_id");

-- CreateIndex
CREATE INDEX "rm_anchor_group_items_group_id_role_idx" ON "rm_anchor_group_items"("group_id", "role");

-- CreateIndex
CREATE UNIQUE INDEX "rm_anchor_group_items_one_anchor" ON "rm_anchor_group_items"("group_id") WHERE (role = 'ANCHOR');

-- AddForeignKey
ALTER TABLE "rm_anchor_group_items" ADD CONSTRAINT "rm_anchor_group_items_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "rm_anchor_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rm_anchor_group_items" ADD CONSTRAINT "rm_anchor_group_items_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "raw_materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CheckConstraint
ALTER TABLE "rm_anchor_groups" ADD CONSTRAINT "rm_anchor_groups_units_per_pack_check" CHECK ("units_per_pack" BETWEEN 1 AND 100000);

-- CheckConstraint
ALTER TABLE "rm_anchor_groups" ADD CONSTRAINT "rm_anchor_groups_stock_per_anchor_unit_check" CHECK ("stock_per_anchor_unit" > 0 AND "stock_per_anchor_unit" <= 1000000);

-- CheckConstraint
ALTER TABLE "rm_anchor_group_items" ADD CONSTRAINT "rm_anchor_group_items_yield_role_check" CHECK (
    ("role" = 'ANCHOR' AND "yield_per_anchor_unit" IS NULL)
    OR ("role" = 'MEMBER' AND "yield_per_anchor_unit" IS NOT NULL AND "yield_per_anchor_unit" > 0 AND "yield_per_anchor_unit" <= 1000000)
);
