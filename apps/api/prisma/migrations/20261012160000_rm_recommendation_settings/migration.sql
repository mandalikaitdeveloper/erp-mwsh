-- Shared horizon filters of the RM Recommendation page. One row per planning
-- group so every viewer sees the same "Horizon kebutuhan" / "Horizon Open PO".
CREATE TYPE "RmPlanningGroup" AS ENUM ('FFO', 'FP_IMPORT', 'FP_LOCAL');

CREATE TABLE "rm_recommendation_settings" (
    "group" "RmPlanningGroup" NOT NULL,
    "need_horizon" INTEGER NOT NULL DEFAULT 4,
    "open_po_months" INTEGER NOT NULL DEFAULT 3,
    "updated_by" VARCHAR(100),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rm_recommendation_settings_pkey" PRIMARY KEY ("group")
);

-- Seed the previous page defaults (horizon 4, Open PO 3) for every group.
INSERT INTO "rm_recommendation_settings" ("group", "need_horizon", "open_po_months", "updated_at")
VALUES ('FFO', 4, 3, CURRENT_TIMESTAMP), ('FP_IMPORT', 4, 3, CURRENT_TIMESTAMP), ('FP_LOCAL', 4, 3, CURRENT_TIMESTAMP);

-- Positions that already adjust the recommendation keep managing its horizon.
UPDATE "positions"
SET "permissions" = array_append("permissions", 'forecast:rm:horizon-settings')
WHERE "permissions" @> ARRAY['forecast:rm:adjust']::TEXT[]
  AND NOT ("permissions" @> ARRAY['forecast:rm:horizon-settings']::TEXT[]);
