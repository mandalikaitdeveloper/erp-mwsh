import { describe, expect, test } from "bun:test";
import { BadRequestError } from "../../lib/errors.js";
import {
    compareRatio,
    divideRatio,
    formatRatio,
    multiplyRatio,
    parseRatio,
} from "../../lib/unit-ratio.js";

const divideAll = (start: string, ...divisors: string[]): string =>
    formatRatio(divisors.reduce((acc, divisor) => divideRatio(acc, parseRatio(divisor)), parseRatio(start)));

describe("unit-ratio parse and format", () => {
    test("formats whole numbers and decimals without trailing zeros", () => {
        expect(formatRatio(parseRatio("3"))).toBe("3");
        expect(formatRatio(parseRatio("2.500000"))).toBe("2.5");
        expect(formatRatio(parseRatio("0.000001"))).toBe("0.000001");
        expect(formatRatio(parseRatio("0"))).toBe("0");
    });

    test("parses a number exactly through its decimal text, not through float arithmetic", () => {
        expect(formatRatio(parseRatio(0.1))).toBe("0.1");
        expect(compareRatio(multiplyRatio(parseRatio(0.1), parseRatio(3)), parseRatio(0.3))).toBe(0);
    });

    test("rejects more than 6 decimals, exponent text, and non-finite numbers", () => {
        for (const bad of ["0.0000001", "1e-7", "abc", "", "1.", ".5", "1,5"]) {
            expect(() => parseRatio(bad)).toThrow(BadRequestError);
        }
        expect(() => parseRatio(1e-7)).toThrow(BadRequestError);
        expect(() => parseRatio(Number.NaN)).toThrow(BadRequestError);
        expect(() => parseRatio(Number.POSITIVE_INFINITY)).toThrow(BadRequestError);
    });

    test("rejects a division by zero", () => {
        expect(() => divideRatio(parseRatio("1"), parseRatio("0"))).toThrow(BadRequestError);
    });
});

describe("unit-ratio API edge: the shared UnitRatioError is a 400 with the old message and code", () => {
    test("a bad decimal answers 400 INVALID_UNIT_RATIO with the decimal message", () => {
        expect(() => parseRatio("0.0000001")).toThrow(
            expect.objectContaining({
                statusCode: 400,
                code: "INVALID_UNIT_RATIO",
                message: "Angka konversi harus punya paling banyak 6 desimal",
            }),
        );
    });

    test("a zero divisor answers 400 INVALID_UNIT_RATIO with the divisor message", () => {
        expect(() => divideRatio(parseRatio("1"), parseRatio("0"))).toThrow(
            expect.objectContaining({
                statusCode: 400,
                code: "INVALID_UNIT_RATIO",
                message: "Pembagi konversi tidak boleh nol",
            }),
        );
    });
});

describe("unit-ratio AC4 to AC6 values (Absorb 0.6MM)", () => {
    test("AC4: 1 PCS KTP to KG is 5000 / 150 / 100 / 232", () => {
        expect(divideAll("5000", "150", "100", "232")).toBe("0.001437");
    });

    test("AC4: 1 PACK to KG is 5000 / 150", () => {
        expect(divideAll("5000", "150")).toBe("33.333333");
    });

    test("AC5: 562500 PCS KTL to LEMBAR and to KG", () => {
        expect(divideAll("562500", "256")).toBe("2197.265625");
        expect(divideAll("562500", "256", "3")).toBe("732.421875");
    });

    test("AC6: 1 PCS KTL to PCS KTP is 232 / 256", () => {
        expect(divideAll("232", "256")).toBe("0.90625");
    });

    test("multiplies ratios along a path", () => {
        const product = multiplyRatio(parseRatio("2.5"), parseRatio("0.4"));
        expect(formatRatio(product)).toBe("1");
    });
});

describe("unit-ratio rounding", () => {
    test("rounds half up at the 7th decimal", () => {
        expect(formatRatio(divideRatio(parseRatio("1"), parseRatio("2000000")))).toBe("0.000001");
        expect(formatRatio(divideRatio(parseRatio("3"), parseRatio("2000000")))).toBe("0.000002");
        expect(formatRatio(divideRatio(parseRatio("1"), parseRatio("4000000")))).toBe("0");
        expect(formatRatio(divideRatio(parseRatio("1"), parseRatio("3000000")))).toBe("0");
        expect(formatRatio(divideRatio(parseRatio("2"), parseRatio("3")))).toBe("0.666667");
    });

    test("rounds a carry through the whole number part", () => {
        expect(formatRatio(divideRatio(parseRatio("1999999999999"), parseRatio("2000000000000")))).toBe("1");
    });

    test("rounds a negative value half away from zero", () => {
        expect(formatRatio(divideRatio(parseRatio("-1"), parseRatio("2000000")))).toBe("-0.000001");
        expect(formatRatio(parseRatio("-1.5"))).toBe("-1.5");
        expect(formatRatio(divideRatio(parseRatio("-1"), parseRatio("4000000")))).toBe("0");
    });
});

describe("unit-ratio compare", () => {
    test("orders values and treats equal fractions as equal", () => {
        expect(compareRatio(parseRatio("1"), parseRatio("2"))).toBe(-1);
        expect(compareRatio(parseRatio("2"), parseRatio("1"))).toBe(1);
        expect(compareRatio(divideRatio(parseRatio("1"), parseRatio("3")), divideRatio(parseRatio("2"), parseRatio("6")))).toBe(0);
        expect(compareRatio(parseRatio("-1"), parseRatio("1"))).toBe(-1);
    });
});

describe("unit-ratio size", () => {
    test("19 levels of 1,000,000,000 do not overflow and divide back to 1", () => {
        const level = parseRatio("1000000000");
        let product = parseRatio("1");
        for (let i = 0; i < 19; i += 1) product = multiplyRatio(product, level);

        expect(formatRatio(product)).toBe(`1${"0".repeat(171)}`);

        let back = product;
        for (let i = 0; i < 19; i += 1) back = divideRatio(back, level);
        expect(formatRatio(back)).toBe("1");
    });

    test("a tiny product keeps its exact value until it is formatted", () => {
        const level = parseRatio("0.000001");
        let product = parseRatio("1");
        for (let i = 0; i < 3; i += 1) product = multiplyRatio(product, level);
        expect(formatRatio(product)).toBe("0");
        expect(compareRatio(product, parseRatio("0"))).toBe(1);
    });
});
