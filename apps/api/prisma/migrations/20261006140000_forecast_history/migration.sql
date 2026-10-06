-- CreateTable
CREATE TABLE "forecast_archives" (
    "id" VARCHAR(36) NOT NULL,
    "scope" VARCHAR(16) NOT NULL,
    "year" SMALLINT NOT NULL,
    "month" SMALLINT NOT NULL,
    "completeness" VARCHAR(20) NOT NULL,
    "horizon" SMALLINT,
    "po_months" SMALLINT,
    "schema_version" INTEGER NOT NULL,
    "calculation_version" VARCHAR(50),
    "context" JSONB NOT NULL,
    "finalized_at" TIMESTAMP(3),
    "finalized_by" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "forecast_archives_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "forecast_archive_rows" (
    "id" VARCHAR(36) NOT NULL,
    "archive_id" VARCHAR(36) NOT NULL,
    "entity_key" VARCHAR(36) NOT NULL,
    "captured_slug" VARCHAR(255),
    "captured_code" VARCHAR(100),
    "captured_name" VARCHAR(255),
    "supplier_group" VARCHAR(16),
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "ordinal" INTEGER NOT NULL,
    "need_quantity" DECIMAL(24,6),
    "payload" JSONB NOT NULL,
    "provenance" JSONB NOT NULL,

    CONSTRAINT "forecast_archive_rows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "forecast_period_gates" (
    "scope" VARCHAR(16) NOT NULL,
    "year" SMALLINT NOT NULL,
    "month" SMALLINT NOT NULL,
    "revision" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "forecast_period_gates_pkey" PRIMARY KEY ("scope","year","month")
);

-- CreateIndex
CREATE UNIQUE INDEX "forecast_archives_scope_year_month_key" ON "forecast_archives"("scope", "year", "month");

-- CreateIndex
CREATE INDEX "forecast_archives_year_month_scope_idx" ON "forecast_archives"("year", "month", "scope");

-- CreateIndex
CREATE UNIQUE INDEX "forecast_archive_rows_archive_id_entity_key_key" ON "forecast_archive_rows"("archive_id", "entity_key");

-- CreateIndex
CREATE UNIQUE INDEX "forecast_archive_rows_archive_id_captured_slug_key" ON "forecast_archive_rows"("archive_id", "captured_slug");

-- CreateIndex
CREATE INDEX "forecast_archive_rows_archive_id_ordinal_idx" ON "forecast_archive_rows"("archive_id", "ordinal");

-- CreateIndex
CREATE INDEX "forecast_archive_rows_archive_id_supplier_group_hidden_ordinal_idx" ON "forecast_archive_rows"("archive_id", "supplier_group", "hidden", "ordinal");

-- CreateIndex
CREATE INDEX "forecast_archive_rows_archive_id_captured_code_entity_key_idx" ON "forecast_archive_rows"("archive_id", "captured_code", "entity_key");

-- CreateIndex
CREATE INDEX "forecast_archive_rows_archive_id_need_quantity_entity_key_idx" ON "forecast_archive_rows"("archive_id", "need_quantity", "entity_key");

-- AddForeignKey
ALTER TABLE "forecast_archive_rows" ADD CONSTRAINT "forecast_archive_rows_archive_id_fkey" FOREIGN KEY ("archive_id") REFERENCES "forecast_archives"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CheckConstraints
ALTER TABLE "forecast_archives" ADD CONSTRAINT "forecast_archives_scope_check" CHECK ("scope" IN ('FG_GENERAL', 'FG_OTHERS', 'RM'));
ALTER TABLE "forecast_archives" ADD CONSTRAINT "forecast_archives_completeness_check" CHECK ("completeness" IN ('COMPLETE', 'LEGACY_INCOMPLETE'));
ALTER TABLE "forecast_archives" ADD CONSTRAINT "forecast_archives_year_check" CHECK ("year" BETWEEN 2000 AND 2100);
ALTER TABLE "forecast_archives" ADD CONSTRAINT "forecast_archives_month_check" CHECK ("month" BETWEEN 1 AND 12);
ALTER TABLE "forecast_archives" ADD CONSTRAINT "forecast_archives_horizon_check" CHECK ("horizon" IS NULL OR "horizon" BETWEEN 1 AND 12);
ALTER TABLE "forecast_archives" ADD CONSTRAINT "forecast_archives_po_months_check" CHECK ("po_months" IS NULL OR "po_months" BETWEEN 1 AND 12);
ALTER TABLE "forecast_archives" ADD CONSTRAINT "forecast_archives_complete_fields_check" CHECK (
    "completeness" <> 'COMPLETE' OR (
        "horizon" IS NOT NULL AND
        "finalized_at" IS NOT NULL AND
        "finalized_by" IS NOT NULL AND
        "calculation_version" IS NOT NULL AND
        "schema_version" = 1
    )
);
ALTER TABLE "forecast_archives" ADD CONSTRAINT "forecast_archives_legacy_schema_check" CHECK (
    "completeness" <> 'LEGACY_INCOMPLETE' OR "schema_version" = 0
);
ALTER TABLE "forecast_archive_rows" ADD CONSTRAINT "forecast_archive_rows_group_check" CHECK ("supplier_group" IS NULL OR "supplier_group" IN ('FFO', 'FP_IMPORT', 'FP_LOCAL'));
ALTER TABLE "forecast_archive_rows" ADD CONSTRAINT "forecast_archive_rows_ordinal_check" CHECK ("ordinal" >= 0);

-- Legacy preservation: register existing finalized engine results as incomplete
-- archives. Only persisted finalized numbers are copied; no stock/history/BOM/
-- window/supplier context is reconstructed from today's master data. DRAFT and
-- ADJUSTED rows are excluded. Current `is_others` is used only to split FG
-- scopes and is recorded as an explicit classification basis.
WITH legacy_fg AS (
    SELECT (CASE WHEN fg.is_others THEN 'FG_OTHERS' ELSE 'FG_GENERAL' END) AS scope,
           f.year,
           f.month
    FROM "forecasts" f
    JOIN "finish_goods" fg ON fg.id = f.fg_id
    WHERE f.status = 'FINALIZED'
    GROUP BY 1, f.year, f.month
)
INSERT INTO "forecast_archives"
    ("id", "scope", "year", "month", "completeness", "horizon", "po_months",
     "schema_version", "calculation_version", "context", "finalized_at",
     "finalized_by", "created_at")
SELECT gen_random_uuid()::text, scope, year, month, 'LEGACY_INCOMPLETE', NULL, NULL,
       0, NULL,
       jsonb_build_object(
           'state', 'LEGACY_INCOMPLETE',
           'classification_basis', 'CURRENT_MASTER_AT_MIGRATION'
       ),
       NULL, NULL, now()
FROM legacy_fg;

WITH legacy_rm AS (
    SELECT f.year,
           f.month
    FROM "rm_forecasts" f
    JOIN "raw_materials" rm ON rm.id = f.rm_id
    WHERE f.status = 'FINALIZED' AND rm.is_others = false
    GROUP BY f.year, f.month
)
INSERT INTO "forecast_archives"
    ("id", "scope", "year", "month", "completeness", "horizon", "po_months",
     "schema_version", "calculation_version", "context", "finalized_at",
     "finalized_by", "created_at")
SELECT gen_random_uuid()::text, 'RM', year, month, 'LEGACY_INCOMPLETE', NULL, NULL,
       0, NULL,
       jsonb_build_object(
           'state', 'LEGACY_INCOMPLETE',
           'classification_basis', 'CURRENT_MASTER_AT_MIGRATION'
       ),
       NULL, NULL, now()
FROM legacy_rm;

INSERT INTO "forecast_archive_rows"
    ("id", "archive_id", "entity_key", "captured_slug", "captured_code",
     "captured_name", "supplier_group", "hidden", "ordinal", "need_quantity",
     "payload", "provenance")
SELECT
    gen_random_uuid()::text,
    a.id,
    f.fg_id,
    fg.slug,
    fg.code,
    fg.name,
    NULL,
    false,
    (row_number() OVER (PARTITION BY a.id ORDER BY f.fg_id))::int - 1,
    f.need_produce,
    jsonb_build_object(
        'kind', 'LEGACY_FG',
        'month', f.month,
        'year', f.year,
        'base_forecast', f.base_forecast,
        'final_forecast', f.final_forecast,
        'system_ratio', f.system_ratio,
        'additional_ratio', f.additional_ratio,
        'need_produce', f.need_produce,
        'trend', f.trend::text,
        'model_used', f.model_used::text,
        'is_actionable', f.is_actionable,
        'safety_stock_quantity', ss.safety_stock_quantity,
        'safety_stock_ratio', ss.safety_stock_ratio,
        'mean_absolute_error', ss.mean_absolute_error,
        'safety_percentage_snapshot', f.safety_percentage_snapshot,
        'distribution_percentage_snapshot', f.distribution_percentage_snapshot,
        'reference_distribution_percentage_snapshot', f.reference_distribution_percentage_snapshot
    ),
    jsonb_build_object(
        'legacy', true,
        'classification_basis', 'CURRENT_MASTER_AT_MIGRATION',
        'unavailable', jsonb_build_array(
            'stock', 'sales_history', 'windows', 'bom', 'supplier_group', 'po', 'wo', 'override'
        )
    )
FROM "forecasts" f
JOIN "finish_goods" fg ON fg.id = f.fg_id
JOIN "forecast_archives" a
    ON a.scope = (CASE WHEN fg.is_others THEN 'FG_OTHERS' ELSE 'FG_GENERAL' END)
   AND a.year = f.year
   AND a.month = f.month
LEFT JOIN "fg_safety_stocks" ss
    ON ss.fg_id = f.fg_id AND ss.year = f.year AND ss.month = f.month
WHERE f.status = 'FINALIZED';

INSERT INTO "forecast_archive_rows"
    ("id", "archive_id", "entity_key", "captured_slug", "captured_code",
     "captured_name", "supplier_group", "hidden", "ordinal", "need_quantity",
     "payload", "provenance")
SELECT
    gen_random_uuid()::text,
    a.id,
    f.rm_id,
    rm.slug,
    rm.barcode,
    rm.name,
    NULL,
    false,
    (row_number() OVER (PARTITION BY a.id ORDER BY f.rm_id))::int - 1,
    f.need_produce,
    jsonb_build_object(
        'kind', 'LEGACY_RM',
        'month', f.month,
        'year', f.year,
        'base_forecast', f.base_forecast,
        'final_forecast', f.final_forecast,
        'system_ratio', f.system_ratio,
        'additional_ratio', f.additional_ratio,
        'need_produce', f.need_produce,
        'trend', f.trend::text,
        'model_used', f.model_used::text,
        'is_actionable', f.is_actionable,
        'safety_stock_quantity', ss.safety_stock_quantity,
        'safety_stock_ratio', ss.safety_stock_ratio,
        'mean_absolute_error', ss.mean_absolute_error
    ),
    jsonb_build_object(
        'legacy', true,
        'classification_basis', 'CURRENT_MASTER_AT_MIGRATION',
        'unavailable', jsonb_build_array(
            'stock', 'sales_history', 'windows', 'bom', 'supplier_group', 'po', 'wo', 'override'
        )
    )
FROM "rm_forecasts" f
JOIN "raw_materials" rm ON rm.id = f.rm_id
JOIN "forecast_archives" a
    ON a.scope = 'RM'
   AND a.year = f.year
   AND a.month = f.month
LEFT JOIN "rm_safety_stocks" ss
    ON ss.rm_id = f.rm_id AND ss.year = f.year AND ss.month = f.month
WHERE f.status = 'FINALIZED' AND rm.is_others = false;
