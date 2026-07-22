import { describe, expect, test } from "bun:test";
import { ParseCSV } from "../../lib/csv.js";

describe("ParseCSV", () => {
    test("rejects a record larger than the parser safety limit", () => {
        const oversizedRecord = `CODE,QTY\n${"A".repeat(100 * 1024 + 1)},1`;

        expect(() => ParseCSV(Buffer.from(oversizedRecord))).toThrow();
    });
});
