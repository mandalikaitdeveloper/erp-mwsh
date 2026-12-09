-- S3b-1 RM Recommendation on items: item key on the eleven RM planning tables (ADR 0029).
--
-- Purpose: each table gets a nullable item_id and item_type. An RM item owns a row through (item_id, item_type)
-- -> items (id, type). An old row keeps rm_id. raw_material_forecast_params also gets a serial id as primary key,
-- because rm_id leaves the primary key and becomes nullable (S8 precedent: finish_good_forecast_params).
--
-- Data-preserving (BR2, AC3): the migration has no UPDATE, INSERT, or DELETE and drops no data.
-- Every old row keeps its values. Its item_id and item_type stay NULL. The old rows pass all CHECKs.
-- The item FK is Cascade on the configuration rows (raw_material_forecast_params, rm_need_overrides,
-- rm_planning_visibilities) and Restrict on the others (L514).
--
-- Hand-written CHECKs (D13): Prisma cannot declare them. The schema comments name them.
--   <t>_owner_check          exactly one owner per row: rm_id or item_id.
--   <t>_item_pair_check      item_id and item_type are set together or empty together.
--   rm_work_orders_item_source_check  an item Work Order is GENERAL only.

-- AlterTable
ALTER TABLE "raw_material_forecast_params" DROP CONSTRAINT "raw_material_forecast_params_pkey",
ADD COLUMN     "id" SERIAL NOT NULL,
ADD COLUMN     "item_id" VARCHAR(36),
ADD COLUMN     "item_type" "ItemType",
ALTER COLUMN "rm_id" DROP NOT NULL,
ADD CONSTRAINT "raw_material_forecast_params_pkey" PRIMARY KEY ("id");

-- AlterTable
ALTER TABLE "rm_forecast_model_decisions" ADD COLUMN     "item_id" VARCHAR(36),
ADD COLUMN     "item_type" "ItemType",
ALTER COLUMN "rm_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "rm_forecasts" ADD COLUMN     "item_id" VARCHAR(36),
ADD COLUMN     "item_type" "ItemType",
ALTER COLUMN "rm_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "rm_need_overrides" ADD COLUMN     "item_id" VARCHAR(36),
ADD COLUMN     "item_type" "ItemType",
ALTER COLUMN "rm_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "rm_planning_note_revisions" ADD COLUMN     "item_id" VARCHAR(36),
ADD COLUMN     "item_type" "ItemType",
ALTER COLUMN "rm_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "rm_planning_notes" ADD COLUMN     "item_id" VARCHAR(36),
ADD COLUMN     "item_type" "ItemType",
ALTER COLUMN "rm_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "rm_planning_visibilities" ADD COLUMN     "item_id" VARCHAR(36),
ADD COLUMN     "item_type" "ItemType",
ALTER COLUMN "rm_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "rm_recommendation_corrections" ADD COLUMN     "item_id" VARCHAR(36),
ADD COLUMN     "item_type" "ItemType",
ALTER COLUMN "rm_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "rm_safety_stocks" ADD COLUMN     "item_id" VARCHAR(36),
ADD COLUMN     "item_type" "ItemType",
ALTER COLUMN "rm_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "rm_work_order_changes" ADD COLUMN     "item_id" VARCHAR(36),
ADD COLUMN     "item_type" "ItemType",
ALTER COLUMN "rm_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "rm_work_orders" ADD COLUMN     "item_id" VARCHAR(36),
ADD COLUMN     "item_type" "ItemType",
ALTER COLUMN "rm_id" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "raw_material_forecast_params_rm_id_key" ON "raw_material_forecast_params"("rm_id");

-- CreateIndex
CREATE UNIQUE INDEX "raw_material_forecast_params_item_id_key" ON "raw_material_forecast_params"("item_id");

-- CreateIndex
CREATE UNIQUE INDEX "rm_forecast_model_decisions_item_id_year_month_key" ON "rm_forecast_model_decisions"("item_id", "year", "month");

-- CreateIndex
CREATE UNIQUE INDEX "rm_forecasts_item_id_month_year_key" ON "rm_forecasts"("item_id", "month", "year");

-- CreateIndex
CREATE UNIQUE INDEX "rm_need_overrides_item_id_month_year_key" ON "rm_need_overrides"("item_id", "month", "year");

-- CreateIndex
CREATE INDEX "rm_planning_note_revisions_item_id_changed_at_seq_idx" ON "rm_planning_note_revisions"("item_id", "changed_at" DESC, "seq" DESC);

-- CreateIndex
CREATE INDEX "rm_planning_note_revisions_item_id_year_month_idx" ON "rm_planning_note_revisions"("item_id", "year", "month");

-- CreateIndex
CREATE UNIQUE INDEX "rm_planning_notes_item_id_month_year_key" ON "rm_planning_notes"("item_id", "month", "year");

-- CreateIndex
CREATE UNIQUE INDEX "rm_planning_visibilities_item_id_month_year_key" ON "rm_planning_visibilities"("item_id", "month", "year");

-- CreateIndex
CREATE INDEX "rm_recommendation_corrections_year_month_item_id_idx" ON "rm_recommendation_corrections"("year", "month", "item_id");

-- CreateIndex
CREATE UNIQUE INDEX "rm_recommendation_corrections_item_id_month_year_key" ON "rm_recommendation_corrections"("item_id", "month", "year");

-- CreateIndex
CREATE UNIQUE INDEX "rm_safety_stocks_item_id_month_year_key" ON "rm_safety_stocks"("item_id", "month", "year");

-- CreateIndex
CREATE INDEX "rm_work_order_changes_item_id_year_month_created_at_id_idx" ON "rm_work_order_changes"("item_id", "year", "month", "created_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "rm_work_orders_general_item_period_key" ON "rm_work_orders"("item_id", "month", "year") WHERE (source = 'GENERAL' AND item_id IS NOT NULL);

-- AddForeignKey
ALTER TABLE "rm_work_orders" ADD CONSTRAINT "rm_work_orders_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "rm_recommendation_corrections" ADD CONSTRAINT "rm_recommendation_corrections_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "rm_planning_notes" ADD CONSTRAINT "rm_planning_notes_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "rm_planning_note_revisions" ADD CONSTRAINT "rm_planning_note_revisions_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "rm_work_order_changes" ADD CONSTRAINT "rm_work_order_changes_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "raw_material_forecast_params" ADD CONSTRAINT "raw_material_forecast_params_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "rm_forecasts" ADD CONSTRAINT "rm_forecasts_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "rm_forecast_model_decisions" ADD CONSTRAINT "rm_forecast_model_decisions_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "rm_safety_stocks" ADD CONSTRAINT "rm_safety_stocks_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "rm_need_overrides" ADD CONSTRAINT "rm_need_overrides_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "rm_planning_visibilities" ADD CONSTRAINT "rm_planning_visibilities_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE CASCADE ON UPDATE RESTRICT;


-- AddCheck (hand-written, D13): raw_material_forecast_params
ALTER TABLE "raw_material_forecast_params" ADD CONSTRAINT "raw_material_forecast_params_owner_check" CHECK (num_nonnulls("rm_id", "item_id") = 1);
ALTER TABLE "raw_material_forecast_params" ADD CONSTRAINT "raw_material_forecast_params_item_pair_check" CHECK (("item_id" IS NULL) = ("item_type" IS NULL));

-- AddCheck (hand-written, D13): rm_forecast_model_decisions
ALTER TABLE "rm_forecast_model_decisions" ADD CONSTRAINT "rm_forecast_model_decisions_owner_check" CHECK (num_nonnulls("rm_id", "item_id") = 1);
ALTER TABLE "rm_forecast_model_decisions" ADD CONSTRAINT "rm_forecast_model_decisions_item_pair_check" CHECK (("item_id" IS NULL) = ("item_type" IS NULL));

-- AddCheck (hand-written, D13): rm_forecasts
ALTER TABLE "rm_forecasts" ADD CONSTRAINT "rm_forecasts_owner_check" CHECK (num_nonnulls("rm_id", "item_id") = 1);
ALTER TABLE "rm_forecasts" ADD CONSTRAINT "rm_forecasts_item_pair_check" CHECK (("item_id" IS NULL) = ("item_type" IS NULL));

-- AddCheck (hand-written, D13): rm_need_overrides
ALTER TABLE "rm_need_overrides" ADD CONSTRAINT "rm_need_overrides_owner_check" CHECK (num_nonnulls("rm_id", "item_id") = 1);
ALTER TABLE "rm_need_overrides" ADD CONSTRAINT "rm_need_overrides_item_pair_check" CHECK (("item_id" IS NULL) = ("item_type" IS NULL));

-- AddCheck (hand-written, D13): rm_planning_note_revisions
ALTER TABLE "rm_planning_note_revisions" ADD CONSTRAINT "rm_planning_note_revisions_owner_check" CHECK (num_nonnulls("rm_id", "item_id") = 1);
ALTER TABLE "rm_planning_note_revisions" ADD CONSTRAINT "rm_planning_note_revisions_item_pair_check" CHECK (("item_id" IS NULL) = ("item_type" IS NULL));

-- AddCheck (hand-written, D13): rm_planning_notes
ALTER TABLE "rm_planning_notes" ADD CONSTRAINT "rm_planning_notes_owner_check" CHECK (num_nonnulls("rm_id", "item_id") = 1);
ALTER TABLE "rm_planning_notes" ADD CONSTRAINT "rm_planning_notes_item_pair_check" CHECK (("item_id" IS NULL) = ("item_type" IS NULL));

-- AddCheck (hand-written, D13): rm_planning_visibilities
ALTER TABLE "rm_planning_visibilities" ADD CONSTRAINT "rm_planning_visibilities_owner_check" CHECK (num_nonnulls("rm_id", "item_id") = 1);
ALTER TABLE "rm_planning_visibilities" ADD CONSTRAINT "rm_planning_visibilities_item_pair_check" CHECK (("item_id" IS NULL) = ("item_type" IS NULL));

-- AddCheck (hand-written, D13): rm_recommendation_corrections
ALTER TABLE "rm_recommendation_corrections" ADD CONSTRAINT "rm_recommendation_corrections_owner_check" CHECK (num_nonnulls("rm_id", "item_id") = 1);
ALTER TABLE "rm_recommendation_corrections" ADD CONSTRAINT "rm_recommendation_corrections_item_pair_check" CHECK (("item_id" IS NULL) = ("item_type" IS NULL));

-- AddCheck (hand-written, D13): rm_safety_stocks
ALTER TABLE "rm_safety_stocks" ADD CONSTRAINT "rm_safety_stocks_owner_check" CHECK (num_nonnulls("rm_id", "item_id") = 1);
ALTER TABLE "rm_safety_stocks" ADD CONSTRAINT "rm_safety_stocks_item_pair_check" CHECK (("item_id" IS NULL) = ("item_type" IS NULL));

-- AddCheck (hand-written, D13): rm_work_order_changes
ALTER TABLE "rm_work_order_changes" ADD CONSTRAINT "rm_work_order_changes_owner_check" CHECK (num_nonnulls("rm_id", "item_id") = 1);
ALTER TABLE "rm_work_order_changes" ADD CONSTRAINT "rm_work_order_changes_item_pair_check" CHECK (("item_id" IS NULL) = ("item_type" IS NULL));

-- AddCheck (hand-written, D13): rm_work_orders
ALTER TABLE "rm_work_orders" ADD CONSTRAINT "rm_work_orders_owner_check" CHECK (num_nonnulls("rm_id", "item_id") = 1);
ALTER TABLE "rm_work_orders" ADD CONSTRAINT "rm_work_orders_item_pair_check" CHECK (("item_id" IS NULL) = ("item_type" IS NULL));
ALTER TABLE "rm_work_orders" ADD CONSTRAINT "rm_work_orders_item_source_check" CHECK ("item_id" IS NULL OR "source" = 'GENERAL');
