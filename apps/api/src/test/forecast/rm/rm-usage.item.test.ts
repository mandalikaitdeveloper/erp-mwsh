import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { itemUsageTotal, loadItemUsageMap } from "../../../modules/application/forecast/rm/internal/rm-usage.shared.js";
import { countingTx } from "../../fixtures/counting-tx.js";
import { ITEM_PLANNING_ACTOR, itemPlanningFixture } from "./fixtures/item-planning.fixture.js";

// Item usage of the RM engine (S3b-2, docs/modules/forecast/rm-items BR23, BR24, AC27, AC28): item issuance of every
// channel plus the FG item issuance times the item recipe line, in the unit of the component item.
const PREFIX = "S3B2U-";
const CHANNEL_PREFIX = "S3B2U_CH_";
const fixture = itemPlanningFixture(PREFIX);
const NOV = { year: 2026, month: 11 };
const DEC = { year: 2026, month: 12 };

const channelIds: number[] = [];

async function issue(itemId: string, itemType: "FG" | "RM", channel: number, period: { year: number; month: number }, qty: number): Promise<void> {
    await prisma.itemIssuance.create({
        data: { item_id: itemId, item_type: itemType, channel_id: channelIds[channel] ?? 0, year: period.year, month: period.month, qty, created_by: ITEM_PLANNING_ACTOR },
    });
}

const key = (itemId: string, period: { year: number; month: number }): string => `${itemId}|${period.year}|${period.month}`;

beforeEach(async () => {
    await fixture.cleanup();
    channelIds.length = 0;
    for (const suffix of ["A", "B"]) {
        const channel = await prisma.issuanceChannel.create({
            data: { code: `${CHANNEL_PREFIX}${suffix}`, name: `S3B2U channel ${suffix}`, created_by: ITEM_PLANNING_ACTOR },
            select: { id: true },
        });
        channelIds.push(channel.id);
    }
});

afterEach(async () => {
    await fixture.cleanup();
});

describe("loadItemUsageMap", () => {
    test("AC27: an RM item usage is its issuance of every channel plus FG issuance times the recipe line", async () => {
        const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
        const fgA = await fixture.createFg({ sku: `${PREFIX}FGA` });
        await fixture.setRecipe(fgA.id, [{ componentId: r1.id, quantity: 2 }]);
        await issue(r1.id, "RM", 0, NOV, 40);
        await issue(r1.id, "RM", 1, NOV, 10);
        await issue(fgA.id, "FG", 0, NOV, 20);

        const usage = await loadItemUsageMap(prisma, [r1.id], [NOV, DEC]);

        expect(usage.get(key(r1.id, NOV))).toEqual({ issuance: 50, component_usage: 40 });
        expect(itemUsageTotal(usage.get(key(r1.id, NOV)))).toBe(90);
        expect(itemUsageTotal(usage.get(key(r1.id, DEC)))).toBe(0);
    });

    test("AC28: a flagged FG item usage is its own issuance plus its usage as a component", async () => {
        const fgC = await fixture.createFg({ sku: `${PREFIX}FGC`, planPurchase: true });
        const fgD = await fixture.createFg({ sku: `${PREFIX}FGD` });
        await fixture.setRecipe(fgD.id, [{ componentId: fgC.id, quantity: 1 }]);
        await issue(fgC.id, "FG", 0, NOV, 15);
        await issue(fgD.id, "FG", 0, NOV, 5);

        const usage = await loadItemUsageMap(prisma, [fgC.id], [NOV]);

        expect(usage.get(key(fgC.id, NOV))).toEqual({ issuance: 15, component_usage: 5 });
        expect(itemUsageTotal(usage.get(key(fgC.id, NOV)))).toBe(20);
    });

    test("converts a recipe line unit to the item unit of the component", async () => {
        const { conversionId, units } = await fixture.createConversion("kg-gr", "KG", [["KG", 1, "GR", 1000]]);
        const r2 = await fixture.createRm({ sku: `${PREFIX}R2`, unit: "KG", conversionId });
        const fg = await fixture.createFg({ sku: `${PREFIX}FGU` });
        await fixture.setRecipe(fg.id, [{ componentId: r2.id, quantity: 500, unitId: units["GR"] }]);
        await issue(fg.id, "FG", 0, NOV, 10);

        const usage = await loadItemUsageMap(prisma, [r2.id], [NOV]);

        // 10 FG × 500 GR ÷ 1000 GR per KG
        expect(itemUsageTotal(usage.get(key(r2.id, NOV)))).toBe(5);
    });

    test("multiplies by the FG size when the line uses it", async () => {
        const r = await fixture.createRm({ sku: `${PREFIX}RS` });
        const fg = await fixture.createFg({ sku: `${PREFIX}FGS`, size: 30 });
        await fixture.setRecipe(fg.id, [{ componentId: r.id, quantity: 0.5, useSizeCalc: true }]);
        await issue(fg.id, "FG", 0, NOV, 4);

        const usage = await loadItemUsageMap(prisma, [r.id], [NOV]);

        expect(itemUsageTotal(usage.get(key(r.id, NOV)))).toBe(60);
    });

    test("sums every recipe line and every channel of an item", async () => {
        const r = await fixture.createRm({ sku: `${PREFIX}RM` });
        const fg1 = await fixture.createFg({ sku: `${PREFIX}FG1` });
        const fg2 = await fixture.createFg({ sku: `${PREFIX}FG2` });
        await fixture.setRecipe(fg1.id, [{ componentId: r.id, quantity: 1 }, { componentId: r.id, quantity: 3 }]);
        await fixture.setRecipe(fg2.id, [{ componentId: r.id, quantity: 2 }]);
        await issue(fg1.id, "FG", 0, NOV, 10);
        await issue(fg1.id, "FG", 1, NOV, 5);
        await issue(fg2.id, "FG", 1, NOV, 7);

        const usage = await loadItemUsageMap(prisma, [r.id], [NOV]);

        // fg1: 15 × (1 + 3) = 60; fg2: 7 × 2 = 14
        expect(usage.get(key(r.id, NOV))).toEqual({ issuance: 0, component_usage: 74 });
    });

    test("excludes Trash items, unplanned FG items, and owners that are Trash or not ACTIVE", async () => {
        const trashRm = await fixture.createRm({ sku: `${PREFIX}RT` });
        const unplanned = await fixture.createFg({ sku: `${PREFIX}FGN`, planPurchase: false });
        const live = await fixture.createRm({ sku: `${PREFIX}RL` });
        const trashOwner = await fixture.createFg({ sku: `${PREFIX}FGT` });
        const pendingOwner = await fixture.createFg({ sku: `${PREFIX}FGP`, status: "DISCONTINUE" });
        await fixture.setRecipe(trashOwner.id, [{ componentId: live.id, quantity: 1 }]);
        await fixture.setRecipe(pendingOwner.id, [{ componentId: live.id, quantity: 1 }]);
        await prisma.item.update({ where: { id: trashRm.id }, data: { deleted_at: new Date() } });
        await prisma.item.update({ where: { id: trashOwner.id }, data: { deleted_at: new Date() } });
        await issue(trashRm.id, "RM", 0, NOV, 40);
        await issue(unplanned.id, "FG", 0, NOV, 30);
        await issue(trashOwner.id, "FG", 0, NOV, 11);
        await issue(pendingOwner.id, "FG", 0, NOV, 13);

        const usage = await loadItemUsageMap(prisma, [trashRm.id, unplanned.id, live.id], [NOV]);

        expect(usage.has(key(trashRm.id, NOV))).toBe(false);
        expect(usage.has(key(unplanned.id, NOV))).toBe(false);
        expect(usage.get(key(live.id, NOV))).toEqual({ issuance: 0, component_usage: 0 });
    });

    test("returns an empty map without a query for no items or no periods", async () => {
        let calls = 0;
        const countedDb = countingTx(prisma, () => { calls += 1; });

        expect((await loadItemUsageMap(countedDb, [], [NOV])).size).toBe(0);
        expect((await loadItemUsageMap(countedDb, ["x"], [])).size).toBe(0);
        expect(calls).toBe(0);
    });
});
