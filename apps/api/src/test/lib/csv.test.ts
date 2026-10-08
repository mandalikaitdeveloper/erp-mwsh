import { describe, expect, test } from "bun:test";
import { ParseCSV } from "../../lib/csv.js";

describe("ParseCSV", () => {
    test.each(["\n", "\r\n"])("preserves source lines across blank records with %j delimiters", (newline) => {
        const csv = ["SKU,ONLINE", "", "FG-A,5", "  ", "FG-B,0"].join(newline);
        const sourceRows: number[] = [];
        const rows = ParseCSV(Buffer.from(csv), (_cells, sourceRow) => sourceRows.push(sourceRow));

        expect(rows).toEqual([["SKU", "ONLINE"], ["FG-A", "5"], ["FG-B", "0"]]);
        expect(sourceRows).toEqual([1, 3, 5]);
    });

    test.each(["\n", "\r\n"])("reports quoted multiline and subsequent record starts with %j delimiters", (newline) => {
        const sourceRows: number[] = [];
        ParseCSV(Buffer.from('\nSKU,ONLINE\n\n"FG\nA",5\nFG-B,6\n'.replaceAll("\n", newline)),
            (_cells, sourceRow) => sourceRows.push(sourceRow));

        expect(sourceRows).toEqual([2, 4, 6]);
    });

    test("preserves source rows for BOM-detected UTF16LE CSV", () => {
        const sourceRows: number[] = [];
        const csv = 'CODE,QTY\r\n\r\n"ĊčUNKNOWN\r\nFG",12\r\nUNKNOWN-FG,0\r\n';
        const buffer = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(csv, "utf16le")]);
        const rows = ParseCSV(buffer, (_cells, sourceRow) => sourceRows.push(sourceRow));

        expect(rows[1]).toEqual(["ĊčUNKNOWN\r\nFG", "12"]);
        expect(sourceRows).toEqual([1, 3, 5]);
    });

    test("rejects a record larger than the parser safety limit", () => {
        const oversizedRecord = `CODE,QTY\n${"A".repeat(100 * 1024 + 1)},1`;

        expect(() => ParseCSV(Buffer.from(oversizedRecord))).toThrow();
    });
});
