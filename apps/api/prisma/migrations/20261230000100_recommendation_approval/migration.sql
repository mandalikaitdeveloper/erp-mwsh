-- Migration B of the Recommendation approval revision (docs/modules/forecast/recommendation-approval/data.md -> Migration notes 2).
-- One transaction. Data-preserving: it adds columns, tables, constraints, and fills; it drops only the CHECK that it replaces.
-- Migration A (20261230000000_recommendation_enums) adds the enum values that the CHECKs below use.
-- The file opens and commits its own transaction (precedent 20261210090100_qc_sampling_standard_simplify): a failure
-- at any statement leaves none of B's changes (plan review r29). Migration A stays without a wrapper.
BEGIN;

-- 2.1 Work Order Priority (BR2)
-- CreateEnum
CREATE TYPE "RMWorkOrderPriority" AS ENUM ('PRIORITY', 'NON_PRIORITY');

-- AlterTable
ALTER TABLE "rm_work_orders" ADD COLUMN     "priority" "RMWorkOrderPriority" NOT NULL DEFAULT 'NON_PRIORITY';

-- CreateIndex
CREATE INDEX "rm_work_orders_year_month_priority_idx" ON "rm_work_orders"("year", "month", "priority");

-- 2.2 Sign-off rows
-- seq (R15, R35): the old rows get 1..n in the order of signed_at, id; every new row gets a value above the largest old value.
-- The sequence keeps the BIGSERIAL name, so the schema default autoincrement() matches it.
CREATE SEQUENCE "recommendation_sign_offs_seq_seq" AS BIGINT;

ALTER TABLE "recommendation_sign_offs" ADD COLUMN "seq" BIGINT;

UPDATE "recommendation_sign_offs" AS s
SET "seq" = o.rn
FROM (SELECT "id", row_number() OVER (ORDER BY "signed_at", "id") AS rn FROM "recommendation_sign_offs") AS o
WHERE s."id" = o."id";

SELECT setval('"recommendation_sign_offs_seq_seq"', COALESCE((SELECT max("seq") FROM "recommendation_sign_offs"), 0) + 1, false);

ALTER SEQUENCE "recommendation_sign_offs_seq_seq" OWNED BY "recommendation_sign_offs"."seq";

ALTER TABLE "recommendation_sign_offs" ALTER COLUMN "seq" SET DEFAULT nextval('"recommendation_sign_offs_seq_seq"'::regclass),
ALTER COLUMN "seq" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "recommendation_sign_offs_seq_key" ON "recommendation_sign_offs"("seq");

-- AlterTable
ALTER TABLE "recommendation_sign_offs" ADD COLUMN     "end_note" VARCHAR(500),
ADD COLUMN     "is_empty_confirmation" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "maker_sign_off_id" TEXT;

-- ReplaceCheck: the current definition (pg_constraint, from 20261124090000_recommendation_workflow) is
-- CHECK (end_reason IS DISTINCT FROM 'REPLACED_STALE' OR role = 'MAKER'). The new CHECK keeps that clause and adds
-- REJECTED only on MAKER and EMPTY_ENDED only on an APPROVER empty confirmation. REVOKED and REVISED stay open for both roles.
-- Every existing row holds only REVOKED or REPLACED_STALE, so it passes.
ALTER TABLE "recommendation_sign_offs" DROP CONSTRAINT "recommendation_sign_offs_end_reason_role_check";

ALTER TABLE "recommendation_sign_offs" ADD CONSTRAINT "recommendation_sign_offs_end_reason_role_check" CHECK (
    (end_reason IS DISTINCT FROM 'REPLACED_STALE' OR role = 'MAKER')
    AND (end_reason IS DISTINCT FROM 'REJECTED' OR role = 'MAKER')
    AND (end_reason IS DISTINCT FROM 'EMPTY_ENDED' OR (role = 'APPROVER' AND is_empty_confirmation))
);

-- AddCheck: a REJECTED row carries the reject reason (1-500 characters after trim, not only white space, L131); any other row has none.
-- IS NOT DISTINCT FROM keeps the first branch FALSE when end_reason is NULL, so (NULL, 'abc') fails (plan review r28, P1-R28-F4).
ALTER TABLE "recommendation_sign_offs" ADD CONSTRAINT "recommendation_sign_offs_end_note_check" CHECK (
    (end_reason IS NOT DISTINCT FROM 'REJECTED' AND end_note IS NOT NULL AND char_length(btrim(end_note)) BETWEEN 1 AND 500 AND end_note ~ '[^[:space:]]')
    OR (end_reason IS DISTINCT FROM 'REJECTED' AND end_note IS NULL)
);

-- AddCheck: only an APPROVER row is an empty confirmation.
ALTER TABLE "recommendation_sign_offs" ADD CONSTRAINT "recommendation_sign_offs_empty_confirmation_check" CHECK (
    NOT is_empty_confirmation OR role = 'APPROVER'
);

-- AddCheck: only a non-empty APPROVER row names a MAKER row.
ALTER TABLE "recommendation_sign_offs" ADD CONSTRAINT "recommendation_sign_offs_maker_link_check" CHECK (
    maker_sign_off_id IS NULL OR (role = 'APPROVER' AND NOT is_empty_confirmation)
);

-- CreateIndex
CREATE INDEX "recommendation_sign_offs_scope_year_month_seq_idx" ON "recommendation_sign_offs"("scope", "year", "month", "seq");

-- CreateIndex
CREATE INDEX "recommendation_sign_offs_maker_sign_off_id_idx" ON "recommendation_sign_offs"("maker_sign_off_id");

-- CreateIndex: a level-1 sign-off is approved once (BR12).
CREATE UNIQUE INDEX "recommendation_sign_offs_maker_sign_off_key" ON "recommendation_sign_offs"("maker_sign_off_id") WHERE (maker_sign_off_id IS NOT NULL);

-- AddForeignKey
ALTER TABLE "recommendation_sign_offs" ADD CONSTRAINT "recommendation_sign_offs_maker_sign_off_id_fkey" FOREIGN KEY ("maker_sign_off_id") REFERENCES "recommendation_sign_offs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Unit of a WO change row (BR22, A29). Nullable columns without a default: no table rewrite. Old rows stay all null.
-- AlterTable
ALTER TABLE "rm_work_order_changes" ADD COLUMN     "unit_planning_group" "RmPlanningGroup",
ADD COLUMN     "unit_prodev_projection_id" VARCHAR(36),
ADD COLUMN     "unit_scope" "RecommendationSignOffScope";

-- AddCheck: all three null, or the shape of recommendation_sign_offs_scope_shape_check.
-- unit_scope is nullable: IS NOT DISTINCT FROM keeps each scope branch FALSE when it is NULL, so a group or a Projection
-- without a scope fails (plan review r28, P1-R28-F4).
ALTER TABLE "rm_work_order_changes" ADD CONSTRAINT "rm_work_order_changes_unit_shape_check" CHECK (
    (unit_scope IS NULL AND unit_planning_group IS NULL AND unit_prodev_projection_id IS NULL)
    OR (unit_scope IS NOT DISTINCT FROM 'RM_GROUP' AND unit_planning_group IS NOT NULL AND unit_prodev_projection_id IS NULL)
    OR (unit_scope IS NOT DISTINCT FROM 'PRODEV' AND unit_prodev_projection_id IS NOT NULL AND unit_planning_group IS NULL)
    OR (unit_scope IS NOT DISTINCT FROM 'DISCONTINUE' AND unit_planning_group IS NULL AND unit_prodev_projection_id IS NULL)
);

-- CreateIndex
CREATE INDEX "rm_work_order_changes_unit_scope_year_month_created_at_idx" ON "rm_work_order_changes"("unit_scope", "year", "month", "created_at");

-- 2.3 Legacy units (BR20, A27)
-- CreateTable
CREATE TABLE "recommendation_legacy_units" (
    "id" TEXT NOT NULL,
    "scope" "RecommendationSignOffScope" NOT NULL,
    "planning_group" "RmPlanningGroup",
    "prodev_projection_id" VARCHAR(36),
    "month" SMALLINT NOT NULL,
    "year" SMALLINT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recommendation_legacy_units_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "recommendation_legacy_units_rm_group_key" ON "recommendation_legacy_units"("planning_group", "year", "month") WHERE (scope = 'RM_GROUP');

-- CreateIndex
CREATE UNIQUE INDEX "recommendation_legacy_units_prodev_key" ON "recommendation_legacy_units"("prodev_projection_id", "year", "month") WHERE (scope = 'PRODEV');

-- CreateIndex
CREATE UNIQUE INDEX "recommendation_legacy_units_discontinue_key" ON "recommendation_legacy_units"("year", "month") WHERE (scope = 'DISCONTINUE');

-- AddForeignKey
ALTER TABLE "recommendation_legacy_units" ADD CONSTRAINT "recommendation_legacy_units_prodev_projection_id_fkey" FOREIGN KEY ("prodev_projection_id") REFERENCES "prodev_projections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddCheck: copies of the sign-off CHECKs of the same names.
ALTER TABLE "recommendation_legacy_units" ADD CONSTRAINT "recommendation_legacy_units_scope_shape_check" CHECK (
    (scope = 'RM_GROUP' AND planning_group IS NOT NULL AND prodev_projection_id IS NULL)
    OR (scope = 'PRODEV' AND prodev_projection_id IS NOT NULL AND planning_group IS NULL)
    OR (scope = 'DISCONTINUE' AND planning_group IS NULL AND prodev_projection_id IS NULL)
);
ALTER TABLE "recommendation_legacy_units" ADD CONSTRAINT "recommendation_legacy_units_month_check" CHECK (month BETWEEN 1 AND 12);
ALTER TABLE "recommendation_legacy_units" ADD CONSTRAINT "recommendation_legacy_units_year_check" CHECK (year BETWEEN 2000 AND 2100);

-- Fill: the Prodev and Discontinue units that SQL can name. A unit is legacy when it has an active sign-off row,
-- or holds a WO that is APPROVED or has an allocation. This covers wo-signature BR30 and a unit whose maker revoked
-- while its WOs stayed APPROVED (wo-signature BR23). UNION and ON CONFLICT insert a unit once. The General units need
-- the planning group of the item, which only code resolves: the script recommendation:legacy-backfill adds them.
INSERT INTO "recommendation_legacy_units" ("id", "scope", "planning_group", "prodev_projection_id", "month", "year")
SELECT gen_random_uuid()::text, u.scope, NULL, u.prodev_projection_id, u.month, u.year
FROM (
    SELECT so.scope, so.prodev_projection_id, so.month, so.year
    FROM "recommendation_sign_offs" so
    WHERE so.scope IN ('PRODEV', 'DISCONTINUE') AND so.ended_at IS NULL
    UNION
    SELECT
        CASE WHEN wo.source = 'PRODEV' THEN 'PRODEV'::"RecommendationSignOffScope" ELSE 'DISCONTINUE'::"RecommendationSignOffScope" END,
        CASE WHEN wo.source = 'PRODEV' THEN wo.prodev_projection_id END,
        wo.month,
        wo.year
    FROM "rm_work_orders" wo
    WHERE wo.source IN ('PRODEV', 'DISCONTINUE')
      AND (wo.status = 'APPROVED' OR EXISTS (SELECT 1 FROM "po_work_order_allocations" a WHERE a.work_order_id = wo.id))
) AS u
ON CONFLICT DO NOTHING;

-- 2.4 Release time of the new flow (BR20, A20). Null until the backfill script stores it.
-- AlterTable
ALTER TABLE "recommendation_release_settings" ADD COLUMN     "approval_released_at" TIMESTAMP(3);

-- 2.5 Allocation link to the APPROVER row and the WO Priority at the approve (BR11, BR12)
-- AlterTable
ALTER TABLE "po_work_order_allocations" ADD COLUMN     "recommendation_sign_off_id" TEXT,
ADD COLUMN     "work_order_priority" "RMWorkOrderPriority";

-- AddForeignKey
ALTER TABLE "po_work_order_allocations" ADD CONSTRAINT "po_work_order_allocations_recommendation_sign_off_id_fkey" FOREIGN KEY ("recommendation_sign_off_id") REFERENCES "recommendation_sign_offs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddCheck: the two new columns are both null or both set.
ALTER TABLE "po_work_order_allocations" ADD CONSTRAINT "po_work_order_allocations_recommendation_pair_check" CHECK (
    (recommendation_sign_off_id IS NULL) = (work_order_priority IS NULL)
);

-- CreateIndex
CREATE INDEX "po_work_order_allocations_recommendation_sign_off_id_idx" ON "po_work_order_allocations"("recommendation_sign_off_id");

-- CreateIndex: one allocation per WO per APPROVER row (BR12).
CREATE UNIQUE INDEX "po_work_order_allocations_work_order_sign_off_key" ON "po_work_order_allocations"("work_order_id", "recommendation_sign_off_id") WHERE (recommendation_sign_off_id IS NOT NULL);

-- 2.6 Unit events and action requests (BR12, BR22, A25)
-- CreateEnum
CREATE TYPE "RecommendationUnitEventType" AS ENUM ('DRAFT_PO_CREATED', 'PO_ALLOCATED', 'DRAFT_PO_DELETED', 'WO_MOVED_OUT', 'WO_MOVED_IN');

-- CreateTable
CREATE TABLE "recommendation_unit_events" (
    "id" TEXT NOT NULL,
    "scope" "RecommendationSignOffScope" NOT NULL,
    "planning_group" "RmPlanningGroup",
    "prodev_projection_id" VARCHAR(36),
    "month" SMALLINT NOT NULL,
    "year" SMALLINT NOT NULL,
    "event_type" "RecommendationUnitEventType" NOT NULL,
    "occurred_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor_email" VARCHAR(100) NOT NULL,
    "sign_off_id" TEXT,
    "po_slug" VARCHAR(255),
    "po_number" VARCHAR(20),
    "supplier_name" VARCHAR(100),
    "work_order_id" INTEGER,
    "note" VARCHAR(500),

    CONSTRAINT "recommendation_unit_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "recommendation_unit_events_scope_year_month_idx" ON "recommendation_unit_events"("scope", "year", "month");

-- CreateIndex
CREATE INDEX "recommendation_unit_events_prodev_projection_id_idx" ON "recommendation_unit_events"("prodev_projection_id");

-- CreateIndex
CREATE INDEX "recommendation_unit_events_sign_off_id_idx" ON "recommendation_unit_events"("sign_off_id");

-- AddForeignKey
ALTER TABLE "recommendation_unit_events" ADD CONSTRAINT "recommendation_unit_events_sign_off_id_fkey" FOREIGN KEY ("sign_off_id") REFERENCES "recommendation_sign_offs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddCheck: copies of the sign-off CHECKs of the same names.
ALTER TABLE "recommendation_unit_events" ADD CONSTRAINT "recommendation_unit_events_scope_shape_check" CHECK (
    (scope = 'RM_GROUP' AND planning_group IS NOT NULL AND prodev_projection_id IS NULL)
    OR (scope = 'PRODEV' AND prodev_projection_id IS NOT NULL AND planning_group IS NULL)
    OR (scope = 'DISCONTINUE' AND planning_group IS NULL AND prodev_projection_id IS NULL)
);
ALTER TABLE "recommendation_unit_events" ADD CONSTRAINT "recommendation_unit_events_month_check" CHECK (month BETWEEN 1 AND 12);
ALTER TABLE "recommendation_unit_events" ADD CONSTRAINT "recommendation_unit_events_year_check" CHECK (year BETWEEN 2000 AND 2100);

-- AddCheck: a PO event names the PO copy and the APPROVER row, never a WO (po_number may be null: a draft has no number).
ALTER TABLE "recommendation_unit_events" ADD CONSTRAINT "recommendation_unit_events_po_event_check" CHECK (
    event_type NOT IN ('DRAFT_PO_CREATED', 'PO_ALLOCATED', 'DRAFT_PO_DELETED')
    OR (po_slug IS NOT NULL AND supplier_name IS NOT NULL AND sign_off_id IS NOT NULL AND work_order_id IS NULL)
);

-- AddCheck: a move event names the WO only.
ALTER TABLE "recommendation_unit_events" ADD CONSTRAINT "recommendation_unit_events_move_event_check" CHECK (
    event_type NOT IN ('WO_MOVED_OUT', 'WO_MOVED_IN')
    OR (work_order_id IS NOT NULL AND po_slug IS NULL AND po_number IS NULL AND supplier_name IS NULL AND sign_off_id IS NULL AND note IS NULL)
);

-- CreateTable
CREATE TABLE "recommendation_action_requests" (
    "id" TEXT NOT NULL,
    "idempotency_scope" VARCHAR(100) NOT NULL,
    "idempotency_key" UUID NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "result" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recommendation_action_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "recommendation_action_requests_idempotency_scope_idempotenc_key" ON "recommendation_action_requests"("idempotency_scope", "idempotency_key");

COMMIT;
