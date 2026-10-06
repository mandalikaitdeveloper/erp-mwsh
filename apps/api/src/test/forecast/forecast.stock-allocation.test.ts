import { describe, expect, test } from "bun:test";
import {
    allocateStock,
    type StockPeriod,
} from "../../modules/application/forecast/internal/forecast.stock-allocation.utils.js";

const periods = (count: number): StockPeriod[] =>
    Array.from({ length: count }, (_, index) => ({ month: index + 1, year: 2026 }));

describe("allocateStock — chronological opening-stock allocation", () => {
    test.each([
        {
            label: "exact stock covers the whole horizon once",
            stock: 1500,
            gross: [500, 300, 200, 500],
            final: [0, 0, 0, 0],
            needProduce: 0,
            surplus: 1000,
            coveredMonth: 4,
        },
        {
            label: "need produce when stock is short",
            stock: 300,
            gross: [500, 300, 200, 500],
            final: [200, 300, 200, 500],
            needProduce: 200,
            surplus: 0,
            coveredMonth: null,
        },
        {
            label: "surplus after M1 partially covers M2",
            stock: 10336,
            gross: [7522.56, 7447.33],
            final: [0, 4633.89],
            needProduce: 0,
            surplus: 2813.44,
            coveredMonth: 1,
        },
        {
            label: "stock covers M1 and part of M2",
            stock: 2000,
            gross: [1000, 1400, 1200],
            final: [0, 400, 1200],
            needProduce: 0,
            surplus: 1000,
            coveredMonth: 1,
        },
        {
            label: "no stock",
            stock: 0,
            gross: [100, 100],
            final: [100, 100],
            needProduce: 100,
            surplus: 0,
            coveredMonth: null,
        },
        {
            label: "legacy durability example",
            stock: 8649,
            gross: [7203, 7419],
            final: [0, 5973],
            needProduce: 0,
            surplus: 1446,
            coveredMonth: 1,
        },
        {
            label: "stock covers the whole horizon",
            stock: 10000,
            gross: [100, 100, 100],
            final: [0, 0, 0],
            needProduce: 0,
            surplus: 9900,
            coveredMonth: 3,
        },
        {
            label: "zero gross months still count toward durability",
            stock: 100,
            gross: [0, 0],
            final: [0, 0],
            needProduce: 0,
            surplus: 100,
            coveredMonth: 2,
        },
        {
            label: "horizon 1 consumes stock once",
            stock: 500,
            gross: [300],
            final: [0],
            needProduce: 0,
            surplus: 200,
            coveredMonth: 1,
        },
    ] as const)("$label", ({ stock, gross, final, needProduce, surplus, coveredMonth }) => {
        const result = allocateStock([...gross], stock, periods(gross.length));
        expect(result.final).toHaveLength(final.length);
        result.final.forEach((value, index) => expect(value).toBeCloseTo(final[index]!, 6));
        expect(result.needProduce).toBeCloseTo(needProduce, 6);
        expect(result.surplus).toBeCloseTo(surplus, 6);
        expect(result.coveredUntil?.month ?? null).toBe(coveredMonth);
    });

    test("negative opening stock is treated as zero", () => {
        const result = allocateStock([100, 100], -50, periods(2));
        expect(result.final).toEqual([100, 100]);
        expect(result.needProduce).toBe(100);
        expect(result.surplus).toBe(0);
        expect(result.coveredUntil).toBeNull();
    });

    test("user example carries 2500 stock forward until M5 needs 500", () => {
        const result = allocateStock([500, 200, 300, 500, 1500], 2500, periods(5));
        expect(result).toEqual({ final: [0, 0, 0, 0, 500], needProduce: 0,
            surplus: 2000, coveredUntil: { month: 4, year: 2026 } });
    });

    test.each([0, 50, 100, 150, 200, 250])("conserves demand with opening stock %s", (stock) => {
        const gross = [100, 100];
        const result = allocateStock(gross, stock, periods(2));
        expect(result.final.reduce((sum, value) => sum + value, 0)).toBe(Math.max(0, 200 - stock));
        expect(result.final[0]).toBe(result.needProduce);
        expect(gross).toEqual([100, 100]);
    });

    test("negative gross is clamped for allocation", () => {
        const result = allocateStock([-100, 100], 50, periods(2));
        expect(result.final).toEqual([0, 50]);
        expect(result.needProduce).toBe(0);
        expect(result.surplus).toBe(50);
    });

    test("empty series returns zero need and null coverage", () => {
        const result = allocateStock([], 100, []);
        expect(result.final).toEqual([]);
        expect(result.needProduce).toBe(0);
        expect(result.surplus).toBe(100);
        expect(result.coveredUntil).toBeNull();
    });
});
