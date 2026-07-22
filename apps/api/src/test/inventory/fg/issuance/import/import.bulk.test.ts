import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../../config/prisma.js";
import { applyFGIssuanceImport } from "../../../../../modules/application/inventory/fg/issuance/import/bulk/bulk.upsert.js";

const ACTOR = "fg-issuance-import-bulk@test.local";

const cleanup = async () => {
    await prisma.fGIssuance.deleteMany({ where: { created_by: ACTOR } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "ISS-BULK-" } } });
    await prisma.fGIssuanceChannel.deleteMany({ where: { code: { startsWith: "ISS_BULK_" } } });
};

beforeEach(cleanup);
afterEach(cleanup);

describe("applyFGIssuanceImport", () => {
    test("upserts one row per FG/channel/period and returns applied count", async () => {
        const fg = await prisma.finishGood.create({ data: { code: "ISS-BULK-FG", slug: "iss-bulk-fg", name: "Bulk FG", updated_by: ACTOR } });
        const channel = await prisma.fGIssuanceChannel.create({ data: { code: "ISS_BULK_ONLINE", name: "Bulk Online", created_by: ACTOR } });

        const result = await applyFGIssuanceImport([
            { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 7, qty: 42 },
        ], ACTOR);

        expect(result.applied).toBe(1);
        expect(await prisma.fGIssuance.findUnique({ where: { fg_id_channel_id_year_month: { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 7 } } })).toMatchObject({ qty: 42 });
    });

    test("skips locked rows without changing quantity", async () => {
        const fg = await prisma.finishGood.create({ data: { code: "ISS-BULK-LOCK", slug: "iss-bulk-lock", name: "Bulk Lock", updated_by: ACTOR } });
        const channel = await prisma.fGIssuanceChannel.create({ data: { code: "ISS_BULK_LOCK", name: "Bulk Lock", created_by: ACTOR } });
        await prisma.fGIssuance.create({ data: { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 7, qty: 7, locked_at: new Date(), locked_by: ACTOR, created_by: ACTOR } });

        const result = await applyFGIssuanceImport([{ fg_id: fg.id, channel_id: channel.id, year: 2026, month: 7, qty: 99 }], ACTOR);

        expect(result.applied).toBe(0);
        expect(result.skipped).toBe(1);
        expect((await prisma.fGIssuance.findFirstOrThrow({ where: { fg_id: fg.id } })).qty).toBe(7);
    });
});
