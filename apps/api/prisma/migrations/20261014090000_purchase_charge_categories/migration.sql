-- CreateEnum
CREATE TYPE "PurchaseChargeTreatment" AS ENUM ('LANDED_COST', 'INPUT_VAT', 'PREPAID_TAX', 'PERIOD_EXPENSE');
CREATE TYPE "PurchaseChargeBilledBy" AS ENUM ('SUPPLIER', 'THIRD_PARTY');

-- CreateTable
CREATE TABLE "purchase_charge_categories" (
    "id" SERIAL NOT NULL,
    "slug" VARCHAR(100) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "treatment" "PurchaseChargeTreatment" NOT NULL,
    "billed_by" "PurchaseChargeBilledBy" NOT NULL,
    "default_charge_type" "PurchaseOrderChargeType",
    "default_percent_value" DECIMAL(6,2),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_charge_categories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "purchase_charge_categories_slug_key" ON "purchase_charge_categories"("slug");
CREATE UNIQUE INDEX "purchase_charge_categories_name_key" ON "purchase_charge_categories"("name");
CREATE INDEX "purchase_charge_categories_is_active_name_idx" ON "purchase_charge_categories"("is_active", "name");

-- System row: every pre-existing charge is re-homed here so no PO amount moves.
INSERT INTO "purchase_charge_categories" ("slug", "name", "treatment", "billed_by", "is_active", "is_system", "updated_at")
VALUES ('legacy-other', 'Biaya lain (legacy)', 'LANDED_COST', 'SUPPLIER', true, true, CURRENT_TIMESTAMP);

-- AlterTable: purchase_order_charges (nullable first, backfill, then NOT NULL)
ALTER TABLE "purchase_order_charges"
    ADD COLUMN "category_id" INTEGER,
    ADD COLUMN "treatment" "PurchaseChargeTreatment",
    ADD COLUMN "billed_by" "PurchaseChargeBilledBy";

UPDATE "purchase_order_charges"
SET "category_id" = (SELECT "id" FROM "purchase_charge_categories" WHERE "slug" = 'legacy-other'),
    "treatment" = 'LANDED_COST',
    "billed_by" = 'SUPPLIER';

ALTER TABLE "purchase_order_charges"
    ALTER COLUMN "category_id" SET NOT NULL,
    ALTER COLUMN "treatment" SET NOT NULL,
    ALTER COLUMN "billed_by" SET NOT NULL;

CREATE INDEX "purchase_order_charges_category_id_idx" ON "purchase_order_charges"("category_id");

ALTER TABLE "purchase_order_charges"
    ADD CONSTRAINT "purchase_order_charges_category_id_fkey"
    FOREIGN KEY ("category_id") REFERENCES "purchase_charge_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AlterTable: purchase_orders (supplier payable = total, since every legacy charge is billed by the supplier)
ALTER TABLE "purchase_orders"
    ADD COLUMN "supplier_payable_amount" DECIMAL(18,2),
    ADD COLUMN "supplier_payable_amount_idr" DECIMAL(18,2);

UPDATE "purchase_orders"
SET "supplier_payable_amount" = "total_amount",
    "supplier_payable_amount_idr" = "total_amount_idr";

ALTER TABLE "purchase_orders"
    ALTER COLUMN "supplier_payable_amount" SET NOT NULL,
    ALTER COLUMN "supplier_payable_amount_idr" SET NOT NULL;
