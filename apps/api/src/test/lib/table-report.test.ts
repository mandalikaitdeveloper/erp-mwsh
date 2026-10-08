import { describe, expect, test } from "bun:test";
import { BadRequestError, ConflictError } from "../../lib/errors.js";
import { assertReportSize, assertSelectedMembership } from "../../lib/table-report.js";

describe("table report guards", () => {
    test("accepts integer counts through the cap", () => {
        for (const count of [0, 1, 50_000]) expect(() => assertReportSize(count)).not.toThrow();
    });
    test("rejects invalid counts before materialization", () => {
        for (const count of [-1, 0.5, 50_001, NaN, Infinity]) {
            let loaded = false;
            expect(() => { assertReportSize(count); loaded = true; }).toThrow(BadRequestError);
            expect(loaded).toBe(false);
        }
        try { assertReportSize(50_001); } catch (error) {
            expect(error).toBeInstanceOf(BadRequestError);
            if (error instanceof BadRequestError) {
                expect(error.statusCode).toBe(400);
                expect(error.message).toContain("Persempit filter");
            }
        }
    });
    test("matches string and numeric IDs without coercion or click order", () => {
        expect(() => assertSelectedMembership([2, 1], [1, 2])).not.toThrow();
        expect(() => assertSelectedMembership(["b", "a"], ["a", "b"])).not.toThrow();
        expect(() => assertSelectedMembership<string | number>([1], ["1"])).toThrow(ConflictError);
    });
    test("uses a generic conflict without exposing missing identifiers", () => {
        try { assertSelectedMembership(["private-record"], []); } catch (error) {
            expect(error).toBeInstanceOf(ConflictError);
            if (error instanceof ConflictError) {
                expect(error.statusCode).toBe(409);
                expect(error.message).toBe("Pilihan data berubah. Refresh dan pilih ulang.");
                expect(error.message).not.toContain("private-record");
            }
        }
    });
});
