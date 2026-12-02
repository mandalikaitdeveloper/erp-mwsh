import { describe, expect, test } from "bun:test";
import { CsvRecordLimitError, DecodeCsv, DetectCsvDelimiter, ParseCSV } from "../../lib/csv.js";

// S22: the `maxRecords` option stops the parse one record above the cap, so a file inside the byte limit never builds
// millions of row arrays (item stock import F1).
describe("ParseCSV maxRecords option", () => {
    test("accepts a file with exactly maxRecords records", () => {
        const rows = ParseCSV(Buffer.from("SKU,QTY\nA,1\nB,2\n"), undefined, { maxRecords: 3 });

        expect(rows).toEqual([["SKU", "QTY"], ["A", "1"], ["B", "2"]]);
    });

    test("throws CsvRecordLimitError for one record above maxRecords", () => {
        expect(() => ParseCSV(Buffer.from("SKU,QTY\nA,1\nB,2\nC,3\n"), undefined, { maxRecords: 3 })).toThrow(CsvRecordLimitError);
    });

    test("stops reading at the record above the cap and does not visit the rest of the file", () => {
        const file = Buffer.from(`SKU,QTY\n${",\n".repeat(100_000)}`);
        let visited = 0;

        expect(() => ParseCSV(file, () => { visited += 1; }, { maxRecords: 10 })).toThrow(CsvRecordLimitError);
        expect(visited).toBeLessThanOrEqual(11);
    });

    test("does not count blank and whitespace-only lines", () => {
        const rows = ParseCSV(Buffer.from("SKU,QTY\n\n\nA,1\n   \n\nB,2\n"), undefined, { maxRecords: 3 });

        expect(rows).toHaveLength(3);
    });

    test("keeps the old behavior when the option is absent", () => {
        const rows = ParseCSV(Buffer.from(`SKU,QTY\n${"A,1\n".repeat(1_000)}`));

        expect(rows).toHaveLength(1_001);
    });
});

function utf16leWithBom(text: string): Buffer {
    return Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]);
}

describe("ParseCSV delimiter option", () => {
    test("reads a semicolon file when the delimiter option is a semicolon", () => {
        const rows = ParseCSV(Buffer.from("SKU;QTY\nFG-A;2,5\nFG-B;3\n"), undefined, { delimiter: ";" });

        expect(rows).toEqual([["SKU", "QTY"], ["FG-A", "2,5"], ["FG-B", "3"]]);
    });

    test("keeps the comma as the default delimiter", () => {
        const rows = ParseCSV(Buffer.from("SKU;QTY\nFG-A;1\n"));

        expect(rows).toEqual([["SKU;QTY"], ["FG-A;1"]]);
    });

    test("keeps a quoted semicolon inside one cell of a semicolon file", () => {
        const rows = ParseCSV(Buffer.from('SKU;QTY\n"FG;A";1\n'), undefined, { delimiter: ";" });

        expect(rows).toEqual([["SKU", "QTY"], ["FG;A", "1"]]);
    });

    test("refuses a comma file with an unquoted comma decimal", () => {
        expect(() => ParseCSV(Buffer.from("SKU,QTY\nFG-A,2,5\n"))).toThrow();
    });

    test("accepts a comma decimal in quotes in a comma file", () => {
        const rows = ParseCSV(Buffer.from('SKU,QTY\nFG-A,"2,5"\n'));

        expect(rows).toEqual([["SKU", "QTY"], ["FG-A", "2,5"]]);
    });

    test("reports source rows with a semicolon delimiter", () => {
        const sourceRows: number[] = [];
        ParseCSV(Buffer.from("SKU;QTY\n\nFG-A;1\nFG-B;2\n"), (_cells, sourceRow) => sourceRows.push(sourceRow), {
            delimiter: ";",
        });

        expect(sourceRows).toEqual([1, 3, 4]);
    });

    test("reads a UTF16LE semicolon file", () => {
        const rows = ParseCSV(utf16leWithBom("SKU;QTY\r\nFG-A;7\r\n"), undefined, { delimiter: ";" });

        expect(rows).toEqual([["SKU", "QTY"], ["FG-A", "7"]]);
    });
});

// ADR 0024 §1: the decode never throws and never leaves a BOM in the text.
describe("DecodeCsv (ADR 0024 §1; AC90)", () => {
    test("reads UTF-16 LE with a BOM and drops the BOM", () => {
        expect(DecodeCsv(utf16leWithBom("SKU;QTY\r\nÑ-9;1\r\n"))).toBe("SKU;QTY\r\nÑ-9;1\r\n");
    });

    test("reads UTF-8 with a BOM and drops the BOM", () => {
        const buffer = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("SKU;QTY\nÑ-9;1\n", "utf8")]);

        expect(DecodeCsv(buffer)).toBe("SKU;QTY\nÑ-9;1\n");
    });

    test("reads UTF-8 without a BOM", () => {
        expect(DecodeCsv(Buffer.from("SKU;QTY\nÑ-9;1\n", "utf8"))).toBe("SKU;QTY\nÑ-9;1\n");
    });

    test("reads Windows-1252 when the bytes are not valid UTF-8 (the byte 0xD1 is Ñ)", () => {
        const buffer = Buffer.concat([Buffer.from("SKU;QTY\n"), Buffer.from([0xd1]), Buffer.from("-9;1\n")]);

        expect(DecodeCsv(buffer)).toBe("SKU;QTY\nÑ-9;1\n");
    });

    test("never throws for invalid UTF-8, a lone UTF-8 lead byte, or random bytes", () => {
        const inputs = [Buffer.from([0xc3]), Buffer.from([0xff, 0xff, 0x80, 0x81]), Buffer.from([0xe2, 0x82]), Buffer.alloc(0)];

        for (const input of inputs) expect(() => DecodeCsv(input)).not.toThrow();
        expect(DecodeCsv(Buffer.alloc(0))).toBe("");
    });
});

describe("DetectCsvDelimiter (ADR 0024 §2; AC93)", () => {
    test("returns the comma for a comma header", () => {
        expect(DetectCsvDelimiter("SKU,QTY\nFG-A,1\n")).toBe(",");
    });

    test("returns the semicolon for a semicolon header", () => {
        expect(DetectCsvDelimiter("SKU;QTY\nFG-A;1\n")).toBe(";");
    });

    test("the semicolon wins when it occurs more often than the comma", () => {
        expect(DetectCsvDelimiter("SKU;QTY;NOTE,X\n")).toBe(";");
    });

    test("a tie reads as a comma file", () => {
        expect(DetectCsvDelimiter("SKU,QTY;NOTE\n")).toBe(",");
    });

    test("no delimiter reads as a comma file", () => {
        expect(DetectCsvDelimiter("SKU|QTY\nFG-A|1\n")).toBe(",");
        expect(DetectCsvDelimiter("")).toBe(",");
    });

    test("ignores a delimiter inside quotes", () => {
        expect(DetectCsvDelimiter('"A,B,C";QTY\n')).toBe(";");
        expect(DetectCsvDelimiter('"SKU;X",QTY\n')).toBe(",");
        expect(DetectCsvDelimiter('"SKU,A,B,C";QTY\n')).toBe(";");
    });

    test("ignores a delimiter that appears only on a data line", () => {
        expect(DetectCsvDelimiter("SKU,QTY\nFG-A;1;2;3\n")).toBe(",");
    });

    test("a quoted header cell with a line break keeps the header record open until the quote closes", () => {
        expect(DetectCsvDelimiter('"SKU\n",QTY\nFG-A;1;2\n')).toBe(",");
    });

    test.each(["\n", "\r\n"])("skips blank first lines with %j newlines", (newline) => {
        const csv = ["", "   ", "SKU;QTY", "FG-A;1"].join(newline);

        expect(DetectCsvDelimiter(csv)).toBe(";");
    });

    test("reads the header of a Windows-1252 file after the decode", () => {
        const buffer = Buffer.concat([Buffer.from("SKU;QTY\n"), Buffer.from([0xd1]), Buffer.from("-9;1\n")]);

        expect(DetectCsvDelimiter(DecodeCsv(buffer))).toBe(";");
    });
});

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
