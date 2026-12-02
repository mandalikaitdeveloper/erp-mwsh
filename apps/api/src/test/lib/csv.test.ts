import { describe, expect, test } from "bun:test";
import { parse } from "csv-parse/sync";
import { BadRequestError } from "../../lib/errors.js";
import { DecodeCsv, DetectCsvDelimiter, ParseCSV, TrackCsvSourceRows } from "../../lib/csv.js";

function captureError(run: () => unknown): unknown {
    try {
        run();
    } catch (error) {
        return error;
    }
    throw new Error("expected the call to throw");
}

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

    test("reads a semicolon header and its data row as columns", () => {
        const rows = ParseCSV(Buffer.from("CODE;NAME;GENDER;SIZE\nA001;Kopi;UNISEX;100"));

        expect(rows).toEqual([["CODE", "NAME", "GENDER", "SIZE"], ["A001", "Kopi", "UNISEX", "100"]]);
    });

    test("reads a comma header and its data row as columns", () => {
        const rows = ParseCSV(Buffer.from("CODE,NAME,GENDER,SIZE\nA001,Kopi,UNISEX,100"));

        expect(rows).toEqual([["CODE", "NAME", "GENDER", "SIZE"], ["A001", "Kopi", "UNISEX", "100"]]);
    });

    test("keeps an unquoted comma inside a semicolon file as text", () => {
        const rows = ParseCSV(Buffer.from("CODE;NAME\nA001;Kopi, Susu"));

        expect(rows[1]).toEqual(["A001", "Kopi, Susu"]);
    });

    test("reads a Windows-1252 byte 0xD1 as Ñ", () => {
        const buffer = Buffer.concat([Buffer.from("CODE;NAME\nA001;Kopi "), Buffer.from([0xd1])]);

        expect(ParseCSV(buffer)[1]).toEqual(["A001", "Kopi Ñ"]);
    });

    test("reads a UTF-8 file with BOM and leaves no BOM in the first header", () => {
        const buffer = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("CODE;NAME\nA001;Kopi Ñ", "utf8")]);
        const rows = ParseCSV(buffer);

        expect(rows[0]?.[0]).toBe("CODE");
        expect(rows[1]).toEqual(["A001", "Kopi Ñ"]);
    });

    test("keeps a quoted multiline header cell in one header record", () => {
        const rows = ParseCSV(Buffer.from('"CODE\nLINE,X";NAME\nA001;Kopi'));

        expect(rows).toEqual([["CODE\nLINE,X", "NAME"], ["A001", "Kopi"]]);
    });

    test("skips empty and space-only lines before the header and keeps source rows", () => {
        const sourceRows: number[] = [];
        const rows = ParseCSV(Buffer.from("\n  \r\n\nCODE;NAME\nA001;Kopi"),
            (_cells, sourceRow) => sourceRows.push(sourceRow));

        expect(rows).toEqual([["CODE", "NAME"], ["A001", "Kopi"]]);
        expect(sourceRows).toEqual([4, 5]);
    });

    test("picks the comma when the header has one comma and one semicolon", () => {
        const rows = ParseCSV(Buffer.from("CODE,NAME;SIZE\nA001,Kopi;100"));

        expect(rows).toEqual([["CODE", "NAME;SIZE"], ["A001", "Kopi;100"]]);
    });

    test("refuses a Windows-1252 record of 40,000 euro signs as a 400 error", () => {
        const buffer = Buffer.concat([Buffer.from("CODE;NAME\nA001;"), Buffer.alloc(40_000, 0x80)]);
        const error = captureError(() => ParseCSV(buffer));

        expect(error).toBeInstanceOf(BadRequestError);
        expect(error).toMatchObject({ statusCode: 400, code: "INVALID_CSV_FORMAT" });
    });

    test("refuses a row with more columns than the header as a 400 error", () => {
        const error = captureError(() => ParseCSV(Buffer.from("CODE,NAME\nA001,Kopi,EXTRA")));

        expect(error).toBeInstanceOf(BadRequestError);
        expect(error).toMatchObject({ statusCode: 400, code: "INVALID_CSV_FORMAT" });
    });
});

describe("TrackCsvSourceRows", () => {
    test("returns the physical start line of each record across blank lines, CRLF, and a quoted multiline record", () => {
        const buffer = Buffer.from('SKU,ONLINE\r\n\r\nFG-A,5\r\n\r\n"FG\nB",6\r\nFG-C,7');
        const sourceRowOf = TrackCsvSourceRows(buffer);
        const sourceRows: number[] = [];
        parse(buffer, {
            skip_empty_lines: true,
            on_record: (cells: string[], info) => {
                sourceRows.push(sourceRowOf(info));
                return cells;
            },
        });

        expect(sourceRows).toEqual([1, 3, 5, 7]);
    });
});

describe("DecodeCsv and DetectCsvDelimiter", () => {
    test("decodes UTF-16LE with BOM and removes the BOM", () => {
        const buffer = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("CODE;NAME", "utf16le")]);

        expect(DecodeCsv(buffer)).toBe("CODE;NAME");
    });

    test("decodes invalid UTF-8 as Windows-1252", () => {
        expect(DecodeCsv(Buffer.from([0x4b, 0x6f, 0x70, 0x69, 0x20, 0xd1]))).toBe("Kopi Ñ");
    });

    test("ignores separators inside quoted header cells", () => {
        expect(DetectCsvDelimiter('"A;B",C\nX,Y')).toBe(",");
        expect(DetectCsvDelimiter('"A,B";C;D\nX;Y;Z')).toBe(";");
    });
});
