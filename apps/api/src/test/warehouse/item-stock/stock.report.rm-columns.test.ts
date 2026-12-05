import { describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as stockService from "../../../modules/application/warehouse/item-stock/stock/stock.service.js";

// E-F1 (code review r1, S7e BR75): the FG-only report columns are refused for an RM report with 400. The check runs in the
// service before the snapshot opens, so no query starts for a refused request.

const FG_ONLY_COLUMNS = ["reject_reserved_qty", "return_qty", "return_reserved_qty"] as const;

describe("RM stock report refuses the FG-only columns (BR75, H06)", () => {
    for (const column of FG_ONLY_COLUMNS) {
        test(`reportDaftar RM with ${column} answers 400 and opens no query`, async () => {
            const transaction = spyOn(prisma, "$transaction");
            try {
                await expect(stockService.reportDaftar("RM", { columns: ["sku", column] })).rejects.toMatchObject({
                    statusCode: 400,
                    code: "STOCK_REPORT_COLUMN_INVALID",
                });
                expect(transaction).not.toHaveBeenCalled();
            } finally {
                transaction.mockRestore();
            }
        });
    }

    test("reportDaftar RM with the RM columns still answers a table", async () => {
        const table = await stockService.reportDaftar("RM", { columns: ["sku", "reject_qty"] });

        expect(table.columns.map((column) => column.key)).toEqual(["sku", "reject_qty"]);
    });
});
