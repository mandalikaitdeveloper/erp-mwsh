import { describe, test, expect, afterEach } from "bun:test";
import prisma from "../../../config/prisma.js";
import { getLatest, refresh } from "../../../modules/application/master/exchange-rate/exchange-rate.service.js";
import { ServiceUnavailableError } from "../../../lib/errors.js";
import type { BiRates } from "../../../modules/application/master/exchange-rate/exchange-rate.schema.js";

const TEST_PREFIX = `svc-test-${Date.now()}`;

const mockBiRates = (): BiRates => ({
  usd_sell: 16000,
  cny_sell: 2200,
  eur_sell: 17500,
  jpy_sell: 108,
  fetched_at: new Date(),
});

afterEach(async () => {
  await prisma.exchangeRateHistory.deleteMany({
    where: { fetched_at: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
  });
});

describe("getLatest", () => {
  test("returns DTO with stale:false when fetched_at is recent", async () => {
    await prisma.exchangeRateHistory.create({
      data: { usd_sell: 16000, cny_sell: 2200, eur_sell: 17500, jpy_sell: 108, fetched_at: new Date() },
    });

    const result = await getLatest();

    expect(result.base).toBe("IDR");
    expect(result.rates.USD).toBe(16000);
    expect(result.rates.CNY).toBe(2200);
    expect(result.rates.EUR).toBe(17500);
    expect(result.rates.JPY).toBe(108);
    expect(result.stale).toBe(false);
    expect(result.id).toBeTruthy();
  });

  test("returns stale:true when fetched_at is older than 26 hours", async () => {
    const oldDate = new Date(Date.now() - 27 * 60 * 60 * 1000);
    await prisma.exchangeRateHistory.create({
      data: { usd_sell: 15500, cny_sell: 2100, eur_sell: 17000, jpy_sell: 105, fetched_at: oldDate },
    });

    const result = await getLatest();

    expect(result.stale).toBe(true);
  });

  test("throws ServiceUnavailableError when DB is empty", async () => {
    // rm_work_orders.exchange_rate_history_id is ON DELETE RESTRICT; release any lock before an unfiltered delete.
    await prisma.rMWorkOrder.updateMany({ where: { exchange_rate_history_id: { not: null } }, data: { exchange_rate_history_id: null } });
    await prisma.exchangeRateHistory.deleteMany();
    await expect(getLatest()).rejects.toThrow(ServiceUnavailableError);
  });
});

describe("refresh", () => {
  test("inserts new record and returns stale:false on success", async () => {
    const result = await refresh(() => Promise.resolve(mockBiRates()));

    expect(result.stale).toBe(false);
    expect(result.rates.USD).toBe(16000);
    expect(result.rates.CNY).toBe(2200);
    expect(result.rates.EUR).toBe(17500);
    expect(result.rates.JPY).toBe(108);

    const count = await prisma.exchangeRateHistory.count();
    expect(count).toBeGreaterThan(0);
  });

  test("returns stale data from DB when fetchFn throws", async () => {
    await prisma.exchangeRateHistory.create({
      data: { usd_sell: 15000, cny_sell: 2100, eur_sell: 16800, jpy_sell: 102, fetched_at: new Date() },
    });

    const result = await refresh(() => Promise.reject(new Error("BI down")));

    expect(result.rates.USD).toBe(15000);
    expect(result.rates.JPY).toBe(102);
  });

  test("throws ServiceUnavailableError when fetchFn throws and DB is empty", async () => {
    // rm_work_orders.exchange_rate_history_id is ON DELETE RESTRICT; release any lock before an unfiltered delete.
    await prisma.rMWorkOrder.updateMany({ where: { exchange_rate_history_id: { not: null } }, data: { exchange_rate_history_id: null } });
    await prisma.exchangeRateHistory.deleteMany();
    await expect(
      refresh(() => Promise.reject(new Error("BI down")))
    ).rejects.toThrow(ServiceUnavailableError);
  });
});
