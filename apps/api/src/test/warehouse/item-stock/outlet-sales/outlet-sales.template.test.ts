import { describe, expect, test } from "bun:test";
import { buildSalesImportTemplate } from "../../../../modules/application/warehouse/item-stock/outlet-sales/outlet-sales.service.js";

// S7g template (A38; BR88): the header `OUTLET,SKU,QTY` and no row. The outlet × SKU product is too large for a filled template.
// The route tests (outlet-sales.routes.test.ts) own the headers and the permission cases.

const BOM = "﻿";

describe("buildSalesImportTemplate (A38)", () => {
    test("the file is a BOM, the header OUTLET,SKU,QTY, and one line end: no data row", () => {
        const text = buildSalesImportTemplate().toString("utf8");

        expect(text).toBe(`${BOM}OUTLET,SKU,QTY\r\n`);
    });

    test("it reads no database row: two builds give the same bytes", () => {
        expect(buildSalesImportTemplate().equals(buildSalesImportTemplate())).toBe(true);
    });
});
