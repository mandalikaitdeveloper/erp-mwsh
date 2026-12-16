-- Item slice S9 (S9a Prodev, S9b Forecast Discontinue): an item key on the existing tables (ADR 0029).
-- Data-preserving: no row is inserted, updated, or deleted; no table is created, renamed, or dropped.
-- Docs: docs/modules/prodev/items/data.md, docs/modules/forecast/discontinue-items/data.md.

-- 1. Member primary key moves from fg_id to a surrogate id. The two child FKs depend on the old primary key,
--    so they are dropped first and recreated on the new unique key of fg_id.
ALTER TABLE "prodev_sales_copies" DROP CONSTRAINT "prodev_sales_copies_fg_id_fkey";
ALTER TABLE "prodev_forecasts" DROP CONSTRAINT "prodev_forecasts_fg_id_fkey";

ALTER TABLE "prodev_projection_members" DROP CONSTRAINT "prodev_projection_members_pkey",
ADD COLUMN     "id" SERIAL NOT NULL,
ADD COLUMN     "item_id" VARCHAR(36),
ADD COLUMN     "item_type" "ItemType",
ADD COLUMN     "reference_item_id" VARCHAR(36),
ADD COLUMN     "reference_item_type" "ItemType",
ALTER COLUMN "fg_id" DROP NOT NULL,
ALTER COLUMN "reference_fg_id" DROP NOT NULL,
ADD CONSTRAINT "prodev_projection_members_pkey" PRIMARY KEY ("id");

CREATE UNIQUE INDEX "prodev_projection_members_fg_id_key" ON "prodev_projection_members"("fg_id");

ALTER TABLE "prodev_sales_copies" ADD CONSTRAINT "prodev_sales_copies_fg_id_fkey" FOREIGN KEY ("fg_id") REFERENCES "prodev_projection_members"("fg_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "prodev_forecasts" ADD CONSTRAINT "prodev_forecasts_fg_id_fkey" FOREIGN KEY ("fg_id") REFERENCES "prodev_projection_members"("fg_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 2. Item columns on the other tables; the old keys become nullable.
ALTER TABLE "prodev_sales_copies" ADD COLUMN     "item_id" VARCHAR(36),
ALTER COLUMN "fg_id" DROP NOT NULL;

ALTER TABLE "prodev_forecasts" ADD COLUMN     "item_id" VARCHAR(36),
ALTER COLUMN "fg_id" DROP NOT NULL;

ALTER TABLE "prodev_recommendation_corrections" ADD COLUMN     "item_id" VARCHAR(36),
ADD COLUMN     "item_type" "ItemType",
ALTER COLUMN "rm_id" DROP NOT NULL;

ALTER TABLE "discontinue_anchors" ADD COLUMN     "anchor_item_id" VARCHAR(36),
ADD COLUMN     "anchor_item_type" "ItemType",
ADD COLUMN     "item_id" VARCHAR(36),
ADD COLUMN     "item_type" "ItemType",
ALTER COLUMN "fg_id" DROP NOT NULL,
ALTER COLUMN "anchor_rm_id" DROP NOT NULL;

-- 3. Uniques and indexes of the item keys.
CREATE UNIQUE INDEX "prodev_projection_members_item_id_key" ON "prodev_projection_members"("item_id");
CREATE INDEX "prodev_projection_members_reference_item_id_idx" ON "prodev_projection_members"("reference_item_id");
CREATE UNIQUE INDEX "prodev_sales_copies_item_id_year_month_key" ON "prodev_sales_copies"("item_id", "year", "month");
CREATE UNIQUE INDEX "prodev_forecasts_item_id_year_month_key" ON "prodev_forecasts"("item_id", "year", "month");
CREATE UNIQUE INDEX "prodev_recommendation_corrections_projection_id_item_id_key" ON "prodev_recommendation_corrections"("projection_id", "item_id");
CREATE INDEX "prodev_recommendation_corrections_item_id_idx" ON "prodev_recommendation_corrections"("item_id");
CREATE UNIQUE INDEX "discontinue_anchors_item_id_month_year_key" ON "discontinue_anchors"("item_id", "month", "year");
CREATE INDEX "discontinue_anchors_anchor_item_id_idx" ON "discontinue_anchors"("anchor_item_id");

-- 4. Foreign keys. Composite (item_id, item_type) pins the type to items.type (ADR 0029 item 4); history rows Restrict.
ALTER TABLE "prodev_projection_members" ADD CONSTRAINT "prodev_projection_members_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "prodev_projection_members" ADD CONSTRAINT "prodev_projection_members_reference_item_id_reference_item_fkey" FOREIGN KEY ("reference_item_id", "reference_item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "prodev_sales_copies" ADD CONSTRAINT "prodev_sales_copies_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "prodev_projection_members"("item_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "prodev_forecasts" ADD CONSTRAINT "prodev_forecasts_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "prodev_projection_members"("item_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "prodev_recommendation_corrections" ADD CONSTRAINT "prodev_recommendation_corrections_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "discontinue_anchors" ADD CONSTRAINT "discontinue_anchors_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "discontinue_anchors" ADD CONSTRAINT "discontinue_anchors_anchor_item_id_anchor_item_type_fkey" FOREIGN KEY ("anchor_item_id", "anchor_item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- 5. CHECKs (D13). Composite FKs are MATCH SIMPLE, so each (id, type) pair needs a pair CHECK. Old rows pass every CHECK.
ALTER TABLE "prodev_projection_members" ADD CONSTRAINT "prodev_projection_members_owner_check" CHECK (num_nonnulls("fg_id", "item_id") = 1);
ALTER TABLE "prodev_projection_members" ADD CONSTRAINT "prodev_projection_members_item_pair_check" CHECK (("item_id" IS NULL) = ("item_type" IS NULL));
ALTER TABLE "prodev_projection_members" ADD CONSTRAINT "prodev_projection_members_reference_item_pair_check" CHECK (("reference_item_id" IS NULL) = ("reference_item_type" IS NULL));
ALTER TABLE "prodev_projection_members" ADD CONSTRAINT "prodev_projection_members_reference_owner_check" CHECK ((("item_id" IS NULL) = ("reference_item_id" IS NULL)) AND (("fg_id" IS NULL) = ("reference_fg_id" IS NULL)));
ALTER TABLE "prodev_projection_members" ADD CONSTRAINT "prodev_projection_members_item_type_check" CHECK ("item_type" IS NULL OR "item_type" = 'FG');
ALTER TABLE "prodev_projection_members" ADD CONSTRAINT "prodev_projection_members_reference_item_type_check" CHECK ("reference_item_type" IS NULL OR "reference_item_type" = 'FG');
ALTER TABLE "prodev_sales_copies" ADD CONSTRAINT "prodev_sales_copies_owner_check" CHECK (num_nonnulls("fg_id", "item_id") = 1);
ALTER TABLE "prodev_forecasts" ADD CONSTRAINT "prodev_forecasts_owner_check" CHECK (num_nonnulls("fg_id", "item_id") = 1);
ALTER TABLE "prodev_recommendation_corrections" ADD CONSTRAINT "prodev_recommendation_corrections_owner_check" CHECK (num_nonnulls("rm_id", "item_id") = 1);
ALTER TABLE "prodev_recommendation_corrections" ADD CONSTRAINT "prodev_recommendation_corrections_item_pair_check" CHECK (("item_id" IS NULL) = ("item_type" IS NULL));
ALTER TABLE "discontinue_anchors" ADD CONSTRAINT "discontinue_anchors_owner_check" CHECK (num_nonnulls("fg_id", "item_id") = 1);
ALTER TABLE "discontinue_anchors" ADD CONSTRAINT "discontinue_anchors_anchor_owner_check" CHECK ((("item_id" IS NULL) = ("anchor_item_id" IS NULL)) AND (("fg_id" IS NULL) = ("anchor_rm_id" IS NULL)));
ALTER TABLE "discontinue_anchors" ADD CONSTRAINT "discontinue_anchors_item_pair_check" CHECK (("item_id" IS NULL) = ("item_type" IS NULL));
ALTER TABLE "discontinue_anchors" ADD CONSTRAINT "discontinue_anchors_anchor_item_pair_check" CHECK (("anchor_item_id" IS NULL) = ("anchor_item_type" IS NULL));
ALTER TABLE "discontinue_anchors" ADD CONSTRAINT "discontinue_anchors_item_type_check" CHECK ("item_type" IS NULL OR "item_type" = 'FG');

-- 6. Work Orders: every source may hold an item (S9a BR11, S9b BR9). One PRODEV Work Order per Projection, item,
--    and month; one DISCONTINUE Work Order per item and month. Kept: source_projection_check, approval_snapshot_check,
--    owner_check, item_pair_check, prodev_quantity_positive.
ALTER TABLE "rm_work_orders" DROP CONSTRAINT "rm_work_orders_item_source_check";
CREATE UNIQUE INDEX "rm_work_orders_prodev_item_period_key" ON "rm_work_orders"("item_id", "month", "year", "prodev_projection_id") WHERE (source = 'PRODEV' AND item_id IS NOT NULL);
CREATE UNIQUE INDEX "rm_work_orders_discontinue_item_period_key" ON "rm_work_orders"("item_id", "month", "year") WHERE (source = 'DISCONTINUE' AND item_id IS NOT NULL);
