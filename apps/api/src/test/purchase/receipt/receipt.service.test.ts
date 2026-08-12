import { afterEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as receiptService from "../../../modules/application/purchase/po/receipt/receipt.service.js";
import {
  cleanupReceiptFixtures,
  currentTestPeriod,
  periodMonthsBack,
  seedOrderedPo,
  seedSecondPoForSameStock,
} from "./receipt.fixtures.js";

const ACTOR = "purchase-receipt-service@test.local";

afterEach(cleanupReceiptFixtures);

const snapshotPostingState = async (poId: string) => {
  const [po, receiptCount, itemCount, movementCount, stocks] = await Promise.all([
    prisma.purchaseOrder.findUniqueOrThrow({
      where: { id: poId },
      select: { status: true, version: true },
    }),
    prisma.purchaseReceipt.count({ where: { po_id: poId } }),
    prisma.purchaseReceiptItem.count({
      where: { receipt: { po_id: poId } },
    }),
    prisma.stockMovement.count({
      where: { created_by: ACTOR },
    }),
    prisma.rMStock.findMany({
      where: { updated_by: ACTOR },
      orderBy: [{ rm_id: "asc" }, { period_month: "asc" }],
      select: { rm_id: true, period_month: true, qty: true, qty_before: true },
    }),
  ]);

  return {
    po,
    receiptCount,
    itemCount,
    movementCount,
    stocks: stocks.map((stock) => ({
      ...stock,
      qty: Number(stock.qty),
      qty_before: Number(stock.qty_before),
    })),
  };
};

describe("normal receipt lifecycle", () => {
  test("partial receipt derives PARTIALLY_RECEIVED", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    const result = await receiptService.createReceipt(fixture.po_slug, {
      expected_version: 1,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: fixture.warehouse_slug,
      receipt_date: new Date(),
      items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 4 }],
      notes: null,
    }, ACTOR);
    expect(result.type).toBe("RECEIPT");
    expect(result.po_version).toBe(2);
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: fixture.po_id } });
    expect(po.status).toBe("PARTIALLY_RECEIVED");
    expect(po.version).toBe(2);
  });

  test("full receipt derives RECEIVED", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    await receiptService.createReceipt(fixture.po_slug, {
      expected_version: 1,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: fixture.warehouse_slug,
      receipt_date: new Date(),
      items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 20 }],
      notes: null,
    }, ACTOR);
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: fixture.po_id } });
    expect(po.status).toBe("RECEIVED");
  });

  test("over-receipt without reason returns 422", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    await expect(receiptService.createReceipt(fixture.po_slug, {
      expected_version: 1,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: fixture.warehouse_slug,
      receipt_date: new Date(),
      items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 25 }],
      notes: null,
    }, ACTOR)).rejects.toMatchObject({ statusCode: 422 });
  });

  test("over-receipt with a non-empty reason is accepted", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    const result = await receiptService.createReceipt(fixture.po_slug, {
      expected_version: 1,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: fixture.warehouse_slug,
      receipt_date: new Date(),
      items: [{
        po_item_slug: fixture.po_item_slugs[0]!,
        qty: 25,
        over_receipt_reason: "Kelebihan kirim dari supplier",
      }],
      notes: null,
    }, ACTOR);
    expect(result.items[0]!.over_receipt_reason).toBe("Kelebihan kirim dari supplier");
    const persistence = await prisma.purchaseReceiptItem.findFirstOrThrow({
      where: { receipt: { slug: result.slug } },
    });
    expect(persistence.over_receipt_reason).toBe("Kelebihan kirim dari supplier");
  });

  test("unknown warehouse returns 404", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    await expect(receiptService.createReceipt(fixture.po_slug, {
      expected_version: 1,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: "not-found-warehouse",
      receipt_date: new Date(),
      items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 4 }],
      notes: null,
    }, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
  });

  test("warehouse without RAW_MATERIAL returns 422", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    const fgWarehouse = await prisma.warehouse.create({
      data: { slug: `fw-${crypto.randomUUID()}`, name: "FG Warehouse", type: ["FINISH_GOODS"], updated_by: ACTOR },
    });
    await expect(receiptService.createReceipt(fixture.po_slug, {
      expected_version: 1,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: fgWarehouse.slug,
      receipt_date: new Date(),
      items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 4 }],
      notes: null,
    }, ACTOR)).rejects.toMatchObject({ statusCode: 422 });
  });

  test("six months back is accepted and seven months back and future are rejected", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    const ok = await receiptService.createReceipt(fixture.po_slug, {
      expected_version: 1,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: fixture.warehouse_slug,
      receipt_date: periodMonthsBack(6),
      items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 4 }],
      notes: null,
    }, ACTOR);
    expect(ok.po_version).toBe(2);

    const sevenBack = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    await expect(receiptService.createReceipt(sevenBack.po_slug, {
      expected_version: 1,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: sevenBack.warehouse_slug,
      receipt_date: periodMonthsBack(7),
      items: [{ po_item_slug: sevenBack.po_item_slugs[0]!, qty: 4 }],
      notes: null,
    }, ACTOR)).rejects.toMatchObject({ statusCode: 400 });

    const future = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    const futurePeriod = new Date(Date.UTC(2099, 0, 15));
    await expect(receiptService.createReceipt(future.po_slug, {
      expected_version: 1,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: future.warehouse_slug,
      receipt_date: futurePeriod,
      items: [{ po_item_slug: future.po_item_slugs[0]!, qty: 4 }],
      notes: null,
    }, ACTOR)).rejects.toMatchObject({ statusCode: 400 });
  });

  test("stale expected_version returns 409 and leaves state unchanged", async () => {
    const fixture = await seedOrderedPo({ version: 2, ordered_quantities: [20] });
    const before = await snapshotPostingState(fixture.po_id);
    await expect(receiptService.createReceipt(fixture.po_slug, {
      expected_version: 1,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: fixture.warehouse_slug,
      receipt_date: new Date(),
      items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 4 }],
      notes: null,
    }, ACTOR)).rejects.toMatchObject({ statusCode: 409 });
    const after = await snapshotPostingState(fixture.po_id);
    expect(after).toEqual(before);
  });

  test("creates one movement and one movement link per receipt item", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [10, 20] });
    await receiptService.createReceipt(fixture.po_slug, {
      expected_version: 1,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: fixture.warehouse_slug,
      receipt_date: new Date(),
      items: [
        { po_item_slug: fixture.po_item_slugs[0]!, qty: 5 },
        { po_item_slug: fixture.po_item_slugs[1]!, qty: 10 },
      ],
      notes: null,
    }, ACTOR);
    expect(await prisma.stockMovement.count({
        where: { entity_id: { in: fixture.rm_ids }, location_id: fixture.warehouse_id },
      })).toBe(2);
    const items = await prisma.purchaseReceiptItem.findMany({
      where: { receipt: { po_id: fixture.po_id } },
    });
    expect(items.every((item) => item.stock_movement_id > 0)).toBe(true);
  });
});

describe("receipt idempotency and backdated propagation", () => {
  test("returns persisted po_version on exact retry after later PO mutation", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    const request = {
      expected_version: 1,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: fixture.warehouse_slug,
      receipt_date: new Date(),
      items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 4 }],
      notes: null,
    };
    const first = await receiptService.createReceipt(fixture.po_slug, request, ACTOR);
    await prisma.purchaseOrder.update({
      where: { id: fixture.po_id },
      data: { version: { increment: 1 } },
    });
    const beforeRetry = await snapshotPostingState(fixture.po_id);
    const retry = await receiptService.createReceipt(fixture.po_slug, request, ACTOR);
    const afterRetry = await snapshotPostingState(fixture.po_id);

    expect(retry.slug).toBe(first.slug);
    expect(retry.po_version).toBe(2);
    expect(afterRetry).toEqual(beforeRetry);
  });

  test("rejects same receipt key with changed canonical payload", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    const idempotencyKey = crypto.randomUUID();
    const base = {
      expected_version: 1,
      idempotency_key: idempotencyKey,
      warehouse_slug: fixture.warehouse_slug,
      receipt_date: new Date(),
      items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 4 }],
      notes: null,
    };
    await receiptService.createReceipt(fixture.po_slug, base, ACTOR);
    await expect(receiptService.createReceipt(fixture.po_slug, {
      ...base,
      items: [{ ...base.items[0]!, qty: 5 }],
    }, ACTOR)).rejects.toMatchObject({
      statusCode: 409,
      code: "PURCHASE_RECEIPT_IDEMPOTENCY_CONFLICT",
    });
  });

  test("rejects same receipt key with changed expected_version", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    const request = {
      expected_version: 1, idempotency_key: crypto.randomUUID(),
      warehouse_slug: fixture.warehouse_slug, receipt_date: new Date(),
      items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 4 }], notes: null,
    };
    await receiptService.createReceipt(fixture.po_slug, request, ACTOR);
    await expect(receiptService.createReceipt(fixture.po_slug, {
      ...request,
      expected_version: 2,
    }, ACTOR)).rejects.toMatchObject({
      statusCode: 409,
      code: "PURCHASE_RECEIPT_IDEMPOTENCY_CONFLICT",
    });
  });

  test("propagates a backdated receipt through every later stock snapshot", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    const targetPeriod = periodMonthsBack(2);
    const nextPeriod = periodMonthsBack(1);
    const currentPeriod = currentTestPeriod();
    await prisma.rMStock.createMany({ data: [
      { rm_id: fixture.rm_ids[0]!, location_id: fixture.warehouse_id, period_month: targetPeriod, qty: 10, qty_before: 0, updated_by: ACTOR },
      { rm_id: fixture.rm_ids[0]!, location_id: fixture.warehouse_id, period_month: nextPeriod, qty: 15, qty_before: 10, updated_by: ACTOR },
      { rm_id: fixture.rm_ids[0]!, location_id: fixture.warehouse_id, period_month: currentPeriod, qty: 12, qty_before: 15, updated_by: ACTOR },
    ] });

    const result = await receiptService.createReceipt(fixture.po_slug, {
      expected_version: 1,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: fixture.warehouse_slug,
      receipt_date: targetPeriod,
      items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 4 }],
      notes: null,
    }, ACTOR);

    const stocks = await prisma.rMStock.findMany({
      where: { rm_id: fixture.rm_ids[0], location_id: fixture.warehouse_id },
      orderBy: { period_month: "asc" },
    });
    expect(stocks.map((stock) => Number(stock.qty))).toEqual([14, 19, 16]);
    const persistedItem = await prisma.purchaseReceiptItem.findFirstOrThrow({
      where: { receipt: { slug: result.slug } },
    });
    const movement = await prisma.stockMovement.findUniqueOrThrow({
      where: { id: persistedItem.stock_movement_id },
    });
    expect(movement.period_month).toEqual(targetPeriod);
    expect(Number(movement.qty_before)).toBe(10);
    expect(Number(movement.qty_after)).toBe(14);
  });

  test("serializes concurrent first stock rows without losing either delta", async () => {
    const first = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    const second = await seedSecondPoForSameStock(first, 20);
    await Promise.all([
      receiptService.createReceipt(first.po_slug, {
        expected_version: 1, idempotency_key: crypto.randomUUID(),
        warehouse_slug: first.warehouse_slug, receipt_date: new Date(),
        items: [{ po_item_slug: first.po_item_slugs[0]!, qty: 4 }], notes: null,
      }, ACTOR),
      receiptService.createReceipt(second.po_slug, {
        expected_version: 1, idempotency_key: crypto.randomUUID(),
        warehouse_slug: second.warehouse_slug, receipt_date: new Date(),
        items: [{ po_item_slug: second.po_item_slugs[0]!, qty: 6 }], notes: null,
      }, ACTOR),
    ]);
    const stock = await prisma.rMStock.findUniqueOrThrow({
      where: { rm_stock_period_unique: {
        rm_id: first.rm_ids[0]!, location_id: first.warehouse_id,
        period_month: currentTestPeriod(),
      } },
    });
    expect(Number(stock.qty)).toBe(10);
    const movements = await prisma.stockMovement.findMany({
      where: { entity_id: first.rm_ids[0], location_id: first.warehouse_id, created_by: ACTOR },
      orderBy: { id: "asc" },
    });
    expect(movements).toHaveLength(2);
    expect(Number(movements[0]!.qty_after)).toBe(Number(movements[1]!.qty_before));
  });

  test("persists one effect for concurrent identical receipt retries", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    const request = {
      expected_version: 1, idempotency_key: crypto.randomUUID(),
      warehouse_slug: fixture.warehouse_slug, receipt_date: new Date(),
      items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 4 }], notes: null,
    };
    const results = await Promise.all([
      receiptService.createReceipt(fixture.po_slug, request, ACTOR),
      receiptService.createReceipt(fixture.po_slug, request, ACTOR),
    ]);
    expect(results[0]!.slug).toBe(results[1]!.slug);
    expect(await prisma.purchaseReceipt.count({ where: { po_id: fixture.po_id } })).toBe(1);
    expect(await prisma.purchaseReceiptItem.count({ where: { receipt: { po_id: fixture.po_id } } })).toBe(1);
    expect(await prisma.stockMovement.count({ where: { entity_id: fixture.rm_ids[0], created_by: ACTOR } })).toBe(1);
  });

  test("persists one effect for concurrent same-key different receipt payloads", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    const key = crypto.randomUUID();
    const base = {
      expected_version: 1, idempotency_key: key,
      warehouse_slug: fixture.warehouse_slug, receipt_date: new Date(), notes: null,
    };
    const settled = await Promise.allSettled([
      receiptService.createReceipt(fixture.po_slug, {
        ...base, items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 4 }],
      }, ACTOR),
      receiptService.createReceipt(fixture.po_slug, {
        ...base, items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 5 }],
      }, ACTOR),
    ]);
    expect(settled.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(settled.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(await prisma.purchaseReceipt.count({ where: { po_id: fixture.po_id } })).toBe(1);
    expect(await prisma.stockMovement.count({ where: { entity_id: fixture.rm_ids[0], created_by: ACTOR } })).toBe(1);
  });
});