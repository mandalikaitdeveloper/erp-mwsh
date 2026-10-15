-- CreateEnum
CREATE TYPE "IntegrationClientStatus" AS ENUM ('ACTIVE', 'SUSPENDED');

-- CreateTable
CREATE TABLE "integration_clients" (
    "id" TEXT NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "domain" VARCHAR(255),
    "description" TEXT,
    "scopes" TEXT[],
    "status" "IntegrationClientStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_by" VARCHAR(100) NOT NULL,
    "updated_by" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "integration_clients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "integration_api_keys" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "key_prefix" VARCHAR(16) NOT NULL,
    "key_hash" CHAR(64) NOT NULL,
    "label" VARCHAR(100) NOT NULL,
    "expires_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "revoked_by" VARCHAR(100),
    "last_used_at" TIMESTAMP(3),
    "last_used_ip" VARCHAR(64),
    "created_by" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "integration_api_keys_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "integration_clients_code_key" ON "integration_clients"("code");

-- CreateIndex
CREATE INDEX "integration_clients_status_name_idx" ON "integration_clients"("status", "name");

-- CreateIndex
CREATE INDEX "integration_clients_updated_at_idx" ON "integration_clients"("updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "integration_api_keys_key_prefix_key" ON "integration_api_keys"("key_prefix");

-- CreateIndex
CREATE UNIQUE INDEX "integration_api_keys_key_hash_key" ON "integration_api_keys"("key_hash");

-- CreateIndex
CREATE INDEX "integration_api_keys_client_id_revoked_at_idx" ON "integration_api_keys"("client_id", "revoked_at");

-- CreateIndex
CREATE INDEX "finish_goods_updated_at_slug_idx" ON "finish_goods"("updated_at", "slug");

-- CreateIndex
CREATE INDEX "outlets_updated_at_slug_idx" ON "outlets"("updated_at", "slug");

-- AddForeignKey
ALTER TABLE "integration_api_keys" ADD CONSTRAINT "integration_api_keys_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "integration_clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
