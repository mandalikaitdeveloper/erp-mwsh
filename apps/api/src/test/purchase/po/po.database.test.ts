import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { fileURLToPath } from "node:url";

const PREFIX = "PO-DB-";
let supplierId = 0;

async function cleanup(): Promise<void> {
  await prisma.purchaseReceiptItem.deleteMany({ where: { receipt: { po: { slug: { startsWith: PREFIX } } } } });
  await prisma.purchaseReceipt.deleteMany({ where: { po: { slug: { startsWith: PREFIX } } } });
  await prisma.purchaseOrderChange.deleteMany({ where: { po: { slug: { startsWith: PREFIX } } } });
  await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: { slug: { startsWith: PREFIX } } } } });
  await prisma.purchaseOrderItem.deleteMany({ where: { po: { slug: { startsWith: PREFIX } } } });
  await prisma.purchaseOrder.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  await prisma.purchaseDocumentSequence.deleteMany({ where: { period_key: { startsWith: "202608" } } });
  await prisma.supplierMaterial.deleteMany({ where: { raw_material: { slug: { startsWith: "po-db-" } } } });
  await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: "po-db-" } } });
  await prisma.supplier.deleteMany({ where: { slug: { startsWith: PREFIX.toLowerCase() } } });
  if (supplierId) {
    supplierId = 0;
  }
}
beforeEach(async () => {
  await cleanup();
  const supplier = await prisma.supplier.create({
    data: {
      code: "PO-DB-SUP",
      name: `Purchase DB Test ${Date.now()}`,
      slug: `${PREFIX.toLowerCase()}supplier-${Date.now()}`,
      source: "LOCAL",
      currency: "IDR",
      is_fragrance: false,
      updated_by: "po-db@test.local",
    },
  });
  supplierId = supplier.id;
});
afterEach(cleanup);

describe("Purchase persistence", () => {
  test("migration preflights duplicate PO/RM rows before adding the unique constraint", async () => {
    const migrationPath = fileURLToPath(new URL(
      "../../../../prisma/migrations/20260826000000_add_purchase_order_item_rm_unique/migration.sql",
      import.meta.url,
    ));
    const migration = await Bun.file(migrationPath).text();
    expect(migration).toContain("GROUP BY po_id, rm_id");
    expect(migration).toContain("HAVING count(*) > 1");
    expect(migration).toContain("preserving allocations, receipts, and audit history");
    expect(migration.indexOf("RAISE EXCEPTION")).toBeLessThan(
      migration.indexOf("ADD CONSTRAINT \"purchase_order_items_po_id_rm_id_key\""),
    );
  });

  test("creates a DRAFT PO at version one", async () => {
    const po = await prisma.purchaseOrder.create({ data: {
      slug: `${PREFIX}defaults`, supplier_id: supplierId, source: "MANUAL",
      currency: "IDR", exchange_rate: 1,
      po_date: new Date("2026-08-11T00:00:00.000Z"),
      total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
      created_by: "po-db@test.local", updated_by: "po-db@test.local",
    } });
    expect(po).toMatchObject({ status: "DRAFT", version: 1, po_number: null });
  });

  test("persists the V1.5 approval, warehouse, and manual-reason contract", async () => {
    const statusValues = await prisma.$queryRaw<Array<{ enumlabel: string }>>`
      SELECT enumlabel
      FROM pg_enum
      JOIN pg_type ON pg_type.oid = pg_enum.enumtypid
      WHERE pg_type.typname = 'PurchaseOrderStatus'
      ORDER BY enumsortorder
    `;
    expect(statusValues.map(({ enumlabel }) => enumlabel)).toContain("PENDING_APPROVAL");

    const columns = await prisma.$queryRaw<Array<{ table_name: string; column_name: string }>>`
      SELECT table_name, column_name
      FROM information_schema.columns
      WHERE (table_name = 'purchase_orders' AND column_name = 'destination_warehouse_id')
         OR (table_name = 'purchase_order_items' AND column_name = 'manual_reason')
      ORDER BY table_name, column_name
    `;
    expect(columns).toEqual([
      { table_name: "purchase_order_items", column_name: "manual_reason" },
      { table_name: "purchase_orders", column_name: "destination_warehouse_id" },
    ]);

    const approvalTables = await prisma.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = current_schema()
        AND table_name IN ('purchase_approvals', 'purchase_approval_corrections')
      ORDER BY table_name
    `;
    expect(approvalTables).toEqual([
      { table_name: "purchase_approval_corrections" },
      { table_name: "purchase_approvals" },
    ]);
  });

  test("uses a composite sequence identity", async () => {
    await prisma.purchaseDocumentSequence.create({ data: { document_type: "PO", period_key: "202608", next_value: 1 } });
    await expect(
      (async () => {
        await prisma.purchaseDocumentSequence.create({ data: {
          document_type: "PO", period_key: "202608", next_value: 1,
        } });
      })(),
    ).rejects.toThrow();
  });

  test("allows each raw material only once per PO", async () => {
    const constraint = await prisma.$queryRaw<Array<{ indexname: string }>>`
      SELECT indexname
      FROM pg_indexes
      WHERE tablename = 'purchase_order_items'
        AND indexname = 'purchase_order_items_po_id_rm_id_key'
    `;
    expect(constraint).toEqual([
      { indexname: "purchase_order_items_po_id_rm_id_key" },
    ]);

    const rm = await prisma.rawMaterial.create({
      data: {
        id: "po-db-unique-rm", slug: "po-db-unique-rm",
        name: "PO DB unique RM", is_others: false, updated_by: "po-db@test.local",
      },
    });
    const po = await prisma.purchaseOrder.create({ data: {
      slug: `${PREFIX}unique-rm`, supplier_id: supplierId, source: "MANUAL",
      currency: "IDR", exchange_rate: 1, po_date: new Date("2026-08-11T00:00:00.000Z"),
      total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0, created_by: "po-db@test.local", updated_by: "po-db@test.local",
    } });
    const itemData = {
      po_id: po.id, rm_id: rm.id, rm_name_snapshot: rm.name,
      ordered_qty: 1, manual_qty: 1, unit_price: 1,
    };

    await prisma.purchaseOrderItem.create({
      data: { ...itemData, slug: `${PREFIX}unique-rm-a` },
    });
    await expect((async () => {
      await prisma.purchaseOrderItem.create({
        data: { ...itemData, slug: `${PREFIX}unique-rm-b` },
      });
    })()).rejects.toThrow();

    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: po.id } });
    await prisma.purchaseOrder.delete({ where: { id: po.id } });
    await prisma.rawMaterial.delete({ where: { id: rm.id } });
  });

  test("enforces one preferred supplier per raw material with the applied partial unique index", async () => {
    const indexes = await prisma.$queryRaw<Array<{ indexname: string; indexdef: string }>>`
      SELECT indexname, indexdef FROM pg_indexes
      WHERE schemaname = current_schema()
        AND tablename = 'supplier_materials'
        AND indexname = 'supplier_materials_one_preferred_per_rm'
    `;
    expect(indexes).toEqual([{
      indexname: "supplier_materials_one_preferred_per_rm",
      indexdef: expect.stringContaining("UNIQUE INDEX supplier_materials_one_preferred_per_rm"),
    }]);
    expect(indexes[0]?.indexdef).toContain("WHERE (is_preferred = true)");

    const rm = await prisma.rawMaterial.create({
      data: { id: "po-db-preferred-rm", slug: "po-db-preferred-rm", name: "PO DB preferred RM", is_others: false, updated_by: "po-db@test.local" },
    });
    const secondSupplier = await prisma.supplier.create({
      data: { code: "PO-DB-SUP-2", name: "Purchase DB second supplier", slug: `${PREFIX.toLowerCase()}supplier-second`, source: "LOCAL", currency: "IDR", is_fragrance: false, updated_by: "po-db@test.local" },
    });
    await prisma.supplierMaterial.create({ data: { supplier_id: supplierId, currency: (await prisma.supplier.findUniqueOrThrow({ where: { id: supplierId } })).currency, raw_material_id: rm.id, unit_price: 1, is_preferred: true } });
    await expect((async () => {
      await prisma.supplierMaterial.create({
        data: { supplier_id: secondSupplier.id, currency: secondSupplier.currency, raw_material_id: rm.id, unit_price: 1, is_preferred: true },
      });
    })()).rejects.toMatchObject({ code: "P2002" });

    await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: rm.id } });
    await prisma.rawMaterial.delete({ where: { id: rm.id } });
    await prisma.supplier.delete({ where: { id: secondSupplier.id } });
  });

  test("creates retry columns and keeps the stock movement relation internal", async () => {
    const columns = await prisma.$queryRaw<Array<{ column_name: string; is_nullable: string }>>`
      SELECT column_name, is_nullable
      FROM information_schema.columns
      WHERE table_name = 'purchase_receipts'
        AND column_name IN ('request_hash', 'po_version')
      ORDER BY column_name
    `;
    expect(columns).toEqual([
      { column_name: "po_version", is_nullable: "NO" },
      { column_name: "request_hash", is_nullable: "NO" },
    ]);
    const retryConstraint = await prisma.$queryRaw<Array<{ constraint_name: string }>>`
      SELECT constraint_name
      FROM information_schema.table_constraints
      WHERE table_name = 'purchase_receipts'
        AND constraint_type = 'CHECK'
        AND constraint_name = 'purchase_receipts_po_version_check'
    `;
    expect(retryConstraint).toHaveLength(1);
    const idempotencyIndex = await prisma.$queryRaw<Array<{ indexname: string }>>`
      SELECT indexname
      FROM pg_indexes
      WHERE tablename = 'purchase_receipts'
        AND indexname = 'purchase_receipt_po_idempotency_unique'
    `;
    expect(idempotencyIndex).toEqual([
      { indexname: "purchase_receipt_po_idempotency_unique" },
    ]);
    const movementFk = await prisma.$queryRaw<Array<{ constraint_name: string }>>`
      SELECT constraint_name
      FROM information_schema.table_constraints
      WHERE table_name = 'purchase_receipt_items'
        AND constraint_type = 'FOREIGN KEY'
        AND constraint_name = 'purchase_receipt_items_stock_movement_id_fkey'
    `;
    expect(movementFk).toHaveLength(1);
  });

  test("indexes every column the PO list filters and sorts on", async () => {
    const rows = await prisma.$queryRaw<Array<{ indexname: string }>>`
      SELECT indexname
      FROM pg_indexes
      WHERE tablename IN ('purchase_orders', 'purchase_order_items')
        AND indexname IN (
          'purchase_orders_total_amount_id_idx',
          'purchase_orders_created_at_id_idx',
          'purchase_order_items_rm_code_snapshot_trgm_idx',
          'purchase_order_items_rm_name_snapshot_trgm_idx'
        )
      ORDER BY indexname
    `;
    expect(rows).toEqual([
      { indexname: "purchase_order_items_rm_code_snapshot_trgm_idx" },
      { indexname: "purchase_order_items_rm_name_snapshot_trgm_idx" },
      { indexname: "purchase_orders_created_at_id_idx" },
      { indexname: "purchase_orders_total_amount_id_idx" },
    ]);
    const redundant = await prisma.$queryRaw<Array<{ indexname: string }>>`
      SELECT indexname
      FROM pg_indexes
      WHERE tablename = 'purchase_orders' AND indexname = 'purchase_orders_created_at_idx'
    `;
    expect(redundant).toEqual([]);
  });

  test("uses mixed-direction PO list indexes for default and total-desc sorts", async () => {
    const indexes = await prisma.$queryRaw<Array<{ indexname: string; indexdef: string }>>`
      SELECT indexname, indexdef
      FROM pg_indexes
      WHERE tablename = 'purchase_orders'
        AND indexname IN ('purchase_orders_created_at_id_idx', 'purchase_orders_total_amount_id_idx')
      ORDER BY indexname
    `;

    expect(indexes).toEqual([
      {
        indexname: "purchase_orders_created_at_id_idx",
        indexdef: expect.stringContaining("created_at DESC, id"),
      },
      {
        indexname: "purchase_orders_total_amount_id_idx",
        indexdef: expect.stringContaining("total_amount DESC, id"),
      },
    ]);
  });

  test("permits a zero-priced free-sample PO item", async () => {
    const rm = await prisma.rawMaterial.create({
      data: {
        id: "po-db-free-sample-rm", slug: "po-db-free-sample-rm",
        name: "PO DB free sample RM", is_others: false, updated_by: "po-db@test.local",
      },
    });
    const po = await prisma.purchaseOrder.create({ data: {
      slug: `${PREFIX}free-sample`, supplier_id: supplierId, source: "MANUAL",
      currency: "IDR", exchange_rate: 1, po_date: new Date("2026-08-11T00:00:00.000Z"),
      total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0, created_by: "po-db@test.local", updated_by: "po-db@test.local",
    } });

    const item = await prisma.purchaseOrderItem.create({ data: {
      slug: `${PREFIX}free-sample-item`, po_id: po.id, rm_id: rm.id,
      rm_name_snapshot: rm.name, ordered_qty: 1, manual_qty: 1, unit_price: 0,
    } });
    expect(item.unit_price.toNumber()).toBe(0);
    await prisma.purchaseOrderItem.delete({ where: { id: item.id } });
    await prisma.rawMaterial.delete({ where: { id: rm.id } });
  });
});
