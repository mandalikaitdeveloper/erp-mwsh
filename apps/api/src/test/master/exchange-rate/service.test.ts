import { describe, test, expect, afterEach } from "bun:test";
import type { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { getLatest } from "../../../lib/exchange-rate.js";
import { refresh } from "../../../modules/application/master/exchange-rate/exchange-rate.service.js";
import { ServiceUnavailableError } from "../../../lib/errors.js";
import type { BiRates } from "../../../modules/application/master/exchange-rate/exchange-rate.schema.js";

// Fixture ids created by this file; cleanup never touches other suites' history rows
// (rm_work_orders and purchase_orders.exchange_rate_history_id reference them with ON DELETE RESTRICT).
const createdIds: string[] = [];
const track = <T extends { id: string }>(row: T): T => { createdIds.push(row.id); return row; };
const ROLLBACK_SENTINEL = new Error("rollback");

/**
 * Run `body` against an empty exchange_rate_history inside a transaction that is always
 * rolled back, so shared rows and Work Order locks are untouched whether `body` passes or fails.
 * Tests that assert on "the latest" snapshot seed their fixture through `tx` here, so a newer
 * snapshot owned by another suite can never win `getLatest`.
 */
const withEmptyHistory = async (body: (tx: Prisma.TransactionClient) => Promise<void>): Promise<void> => {
  let failure: unknown = null;
  await prisma.$transaction(async (tx) => {
    await tx.rMWorkOrder.updateMany({ where: { exchange_rate_history_id: { not: null } }, data: { exchange_rate_history_id: null } });
    // Approved POs lock a snapshot too (ON DELETE RESTRICT); cleared here and restored by the rollback.
    await tx.purchaseOrder.updateMany({ where: { exchange_rate_history_id: { not: null } }, data: { exchange_rate_history_id: null } });
    await tx.exchangeRateHistory.deleteMany();
    try { await body(tx); } catch (error) { failure = error; }
    throw ROLLBACK_SENTINEL;
  }).catch((error: unknown) => { if (error !== ROLLBACK_SENTINEL) throw error; });
  if (failure) throw failure;
};

const mockBiRates = (): BiRates => ({
  usd_sell: 16000,
  cny_sell: 2200,
  eur_sell: 17500,
  jpy_sell: 108,
  fetched_at: new Date(),
});

afterEach(async () => {
  if (createdIds.length > 0) await prisma.exchangeRateHistory.deleteMany({ where: { id: { in: createdIds.splice(0) } } });
});

describe("getLatest", () => {
  test("returns DTO with stale:false when fetched_at is recent", async () => {
    await withEmptyHistory(async (tx) => {
      await tx.exchangeRateHistory.create({
        data: { usd_sell: 16000, cny_sell: 2200, eur_sell: 17500, jpy_sell: 108, fetched_at: new Date() },
      });

      const result = await getLatest(tx);

      expect(result.base).toBe("IDR");
      expect(result.rates.USD).toBe(16000);
      expect(result.rates.CNY).toBe(2200);
      expect(result.rates.EUR).toBe(17500);
      expect(result.rates.JPY).toBe(108);
      expect(result.stale).toBe(false);
      expect(result.id).toBeTruthy();
    });
  });

  test("returns stale:true when fetched_at is older than 26 hours", async () => {
    await withEmptyHistory(async (tx) => {
      const oldDate = new Date(Date.now() - 27 * 60 * 60 * 1000);
      await tx.exchangeRateHistory.create({
        data: { usd_sell: 15500, cny_sell: 2100, eur_sell: 17000, jpy_sell: 105, fetched_at: oldDate },
      });

      const result = await getLatest(tx);

      expect(result.stale).toBe(true);
    });
  });

  test("stale case is unaffected by a newer shared snapshot, which survives the test", async () => {
    const shared = track(await prisma.exchangeRateHistory.create({
      data: { usd_sell: 16100, cny_sell: 2210, eur_sell: 17510, jpy_sell: 109, fetched_at: new Date(Date.now() - 10 * 60 * 1000) },
    }));

    await withEmptyHistory(async (tx) => {
      await tx.exchangeRateHistory.create({
        data: { usd_sell: 15500, cny_sell: 2100, eur_sell: 17000, jpy_sell: 105, fetched_at: new Date(Date.now() - 27 * 60 * 60 * 1000) },
      });

      const result = await getLatest(tx);

      expect(result.stale).toBe(true);
      expect(result.rates.USD).toBe(15500);
    });

    expect(await prisma.exchangeRateHistory.findUnique({ where: { id: shared.id } })).not.toBeNull();
  });

  test("throws ServiceUnavailableError when DB is empty", async () => {
    await withEmptyHistory(async (tx) => {
      await expect(getLatest(tx)).rejects.toThrow(ServiceUnavailableError);
    });
  });
});

describe("refresh", () => {
  test("inserts new record and returns stale:false on success", async () => {
    const result = track(await refresh(() => Promise.resolve(mockBiRates())));

    expect(result.stale).toBe(false);
    expect(result.rates.USD).toBe(16000);
    expect(result.rates.CNY).toBe(2200);
    expect(result.rates.EUR).toBe(17500);
    expect(result.rates.JPY).toBe(108);

    const count = await prisma.exchangeRateHistory.count();
    expect(count).toBeGreaterThan(0);
  });

  test("returns stale data from DB when fetchFn throws", async () => {
    await withEmptyHistory(async (tx) => {
      await tx.exchangeRateHistory.create({
        data: { usd_sell: 15000, cny_sell: 2100, eur_sell: 16800, jpy_sell: 102, fetched_at: new Date() },
      });

      const result = await refresh(() => Promise.reject(new Error("BI down")), tx);

      expect(result.rates.USD).toBe(15000);
      expect(result.rates.JPY).toBe(102);
    });
  });

  test("throws ServiceUnavailableError when fetchFn throws and DB is empty", async () => {
    await withEmptyHistory(async (tx) => {
      await expect(
        refresh(() => Promise.reject(new Error("BI down")), tx)
      ).rejects.toThrow(ServiceUnavailableError);
    });
  });

  test("empty-DB cases never delete or unlock rows owned by other fixtures, even when the assertion fails", async () => {
    const actor = "exchange-rate-isolation@test.local";
    // Every id is recorded right after its create succeeds, so a failed setup step still cleans up.
    let foreignId: string | null = null;
    let rmId: string | null = null;
    let woId: number | null = null;
    try {
      const foreign = await prisma.exchangeRateHistory.create({
        data: { usd_sell: 14000, cny_sell: 2000, eur_sell: 16000, jpy_sell: 99, fetched_at: new Date("2091-01-01T00:00:00Z") },
      });
      foreignId = foreign.id;
      const [category, unit] = await Promise.all([
        prisma.itemCategory.upsert({ where: { slug: "exchange-rate-isolation" }, update: {}, create: { slug: "exchange-rate-isolation", name: "isolation" } }),
        prisma.unit.upsert({ where: { slug: "exchange-rate-isolation" }, update: {}, create: { slug: "exchange-rate-isolation", name: "isolation unit" } }),
      ]);
      const rm = await prisma.item.create({ data: { sku: "EXCHANGE-RATE-ISOLATION-RM", type: "RM", name: "isolation", category_id: category.id, unit_id: unit.id, updated_by: actor } });
      rmId = rm.id;
      const wo = await prisma.rMWorkOrder.create({ data: {
        item_id: rm.id, item_type: "RM", month: 1, year: 2091, quantity: 1, status: "APPROVED", approved_by: actor, approved_at: new Date(),
        exchange_rate_history_id: foreign.id, created_by: actor,
      } });
      woId = wo.id;

      await withEmptyHistory(async (tx) => {
        await expect(getLatest(tx)).rejects.toThrow(ServiceUnavailableError);
      });
      // A failing body still rolls back and rethrows.
      await expect(withEmptyHistory(async () => { throw new Error("assertion failed"); })).rejects.toThrow("assertion failed");

      expect(await prisma.exchangeRateHistory.findUnique({ where: { id: foreign.id } })).not.toBeNull();
      expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: wo.id } })).exchange_rate_history_id).toBe(foreign.id);
    } finally {
      // FK order: Work Order -> item -> snapshot -> category and unit.
      if (woId) await prisma.rMWorkOrder.delete({ where: { id: woId } });
      if (rmId) await prisma.item.delete({ where: { id: rmId } });
      await prisma.itemCategory.deleteMany({ where: { slug: "exchange-rate-isolation" } });
      await prisma.unit.deleteMany({ where: { slug: "exchange-rate-isolation" } });
      if (foreignId) await prisma.exchangeRateHistory.delete({ where: { id: foreignId } });
    }
  });
});

describe("withEmptyHistory helper", () => {
  test("tolerates a Purchase Order locked to a snapshot (FK RESTRICT)", async () => {
    const code = `ERPO${Date.now().toString(36).slice(-6)}`;
    const snapshot = track(await prisma.exchangeRateHistory.create({ data: { ...mockBiRates() } }));
    const supplier = await prisma.supplier.create({ data: { code, slug: code.toLowerCase(), name: code, source: "IMPORT", currency: "USD", updated_by: "test@example.test" } });
    const po = await prisma.purchaseOrder.create({ data: {
      slug: `${code.toLowerCase()}-po`, supplier_id: supplier.id, source: "MANUAL", status: "ORDERED", currency: "USD",
      exchange_rate: 16000, exchange_rate_history_id: snapshot.id, po_date: new Date(), total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
      created_by: "test@example.test", updated_by: "test@example.test",
    } });
    try {
      await expect(withEmptyHistory(async () => {})).resolves.toBeUndefined();
      expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id } })).exchange_rate_history_id).toBe(snapshot.id);
    } finally {
      await prisma.purchaseOrder.delete({ where: { id: po.id } });
      await prisma.supplier.delete({ where: { id: supplier.id } });
    }
  });
});

