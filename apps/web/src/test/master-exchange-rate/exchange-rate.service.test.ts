import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as svc from "@/features/master/exchange-rate/exchange-rate.service";
import { ResponseExchangeRateSchema } from "@/features/master/exchange-rate/exchange-rate.schema";
import { exchangeRateQueries } from "@/features/master/exchange-rate/exchange-rate.queries";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => apiFetchMock.mockReset());

// A flamboyan /master/exchange-rates row (id uuid, USD/CNY/EUR/JPY).
const sample = {
    id: "3f1a6c2e-9b4d-4a8e-8c11-2f7b9e0a1c33",
    base: "IDR" as const,
    rates: { USD: 16250, CNY: 2240, EUR: 17600, JPY: 108 },
    fetched_at: "2026-06-22T06:00:00.000Z",
    stale: false,
};

describe("exchangeRateService", () => {
    it("GETs /master/exchange-rates (not /exchange-rates)", async () => {
        apiFetchMock.mockResolvedValueOnce(sample as never);
        await svc.getRates();
        expect(apiFetchMock).toHaveBeenCalledWith("/master/exchange-rates");
    });

    it("POSTs /master/exchange-rates/refresh", async () => {
        apiFetchMock.mockResolvedValueOnce(sample as never);
        await svc.refreshRates();
        expect(apiFetchMock).toHaveBeenCalledWith("/master/exchange-rates/refresh", { method: "POST" });
    });
});

describe("ResponseExchangeRateSchema", () => {
    it("parses the flamboyan shape (id + USD/CNY/EUR/JPY, converts fetched_at)", () => {
        const parsed = ResponseExchangeRateSchema.parse(sample);
        expect(parsed.id).toBe(sample.id);
        expect(parsed.rates).toEqual({ USD: 16250, CNY: 2240, EUR: 17600, JPY: 108 });
        expect(parsed.fetched_at).toBeInstanceOf(Date);
    });

    it("requires JPY (BE returns it since BI JPY support)", () => {
        expect("JPY" in ResponseExchangeRateSchema.shape.rates.shape).toBe(true);
    });

    it("normalizes exchange-rate data at the query boundary", () => {
        const select = exchangeRateQueries.rates().select;
        expect(select).toBeDefined();
        expect(select?.(ResponseExchangeRateSchema.parse(sample)).fetched_at).toBeInstanceOf(Date);
    });
});
