-- S4-2a: main mark on Warehouses and the one QC Warehouse guard (supply data.md "Main mark", po-qc-items data.md
-- "One QC Warehouse"). Data-preserving: one nullable column, two partial unique indexes, one CHECK; no UPDATE, no DROP.
-- The drift DROP INDEX lines that `migrate diff` printed are removed: those indexes are raw SQL that schema.prisma does
-- not model, and they stay.

-- One QC Warehouse pre-check (po-qc-items BR35). Changes no row; stops the migration with the slugs when two exist.
DO $$
DECLARE
  qc_slugs text;
BEGIN
  SELECT string_agg(slug || CASE WHEN deleted_at IS NULL THEN '' ELSE ' (trashed)' END, ', ' ORDER BY slug)
    INTO qc_slugs
    FROM "warehouses"
   WHERE stock_role = 'QC_INCOMING'
  HAVING count(*) > 1;
  IF qc_slugs IS NOT NULL THEN
    RAISE EXCEPTION 'warehouse_main_mark_qc_guard: more than one QC_INCOMING warehouse: %. Keep one QC Warehouse before this migration.', qc_slugs;
  END IF;
END $$;

-- AlterTable
ALTER TABLE "warehouses" ADD COLUMN     "main_kind" "WarehouseType";

-- CreateIndex
CREATE UNIQUE INDEX "warehouses_one_qc_incoming_key" ON "warehouses"("stock_role") WHERE (stock_role = 'QC_INCOMING');

-- CreateIndex
CREATE UNIQUE INDEX "warehouses_one_main_per_kind_key" ON "warehouses"("main_kind") WHERE (main_kind IS NOT NULL);

-- Main mark holder: live, STANDARD, and its type list holds the mark (supply BR9, BR13).
ALTER TABLE "warehouses" ADD CONSTRAINT "warehouses_main_kind_check"
  CHECK (main_kind IS NULL OR (stock_role = 'STANDARD' AND deleted_at IS NULL AND main_kind = ANY ("type")));
