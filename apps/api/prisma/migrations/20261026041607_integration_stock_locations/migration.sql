-- CreateTable
CREATE TABLE "integration_stock_locations" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "outlet_id" TEXT NOT NULL,
    "created_by" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removed_by" VARCHAR(100),
    "removed_at" TIMESTAMP(3),

    CONSTRAINT "integration_stock_locations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "integration_stock_locations_client_id_removed_at_idx" ON "integration_stock_locations"("client_id", "removed_at");

-- CreateIndex
CREATE INDEX "integration_stock_locations_outlet_id_idx" ON "integration_stock_locations"("outlet_id");

-- CreateIndex
CREATE UNIQUE INDEX "integration_stock_locations_one_active_per_outlet" ON "integration_stock_locations"("outlet_id") WHERE (removed_at IS NULL);

-- AddForeignKey
ALTER TABLE "integration_stock_locations" ADD CONSTRAINT "integration_stock_locations_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "integration_clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integration_stock_locations" ADD CONSTRAINT "integration_stock_locations_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
