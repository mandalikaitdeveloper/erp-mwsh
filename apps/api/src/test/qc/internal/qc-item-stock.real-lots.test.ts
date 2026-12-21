import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { StockCondition } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { postQcLotStock, postQcReceiptRows } from "../../../modules/application/qc/internal/qc-item-stock.shared.js";
import { cleanupRealQcLots, seedRealQcLot, type RealQcLot } from "./qc-lot.fixture.js";

// T6a: the adapter on REAL QC lots, without a stub of `qCLot.findMany` (the stubbed cases are in `qc-item-stock.shared.test.ts`). A receipt
// and a decision of one lot post through the adapter; the item_stocks of Gudang QC show HOLD, GOOD, and REJECT (BR2, AC6, AC12).
const TX = { maxWait: 20_000, timeout: 30_000 };
const ACTOR = "qc-real-lots-test@test.local";
const context = { actor: ACTOR, reason: "qc real lots test" };

const balance = async (lot: RealQcLot, condition: StockCondition): Promise<string> =>
    (await prisma.itemStockBalance.findFirst({ where: { item_id: lot.item_id, warehouse_id: lot.qc_warehouse_id, stock_condition: condition } }))?.qty.toFixed() ?? "0";

beforeEach(cleanupRealQcLots);
afterEach(cleanupRealQcLots);
afterAll(cleanupRealQcLots);

describe("the adapter on real QC lots (T6a, BR2)", () => {
    test("a receipt posts HOLD at Gudang QC, then a decision moves it to GOOD and REJECT", async () => {
        const lot = await seedRealQcLot({ qty: 100 });
        const receipt = await prisma.$transaction((tx) => postQcReceiptRows(tx, [{ lot_id: lot.lot_id, warehouse_id: lot.qc_warehouse_id, stock_condition: "HOLD", delta: 100 }], context), TX);
        expect(receipt).toHaveLength(1);
        expect(receipt[0]!.movements).toHaveLength(1);
        expect(await balance(lot, "HOLD")).toBe("100");

        // The decision row of #995 (BR2): HOLD -(good + reject), GOOD +, REJECT + at Gudang QC, one group.
        const decision = await prisma.$transaction((tx) => postQcLotStock(tx, [
            { lot_id: lot.lot_id, warehouse_id: lot.qc_warehouse_id, stock_condition: "HOLD", delta: -100 },
            { lot_id: lot.lot_id, warehouse_id: lot.qc_warehouse_id, stock_condition: "GOOD", delta: 70 },
            { lot_id: lot.lot_id, warehouse_id: lot.qc_warehouse_id, stock_condition: "REJECT", delta: 30 },
        ], context), TX);

        expect(decision.movements).toHaveLength(3);
        expect(await balance(lot, "HOLD")).toBe("0");
        expect(await balance(lot, "GOOD")).toBe("70");
        expect(await balance(lot, "REJECT")).toBe("30");
        // The receipt row and the decision are two groups: one movement for the receipt, three for the decision.
        expect(await prisma.itemStockMovement.count({ where: { item_id: lot.item_id } })).toBe(4);
        expect(new Set((await prisma.itemStockMovement.findMany({ where: { item_id: lot.item_id }, select: { posting_group_id: true } })).map((row) => row.posting_group_id)).size).toBe(2);
    });

    test("posts the quantity of a lot in the item unit by the frozen factor of its PO line", async () => {
        const lot = await seedRealQcLot({ qty: 2, ratio: 12 });
        await prisma.$transaction((tx) => postQcReceiptRows(tx, [{ lot_id: lot.lot_id, warehouse_id: lot.qc_warehouse_id, stock_condition: "HOLD", delta: 2 }], context), TX);
        expect(await balance(lot, "HOLD")).toBe("24");
    });
});
