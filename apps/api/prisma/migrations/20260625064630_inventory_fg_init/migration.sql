-- CreateEnum
CREATE TYPE "GENDER" AS ENUM ('WOMEN', 'MEN', 'UNISEX');

-- CreateEnum
CREATE TYPE "FGStatus" AS ENUM ('PENDING', 'ACTIVE', 'FAVOURITE');

-- CreateTable
CREATE TABLE "units" (
    "id" TEXT NOT NULL,
    "slug" VARCHAR(100) NOT NULL,
    "name" VARCHAR(100) NOT NULL,

    CONSTRAINT "units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finish_good_sizes" (
    "id" TEXT NOT NULL,
    "size" INTEGER NOT NULL,

    CONSTRAINT "finish_good_sizes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finish_good_categories" (
    "id" TEXT NOT NULL,
    "slug" VARCHAR(100) NOT NULL,
    "name" VARCHAR(100) NOT NULL,

    CONSTRAINT "finish_good_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finish_goods" (
    "id" TEXT NOT NULL,
    "code" VARCHAR(100) NOT NULL,
    "slug" VARCHAR(150) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "gender" "GENDER" NOT NULL DEFAULT 'UNISEX',
    "status" "FGStatus" NOT NULL DEFAULT 'ACTIVE',
    "category_id" TEXT,
    "size_id" TEXT,
    "unit_id" TEXT,
    "description" TEXT,
    "updated_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "finish_goods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finish_good_forecast_params" (
    "fg_id" TEXT NOT NULL,
    "z_value" DECIMAL(5,2) NOT NULL DEFAULT 1.65,
    "lead_time" INTEGER NOT NULL DEFAULT 14,
    "distribution_percentage" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "safety_percentage" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "finish_good_forecast_params_pkey" PRIMARY KEY ("fg_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "units_slug_key" ON "units"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "finish_good_sizes_size_key" ON "finish_good_sizes"("size");

-- CreateIndex
CREATE UNIQUE INDEX "finish_good_categories_slug_key" ON "finish_good_categories"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "finish_goods_code_key" ON "finish_goods"("code");

-- CreateIndex
CREATE UNIQUE INDEX "finish_goods_slug_key" ON "finish_goods"("slug");

-- CreateIndex
CREATE INDEX "finish_goods_category_id_idx" ON "finish_goods"("category_id");

-- CreateIndex
CREATE INDEX "finish_goods_size_id_idx" ON "finish_goods"("size_id");

-- CreateIndex
CREATE INDEX "finish_goods_unit_id_idx" ON "finish_goods"("unit_id");

-- CreateIndex
CREATE INDEX "finish_goods_status_idx" ON "finish_goods"("status");

-- CreateIndex
CREATE INDEX "finish_goods_updated_at_idx" ON "finish_goods"("updated_at");

-- CreateIndex
CREATE INDEX "finish_goods_gender_status_idx" ON "finish_goods"("gender", "status");

-- CreateIndex
CREATE INDEX "finish_goods_deleted_at_idx" ON "finish_goods"("deleted_at");

-- AddForeignKey
ALTER TABLE "finish_goods" ADD CONSTRAINT "finish_goods_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "finish_good_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finish_goods" ADD CONSTRAINT "finish_goods_size_id_fkey" FOREIGN KEY ("size_id") REFERENCES "finish_good_sizes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finish_goods" ADD CONSTRAINT "finish_goods_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "units"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finish_good_forecast_params" ADD CONSTRAINT "finish_good_forecast_params_fg_id_fkey" FOREIGN KEY ("fg_id") REFERENCES "finish_goods"("id") ON DELETE CASCADE ON UPDATE CASCADE;
