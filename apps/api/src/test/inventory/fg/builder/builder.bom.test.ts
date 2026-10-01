import { test, expect, describe, beforeEach, afterAll } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { resetDatabase } from "../../../setup.js";
import * as builderService from "../../../../modules/application/inventory/fg/builder/builder.service.js";
import { fetchBomSalesMap } from "../../../../modules/application/forecast/rm/internal/rm-forecast.bom.shared.js";
import { findEligibleRmsForRun } from "../../../../modules/application/forecast/rm/internal/rm-forecast.run.shared.js";

const ACTOR = "tester@example.com";
const baseFG = {
    code: "FG_PX_100",
    name: "Parfum X 100ml",
    size: 100,
    gender: "UNISEX" as const,
    status: "ACTIVE" as const,
    unit: "PCS",
};

beforeEach(async () => {
    await resetDatabase();
});

// Writes prefix-less master data; other suites assume raw_materials is empty
// between files, so leave nothing behind.
afterAll(async () => {
    await resetDatabase();
});

describe("paired RM participates in RM forecasting", () => {
    test("FG issuance of 50 produces RM demand of 50 through the 1:1 recipe", async () => {
        const res = await builderService.create(
            { fg: baseFG, create_paired_rm: true }, ACTOR,
        );
        const fg = await prisma.finishGood.findUniqueOrThrow({ where: { code: "FG_PX_100" } });
        const rm = await prisma.rawMaterial.findFirstOrThrow({ where: { paired_fg_id: fg.id } });

        const channel = await prisma.issuanceChannel.create({
            data: { code: "BOM-B-1", name: "BOM Builder CH", created_by: ACTOR },
        });
        await prisma.fGIssuance.create({
            data: { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 1, qty: 50, created_by: ACTOR },
        });

        const map = await fetchBomSalesMap(prisma, [rm.id], [{ year: 2026, month: 1 }]);
        expect(map.get(`${rm.id}|2026|1`)).toBe(50);
        expect(res.paired_rm_slug).toBe(rm.slug);
    });

    test("paired_rm_quantity of 2 doubles the derived demand", async () => {
        await builderService.create(
            { fg: baseFG, create_paired_rm: true, paired_rm_quantity: 2 }, ACTOR,
        );
        const fg = await prisma.finishGood.findUniqueOrThrow({ where: { code: "FG_PX_100" } });
        const rm = await prisma.rawMaterial.findFirstOrThrow({ where: { paired_fg_id: fg.id } });

        const channel = await prisma.issuanceChannel.create({
            data: { code: "BOM-B-2", name: "BOM Builder CH", created_by: ACTOR },
        });
        await prisma.fGIssuance.create({
            data: { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 1, qty: 50, created_by: ACTOR },
        });

        const map = await fetchBomSalesMap(prisma, [rm.id], [{ year: 2026, month: 1 }]);
        expect(map.get(`${rm.id}|2026|1`)).toBe(100);
    });

    test("paired RM is eligible for the RM forecast run", async () => {
        await builderService.create({ fg: baseFG, create_paired_rm: true }, ACTOR);
        const fg = await prisma.finishGood.findUniqueOrThrow({ where: { code: "FG_PX_100" } });
        const rm = await prisma.rawMaterial.findFirstOrThrow({ where: { paired_fg_id: fg.id } });

        const { rms } = await findEligibleRmsForRun(prisma, undefined);
        expect(rms.map((r) => r.id)).toContain(rm.id);
    });
});
