import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../../config/prisma.js";
import { applyRMIssuanceImport } from "../../../../../modules/application/inventory/issuance/rm/import/bulk/bulk.upsert.js";
import { period, seedRegularRms, setFgForecastActive } from "../rm-issuance.fixture.js";

const ACTOR = "rm-issuance-import-bulk@test.local";

const cleanup = async () => {
    await prisma.rMIssuance.deleteMany({ where: { created_by: ACTOR } });
    await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: "rm-iss-bulk-" } } });
    await prisma.unit.deleteMany({ where: { slug: { startsWith: "rm-iss-bulk-uom-" } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: "RM_ISS_BULK_" } } });
};

beforeEach(async () => {
    await cleanup();
    // Default for this file: FG Forecast inactive, so the bulk write accepts rows (BR2).
    await setFgForecastActive(false);
});

afterEach(async () => {
    await cleanup();
    await setFgForecastActive(true);
});

async function seed(suffix: string) {
    const rm = await prisma.rawMaterial.create({
        data: {
            slug: `rm-iss-bulk-${suffix}`, barcode: `RM-ISS-BULK-${suffix}`, name: `RM Iss Bulk ${suffix}`, is_others: true,
            unit: { create: { slug: `rm-iss-bulk-uom-${suffix}`, name: "KG" } }, updated_by: ACTOR,
        },
    });
    const channel = await prisma.issuanceChannel.create({ data: { code: `RM_ISS_BULK_${suffix}`, name: `RM Iss Bulk ${suffix}`, created_by: ACTOR } });
    return { rm, channel };
}

describe("applyRMIssuanceImport zero rows", () => {
    test("QTY 0 without an existing row writes nothing and counts as skipped", async () => {
        const { rm, channel } = await seed("Z1");

        const result = await applyRMIssuanceImport([{ rm_id: rm.id, channel_id: channel.id, year: 2026, month: 7, qty: 0 }], ACTOR);

        expect(result).toMatchObject({ applied: 0, skipped: 1 });
        expect(await prisma.rMIssuance.count({ where: { rm_id: rm.id } })).toBe(0);
    });

    test("QTY 0 overwrites an existing non-zero issuance", async () => {
        const { rm, channel } = await seed("Z2");
        await prisma.rMIssuance.create({ data: { rm_id: rm.id, channel_id: channel.id, year: 2026, month: 7, qty: 50, created_by: ACTOR } });

        const result = await applyRMIssuanceImport([{ rm_id: rm.id, channel_id: channel.id, year: 2026, month: 7, qty: 0 }], ACTOR);

        expect(result).toMatchObject({ applied: 1, skipped: 0 });
        expect(Number((await prisma.rMIssuance.findFirstOrThrow({ where: { rm_id: rm.id } })).qty)).toBe(0);
    });

    test("non-zero rows still upsert", async () => {
        const { rm, channel } = await seed("Z3");

        const result = await applyRMIssuanceImport([{ rm_id: rm.id, channel_id: channel.id, year: 2026, month: 7, qty: 3.5 }], ACTOR);

        expect(result).toMatchObject({ applied: 1, skipped: 0 });
        expect(Number((await prisma.rMIssuance.findFirstOrThrow({ where: { rm_id: rm.id } })).qty)).toBe(3.5);
    });
});

describe("applyRMIssuanceImport mode gate and transaction (BR3, AB3)", () => {
    test("answers 409 RM_ISSUANCE_DISABLED for an empty list while FG Forecast is active (gate before the empty return)", async () => {
        await setFgForecastActive(true);

        await expect(applyRMIssuanceImport([], ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "RM_ISSUANCE_DISABLED" });
    });

    test("a failure in the third chunk writes no row of the first two chunks (all rows or none)", async () => {
        const target = period(-1);
        const rmIds = await seedRegularRms({
            slugPrefix: "rm-iss-bulk-chunk", barcodePrefix: "RM-ISS-BULK-CHUNK", unitSlug: "rm-iss-bulk-uom-chunk",
            actorEmail: ACTOR, count: 1200,
        });
        const channel = await prisma.issuanceChannel.create({ data: { code: "RM_ISS_BULK_CHUNK", name: "RM Iss Bulk Chunk", created_by: ACTOR } });
        // Row 1100 sits in chunk 3. A qty above NUMERIC(18,2) fails that chunk's INSERT.
        const rows = rmIds.map((rmId, index) => ({
            rm_id: rmId, channel_id: channel.id, year: target.year, month: target.month, qty: index === 1100 ? 1e17 : 1,
        }));

        await expect(applyRMIssuanceImport(rows, ACTOR)).rejects.toThrow();

        expect(await prisma.rMIssuance.count({ where: { created_by: ACTOR } })).toBe(0);
    });
});
