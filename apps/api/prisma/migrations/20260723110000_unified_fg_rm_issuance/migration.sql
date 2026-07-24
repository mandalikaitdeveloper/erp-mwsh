-- Rename the shared channel master in place so existing IDs and FG references survive.
ALTER TABLE "fg_issuance_channels" RENAME TO "issuance_channels";
ALTER INDEX "fg_issuance_channels_pkey" RENAME TO "issuance_channels_pkey";
ALTER INDEX "fg_issuance_channels_code_key" RENAME TO "issuance_channels_code_key";
ALTER INDEX "fg_issuance_channels_is_active_name_idx" RENAME TO "issuance_channels_is_active_name_idx";

-- Existing raw materials are deliberately ineligible until explicitly enabled.
ALTER TABLE "raw_materials"
ADD COLUMN "is_can_forecast" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "raw_materials_is_can_forecast_deleted_at_idx"
ON "raw_materials"("is_can_forecast", "deleted_at");

CREATE TABLE "rm_issuances" (
    "id" SERIAL NOT NULL,
    "rm_id" VARCHAR(36) NOT NULL,
    "channel_id" INTEGER NOT NULL,
    "year" SMALLINT NOT NULL,
    "month" SMALLINT NOT NULL,
    "qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "locked_at" TIMESTAMP(3),
    "locked_by" VARCHAR(100),
    "created_by" VARCHAR(100) NOT NULL,
    "updated_by" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rm_issuances_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "rm_issuances_qty_nonnegative" CHECK ("qty" >= 0)
);

CREATE UNIQUE INDEX "rm_issuances_rm_id_channel_id_year_month_key"
ON "rm_issuances"("rm_id", "channel_id", "year", "month");

CREATE INDEX "rm_issuances_year_month_idx"
ON "rm_issuances"("year", "month");

CREATE INDEX "rm_issuances_rm_id_year_month_idx"
ON "rm_issuances"("rm_id", "year", "month");

CREATE INDEX "rm_issuances_channel_id_year_month_idx"
ON "rm_issuances"("channel_id", "year", "month");

ALTER TABLE "rm_issuances"
ADD CONSTRAINT "rm_issuances_rm_id_fkey"
FOREIGN KEY ("rm_id") REFERENCES "raw_materials"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "rm_issuances"
ADD CONSTRAINT "rm_issuances_channel_id_fkey"
FOREIGN KEY ("channel_id") REFERENCES "issuance_channels"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

-- Replace every legacy occurrence while preserving order and all unrelated permissions.
WITH migrated AS (
    SELECT
        position."id",
        ARRAY_AGG(permission ORDER BY first_ordinality) AS "permissions"
    FROM "positions" AS position
    CROSS JOIN LATERAL (
        SELECT
            CASE
                WHEN value = 'inventory:fg-issuance-channel:manage'
                    THEN 'inventory:issuance-channel:manage'
                ELSE value
            END AS permission,
            MIN(ordinality) AS first_ordinality
        FROM UNNEST(position."permissions") WITH ORDINALITY AS entry(value, ordinality)
        GROUP BY CASE
            WHEN value = 'inventory:fg-issuance-channel:manage'
                THEN 'inventory:issuance-channel:manage'
            ELSE value
        END
    ) AS deduplicated
    WHERE position."permissions" @> ARRAY['inventory:fg-issuance-channel:manage']::text[]
    GROUP BY position."id"
)
UPDATE "positions" AS position
SET "permissions" = migrated."permissions"
FROM migrated
WHERE position."id" = migrated."id";
