-- Manual rollback for 20261014090000_purchase_charge_categories (spec §11). Not run by Prisma.
-- Stop the new API first. Charge category classification created after the migration is lost.
ALTER TABLE "purchase_orders" DROP COLUMN "supplier_payable_amount", DROP COLUMN "supplier_payable_amount_idr";
ALTER TABLE "purchase_order_charges" DROP CONSTRAINT "purchase_order_charges_category_id_fkey";
DROP INDEX "purchase_order_charges_category_id_idx";
ALTER TABLE "purchase_order_charges" DROP COLUMN "category_id", DROP COLUMN "treatment", DROP COLUMN "billed_by";
DROP TABLE "purchase_charge_categories";
DROP TYPE "PurchaseChargeBilledBy";
DROP TYPE "PurchaseChargeTreatment";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261014090000_purchase_charge_categories';
