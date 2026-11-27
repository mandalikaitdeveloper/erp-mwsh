-- Hand-written SQL (D13, N8): Others applies to FG and RM items.
-- The old CHECK forces is_others NULL on FG rows, so it drops first (this module's own CHECK).
ALTER TABLE "items" DROP CONSTRAINT "items_type_fields_check";

-- Backfill before NOT NULL.
UPDATE "items" SET "is_others" = false WHERE "is_others" IS NULL;
UPDATE "items_archive" SET "is_others" = false WHERE "is_others" IS NULL;

-- AlterTable
ALTER TABLE "items" ALTER COLUMN "is_others" SET NOT NULL,
ALTER COLUMN "is_others" SET DEFAULT false;

-- AlterTable
ALTER TABLE "items_archive" ALTER COLUMN "is_others" SET NOT NULL;

-- Hand-written SQL (D13): the type decides which fields an item holds (BR6); is_others is outside the CHECK.
ALTER TABLE "items" ADD CONSTRAINT "items_type_fields_check" CHECK (
    ("type" = 'FG' AND "size_id" IS NOT NULL AND "gender" IS NOT NULL AND "min_stock" IS NULL)
    OR
    ("type" = 'RM' AND "gender" IS NULL AND "size_id" IS NULL)
);
