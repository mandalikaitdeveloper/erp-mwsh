import { afterEach, describe, expect, setSystemTime, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as receiptServiceModule from "../../../modules/application/purchase/po/receipt/receipt.service.js";
import { detail as purchaseOrderDetailService } from "../../../modules/application/purchase/po/po.service.js";
import {
  cleanupReceiptFixtures,
  currentTestPeriod,
  periodMonthsBack,
  seedOrderedPo,
  seedReceivedPo,
  seedSecondPoForSameStock,
} from "./receipt.fixtures.js";
import type { RequestUser } from "../../../types/index.js";

const ACTOR = "purchase-receipt-service@test.local";
const SYSTEM_ACTOR: RequestUser = { id: "test", role: "system", perms: [], email: ACTOR, is_system: true };
const receiptService = {
  ...receiptServiceModule,
  createReceipt: (slug: string, data: Parameters<typeof receiptServiceModule.createReceipt>[1], email: string, actor: RequestUser = SYSTEM_ACTOR) => receiptServiceModule.createReceipt(slug, data, email, actor),
  reverseReceipt: (slug: string, data: Parameters<typeof receiptServiceModule.reverseReceipt>[1], email: string, actor: RequestUser = SYSTEM_ACTOR) => receiptServiceModule.reverseReceipt(slug, data, email, actor),
};
const purchaseOrderDetail = (slug: string) => purchaseOrderDetailService(slug, SYSTEM_ACTOR);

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

  test("over-receipt up to the 10% tolerance with a non-empty reason is accepted", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    const result = await receiptService.createReceipt(fixture.po_slug, {
      expected_version: 1,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: fixture.warehouse_slug,
      receipt_date: new Date(),
      items: [{
        po_item_slug: fixture.po_item_slugs[0]!,
        qty: 22,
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

  test("over-receipt above the 10% tolerance is rejected even with a reason", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    await expect(receiptService.createReceipt(fixture.po_slug, {
      expected_version: 1,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: fixture.warehouse_slug,
      receipt_date: new Date(),
      items: [{
        po_item_slug: fixture.po_item_slugs[0]!,
        qty: 22.01,
        over_receipt_reason: "Kelebihan kirim dari supplier",
      }],
      notes: null,
    }, ACTOR)).rejects.toMatchObject({ statusCode: 422 });
  });

  test("receipt against a fully cancelled line returns 422 (spec §7.6 rule 4)", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    await prisma.purchaseOrderItem.update({
      where: { id: fixture.po_item_ids[0]! },
      data: { cancelled_qty: 20 },
    });
    await expect(receiptService.createReceipt(fixture.po_slug, {
      expected_version: 1,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: fixture.warehouse_slug,
      receipt_date: new Date(),
      items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 4, over_receipt_reason: "Coba terima line yang sudah dibatalkan penuh" }],
      notes: null,
    }, ACTOR)).rejects.toMatchObject({ statusCode: 422 });
  });

  test("client warehouse override is ignored in favor of the PO destination", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    const result = await receiptService.createReceipt(fixture.po_slug, {
      expected_version: 1,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: "not-found-warehouse",
      receipt_date: new Date(),
      items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 4 }],
      notes: null,
    }, ACTOR);
    expect(result.warehouse.slug).toBe(fixture.warehouse_slug);
  });

  test("client warehouse type cannot redirect a receipt", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    const fgWarehouse = await prisma.warehouse.create({
      data: { slug: `fw-${crypto.randomUUID()}`, name: "FG Warehouse", type: ["FINISH_GOODS"], updated_by: ACTOR },
    });
    const result = await receiptService.createReceipt(fixture.po_slug, {
      expected_version: 1,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: fgWarehouse.slug,
      receipt_date: new Date(),
      items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 4 }],
      notes: null,
    }, ACTOR);
    expect(result.warehouse.slug).toBe(fixture.warehouse_slug);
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
    expect(items.every((item) => item.stock_movement_id !== null && item.stock_movement_id > 0)).toBe(true);
  });

  test("accepts qty plus missing qty exactly equal to the remainder and adds only received qty to RM stock", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [10] });
    const result = await receiptService.createReceipt(fixture.po_slug, {
      expected_version: 1,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: fixture.warehouse_slug,
      receipt_date: new Date(),
      items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 7, missing_qty: 3 }],
      notes: null,
    }, ACTOR);

    expect(result.items[0]).toMatchObject({ qty: 7, missing_qty: 3 });
    const stock = await prisma.rMStock.findUniqueOrThrow({
      where: {
        rm_stock_period_unique: {
          rm_id: fixture.rm_ids[0]!,
          location_id: fixture.warehouse_id,
          stock_condition: "GOOD",
          period_month: currentTestPeriod(),
        },
      },
    });
    expect(Number(stock.qty)).toBe(7);
    const [persisted] = await prisma.$queryRaw<Array<{ missing_qty: string }>>`
      SELECT missing_qty::text
      FROM purchase_receipt_items
      WHERE receipt_id = (SELECT id FROM purchase_receipts WHERE slug = ${result.slug})
    `;
    expect(Number(persisted!.missing_qty)).toBe(3);
  });

  test("records a fully missing line without creating stock or a stock movement", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [10] });
    const movementCountBefore = await prisma.stockMovement.count();
    const result = await receiptService.createReceipt(fixture.po_slug, {
      expected_version: 1,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: fixture.warehouse_slug,
      receipt_date: new Date(),
      items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 0, missing_qty: 10 }],
      notes: null,
    }, ACTOR);

    expect(result.items[0]).toMatchObject({ qty: 0, missing_qty: 10 });
    expect(await prisma.stockMovement.count()).toBe(movementCountBefore);
    expect(await prisma.rMStock.count({
      where: { rm_id: fixture.rm_ids[0]!, location_id: fixture.warehouse_id },
    })).toBe(0);
    const persisted = await prisma.purchaseReceiptItem.findFirstOrThrow({
      where: { receipt: { slug: result.slug } },
    });
    expect(persisted.stock_movement_id).toBeNull();
    expect(Number(persisted.missing_qty)).toBe(10);
    expect(await prisma.purchaseOrder.findUniqueOrThrow({
      where: { id: fixture.po_id },
      select: { status: true },
    })).toMatchObject({ status: "RECEIVED" });
  });

  test("nets recorded missing into coverage so a closed line cannot receive again", async () => {
    // Line 1 closes through qty 5 + missing 5; line 2 stays untouched so the PO
    // remains PARTIALLY_RECEIVED and the per-item remainder math is reachable
    // (a fully RECEIVED PO would be rejected earlier by the status gate).
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [10, 4] });
    const first = await receiptService.createReceipt(fixture.po_slug, {
      expected_version: 1,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: fixture.warehouse_slug,
      receipt_date: new Date(),
      items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 5, missing_qty: 5 }],
      notes: null,
    }, ACTOR);
    expect(first.items[0]).toMatchObject({ qty: 5, missing_qty: 5 });

    const detail = await purchaseOrderDetail(fixture.po_slug);
    expect(detail.status).toBe("PARTIALLY_RECEIVED");
    const closedLine = detail.items?.find((item) => item.slug === fixture.po_item_slugs[0]);
    const untouchedLine = detail.items?.find((item) => item.slug === fixture.po_item_slugs[1]);
    expect(closedLine).toMatchObject({ open_qty: 0, missing_qty: 5 });
    expect(untouchedLine).toMatchObject({ open_qty: 4 });

    await expect(receiptService.createReceipt(fixture.po_slug, {
      expected_version: first.po_version,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: fixture.warehouse_slug,
      receipt_date: new Date(),
      items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 0, missing_qty: 2 }],
      notes: null,
    }, ACTOR)).rejects.toMatchObject({ statusCode: 422 });
  });

  test("rejects a receipt line with no received or missing quantity", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [10] });
    await expect(receiptService.createReceipt(fixture.po_slug, {
      expected_version: 1,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: fixture.warehouse_slug,
      receipt_date: new Date(),
      items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 0, missing_qty: 0 }],
      notes: null,
    }, ACTOR)).rejects.toMatchObject({ statusCode: 422 });
  });

  test("rejects a line whose received and missing quantities exceed the remainder", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [10] });
    await expect(receiptService.createReceipt(fixture.po_slug, {
      expected_version: 1,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: fixture.warehouse_slug,
      receipt_date: new Date(),
      items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 7, missing_qty: 4 }],
      notes: null,
    }, ACTOR)).rejects.toMatchObject({ statusCode: 422 });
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
      where: { id: persistedItem.stock_movement_id! },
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
        stock_condition: "GOOD",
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

  test("increments a pre-existing target stock row exactly once", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    await prisma.rMStock.create({
      data: {
        rm_id: fixture.rm_ids[0]!,
        location_id: fixture.warehouse_id,
        period_month: currentTestPeriod(),
        qty: 3,
        qty_before: 0,
        updated_by: ACTOR,
      },
    });
    await receiptService.createReceipt(fixture.po_slug, {
      expected_version: 1,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: fixture.warehouse_slug,
      receipt_date: new Date(),
      items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 4 }],
      notes: null,
    }, ACTOR);
    const stock = await prisma.rMStock.findUniqueOrThrow({
      where: { rm_stock_period_unique: {
        rm_id: fixture.rm_ids[0]!, location_id: fixture.warehouse_id,
        stock_condition: "GOOD",
        period_month: currentTestPeriod(),
      } },
    });
    expect(Number(stock.qty)).toBe(7);
    expect(Number(stock.qty_before)).toBe(3);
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
describe("reversal behavior", () => {
  test("reversing mixed received and missing coverage reopens the PO without a missing stock movement", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [800] });
    const receipt = await receiptService.createReceipt(fixture.po_slug, {
      expected_version: 1,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: fixture.warehouse_slug,
      receipt_date: new Date(),
      items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 770, missing_qty: 30 }],
      notes: null,
    }, ACTOR);

    expect(await prisma.purchaseOrder.findUniqueOrThrow({
      where: { id: fixture.po_id },
      select: { status: true },
    })).toMatchObject({ status: "RECEIVED" });

    await receiptService.reverseReceipt(receipt.slug, {
      expected_version: receipt.po_version,
      idempotency_key: crypto.randomUUID(),
      receipt_item_slug: receipt.items[0]!.slug,
      reason: "Koreksi penerimaan dan Missing",
    }, ACTOR);

    expect(await purchaseOrderDetail(fixture.po_slug)).toMatchObject({
      net_received_qty: 0,
      missing_qty: 0,
      open_qty: 800,
    });
    expect(await prisma.purchaseOrder.findUniqueOrThrow({
      where: { id: fixture.po_id },
      select: { status: true },
    })).toMatchObject({ status: "ORDERED" });
    const stock = await prisma.rMStock.findUniqueOrThrow({
      where: { rm_stock_period_unique: {
        rm_id: fixture.rm_ids[0]!, location_id: fixture.warehouse_id, stock_condition: "GOOD", period_month: currentTestPeriod(),
      } },
      select: { qty: true },
    });
    expect(Number(stock.qty)).toBe(0);
    expect(await prisma.stockMovement.count({
      where: { entity_id: fixture.rm_ids[0]!, location_id: fixture.warehouse_id },
    })).toBe(2);
  });

  test("rejects reversing a missing-only line with the explicit no-physical-receipt error", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [10] });
    const receipt = await receiptService.createReceipt(fixture.po_slug, {
      expected_version: 1,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: fixture.warehouse_slug,
      receipt_date: new Date(),
      items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 0, missing_qty: 4 }],
      notes: null,
    }, ACTOR);
    expect(receipt.items[0]).toMatchObject({ qty: 0, missing_qty: 4 });

    await expect(receiptService.reverseReceipt(receipt.slug, {
      expected_version: receipt.po_version,
      idempotency_key: crypto.randomUUID(),
      receipt_item_slug: receipt.items[0]!.slug,
      reason: "Salah catat missing",
    }, ACTOR)).rejects.toMatchObject({
      statusCode: 422,
      message: "Receipt tanpa penerimaan fisik tidak dapat direversal",
    });
  });

  test("reverses one receipt line in full and links correction movement", async () => {
    const fixture = await seedReceivedPo();

    const result = await receiptService.reverseReceipt(
      fixture.receipt_slug,
      {
        expected_version: fixture.po_version,
        idempotency_key: crypto.randomUUID(),
        receipt_item_slug: fixture.receipt_item_slug,
        reason: "Penerimaan tercatat dua kali",
      },
      ACTOR,
    );

    expect(result.type).toBe("REVERSAL");
    expect(result.items).toHaveLength(1);
    expect(result.items[0]!.qty).toBe(fixture.received_qty);
    expect(result.items[0]!.reversal_of_item_slug).toBe(
      fixture.receipt_item_slug,
    );
    expect(result.items[0]!.reversal_reason).toBe(
      "Penerimaan tercatat dua kali",
    );
    expect(result.items[0]!.over_receipt_reason).toBeNull();
    expect(result.items[0]).not.toHaveProperty("stock_movement_id");

    const reversalItem = await prisma.purchaseReceiptItem.findUniqueOrThrow({
      where: { slug: result.items[0]!.slug },
    });
    const correction = await prisma.stockMovement.findUniqueOrThrow({
      where: { id: reversalItem.stock_movement_id! },
    });

    expect(correction.type).toBe("CORRECTION");
    expect(correction.correction_of_id).toBe(fixture.original_movement_id);
    expect(result.po_version).toBe(fixture.po_version + 1);
  });

  test("reversal reopens RECEIVED to PARTIALLY_RECEIVED and increments version once", async () => {
    const fixture = await seedReceivedPo();
    await receiptService.reverseReceipt(fixture.receipt_slug, {
      expected_version: fixture.po_version,
      idempotency_key: crypto.randomUUID(),
      receipt_item_slug: fixture.receipt_item_slug,
      reason: "Koreksi",
    }, ACTOR);
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: fixture.po_id } });
    expect(po.status).toBe("ORDERED");
    expect(po.version).toBe(fixture.po_version + 1);
  });

  test("negative current stock returns 422 and rolls back", async () => {
    const fixture = await seedReceivedPo();
    await prisma.rMStock.updateMany({
      where: { rm_id: fixture.rm_id, location_id: fixture.warehouse_id },
      data: { qty: 0 },
    });
    const before = await snapshotPostingState(fixture.po_id);
    await expect(receiptService.reverseReceipt(fixture.receipt_slug, {
      expected_version: fixture.po_version,
      idempotency_key: crypto.randomUUID(),
      receipt_item_slug: fixture.receipt_item_slug,
      reason: "Koreksi negatif",
    }, ACTOR)).rejects.toMatchObject({ statusCode: 422 });
    const after = await snapshotPostingState(fixture.po_id);
    expect(after).toEqual(before);
  });

  test("rejects a reversal that would make a future stock snapshot negative without changing state", async () => {
    const fixture = await seedReceivedPo();
    const reversalPeriod = currentTestPeriod();
    const laterPeriod = new Date(Date.UTC(
      reversalPeriod.getUTCFullYear(),
      reversalPeriod.getUTCMonth() + 1,
      1,
    ));
    await prisma.rMStock.create({
      data: {
        rm_id: fixture.rm_id,
        location_id: fixture.warehouse_id,
        period_month: laterPeriod,
        qty: 2,
        qty_before: 2,
        updated_by: ACTOR,
      },
    });
    const beforeStocks = await prisma.rMStock.findMany({
      where: { rm_id: fixture.rm_id, location_id: fixture.warehouse_id },
      orderBy: { period_month: "asc" },
      select: { period_month: true, qty: true, qty_before: true },
    });

    await expect(receiptService.reverseReceipt(fixture.receipt_slug, {
      expected_version: fixture.po_version,
      idempotency_key: crypto.randomUUID(),
      receipt_item_slug: fixture.receipt_item_slug,
      reason: "Koreksi melebihi stok periode berikutnya",
    }, ACTOR)).rejects.toMatchObject({ statusCode: 422 });

    const afterStocks = await prisma.rMStock.findMany({
      where: { rm_id: fixture.rm_id, location_id: fixture.warehouse_id },
      orderBy: { period_month: "asc" },
      select: { period_month: true, qty: true, qty_before: true },
    });
    expect(afterStocks).toEqual(beforeStocks);
    expect(await prisma.purchaseReceiptItem.count({
      where: { reversal_of_item_id: fixture.receipt_item_id },
    })).toBe(0);
  });

  test("double reversal returns 409", async () => {
    const fixture = await seedReceivedPo();
    await receiptService.reverseReceipt(fixture.receipt_slug, {
      expected_version: fixture.po_version,
      idempotency_key: crypto.randomUUID(),
      receipt_item_slug: fixture.receipt_item_slug,
      reason: "Koreksi pertama",
    }, ACTOR);
    await expect(receiptService.reverseReceipt(fixture.receipt_slug, {
      expected_version: fixture.po_version + 1,
      idempotency_key: crypto.randomUUID(),
      receipt_item_slug: fixture.receipt_item_slug,
      reason: "Koreksi kedua",
    }, ACTOR)).rejects.toMatchObject({ statusCode: 409 });
  });

  test("a reversal item cannot be reversed", async () => {
    const fixture = await seedReceivedPo();
    const reversal = await receiptService.reverseReceipt(fixture.receipt_slug, {
      expected_version: fixture.po_version,
      idempotency_key: crypto.randomUUID(),
      receipt_item_slug: fixture.receipt_item_slug,
      reason: "Koreksi",
    }, ACTOR);
    await expect(receiptService.reverseReceipt(reversal.slug, {
      expected_version: fixture.po_version + 1,
      idempotency_key: crypto.randomUUID(),
      receipt_item_slug: reversal.items[0]!.slug,
      reason: "Membalik reversal",
    }, ACTOR)).rejects.toMatchObject({ statusCode: 422 });
  });

  test("stale expected_version returns 409", async () => {
    const fixture = await seedReceivedPo();
    await expect(receiptService.reverseReceipt(fixture.receipt_slug, {
      expected_version: 99,
      idempotency_key: crypto.randomUUID(),
      receipt_item_slug: fixture.receipt_item_slug,
      reason: "Stale",
    }, ACTOR)).rejects.toMatchObject({ statusCode: 409 });
  });

  test("returns one persisted reversal for concurrent identical reversal retries", async () => {
    const fixture = await seedReceivedPo();
    const request = {
      expected_version: fixture.po_version,
      idempotency_key: crypto.randomUUID(),
      receipt_item_slug: fixture.receipt_item_slug,
      reason: "Penerimaan tercatat dua kali",
    };
    const results = await Promise.all([
      receiptService.reverseReceipt(fixture.receipt_slug, request, ACTOR),
      receiptService.reverseReceipt(fixture.receipt_slug, request, ACTOR),
    ]);
    expect(results[0]!.slug).toBe(results[1]!.slug);
    expect(await prisma.purchaseReceipt.count({
      where: { po_id: fixture.po_id, type: "REVERSAL" },
    })).toBe(1);
    expect(await prisma.stockMovement.count({
      where: { correction_of_id: fixture.original_movement_id },
    })).toBe(1);
  });

  test("rejects same reversal key with changed reason", async () => {
    const fixture = await seedReceivedPo();
    const key = crypto.randomUUID();
    await receiptService.reverseReceipt(fixture.receipt_slug, {
      expected_version: fixture.po_version,
      idempotency_key: key,
      receipt_item_slug: fixture.receipt_item_slug,
      reason: "Koreksi pertama",
    }, ACTOR);
    await expect(receiptService.reverseReceipt(fixture.receipt_slug, {
      expected_version: fixture.po_version,
      idempotency_key: key,
      receipt_item_slug: fixture.receipt_item_slug,
      reason: "Koreksi berbeda",
    }, ACTOR)).rejects.toMatchObject({
      statusCode: 409,
      code: "PURCHASE_RECEIPT_IDEMPOTENCY_CONFLICT",
    });
  });

  test("rejects concurrent second reversal of one item", async () => {
    const fixture = await seedReceivedPo();
    const settled = await Promise.allSettled([
      receiptService.reverseReceipt(fixture.receipt_slug, {
        expected_version: fixture.po_version,
        idempotency_key: crypto.randomUUID(),
        receipt_item_slug: fixture.receipt_item_slug,
        reason: "Koreksi A",
      }, ACTOR),
      receiptService.reverseReceipt(fixture.receipt_slug, {
        expected_version: fixture.po_version,
        idempotency_key: crypto.randomUUID(),
        receipt_item_slug: fixture.receipt_item_slug,
        reason: "Koreksi B",
      }, ACTOR),
    ]);
    expect(settled.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(settled.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(await prisma.purchaseReceiptItem.count({
      where: { reversal_of_item_id: fixture.receipt_item_id },
    })).toBe(1);
  });

  test("posts reversal in the current period and propagates it to later snapshots", async () => {
    const fixture = await seedReceivedPo();
    const reversalPeriod = currentTestPeriod();
    const laterPeriod = new Date(Date.UTC(
      reversalPeriod.getUTCFullYear(),
      reversalPeriod.getUTCMonth() + 1,
      1,
    ));
    await prisma.rMStock.create({
      data: {
        rm_id: fixture.rm_id,
        location_id: fixture.warehouse_id,
        period_month: laterPeriod,
        qty: 10,
        qty_before: 0,
        updated_by: ACTOR,
      },
    });

    const result = await receiptService.reverseReceipt(fixture.receipt_slug, {
      expected_version: fixture.po_version,
      idempotency_key: crypto.randomUUID(),
      receipt_item_slug: fixture.receipt_item_slug,
      reason: "Koreksi periode aktif",
    }, ACTOR);
    const stocks = await prisma.rMStock.findMany({
      where: { rm_id: fixture.rm_id, location_id: fixture.warehouse_id },
      orderBy: { period_month: "asc" },
    });
    expect(stocks.map((stock) => Number(stock.qty))).toEqual([0, 6]);
    expect(Number(stocks[0]!.qty_before)).toBe(4);
    expect(Number(stocks[1]!.qty_before)).toBe(10);
    const reversalItem = await prisma.purchaseReceiptItem.findFirstOrThrow({
      where: { receipt: { slug: result.slug } },
    });
    const movement = await prisma.stockMovement.findUniqueOrThrow({
      where: { id: reversalItem.stock_movement_id! },
    });
    expect(movement.period_month).toEqual(currentTestPeriod());
  });

  describe("Asia/Jakarta business month (#140)", () => {
    afterEach(() => { setSystemTime(); });

    // 00:30 WIB on the 1st of the next month is still the last day of this month in UTC.
    const freezeAtJakartaMonthStart = (period: Date): Date => {
      const nextMonth = new Date(Date.UTC(period.getUTCFullYear(), period.getUTCMonth() + 1, 1));
      setSystemTime(new Date(Date.UTC(period.getUTCFullYear(), period.getUTCMonth() + 1, 0, 17, 30)));
      return nextMonth;
    };

    test("posts the reversal in the Jakarta month when UTC is still the previous month", async () => {
      const fixture = await seedReceivedPo();
      const jakartaMonth = freezeAtJakartaMonthStart(currentTestPeriod());

      const result = await receiptService.reverseReceipt(fixture.receipt_slug, {
        expected_version: fixture.po_version,
        idempotency_key: crypto.randomUUID(),
        receipt_item_slug: fixture.receipt_item_slug,
        reason: "Koreksi batas bulan Jakarta",
      }, ACTOR);

      const reversalItem = await prisma.purchaseReceiptItem.findFirstOrThrow({ where: { receipt: { slug: result.slug } } });
      const movement = await prisma.stockMovement.findUniqueOrThrow({ where: { id: reversalItem.stock_movement_id! } });
      expect(movement.period_month).toEqual(jakartaMonth);
    });

    test("keeps the 6-month correction window counted from the Jakarta month", async () => {
      const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
      const realMonth = currentTestPeriod();
      freezeAtJakartaMonthStart(realMonth);
      const receive = (period: Date) => receiptService.createReceipt(fixture.po_slug, {
        expected_version: 1,
        idempotency_key: crypto.randomUUID(),
        warehouse_slug: fixture.warehouse_slug,
        receipt_date: period,
        items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 1 }],
        notes: null,
      }, ACTOR);
      const monthsBackFromJakarta = (months: number) =>
        new Date(Date.UTC(realMonth.getUTCFullYear(), realMonth.getUTCMonth() + 1 - months, 1));

      await expect(receive(monthsBackFromJakarta(7))).rejects.toMatchObject({
        statusCode: 400,
        code: "PURCHASE_RECEIPT_DATE_OUTSIDE_CORRECTION_WINDOW",
      });
      await expect(receive(monthsBackFromJakarta(6))).resolves.toBeDefined();
    });
  });
});

describe("legacy receipt and stock conditions (S05 Langkah 3, ST-10)", () => {
  test("receipt and reversal post GOOD only and keep HOLD and REJECT in every period", async () => {
    const po = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    const rmId = po.rm_ids[0]!;
    const target = periodMonthsBack(1);
    const current = currentTestPeriod();
    await prisma.rMStock.createMany({ data: [
      { rm_id: rmId, location_id: po.warehouse_id, stock_condition: "GOOD", period_month: target, qty: 10, updated_by: ACTOR },
      { rm_id: rmId, location_id: po.warehouse_id, stock_condition: "HOLD", period_month: target, qty: 3, updated_by: ACTOR },
      { rm_id: rmId, location_id: po.warehouse_id, stock_condition: "GOOD", period_month: current, qty: 12, updated_by: ACTOR },
      { rm_id: rmId, location_id: po.warehouse_id, stock_condition: "REJECT", period_month: current, qty: 2, updated_by: ACTOR },
    ] });
    const balances = async () => (await prisma.rMStock.findMany({
      where: { rm_id: rmId, location_id: po.warehouse_id },
      orderBy: [{ period_month: "asc" }, { stock_condition: "asc" }],
      select: { stock_condition: true, qty: true },
    })).map((row) => `${row.stock_condition}:${Number(row.qty)}`);

    const receipt = await receiptService.createReceipt(po.po_slug, {
      expected_version: 1,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: po.warehouse_slug,
      receipt_date: target,
      items: [{ po_item_slug: po.po_item_slugs[0]!, qty: 4 }],
      notes: null,
    }, ACTOR);
    expect(await balances()).toEqual(["GOOD:14", "HOLD:3", "GOOD:16", "REJECT:2"]);
    const item = await prisma.purchaseReceiptItem.findFirstOrThrow({ where: { receipt: { slug: receipt.slug } } });
    const movement = await prisma.stockMovement.findUniqueOrThrow({ where: { id: item.stock_movement_id! } });
    expect(movement.stock_condition).toBe("GOOD");
    expect(Number(movement.qty_before)).toBe(10);

    await receiptService.reverseReceipt(receipt.slug, {
      expected_version: receipt.po_version,
      idempotency_key: crypto.randomUUID(),
      receipt_item_slug: item.slug,
      reason: "Koreksi kondisi",
    }, ACTOR);
    // The legacy reversal posts in the reversal period (current month), not in the receipt period.
    expect(await balances()).toEqual(["GOOD:14", "HOLD:3", "GOOD:12", "REJECT:2"]);
    const reversal = await prisma.purchaseReceiptItem.findFirstOrThrow({ where: { reversal_of_item_id: item.id } });
    expect((await prisma.stockMovement.findUniqueOrThrow({ where: { id: reversal.stock_movement_id! } })).stock_condition).toBe("GOOD");
  });
});
