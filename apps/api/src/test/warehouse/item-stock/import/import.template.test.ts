import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { ITEM_STOCK_IMPORT_TEMPLATE_MAX_ROWS } from "@erp/shared/warehouse/item-stock/import/import.schema";
import prisma from "../../../../config/prisma.js";
import { buildImportTemplate } from "../../../../modules/application/warehouse/item-stock/import/import.service.js";
import { cleanupItemStock, newItem, trashItem } from "../stock.fixture.js";
import { seedBulkFgItemsToLiveTotal, seedItems } from "./import.fixture.js";

// Item stock import template (AC64, AC87; BR41, A20, S18). The template lists the live items of one type, sorted
// by SKU, with an empty QTY. More than 10,000 live items answer IMPORT_TEMPLATE_TOO_LARGE before any row is read.

const P = "ist-";
const OUTSIDE = "outside-ist-";
const BOM = "﻿";

const linesOf = (file: Buffer): string[] => file.toString("utf8").replace(BOM, "").split("\r\n");

describe("buildImportTemplate (AC64)", () => {
    beforeEach(() => cleanupItemStock(P));
    afterAll(() => cleanupItemStock(P));

    test("lists the live items of the type with an empty QTY, no Trash item and no item of the other type", async () => {
        await seedItems(P, "FG", ["GOR-30", "KTB-OTB", "NEW-1"]);
        const trashed = await newItem("FG", `${P}X-01`, "X-01");
        await trashItem(trashed);
        await newItem("RM", `${P}FO-AAA`, "FO-AAA");

        const file = await buildImportTemplate("FG");

        expect(file.toString("utf8").startsWith(BOM)).toBe(true);
        expect(file.toString("utf8").endsWith("\r\n")).toBe(true);
        expect(linesOf(file).filter((line) => line === "SKU,QTY" || line.startsWith(P))).toEqual([
            "SKU,QTY",
            `${P}GOR-30,`,
            `${P}KTB-OTB,`,
            `${P}NEW-1,`,
        ]);
        expect(file.toString("utf8")).not.toContain(`${P}X-01`);
        expect(file.toString("utf8")).not.toContain(`${P}FO-AAA`);
    });

    test("the RM template lists the RM items only", async () => {
        await seedItems(P, "RM", ["FO-AAA"]);
        await newItem("FG", `${P}GOR-30`, "GOR-30");

        const file = await buildImportTemplate("RM");

        expect(linesOf(file).filter((line) => line.startsWith(P))).toEqual([`${P}FO-AAA,`]);
    });

    test("holds no formula cell: a SKU that starts like a formula gets an apostrophe", async () => {
        await seedItems(P, "FG", ["GOR-30"]);
        await newItem("FG", `${P}tpl-formula`, "Tpl formula");
        // The item schema refuses a formula SKU, so write the row as legacy data would hold it.
        await prisma.item.update({ where: { sku: `${P}tpl-formula` }, data: { sku: "=SUM(A1)" } });
        try {
            const cells = linesOf(await buildImportTemplate("FG")).map((line) => line.split(",")[0]!);

            expect(cells).not.toContain("=SUM(A1)");
            expect(cells).toContain("'=SUM(A1)");
        } finally {
            await prisma.item.update({ where: { sku: "=SUM(A1)" }, data: { sku: `${P}tpl-formula` } });
        }
    });
});

describe("buildImportTemplate: cap (AC87, S18)", () => {
    beforeEach(async () => {
        await cleanupItemStock(P);
        await cleanupItemStock(OUTSIDE);
    });
    afterAll(async () => {
        await cleanupItemStock(P);
        await cleanupItemStock(OUTSIDE);
    });

    test("10,000 live items give a file of 10,000 rows", async () => {
        await newItem("FG", `${OUTSIDE}existing-ok`, "Existing live FG outside import fixture");
        await seedBulkFgItemsToLiveTotal(P, "ok", ITEM_STOCK_IMPORT_TEMPLATE_MAX_ROWS);

        const file = await buildImportTemplate("FG");

        const lines = linesOf(file);
        expect(await prisma.item.count({ where: { type: "FG", deleted_at: null } })).toBe(ITEM_STOCK_IMPORT_TEMPLATE_MAX_ROWS);
        expect(lines[0]).toBe("SKU,QTY");
        expect(lines.filter((line) => line !== "" && line !== "SKU,QTY")).toHaveLength(ITEM_STOCK_IMPORT_TEMPLATE_MAX_ROWS);
    }, 60_000);

    test("10,001 live items answer IMPORT_TEMPLATE_TOO_LARGE and make no file", async () => {
        await newItem("FG", `${OUTSIDE}existing-big`, "Existing live FG outside import fixture");
        await seedBulkFgItemsToLiveTotal(P, "big", ITEM_STOCK_IMPORT_TEMPLATE_MAX_ROWS + 1);

        await expect(buildImportTemplate("FG")).rejects.toMatchObject({
            statusCode: 400,
            code: "IMPORT_TEMPLATE_TOO_LARGE",
            message: "Template tidak bisa dibuat: item aktif lebih dari 10.000.",
        });
        expect(await prisma.item.count({ where: { type: "FG", deleted_at: null } })).toBe(ITEM_STOCK_IMPORT_TEMPLATE_MAX_ROWS + 1);
    }, 60_000);
});
