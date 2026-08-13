import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";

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
  if (supplierId) {
    await prisma.supplier.delete({ where: { id: supplierId } });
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
  test("creates a DRAFT PO at version one", async () => {
    const po = await prisma.purchaseOrder.create({ data: {
      slug: `${PREFIX}defaults`, supplier_id: supplierId, source: "MANUAL",
      currency: "IDR", exchange_rate: 1,
      po_date: new Date("2026-08-11T00:00:00.000Z"),
      total_amount: 0, total_amount_idr: 0,
      created_by: "po-db@test.local", updated_by: "po-db@test.local",
    } });
    expect(po).toMatchObject({ status: "DRAFT", version: 1, po_number: null });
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
});