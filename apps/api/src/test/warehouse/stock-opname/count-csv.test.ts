import { describe, expect, test } from "bun:test";
import { buildCountTemplate, parseCountCsv } from "../../../modules/application/warehouse/stock-opname/count/count-csv.utils.js";

const csv = (text: string) => Buffer.from(text, "utf8");
const utf16leCsv = (text: string) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]);
const legacyHeader = "code,name,entity_type,counted_qty";
const legacyHeaderWithId = `${legacyHeader},item_id`;

describe("Stock Opname count CSV parser", () => {
    test("parses the SKU header and preserves leading zeroes", () => {
        expect(parseCountCsv(csv("sku,counted_qty\r\n000042,5\r\n"))).toEqual([
            { line: 2, format: "sku", sku: "000042", code: "000042", entity_type: "", counted_qty: "5", item_id: "" },
        ]);
    });

    test("accepts a genuine UTF-8 BOM before the SKU header", () => {
        expect(parseCountCsv(csv(`\uFEFFsku,counted_qty\r\nFG-001,3\r\n`))).toMatchObject([
            { format: "sku", sku: "FG-001", counted_qty: "3" },
        ]);
    });

    test("accepts one literal UTF-8 BOM prefix before the first SKU header", () => {
        expect(parseCountCsv(csv(`\u00ef\u00bb\u00bfsku,counted_qty\r\nFG-001,3\r\n`))).toMatchObject([
            { format: "sku", sku: "FG-001", counted_qty: "3" },
        ]);
    });

    test("accepts a UTF-16LE BOM before the SKU header", () => {
        expect(parseCountCsv(utf16leCsv("sku,counted_qty\r\nFG-001,3\r\n"))).toMatchObject([
            { format: "sku", sku: "FG-001", counted_qty: "3" },
        ]);
    });

    test("parses semicolon records and preserves a SKU with leading zeroes", () => {
        expect(parseCountCsv(csv("sku;counted_qty\r\n000123;2,5\r\n"))).toEqual([
            { line: 2, format: "sku", sku: "000123", code: "000123", entity_type: "", counted_qty: "2,5", item_id: "" },
        ]);
    });

    test("continues to parse the four-column legacy format", () => {
        expect(parseCountCsv(csv(`${legacyHeader}\r\nFG-001,Barang,FG,3\r\n`))).toEqual([
            { line: 2, format: "legacy", sku: "FG-001", code: "FG-001", entity_type: "FG", counted_qty: "3", item_id: "" },
        ]);
    });

    test("continues to parse the five-column legacy format", () => {
        expect(parseCountCsv(csv(`${legacyHeaderWithId}\r\nFG-001,Barang,FG,3,00000000-0000-4000-8000-000000000001\r\n`))).toEqual([
            { line: 2, format: "legacy", sku: "FG-001", code: "FG-001", entity_type: "FG", counted_qty: "3", item_id: "00000000-0000-4000-8000-000000000001" },
        ]);
    });

    test("preserves the literal BOM fix for a legacy header", () => {
        expect(parseCountCsv(csv(`\u00ef\u00bb\u00bf${legacyHeader}\r\nFG-001,Barang,FG,3\r\n`))).toMatchObject([
            { format: "legacy", code: "FG-001" },
        ]);
    });

    test("rejects a literal BOM prefix in a later header cell and malformed headers", () => {
        expect(() => parseCountCsv(csv("sku,\u00ef\u00bb\u00bfcounted_qty\r\nFG-001,3"))).toThrow();
        expect(() => parseCountCsv(csv("sku,qty\r\nFG-001,3"))).toThrow();
    });

    test("round-trips formula-leading and apostrophe-leading SKUs safely", () => {
        const template = buildCountTemplate([{ sku: "=SUM(1,2)" }, { sku: "'000042" }]);

        expect(template.toString("utf8")).toStartWith("\uFEFFsku,counted_qty\r\n");
        expect(parseCountCsv(template)).toEqual([
            { line: 2, format: "sku", sku: "=SUM(1,2)", code: "=SUM(1,2)", entity_type: "", counted_qty: "", item_id: "" },
            { line: 3, format: "sku", sku: "'000042", code: "'000042", entity_type: "", counted_qty: "", item_id: "" },
        ]);
    });
});
