-- DropIndex
DROP INDEX "fg_stocks_fg_id_location_id_key";

-- DropIndex
DROP INDEX "rm_stocks_rm_id_location_id_key";

-- CreateTable
CREATE TABLE "fg_issuance_channels" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by" VARCHAR(100) NOT NULL,
    "updated_by" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fg_issuance_channels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fg_issuances" (
    "id" SERIAL NOT NULL,
    "fg_id" VARCHAR(36) NOT NULL,
    "channel_id" INTEGER NOT NULL,
    "year" SMALLINT NOT NULL,
    "month" SMALLINT NOT NULL,
    "qty" INTEGER NOT NULL DEFAULT 0,
    "locked_at" TIMESTAMP(3),
    "locked_by" VARCHAR(100),
    "created_by" VARCHAR(100) NOT NULL,
    "updated_by" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fg_issuances_pkey" PRIMARY KEY ("id")
);

-- CheckConstraint
ALTER TABLE "fg_issuances" ADD CONSTRAINT "fg_issuances_qty_check" CHECK ("qty" >= 0);

-- CreateIndex
CREATE UNIQUE INDEX "fg_issuance_channels_code_key" ON "fg_issuance_channels"("code");

-- CreateIndex
CREATE INDEX "fg_issuance_channels_is_active_name_idx" ON "fg_issuance_channels"("is_active", "name");

-- CreateIndex
CREATE INDEX "fg_issuances_year_month_idx" ON "fg_issuances"("year", "month");

-- CreateIndex
CREATE INDEX "fg_issuances_fg_id_year_month_idx" ON "fg_issuances"("fg_id", "year", "month");

-- CreateIndex
CREATE UNIQUE INDEX "fg_issuances_fg_id_channel_id_year_month_key" ON "fg_issuances"("fg_id", "channel_id", "year", "month");

-- AddForeignKey
ALTER TABLE "fg_issuances" ADD CONSTRAINT "fg_issuances_fg_id_fkey" FOREIGN KEY ("fg_id") REFERENCES "finish_goods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fg_issuances" ADD CONSTRAINT "fg_issuances_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "fg_issuance_channels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "fg_stock_period_unique" RENAME TO "fg_stocks_fg_id_location_id_period_month_key";

-- RenameIndex
ALTER INDEX "rm_stock_period_unique" RENAME TO "rm_stocks_rm_id_location_id_period_month_key";
