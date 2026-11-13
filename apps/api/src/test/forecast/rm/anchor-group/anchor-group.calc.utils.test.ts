import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import {
    anchorCoverageMonths,
    convertSheets,
    coverMemberNeed,
    fgStockEquivalentSheets,
    roundUpToWholeAnchorUnits,
} from "../../../../modules/application/forecast/rm/anchor-group/anchor-group.calc.utils.js";

const d = (value: number | string) => new Prisma.Decimal(value);
const KTL_GROUP = { stockPerAnchorUnit: d("0.357142857"), unitsPerPack: 100 };

describe("coverMemberNeed", () => {
    test("AC1: no stock leaves the whole need uncovered and divides it by the yield", () => {
        const result = coverMemberNeed({
            monthlyNeed: [d(562_500)], safety: d(0), available: d(0), horizon: 1, yieldPerUnit: d(256),
        });

        expect(result.uncoveredMonthly.map((value) => value.toNumber())).toEqual([562_500]);
        expect(result.sheetsMonthly[0]!.toNumber()).toBeCloseTo(2197.265625, 6);
        expect(result.safetySheets.toNumber()).toBe(0);
    });

    test("AC4 case 1: stock covers the horizon need and then the safety, so the anchor gets nothing", () => {
        const result = coverMemberNeed({
            monthlyNeed: [d(232)], safety: d(232), available: d(464), horizon: 1, yieldPerUnit: d(232),
        });

        expect(result.sheetsMonthly.map((value) => value.toNumber())).toEqual([0]);
        expect(result.safetySheets.toNumber()).toBe(0);
    });

    test("AC4 case 2: with horizon 1 the stock covers M1 and the safety before M2", () => {
        const result = coverMemberNeed({
            monthlyNeed: [d(232), d(232)], safety: d(232), available: d(464), horizon: 1, yieldPerUnit: d(232),
        });

        expect(result.sheetsMonthly.map((value) => value.toNumber())).toEqual([0, 1]);
        expect(result.safetySheets.toNumber()).toBe(0);
    });

    test("stock covers horizon months in order and the remainder lowers the next month", () => {
        const result = coverMemberNeed({
            monthlyNeed: [d(100), d(100), d(100)], safety: d(50), available: d(150), horizon: 2, yieldPerUnit: d(10),
        });

        // M1 100 covered, M2 50 of 100 covered, safety and M3 fully uncovered.
        expect(result.uncoveredMonthly.map((value) => value.toNumber())).toEqual([0, 50, 100]);
        expect(result.uncoveredSafety.toNumber()).toBe(50);
        expect(result.sheetsMonthly.map((value) => value.toNumber())).toEqual([0, 5, 10]);
        expect(result.safetySheets.toNumber()).toBe(5);
    });

    test("negative stock counts as zero", () => {
        const result = coverMemberNeed({
            monthlyNeed: [d(100)], safety: d(0), available: d(-40), horizon: 1, yieldPerUnit: d(10),
        });

        expect(result.uncoveredMonthly[0]!.toNumber()).toBe(100);
    });
});

describe("convertSheets", () => {
    test("AC1: 562,500 pcs at yield 256 is 2,197.27 sheets, 21.97 packs, and 784.74 KG", () => {
        const sheets = d(562_500).div(256);

        const converted = convertSheets(sheets, { stockPerAnchorUnit: d(5000).div(14000), unitsPerPack: 100 });

        expect(converted).toEqual({ sheets: 2197.27, packs: 21.97, stockUnit: 784.74 });
    });

    test("AC2: a member need of 500,000 pcs gives 1,953.13 sheets", () => {
        expect(convertSheets(d(500_000).div(256), KTL_GROUP).sheets).toBe(1953.13);
    });

    test("AC11: legal bounds that multiply past the safe range answer 400", () => {
        const sheets = d(1_000_000_000_000).div("0.000001");

        expect(() => convertSheets(sheets, { stockPerAnchorUnit: d(1_000_000), unitsPerPack: 1 }))
            .toThrow(expect.objectContaining({ statusCode: 400 }));
    });

    test("AB6: a stock-unit value past the guard answers 400 even when sheets fit", () => {
        expect(() => convertSheets(d("5000000000000"), { stockPerAnchorUnit: d(1_000_000), unitsPerPack: 100 }))
            .toThrow(expect.objectContaining({ statusCode: 400 }));
    });
});

describe("fgStockEquivalentSheets", () => {
    test("AC9: line quantity 2, FG stock 232, yield 232 is 2 sheets", () => {
        const sheets = fgStockEquivalentSheets([{ fgStock: d(232), lineMultiplier: d(2), yieldPerUnit: d(232) }]);

        expect(sheets.toNumber()).toBe(2);
    });

    test("sums the equivalent of every member", () => {
        const sheets = fgStockEquivalentSheets([
            { fgStock: d(256), lineMultiplier: d(1), yieldPerUnit: d(256) },
            { fgStock: d(144), lineMultiplier: d(1), yieldPerUnit: d(144) },
        ]);

        expect(sheets.toNumber()).toBe(2);
    });
});

describe("anchorCoverageMonths", () => {
    test("anchor stock in sheets divided by the mean monthly sheets", () => {
        expect(anchorCoverageMonths(d(30), [d(10), d(20), d(0)])).toBe(3);
    });

    test("is empty when the mean monthly sheets is 0", () => {
        expect(anchorCoverageMonths(d(30), [d(0), d(0)])).toBeNull();
        expect(anchorCoverageMonths(d(30), [])).toBeNull();
    });
});

describe("roundUpToWholeAnchorUnits", () => {
    test("BR19, AC16: rounds the member Base up to whole anchor units", () => {
        const cases: Array<[number | string, number | string, number, number]> = [
            [86_565, 232, 374, 86_768],
            [464, 232, 2, 464],
            [0, 232, 0, 0],
            [6, "2.5", 3, 7.5],
            ["0.01", 250, 1, 250],
            // CODE be r1 F1: a 6-decimal yield rounds Final up to the 2-decimal Work Order scale.
            [1, "1.234567", 1, 1.24],
            [3, "1.000001", 3, 3.01],
        ];
        for (const [base, yieldPerUnit, sheets, final] of cases) {
            const result = roundUpToWholeAnchorUnits(d(base), d(yieldPerUnit));
            expect([result.sheets, result.final]).toEqual([sheets, final]);
        }
    });

    test("AB8: a Final above the BOM magnitude answers 400", () => {
        expect(() => roundUpToWholeAnchorUnits(d("9007199254740000"), d(1_000_000)))
            .toThrow("Hasil perhitungan BOM melebihi batas angka yang didukung");
    });
});
