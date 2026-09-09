import { afterEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import {
  cleanupReceiptFixtures,
  seedOrderedPo,
} from "./receipt.fixtures.js";

afterEach(cleanupReceiptFixtures);

describe("purchase receipt fixtures", () => {
  test("creates and cleans an ordered PO with RM lines", async () => {
    const fixture = await seedOrderedPo({
      version: 3,
      ordered_quantities: [10, 20],
    });

    const po = await prisma.purchaseOrder.findUniqueOrThrow({
      where: { id: fixture.po_id },
      include: { items: { orderBy: { created_at: "asc" } } },
    });

    expect(po.status).toBe("ORDERED");
    expect(po.version).toBe(3);
    expect(po.items.map((item) => Number(item.ordered_qty)).sort((a, b) => a - b)).toEqual([10, 20]);
    expect(fixture.po_item_slugs).toHaveLength(2);

    await cleanupReceiptFixtures();
    expect(
      await prisma.purchaseOrder.findUnique({ where: { id: fixture.po_id } }),
    ).toBeNull();
  });
});
