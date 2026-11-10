import { describe, expect, it } from "vitest";
import {
    DEFAULT_SALES_HISTORY_VIEW, formatMom, momPercentage, readSalesHistoryView, SALES_HISTORY_VIEW_KEY,
    salesHistoryCalculationLabel, visibleSalesHistory, writeSalesHistoryView,
} from "@/features/forecast/sales-history-view";

const storage = (initial?: string) => {
    const values = new Map<string, string>(initial === undefined ? [] : [[SALES_HISTORY_VIEW_KEY, initial]]);
    return {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => { values.set(key, value); },
        values,
    };
};

describe("Sales History display preference", () => {
    it("defaults to 3 months and keeps a valid stored value", () => {
        expect(DEFAULT_SALES_HISTORY_VIEW).toBe(3);
        expect(readSalesHistoryView(storage())).toBe(3);
        expect(readSalesHistoryView(storage("6"))).toBe(6);
        expect(readSalesHistoryView(storage("12"))).toBe(12);
    });

    it.each(["99", "\"6\"", "<img src=x onerror=alert(1)>", "{\"view\":6}", "null", "4"])("falls back to 3 for the invalid stored value %s", (raw) => {
        expect(readSalesHistoryView(storage(raw))).toBe(3);
    });

    it("writes the chosen value and survives a blocked storage", () => {
        const store = storage();
        writeSalesHistoryView(12, store);
        expect(store.values.get(SALES_HISTORY_VIEW_KEY)).toBe("12");
        expect(readSalesHistoryView(store)).toBe(12);
        const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
        expect(() => writeSalesHistoryView(6, blocked)).not.toThrow();
        expect(readSalesHistoryView(blocked)).toBe(3);
        expect(readSalesHistoryView(undefined)).toBe(3);
    });
});

describe("MoM between Sales History months", () => {
    it("computes (this − previous) ÷ previous × 100 with one decimal", () => {
        expect(momPercentage(380, 400)).toBe(-5);
        expect(momPercentage(450, 400)).toBe(12.5);
        expect(momPercentage(380, 380)).toBe(0);
        expect(momPercentage(100, 300)).toBe(-66.7);
        expect(momPercentage(0, 400)).toBe(-100);
    });

    it("gives no MoM without previous sales", () => {
        expect(momPercentage(400, 0)).toBeNull();
        expect(momPercentage(400, undefined)).toBeNull();
        expect(momPercentage(400, -5)).toBeNull();
    });

    it("formats rise, fall, zero, and missing with a sign and an arrow", () => {
        expect(formatMom(12.5)).toBe("▲ +12,5%");
        expect(formatMom(-5)).toBe("▼ −5,0%");
        expect(formatMom(0)).toBe("0,0%");
        expect(formatMom(null)).toBe("—");
    });

    it("shows the last months of the view; the first shown month reads the month before it", () => {
        const history = [
            { month: 7, year: 2026, actual_sales: 0 },
            { month: 8, year: 2026, actual_sales: 400 },
            { month: 9, year: 2026, actual_sales: 380 },
            { month: 10, year: 2026, actual_sales: 380 },
        ];
        expect(visibleSalesHistory(history, 3)).toEqual([
            { month: 8, year: 2026, actual_sales: 400, mom: null },
            { month: 9, year: 2026, actual_sales: 380, mom: -5 },
            { month: 10, year: 2026, actual_sales: 380, mom: 0 },
        ]);
        // July is not shown, yet August reads it.
        expect(visibleSalesHistory([{ month: 7, year: 2026, actual_sales: 200 }, ...history.slice(1)], 3)[0]?.mom).toBe(100);
        // A view longer than the history shows every month; the oldest month has no MoM.
        expect(visibleSalesHistory(history, 12).map((entry) => entry.mom)).toEqual([null, null, -5, 0]);
        expect(visibleSalesHistory([], 3)).toEqual([]);
    });
});

describe("Sales History calculation label", () => {
    const base = { salesHistoryMonths: 6, safetyWindowMonths: 4 };

    it("names the Forecast Settings months of the Percentage calculation and the shown months", () => {
        expect(salesHistoryCalculationLabel({ ...base, method: "PERCENTAGE", view: 3 })).toBe("Perhitungan memakai rata-rata 6 bln (Pengaturan Forecast) · tampil 3 bln");
        expect(salesHistoryCalculationLabel({ ...base, method: "PERCENTAGE", view: 6 })).toBe("Perhitungan memakai rata-rata 6 bln (Pengaturan Forecast)");
        expect(salesHistoryCalculationLabel({ ...base, method: "PERCENTAGE", view: 12 })).toBe("Perhitungan memakai rata-rata 6 bln (Pengaturan Forecast) · tampil 12 bln");
    });

    it("names the Model history and the Others window", () => {
        expect(salesHistoryCalculationLabel({ ...base, method: "MODEL", view: 3 })).toBe("Perhitungan Model memakai histori 14 bln · tampil 3 bln");
        expect(salesHistoryCalculationLabel({ ...base, method: "OTHERS", view: 3 })).toBe("Safety Stock Others memakai rata-rata 4 bln (Window Safety Stock) · tampil 3 bln");
    });

    it("shows only the view while the settings load", () => {
        expect(salesHistoryCalculationLabel({ method: undefined, salesHistoryMonths: undefined, safetyWindowMonths: undefined, view: 3 })).toBe("Tampil 3 bln");
    });
});
