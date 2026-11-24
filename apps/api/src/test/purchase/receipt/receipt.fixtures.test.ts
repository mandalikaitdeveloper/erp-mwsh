import { afterEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import {
  cleanupReceiptFixtures,
  currentTestPeriod,
  RECEIPT_PREFIX,
  seedOrderedPo,
  type OrderedPoFixture,
} from "./receipt.fixtures.js";

afterEach(cleanupReceiptFixtures);

/** The full fixture tag of a PO, read back from its slug (`prcv-tst-po-<tag>`). */
const tagOf = (fixture: OrderedPoFixture): string =>
  fixture.po_slug.slice(`${RECEIPT_PREFIX}PO-`.length).toUpperCase();

const periodKeyOfCurrentMonth = (): string => {
  const period = currentTestPeriod();
  return `${period.getUTCFullYear()}${String(period.getUTCMonth() + 1).padStart(2, "0")}`;
};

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

  test("numbers two seeded POs of one period with the full fixture tag", async () => {
    const first = await seedOrderedPo({ version: 1, ordered_quantities: [5] });
    const second = await seedOrderedPo({ version: 1, ordered_quantities: [5] });

    expect(first.po_number).not.toBe(second.po_number);
    for (const fixture of [first, second]) {
      expect(fixture.po_number).toBe(`PO-${periodKeyOfCurrentMonth()}-${tagOf(fixture)}`);
      expect(fixture.po_number).toHaveLength(18);
    }
  });
});
