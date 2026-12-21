import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { itemForecastFixture } from "./fixtures/item-forecast.fixture.js";
import { loadLiveItemStock, loadLiveStockOfItems } from "../../modules/application/forecast/internal/forecast.stock.shared.js";

const ACTOR = "forecast.stock@test.local";

// S8 BR3 (README AC3, AC4, AC5, ADR 0023): the stock of an FG item is its live GOOD balance over the live Warehouses.
describe("loadLiveItemStock — live GOOD balance at Warehouses (BR3)", () => {
    const fixture = itemForecastFixture({ prefix: "FSTKI-" });
    beforeEach(fixture.cleanup);
    afterEach(fixture.cleanup);

    test("AC3: sums GOOD over every Warehouse and ignores outlets and RETURN", async () => {
        const item = await fixture.createFgItem({ suffix: "A" });
        const w1 = await fixture.createWarehouse("1");
        const w2 = await fixture.createWarehouse("2");
        const outlet = await fixture.createOutlet("O1");
        await fixture.setWarehouseStock(item.id, w1.id, 50);
        await fixture.setWarehouseStock(item.id, w2.id, 30);
        await fixture.setOutletStock(item.id, outlet.id, 20);
        await fixture.setWarehouseStock(item.id, w1.id, 5, "RETURN");

        const stock = await loadLiveItemStock(prisma, [item.id]);

        expect(stock.get(item.id)).toBe(80);
    });

    test("AC3: REJECT and HOLD do not count", async () => {
        const item = await fixture.createFgItem({ suffix: "B" });
        const w1 = await fixture.createWarehouse("1");
        await fixture.setWarehouseStock(item.id, w1.id, 7);
        await fixture.setWarehouseStock(item.id, w1.id, 9, "REJECT");
        await fixture.setWarehouseStock(item.id, w1.id, 11, "HOLD");

        expect((await loadLiveItemStock(prisma, [item.id])).get(item.id)).toBe(7);
    });

    test("AC4: an item without a balance row reads 0", async () => {
        const item = await fixture.createFgItem({ suffix: "C" });

        const stock = await loadLiveItemStock(prisma, [item.id]);

        expect(stock.get(item.id) ?? 0).toBe(0);
        expect((await loadLiveItemStock(prisma, [])).size).toBe(0);
    });

    test("AC5: the QC Warehouse and Dalam Perjalanan count", async () => {
        const item = await fixture.createFgItem({ suffix: "D" });
        const qc = await fixture.createWarehouse("qc", "QC_INCOMING");
        const inTransit = await fixture.createWarehouse("transit", "IN_TRANSIT");
        await fixture.setWarehouseStock(item.id, qc.id, 10);
        await fixture.setWarehouseStock(item.id, inTransit.id, 4);

        expect((await loadLiveItemStock(prisma, [item.id])).get(item.id)).toBe(14);
    });

    test("a Warehouse in Trash does not count, and each item reads its own balance", async () => {
        const first = await fixture.createFgItem({ suffix: "E1" });
        const second = await fixture.createFgItem({ suffix: "E2" });
        const live = await fixture.createWarehouse("live");
        const trashed = await fixture.createWarehouse("trashed", "STANDARD", true);
        await fixture.setWarehouseStock(first.id, live.id, 3);
        await fixture.setWarehouseStock(first.id, trashed.id, 100);
        await fixture.setWarehouseStock(second.id, live.id, 8);

        const stock = await loadLiveItemStock(prisma, [first.id, second.id]);

        expect(Object.fromEntries(stock)).toEqual({ [first.id]: 3, [second.id]: 8 });
    });
});

// S3b-1 BR8 (AC10, AC11): the stock of any item (RM or FG) is its live GOOD balance over the live Warehouses.
describe("loadLiveStockOfItems — live GOOD balance of RM and FG items (BR8)", () => {
    const fixture = itemForecastFixture({ prefix: "FSTKA-" });
    const cleanupAll = async () => {
        await fixture.cleanup();
        await prisma.itemCategory.deleteMany({ where: { slug: "fstka-rm" } });
        await prisma.unit.deleteMany({ where: { slug: "fstka-kg" } });
    };
    beforeEach(cleanupAll);
    afterEach(cleanupAll);

    async function createRmItem(suffix: string) {
        const category = await prisma.itemCategory.upsert({ where: { slug: "fstka-rm" }, create: { slug: "fstka-rm", name: "FSTKA RM" }, update: {} });
        const unit = await prisma.unit.upsert({ where: { slug: "fstka-kg" }, create: { slug: "fstka-kg", name: "FSTKA KG" }, update: {} });
        return prisma.item.create({
            data: { sku: `FSTKA-${suffix}`, type: "RM", name: `RM ${suffix}`, category_id: category.id, unit_id: unit.id, updated_by: ACTOR },
            select: { id: true },
        });
    }

    const balance = (itemId: string, warehouseId: string, qty: number, condition: "GOOD" | "HOLD" | "REJECT") =>
        prisma.itemStockBalance.create({ data: { item_id: itemId, item_type: "RM", warehouse_id: warehouseId, stock_condition: condition, qty } });

    test("AC10 (BR16): R1 = GOOD 50 + GOOD 20 at QC + HOLD 7 at QC + GOOD 3 in transit = 80; REJECT does not count", async () => {
        const r1 = await createRmItem("R1");
        const w1 = await fixture.createWarehouse("1");
        const qc = await fixture.createWarehouse("qc", "QC_INCOMING");
        const inTransit = await fixture.createWarehouse("transit", "IN_TRANSIT");
        await balance(r1.id, w1.id, 50, "GOOD");
        await balance(r1.id, qc.id, 20, "GOOD");
        await balance(r1.id, qc.id, 7, "HOLD");
        await balance(r1.id, inTransit.id, 3, "GOOD");
        await balance(r1.id, w1.id, 4, "REJECT");

        expect((await loadLiveStockOfItems(prisma, [r1.id])).get(r1.id)).toBe(80);
    });

    test("AC14 (BR16): GOOD 40 in the main warehouse + HOLD 60 in the QC Warehouse = 100; REJECT 5 and HOLD 7 outside the QC Warehouse do not count", async () => {
        const r1 = await createRmItem("R14");
        const w1 = await fixture.createWarehouse("1");
        const w2 = await fixture.createWarehouse("2");
        const qc = await fixture.createWarehouse("qc", "QC_INCOMING");
        await balance(r1.id, w1.id, 40, "GOOD");
        await balance(r1.id, qc.id, 60, "HOLD");
        await balance(r1.id, qc.id, 5, "REJECT");
        await balance(r1.id, w2.id, 7, "HOLD");

        expect((await loadLiveStockOfItems(prisma, [r1.id])).get(r1.id)).toBe(100);
    });

    test("AC11: an item without a balance row has no entry; empty input reads nothing; FG and RM read in one call", async () => {
        const r1 = await createRmItem("R2");
        const fg = await fixture.createFgItem({ suffix: "F1" });
        const w1 = await fixture.createWarehouse("1");
        await fixture.setWarehouseStock(fg.id, w1.id, 6);

        const stock = await loadLiveStockOfItems(prisma, [r1.id, fg.id]);

        expect(stock.get(r1.id) ?? 0).toBe(0);
        expect(stock.get(fg.id)).toBe(6);
        expect((await loadLiveStockOfItems(prisma, [])).size).toBe(0);
    });
});
