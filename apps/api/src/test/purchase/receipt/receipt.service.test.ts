import { afterEach, describe, expect, setSystemTime, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as receiptServiceModule from "../../../modules/application/purchase/po/receipt/receipt.service.js";
import { loadSupplierCoverage } from "../../../lib/purchase-coverage/coverage.js";
import {
  cleanupReceiptFixtures,
  currentTestPeriod,
  periodMonthsBack,
  seedOrderedPo,
  seedLegacyReceipt,
  seedReceivedPo,
} from "./receipt.fixtures.js";
import type { RequestUser } from "../../../types/index.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";

const ACTOR = "purchase-receipt-service@test.local";
const SYSTEM_ACTOR: RequestUser = { id: "test", role: "system", perms: [], email: ACTOR, is_system: true };
const receiptService = {
  ...receiptServiceModule,
  reverseReceipt: async (slug: string, data: receiptServiceModule.ReverseReceiptInput, email: string, actor: RequestUser = SYSTEM_ACTOR) =>
    (await receiptServiceModule.reverseReceiptWithReplayInfo(slug, data, email, actor)).data,
};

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

describe("reversal behavior", () => {
  afterEach(() => { setSystemTime(); });

  test("reversing mixed received and missing coverage reopens the PO without a missing stock movement", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [800] });
    const receipt = await seedLegacyReceipt(fixture, [{ item_index: 0, qty: 770, missing_qty: 30 }]);

    expect(await prisma.purchaseOrder.findUniqueOrThrow({
      where: { id: fixture.po_id },
      select: { status: true },
    })).toMatchObject({ status: "RECEIVED" });

    await receiptService.reverseReceipt(receipt.receipt_slug, {
      expected_version: receipt.po_version,
      idempotency_key: crypto.randomUUID(),
      receipt_item_slug: receipt.items[0]!.slug,
      reason: "Koreksi penerimaan dan Missing",
    }, ACTOR);

    // The PO detail hides an old-row PO (BR3, 404); the reversal is a legacy path (N4), so read its coverage directly.
    const [coverage] = await loadSupplierCoverage(prisma, [fixture.po_id]);
    expect({
      net_received_qty: coverage?.supplier_received_qty.toNumber(),
      missing_qty: coverage?.legacy_missing_qty.toNumber(),
      open_qty: coverage?.open_qty.toNumber(),
    }).toMatchObject({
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
    const receipt = await seedLegacyReceipt(fixture, [{ item_index: 0, qty: 0, missing_qty: 4 }]);

    await expect(receiptService.reverseReceipt(receipt.receipt_slug, {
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
    // Pin mid-month: the UTC and Asia/Jakarta months match there. seedLegacyReceipt stamps the UTC month (#140).
    const current = currentTestPeriod();
    setSystemTime(new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), 15, 3)));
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
  });
});

// T7 (BR2, BR4): the reversal of a receipt takes the next six-digit RCV number of its month.
describe("T7: six-digit reversal number (AC20)", () => {
  afterEach(() => { setSystemTime(); });

  test("AC20: a reversal in 202612 after RCV-202612-000001 gives RCV-202612-000002", async () => {
    setSystemTime(new Date("2026-12-15T03:00:00.000Z"));
    const fixture = await seedReceivedPo();
    const posted = await prisma.purchaseReceipt.findUniqueOrThrow({
      where: { slug: fixture.receipt_slug },
      select: { receipt_number: true },
    });
    expect(posted.receipt_number).toBe("RCV-202612-000001");

    const result = await receiptService.reverseReceipt(fixture.receipt_slug, {
      expected_version: fixture.po_version,
      idempotency_key: crypto.randomUUID(),
      receipt_item_slug: fixture.receipt_item_slug,
      reason: "Koreksi nomor enam digit",
    }, ACTOR);

    expect(result.receipt_number).toBe("RCV-202612-000002");
  });
});

describe("legacy reversal and stock conditions (S05 Langkah 3, ST-10)", () => {
  test("reversal of a legacy receipt changes GOOD only and keeps HOLD and REJECT in every period", async () => {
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

    const receipt = await seedLegacyReceipt(po, [{ item_index: 0, qty: 4 }], { receipt_date: target });
    expect(await balances()).toEqual(["GOOD:14", "HOLD:3", "GOOD:16", "REJECT:2"]);
    const item = await prisma.purchaseReceiptItem.findFirstOrThrow({ where: { receipt: { slug: receipt.receipt_slug } } });
    const movement = await prisma.stockMovement.findUniqueOrThrow({ where: { id: item.stock_movement_id! } });
    expect(movement.stock_condition).toBe("GOOD");
    expect(Number(movement.qty_before)).toBe(10);

    await receiptService.reverseReceipt(receipt.receipt_slug, {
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

describe("reversal into a Warehouse with an active stock opname (BR9)", () => {
  test("answers 409 STOCK_WAREHOUSE_FROZEN and changes no balance, then reverses after the opname is cancelled", async () => {
    const fixture = await seedReceivedPo();
    const opname = await prisma.stockOpname.create({
      data: {
        slug: "so-receipt-freeze", document_number: "SO-999903-00001", warehouse_id: fixture.warehouse_id, status: "COUNTING",
        scheduled_on: currentTestPeriod(), stock_period: currentTestPeriod(), count_month: currentTestPeriod(), tolerance_pct: 0,
        pj_account_id: TEST_SUPERADMIN_ID, created_by_id: TEST_SUPERADMIN_ID,
        create_idempotency_key: crypto.randomUUID(), create_request_hash: "0".repeat(64),
      },
    });
    const input = () => ({
      expected_version: fixture.po_version, idempotency_key: crypto.randomUUID(),
      receipt_item_slug: fixture.receipt_item_slug, reason: "Penerimaan tercatat dua kali",
    });
    try {
      const before = await snapshotPostingState(fixture.po_id);

      await expect(receiptService.reverseReceipt(fixture.receipt_slug, input(), ACTOR)).rejects.toMatchObject({
        statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN", message: expect.stringContaining("SO-999903-00001"),
      });
      expect(await snapshotPostingState(fixture.po_id)).toEqual(before);

      await prisma.stockOpname.update({ where: { id: opname.id }, data: { status: "CANCELLED" } });
      await expect(receiptService.reverseReceipt(fixture.receipt_slug, input(), ACTOR)).resolves.toMatchObject({ type: "REVERSAL" });
    } finally {
      await prisma.stockOpname.delete({ where: { id: opname.id } });
    }
  });
});
