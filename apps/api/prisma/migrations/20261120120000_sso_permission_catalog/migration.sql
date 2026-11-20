-- A-8 precondition: one client per access key. Stop before the unique index when two clients share one.
DO $$
DECLARE
  duplicate_codes TEXT;
BEGIN
  SELECT string_agg(code, ', ' ORDER BY code) INTO duplicate_codes
  FROM "integration_clients"
  WHERE "sso_access_permission" = 'sso:drp:access';
  IF duplicate_codes IS NOT NULL AND position(',' IN duplicate_codes) > 0 THEN
    RAISE EXCEPTION 'More than one integration client has sso_access_permission sso:drp:access: %. Fix the data before this migration.', duplicate_codes;
  END IF;
END $$;

-- AlterTable
ALTER TABLE "integration_clients" ADD COLUMN     "sso_catalog_updated_at" TIMESTAMP(3),
ADD COLUMN     "sso_catalog_version" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "integration_sso_permissions" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "key" VARCHAR(100) NOT NULL,
    "description" VARCHAR(100) NOT NULL,
    "group_label" VARCHAR(50) NOT NULL,
    "level" VARCHAR(10) NOT NULL,
    "depends_on" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "retired_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "integration_sso_permissions_pkey" PRIMARY KEY ("id")
);

-- CheckConstraint
ALTER TABLE "integration_sso_permissions" ADD CONSTRAINT "integration_sso_permissions_level_check" CHECK ("level" IN ('view', 'manage', 'full'));

-- CreateIndex
CREATE UNIQUE INDEX "integration_sso_permissions_key_key" ON "integration_sso_permissions"("key");

-- CreateIndex
CREATE INDEX "integration_sso_permissions_client_id_retired_at_idx" ON "integration_sso_permissions"("client_id", "retired_at");

-- CreateIndex
CREATE UNIQUE INDEX "integration_clients_sso_access_permission_key" ON "integration_clients"("sso_access_permission");

-- AddForeignKey
ALTER TABLE "integration_sso_permissions" ADD CONSTRAINT "integration_sso_permissions_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "integration_clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

