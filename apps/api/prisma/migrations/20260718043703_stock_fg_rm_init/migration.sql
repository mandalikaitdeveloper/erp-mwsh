-- CreateEnum
CREATE TYPE "MovementEntityType" AS ENUM ('FG', 'RM');

-- CreateEnum
CREATE TYPE "MovementType" AS ENUM ('IN', 'OUT', 'CORRECTION');

-- CreateTable
CREATE TABLE "fg_stocks" (
    "id" SERIAL NOT NULL,
    "fg_id" VARCHAR(36) NOT NULL,
    "location_id" VARCHAR(255) NOT NULL,
    "qty" INTEGER NOT NULL DEFAULT 0,
    "qty_before" INTEGER NOT NULL DEFAULT 0,
    "updated_by" VARCHAR(100),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fg_stocks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rm_stocks" (
    "id" SERIAL NOT NULL,
    "rm_id" VARCHAR(36) NOT NULL,
    "location_id" VARCHAR(255) NOT NULL,
    "qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "qty_before" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "updated_by" VARCHAR(100),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rm_stocks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_movements" (
    "id" SERIAL NOT NULL,
    "entity_type" "MovementEntityType" NOT NULL,
    "entity_id" VARCHAR(36) NOT NULL,
    "location_id" VARCHAR(255) NOT NULL,
    "type" "MovementType" NOT NULL,
    "qty" DECIMAL(18,2) NOT NULL,
    "qty_before" DECIMAL(18,2) NOT NULL,
    "qty_after" DECIMAL(18,2) NOT NULL,
    "reason" VARCHAR(255) NOT NULL,
    "correction_of_id" INTEGER,
    "ref_type" VARCHAR(50),
    "ref_id" INTEGER,
    "created_by" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "fg_stocks_location_id_fg_id_idx" ON "fg_stocks"("location_id", "fg_id");

-- CreateIndex
CREATE INDEX "fg_stocks_updated_at_idx" ON "fg_stocks"("updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "fg_stocks_fg_id_location_id_key" ON "fg_stocks"("fg_id", "location_id");

-- CreateIndex
CREATE INDEX "rm_stocks_location_id_rm_id_idx" ON "rm_stocks"("location_id", "rm_id");

-- CreateIndex
CREATE INDEX "rm_stocks_updated_at_idx" ON "rm_stocks"("updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "rm_stocks_rm_id_location_id_key" ON "rm_stocks"("rm_id", "location_id");

-- CreateIndex
CREATE INDEX "stock_movements_entity_type_entity_id_idx" ON "stock_movements"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "stock_movements_entity_type_entity_id_created_at_idx" ON "stock_movements"("entity_type", "entity_id", "created_at");

-- CreateIndex
CREATE INDEX "stock_movements_location_id_idx" ON "stock_movements"("location_id");

-- CreateIndex
CREATE INDEX "stock_movements_correction_of_id_idx" ON "stock_movements"("correction_of_id");

-- AddForeignKey
ALTER TABLE "fg_stocks" ADD CONSTRAINT "fg_stocks_fg_id_fkey" FOREIGN KEY ("fg_id") REFERENCES "finish_goods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rm_stocks" ADD CONSTRAINT "rm_stocks_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "raw_materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_correction_of_id_fkey" FOREIGN KEY ("correction_of_id") REFERENCES "stock_movements"("id") ON DELETE SET NULL ON UPDATE CASCADE;
