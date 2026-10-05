import { describe, expect, test } from "bun:test";
import {
    allocateStock,
    type StockPeriod,
} from "../../modules/application/forecast/internal/forecast.stock-allocation.utils.js";

const periods = (count: number): StockPeriod[] =>
    Array.from({ length: count }, (_, index) => ({ month: index + 1, year: 2026 }));

describe("allocateStock — legacy Need Produce and remaining-stock allocation", () => {
    test.each([
        {
            label: "stock covers M1 with surplus re-allocated from M1 again",
            stock: 1500,
            gross: [500, 300, 200, 500],
            final: [0, 0, 0, 500],
            needProduce: 0,
            surplus: 1000,
            coveredMonth: 3,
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
            label: "surplus partially covers M1 (legacy test #2)",
            stock: 10336,
            gross: [7522.56, 7447.33],
            final: [4709.12, 7447.33],
            needProduce: 0,
            surplus: 2813.44,
            coveredMonth: null,
        },
        {
            label: "surplus covers only M1 (legacy test #3)",
            stock: 2000,
            gross: [1000, 1400, 1200],
            final: [0, 1400, 1200],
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
            final: [5757, 7419],
            needProduce: 0,
            surplus: 1446,
            coveredMonth: null,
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
            label: "horizon 1 keeps legacy double allocation",
            stock: 500,
            gross: [300],
            final: [100],
            needProduce: 0,
            surplus: 200,
            coveredMonth: null,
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
