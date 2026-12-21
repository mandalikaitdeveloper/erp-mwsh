import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { QueryForecastRmSchema } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { QueryItemStockSchema } from "@erp/shared/warehouse/stock/stock/stock.schema";
import prisma from "../../../config/prisma.js";
import { getForecastRm } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import { loadLiveStockOfItems } from "../../../modules/application/forecast/internal/forecast.stock.shared.js";
import * as stockService from "../../../modules/application/warehouse/stock/stock.service.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { itemBalance } from "../../fixtures/transfer.js";
import { cleanupPenyerahan, receiveAll, seedWaitingLot, sendOver } from "../../qc/penyerahan/penyerahan.fixture.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";

// S4-2b T19, AC48 (BR37): GOOD of an item at the QC Warehouse Q counts in the total stock of RM Recommendation, shows no "Di QC"
// field, and is never Tersedia in the item stock list. A sent and received `Penyerahan` moves GOOD between Q and the main holder and
// keeps the total. The second case runs main's Penyerahan service (send, receive) on a lot of the item fixture (T8).

describe("AC48: GOOD at Q counts as stock in RM Recommendation and is never Tersedia (BR37)", () => {
    const planning = itemPlanningFixture("OPQC-");
    beforeEach(async () => {
        await planning.cleanup();
        await planning.pinSetting();
    });
    afterEach(async () => {
        await planning.cleanup();
        await planning.restoreSetting();
    });

    test("AC48: GOOD 1,500 at Q only gives stock 1,500 on the Recommendation row, no Di QC field, and Tersedia 0 in the stock list", async () => {
        const conversion = await planning.createConversion("SHR", "PCS", [["PCS", 500, "ROLL", 1]]);
        const shr = await planning.createRm({ sku: "OPQC-SHR-10", unit: "PCS", conversionId: conversion.conversionId });
        const fg = await planning.createFg({ sku: "OPQC-A" });
        await planning.setRecipe(fg.id, [{ componentId: shr.id, quantity: 1 }]);
        await planning.setForecast(fg.id, 1, 2027, { base: 10 });
        const qc = await ensureQcWarehouse();
        await prisma.itemStockBalance.create({ data: { item_id: shr.id, item_type: "RM", warehouse_id: qc.id, stock_condition: "GOOD", qty: 1500 } });
        const query = QueryForecastRmSchema.parse({ start_month: "1", start_year: "2027", horizon: "1", take: "500" });

        const row = (await getForecastRm(prisma, query)).items.find((item) => item.sku === "OPQC-SHR-10");
        const stock = await stockService.list("RM", QueryItemStockSchema.parse({ search: "OPQC-SHR-10" }));
        const listed = stock.items.find((item) => item.sku === "OPQC-SHR-10");

        expect(row?.current_stock).toBe(1500);
        expect(Object.keys(row ?? {}).filter((key) => /qc/i.test(key))).toEqual([]);
        expect(listed).toMatchObject({ good_qty: 1500, good_available_qty: 0 });
    });
});

describe("AC48: a submitted Penyerahan keeps the total stock (BR37, BR38)", () => {
    beforeEach(cleanupPenyerahan);
    afterEach(cleanupPenyerahan);

    test("AC48: after a decision with no REJECT and a Penyerahan of 2 ROLL to W1, the stock stays 1,500 (1,000 at W1, 500 at Q)", async () => {
        // T8 (N5): the lot comes from the item fixture (decision at lot and ledger level), the Penyerahan from main's service: QC sends
        // (the quantity is reserved at Q), then the warehouse receives, and the stock moves.
        const lot = await seedWaitingLot({ qty: 3, good: 3, ratio: 500 });
        const itemId = lot.item_id;
        expect((await loadLiveStockOfItems(prisma, [itemId])).get(itemId)).toBe(1500);
        expect((await itemBalance(itemId, lot.qc_warehouse_id, "GOOD")).qty).toBe(1500);

        const sent = await sendOver([{ lot, qty: 2 }]);
        expect((await loadLiveStockOfItems(prisma, [itemId])).get(itemId)).toBe(1500);
        await receiveAll(sent.slug);

        expect((await itemBalance(itemId, lot.destination.id, "GOOD")).qty).toBe(1000);
        expect((await itemBalance(itemId, lot.qc_warehouse_id, "GOOD")).qty).toBe(500);
        expect((await loadLiveStockOfItems(prisma, [itemId])).get(itemId)).toBe(1500);
    });
});
