import { test, expect, describe, beforeEach, afterAll } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { fx } from "../../../forecast/rm/rm-item.fixture.js";
import { resetDatabase } from "../../../setup.js";
import * as builderService from "../../../../modules/application/inventory/fg/builder/builder.service.js";
import { fetchBomSalesMap } from "../../../../modules/application/forecast/rm/internal/rm-forecast.bom.shared.js";
import { findEligibleRmsForRun } from "../../../../modules/application/forecast/rm/internal/rm-forecast.run.shared.js";

const ACTOR = "tester@example.com";
const baseFG = {
    sku: "FG_PX_100",
    name: "Parfum X 100ml",
    size: 100,
    gender: "UNISEX" as const,
    status: "ACTIVE" as const,
    unit: "PCS",
};

beforeEach(async () => {
    await resetDatabase();
});

// Writes prefix-less master data; other suites assume items is empty between files, so leave nothing behind.
afterAll(async () => {
    await resetDatabase();
});

// Item master (IM2, IM13): the builder makes an FG item. The RM role is added to the same item afterwards,
// so the item is both an FG and an RM. It sells itself: its own issuance is its RM usage, with multiplier 1.
const buildDualItem = async () => {
    await builderService.create({ fg: baseFG }, ACTOR);
    const fg = await prisma.item.findUniqueOrThrow({ where: { sku: baseFG.sku } });
    await prisma.rawMaterialDetail.create({ data: { item_id: fg.id } });
    return fg;
};

describe("a dual-role item participates in RM forecasting", () => {
    test("its own FG issuance of 50 is an RM usage of 50 (line multiplier 1)", async () => {
        const fg = await buildDualItem();
        const channel = await prisma.issuanceChannel.create({
            data: { code: "BOM-B-1", name: "BOM Builder CH", created_by: ACTOR },
        });
        await fx.fGIssuance.create({
            data: { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 1, qty: 50, created_by: ACTOR },
        });

        const map = await fetchBomSalesMap(prisma, [fg.id], [{ year: 2026, month: 1 }]);
        expect(map.get(`${fg.id}|2026|1`)).toBe(50);
    });

    test("a stored recipe line of the item on itself adds nothing: no sale counts twice (IM14)", async () => {
        const fg = await buildDualItem();
        const channel = await prisma.issuanceChannel.create({
            data: { code: "BOM-B-2", name: "BOM Builder CH", created_by: ACTOR },
        });
        await fx.fGIssuance.create({
            data: { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 1, qty: 50, created_by: ACTOR },
        });
        await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ACTOR } });
        await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: fg.id, quantity: 2 } });

        const map = await fetchBomSalesMap(prisma, [fg.id], [{ year: 2026, month: 1 }]);
        expect(map.get(`${fg.id}|2026|1`)).toBe(50);
    });

    test("an FG item without the RM role is not an RM candidate of the forecast run, a dual-role item is", async () => {
        await builderService.create({ fg: baseFG }, ACTOR);
        const fg = await prisma.item.findUniqueOrThrow({ where: { sku: baseFG.sku } });
        expect((await findEligibleRmsForRun(prisma, undefined)).rms.map((r) => r.id)).not.toContain(fg.id);

        await prisma.rawMaterialDetail.create({ data: { item_id: fg.id } });
        expect((await findEligibleRmsForRun(prisma, undefined)).rms.map((r) => r.id)).toContain(fg.id);
    });
});
