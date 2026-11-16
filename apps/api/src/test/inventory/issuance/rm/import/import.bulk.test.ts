import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../../config/prisma.js";
import { applyRMIssuanceImport } from "../../../../../modules/application/inventory/issuance/rm/import/bulk/bulk.upsert.js";
import { seedItem } from "../../../fg/fg-item.fixture.js";
import { cleanupIssuanceFixtures, createRmItem } from "../../issuance-item.fixture.js";

const ACTOR = "rm-issuance-import-bulk@test.local";

const cleanup = async () => {
    await prisma.itemIssuance.deleteMany({ where: { created_by: ACTOR } });
    await cleanupIssuanceFixtures("RM-ISS-BULK-", "RM_ISS_BULK_");
};

beforeEach(cleanup);
afterEach(cleanup);

async function seed(suffix: string) {
    const rm = await createRmItem(`RM-ISS-BULK-${suffix}`, { name: `RM Iss Bulk ${suffix}` });
    const channel = await prisma.issuanceChannel.create({ data: { code: `RM_ISS_BULK_${suffix}`, name: `RM Iss Bulk ${suffix}`, created_by: ACTOR } });
    return { rm, channel };
}

const row = (rm: { id: string; sku: string }, channelId: number, qty: number) => ({
    item_id: rm.id, sku: rm.sku, channel_id: channelId, year: 2026, month: 7, qty,
});

describe("applyRMIssuanceImport zero rows", () => {
    test("QTY 0 without an existing row writes nothing and counts as skipped", async () => {
        const { rm, channel } = await seed("Z1");

        const result = await applyRMIssuanceImport([row(rm, channel.id, 0)], ACTOR);

        expect(result).toMatchObject({ applied: 0, skipped: 1 });
        expect(await prisma.itemIssuance.count({ where: { item_id: rm.id } })).toBe(0);
    });

    test("QTY 0 overwrites an existing non-zero issuance", async () => {
        const { rm, channel } = await seed("Z2");
        await prisma.itemIssuance.create({ data: { item_id: rm.id, channel_id: channel.id, year: 2026, month: 7, qty: 50, created_by: ACTOR } });

        const result = await applyRMIssuanceImport([row(rm, channel.id, 0)], ACTOR);

        expect(result).toMatchObject({ applied: 1, skipped: 0 });
        expect(Number((await prisma.itemIssuance.findFirstOrThrow({ where: { item_id: rm.id } })).qty)).toBe(0);
    });

    test("non-zero rows still upsert", async () => {
        const { rm, channel } = await seed("Z3");

        const result = await applyRMIssuanceImport([row(rm, channel.id, 3.5)], ACTOR);

        expect(result).toMatchObject({ applied: 1, skipped: 0 });
        expect(Number((await prisma.itemIssuance.findFirstOrThrow({ where: { item_id: rm.id } })).qty)).toBe(3.5);
    });
});

describe("applyRMIssuanceImport item checks under the lock (IM4, IM9)", () => {
    test("a fractional row for an item with the FG role is skipped; a whole row for it and a fractional RM-only row save (AB8)", async () => {
        const { rm, channel } = await seed("F1");
        const dual = await seedItem({ sku: "RM-ISS-BULK-DUAL", slug: "rm-iss-bulk-dual", roles: ["FG", "RM"], is_others: true });

        const result = await applyRMIssuanceImport([row(dual, channel.id, 2.5), row(rm, channel.id, 2.5)], ACTOR);

        expect(result).toMatchObject({ applied: 1, skipped: 1 });
        expect(result.warnings.join(" ")).toContain("RM-ISS-BULK-DUAL");
        expect(await prisma.itemIssuance.count({ where: { item_id: dual.id } })).toBe(0);
        const whole = await applyRMIssuanceImport([row(dual, channel.id, 3)], ACTOR);
        expect(whole).toMatchObject({ applied: 1, skipped: 0 });
    });

    test("a row whose item lost the RM role, left `is_others`, or went to Trash is skipped", async () => {
        const { rm, channel } = await seed("R1");
        const noRole = await createRmItem("RM-ISS-BULK-NOROLE");
        const notOthers = await createRmItem("RM-ISS-BULK-NOTOTHERS", { is_others: false });
        const trashed = await createRmItem("RM-ISS-BULK-TRASHED");
        await prisma.rawMaterialDetail.update({ where: { item_id: noRole.id }, data: { removed_at: new Date() } });
        await prisma.item.update({ where: { id: trashed.id }, data: { deleted_at: new Date() } });

        const result = await applyRMIssuanceImport([rm, noRole, notOthers, trashed].map((item) => row(item, channel.id, 1)), ACTOR);

        expect(result).toMatchObject({ applied: 1, skipped: 3 });
        expect(await prisma.itemIssuance.count({ where: { item_id: { in: [noRole.id, notOthers.id, trashed.id] } } })).toBe(0);
    });
});
