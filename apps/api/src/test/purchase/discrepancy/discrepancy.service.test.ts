import { afterEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { listPurchaseOrderDiscrepancies } from "../../../modules/application/purchase/discrepancy/discrepancy.service.js";
import * as receiptServiceModule from "../../../modules/application/purchase/po/receipt/receipt.service.js";
import { cleanupReceiptFixtures, seedOrderedPo } from "../receipt/receipt.fixtures.js";
import type { RequestUser } from "../../../types/index.js";
import { cleanupQcCoverageWarehouses, cleanupQcRows, seedCountCorrection } from "../../qc/qc.fixture.js";

const actor: RequestUser = {
  id: "discrepancy-service-test",
  role: "staff",
  perms: ["purchase:po:local:read"],
  email: "discrepancy-service@test.local",
  is_system: false,
};

afterEach(async () => {
  await cleanupQcRows();
  await cleanupQcCoverageWarehouses();
  await cleanupReceiptFixtures();
});

describe("purchase discrepancy service", () => {
  test("keeps the total when requesting a page beyond the result set", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    await receiptServiceModule.createReceipt(
      fixture.po_slug,
      {
        expected_version: 1,
        idempotency_key: crypto.randomUUID(),
        warehouse_slug: fixture.warehouse_slug,
        receipt_date: new Date(),
        items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 4 }],
        notes: null,
      },
      actor.email,
      { ...actor, is_system: true },
    );

    await prisma.purchaseOrder.update({
      where: { id: fixture.po_id },
      data: { destination_warehouse_id: null },
    });

    const result = await listPurchaseOrderDiscrepancies(
      { page: 2, take: 1, sort_by: "missing_value_idr", sort_order: "desc" },
      actor,
    );

    expect(result.total).toBe(1);
    expect(result.items).toHaveLength(0);
  });

  test("reports a shortfall even when the PO has no destination warehouse", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    await receiptServiceModule.createReceipt(
      fixture.po_slug,
      {
        expected_version: 1,
        idempotency_key: crypto.randomUUID(),
        warehouse_slug: fixture.warehouse_slug,
        receipt_date: new Date(),
        items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 4 }],
        notes: null,
      },
      actor.email,
      { ...actor, is_system: true },
    );
    await prisma.purchaseOrder.update({
      where: { id: fixture.po_id },
      data: { destination_warehouse_id: null },
    });

    const result = await listPurchaseOrderDiscrepancies(
      { page: 1, take: 25, sort_by: "missing_value_idr", sort_order: "desc" },
      actor,
    );

    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.destination_warehouse).toBeNull();
    expect(result.items[0]?.missing_qty).toBe(16);
  });

  test("shows a new QC count shortage on a fully received PO without legacy missing", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [100] });
    const receipt = await receiptServiceModule.createReceipt(
      fixture.po_slug,
      {
        expected_version: 1,
        idempotency_key: crypto.randomUUID(),
        receipt_date: new Date(),
        items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 100 }],
        notes: null,
      },
      actor.email,
      { ...actor, is_system: true },
    );
    const before = await listPurchaseOrderDiscrepancies(
      { page: 1, take: 25, sort_by: "missing_value_idr", sort_order: "desc" },
      actor,
    );
    expect(before.items).toHaveLength(0);

    const receiptItem = await prisma.purchaseReceiptItem.findFirstOrThrow({ where: { receipt: { slug: receipt.slug } } });
    await seedCountCorrection({
      po_id: fixture.po_id,
      po_item_id: fixture.po_item_ids[0]!,
      rm_id: fixture.rm_ids[0]!,
      destination_warehouse_id: fixture.warehouse_id,
      receipt_id: receiptItem.receipt_id,
      receipt_item_id: receiptItem.id,
      received_qty: 100,
    }, 98);

    const result = await listPurchaseOrderDiscrepancies(
      { page: 1, take: 25, sort_by: "missing_value_idr", sort_order: "desc" },
      actor,
    );
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.net_received_qty).toBe(98);
    expect(result.items[0]?.missing_qty).toBe(2);
    expect(result.items[0]?.missing_value_idr).toBe(2000);
  });
});
