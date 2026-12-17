import { describe, expect, test } from "bun:test";
import { parseMappingFile } from "../../../../scripts/item-migration/mapping-file.js";

const HEADER = "KIND,SOURCE_TYPE,SOURCE_CODE,VALUE";
const file = (...lines: string[]): Buffer => Buffer.from(lines.join("\n"), "utf8");

describe("parseMappingFile", () => {
    test("reads every kind with its physical line number", () => {
        const result = parseMappingFile(file(
            HEADER,
            "SKU,RM,A10M-GOR,A10M-GOR-AT",
            "STATUS,FG,NEW-50,ACTIVE",
            "PREFERRED_SUPPLIER,RM,ALK-96,SUP-1",
            "DROP_SUPPLIER,RM,ALK-96,SUP-2",
        ));

        expect(result.refusals).toEqual([]);
        expect(result.rows).toEqual([
            { line: 2, kind: "SKU", source_type: "RM", source_code: "A10M-GOR", value: "A10M-GOR-AT" },
            { line: 3, kind: "STATUS", source_type: "FG", source_code: "NEW-50", value: "ACTIVE" },
            { line: 4, kind: "PREFERRED_SUPPLIER", source_type: "RM", source_code: "ALK-96", value: "SUP-1" },
            { line: 5, kind: "DROP_SUPPLIER", source_type: "RM", source_code: "ALK-96", value: "SUP-2" },
        ]);
    });

    test("reads a semicolon file (ADR 0024 delimiter detection) and keeps physical lines across blank lines", () => {
        const result = parseMappingFile(file("KIND;SOURCE_TYPE;SOURCE_CODE;VALUE", "", "SKU;RM;id:0b6f;BTL-NEW"));

        expect(result.refusals).toEqual([]);
        expect(result.rows).toEqual([{ line: 3, kind: "SKU", source_type: "RM", source_code: "id:0b6f", value: "BTL-NEW" }]);
    });

    test("a wrong header is refused at its line and no row is read", () => {
        const result = parseMappingFile(file("KIND,TYPE,CODE,VALUE", "SKU,RM,A,B"));

        expect(result.rows).toEqual([]);
        expect(result.refusals).toEqual([{ line: 1, reason: expect.stringContaining("KIND,SOURCE_TYPE,SOURCE_CODE,VALUE") }]);
    });

    test("AB3: a cell that starts with a formula character is refused with its line number", () => {
        const result = parseMappingFile(file(
            HEADER,
            "SKU,RM,A10M-GOR,=HYPERLINK(1)",
            "SKU,RM,B,+X",
            "SKU,RM,C,-X",
            "SKU,RM,D,@X",
            "SKU,RM,E,'X",
            "SKU,RM,F,\t=X",
            "SKU,RM,=G,OK-SKU",
            "SKU,RM,H,OK-H",
        ));

        expect(result.refusals.map((refusal) => refusal.line)).toEqual([2, 3, 4, 5, 6, 7, 8]);
        expect(result.rows.map((row) => row.line)).toEqual([9]);
    });

    test("refuses an unknown kind, an unknown source type, an empty cell, and STATUS for an RM", () => {
        const result = parseMappingFile(file(
            HEADER,
            "RENAME,RM,A,B",
            "SKU,XX,A,B",
            "SKU,RM,,B",
            "SKU,RM,A,",
            "STATUS,RM,A,ACTIVE",
            "STATUS,FG,A,FAVOURITE",
            "STATUS,FG,A,PENDING",
        ));

        expect(result.rows).toEqual([]);
        expect(result.refusals.map((refusal) => refusal.line)).toEqual([2, 3, 4, 5, 6, 7, 8]);
    });

    test("refuses a row with the wrong number of cells", () => {
        const result = parseMappingFile(file(HEADER, "SKU,RM,A", "SKU,RM,A,B,C"));

        expect(result.refusals.map((refusal) => refusal.line)).toEqual([2, 3]);
    });

    test("refuses a repeated row for the same source and kind at its own line", () => {
        const result = parseMappingFile(file(HEADER, "SKU,RM,A,X1", "SKU,RM,A,X2", "DROP_SUPPLIER,RM,A,S1", "DROP_SUPPLIER,RM,A,S2"));

        expect(result.refusals).toEqual([{ line: 3, reason: expect.stringContaining("ganda") }]);
        expect(result.rows.map((row) => row.line)).toEqual([2, 4, 5]);
    });

    test("an empty file and a broken CSV are refused at line 1", () => {
        expect(parseMappingFile(Buffer.alloc(0)).refusals).toEqual([{ line: 1, reason: expect.any(String) }]);
        expect(parseMappingFile(file(HEADER, 'SKU,RM,"A,B')).refusals).toEqual([{ line: 1, reason: expect.stringContaining("CSV") }]);
    });
});
