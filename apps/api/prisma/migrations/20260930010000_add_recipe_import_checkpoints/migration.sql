CREATE TABLE "fg_recipe_import_checkpoints" (
  "import_id" UUID NOT NULL,
  "fg_code" VARCHAR(255) NOT NULL,
  "outcome" VARCHAR(16) NOT NULL,
  "row_count" INTEGER NOT NULL,
  "reasons" JSONB NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "fg_recipe_import_checkpoints_pkey" PRIMARY KEY ("import_id", "fg_code"),
  CONSTRAINT "recipe_import_checkpoint_outcome_check"
    CHECK ("outcome" IN ('created', 'replaced', 'appended', 'skipped')),
  CONSTRAINT "recipe_import_checkpoint_rows_check" CHECK ("row_count" > 0)
);
