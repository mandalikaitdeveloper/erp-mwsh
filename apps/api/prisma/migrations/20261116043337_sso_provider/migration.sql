-- CreateEnum
CREATE TYPE "SsoLogoutStatus" AS ENUM ('NONE', 'PENDING', 'SENT', 'FAILED');

-- AlterTable
ALTER TABLE "integration_clients" ADD COLUMN     "sso_access_permission" VARCHAR(100),
ADD COLUMN     "sso_backchannel_logout_uri" VARCHAR(500),
ADD COLUMN     "sso_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "sso_launch_url" VARCHAR(500),
ADD COLUMN     "sso_redirect_uris" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "integration_sso_secrets" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "secret_prefix" VARCHAR(16) NOT NULL,
    "secret_hash" CHAR(64) NOT NULL,
    "label" VARCHAR(100) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "revoked_by" VARCHAR(100),
    "last_used_at" TIMESTAMP(3),
    "created_by" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "integration_sso_secrets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sso_sessions" (
    "id" TEXT NOT NULL,
    "sid" VARCHAR(64) NOT NULL,
    "client_id" TEXT NOT NULL,
    "subject" VARCHAR(36) NOT NULL,
    "erp_family_id" VARCHAR(32) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMP(3),
    "logout_status" "SsoLogoutStatus" NOT NULL DEFAULT 'NONE',
    "logout_attempted_at" TIMESTAMP(3),

    CONSTRAINT "sso_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "integration_sso_secrets_secret_prefix_key" ON "integration_sso_secrets"("secret_prefix");

-- CreateIndex
CREATE UNIQUE INDEX "integration_sso_secrets_secret_hash_key" ON "integration_sso_secrets"("secret_hash");

-- CreateIndex
CREATE INDEX "integration_sso_secrets_client_id_revoked_at_idx" ON "integration_sso_secrets"("client_id", "revoked_at");

-- CreateIndex
CREATE UNIQUE INDEX "sso_sessions_sid_key" ON "sso_sessions"("sid");

-- CreateIndex
CREATE INDEX "sso_sessions_client_id_idx" ON "sso_sessions"("client_id");

-- CreateIndex
CREATE INDEX "sso_sessions_erp_family_id_ended_at_idx" ON "sso_sessions"("erp_family_id", "ended_at");

-- CreateIndex
CREATE INDEX "sso_sessions_subject_ended_at_idx" ON "sso_sessions"("subject", "ended_at");

-- CreateIndex
CREATE INDEX "sso_sessions_ended_at_idx" ON "sso_sessions"("ended_at");

-- AddForeignKey
ALTER TABLE "integration_sso_secrets" ADD CONSTRAINT "integration_sso_secrets_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "integration_clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sso_sessions" ADD CONSTRAINT "sso_sessions_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "integration_clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddCheck: SSO on needs an access key and one redirect URI (plan N4).
-- sso_redirect_uris is nullable and cardinality(NULL) is NULL, so COALESCE it to 0.
ALTER TABLE "integration_clients" ADD CONSTRAINT "integration_clients_sso_enabled_check"
  CHECK (NOT "sso_enabled" OR ("sso_access_permission" IS NOT NULL AND COALESCE(cardinality("sso_redirect_uris"), 0) > 0));
