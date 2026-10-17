-- RBAC org structure (#109). Non-destructive: every account keeps its effective access.

-- 1. Abort when an account still points at a soft-deleted position.
DO $$
DECLARE bad TEXT;
BEGIN
  SELECT string_agg(DISTINCT p."slug", ', ') INTO bad
  FROM "accounts" a JOIN "positions" p ON p."id" = a."position_id"
  WHERE p."deleted_at" IS NOT NULL;
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'rbac_org_structure: accounts reference soft-deleted positions: %', bad;
  END IF;
END $$;

-- 2. Remove soft-deleted positions (no account uses them after step 1).
DELETE FROM "positions" WHERE "deleted_at" IS NOT NULL;

-- 3. Rename positions → roles and accounts.position_id → role_id.
ALTER TABLE "accounts" DROP CONSTRAINT "accounts_position_id_fkey";
ALTER TABLE "positions" DROP CONSTRAINT "positions_division_id_fkey";
ALTER TABLE "positions" RENAME TO "roles";
ALTER TABLE "roles" RENAME CONSTRAINT "positions_pkey" TO "roles_pkey";
ALTER INDEX "positions_slug_key" RENAME TO "roles_slug_key";
ALTER INDEX "positions_division_id_idx" RENAME TO "roles_division_id_idx";
DROP INDEX "positions_deleted_at_idx";
ALTER TABLE "accounts" RENAME COLUMN "position_id" TO "role_id";
ALTER INDEX "accounts_position_id_idx" RENAME TO "accounts_role_id_idx";

-- 4. New position master, one row per old position.
CREATE TABLE "positions" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "slug" VARCHAR(100) NOT NULL,
    "rank" INTEGER,
    "is_cross_division" BOOLEAN NOT NULL DEFAULT false,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "positions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "positions_slug_key" ON "positions"("slug");
CREATE INDEX "positions_rank_idx" ON "positions"("rank");

INSERT INTO "positions" ("id", "name", "slug", "rank", "is_cross_division", "is_system", "created_at", "updated_at")
SELECT gen_random_uuid()::text, r."name", r."slug",
       CASE WHEN r."is_system" THEN NULL
            ELSE ROW_NUMBER() OVER (PARTITION BY r."is_system" ORDER BY lower(r."name"), r."slug") END,
       false, r."is_system", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "roles" r;

-- 5. Link roles to positions; drop columns that moved.
ALTER TABLE "roles" ADD COLUMN "position_id" TEXT;
UPDATE "roles" r SET "position_id" = p."id" FROM "positions" p WHERE p."slug" = r."slug";
ALTER TABLE "roles" ALTER COLUMN "position_id" SET NOT NULL;
ALTER TABLE "roles" ALTER COLUMN "slug" TYPE VARCHAR(200);
ALTER TABLE "roles" DROP COLUMN "name", DROP COLUMN "is_system", DROP COLUMN "deleted_at";
CREATE INDEX "roles_position_id_idx" ON "roles"("position_id");
CREATE UNIQUE INDEX "roles_division_id_position_id_key" ON "roles"("division_id", "position_id");
ALTER TABLE "roles" ADD CONSTRAINT "roles_division_id_fkey" FOREIGN KEY ("division_id") REFERENCES "divisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "roles" ADD CONSTRAINT "roles_position_id_fkey" FOREIGN KEY ("position_id") REFERENCES "positions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 6. Division tree.
ALTER TABLE "divisions" ADD COLUMN "parent_id" TEXT;
CREATE INDEX "divisions_parent_id_idx" ON "divisions"("parent_id");
ALTER TABLE "divisions" ADD CONSTRAINT "divisions_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "divisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 7. System roles do not use a permission list (is_system bypass).
UPDATE "roles" r SET "permissions" = '{}' FROM "positions" p WHERE p."id" = r."position_id" AND p."is_system" = true;

-- 8. system:role:manage takes over role editing from system:position:manage.
UPDATE "roles"
SET "permissions" = array_append("permissions", 'system:role:manage')
WHERE 'system:position:manage' = ANY("permissions")
  AND NOT ('system:role:manage' = ANY("permissions"));
