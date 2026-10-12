import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../../config/prisma.js";
import { applyFGIssuanceImport } from "../../../../../modules/application/inventory/issuance/fg/import/bulk/bulk.upsert.js";

const ACTOR = "fg-issuance-import-bulk@test.local";

const cleanup = async () => {
    await prisma.fGIssuance.deleteMany({ where: { created_by: ACTOR } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "ISS-BULK-" } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: "ISS_BULK_" } } });
};

beforeEach(cleanup);
afterEach(cleanup);

describe("applyFGIssuanceImport", () => {
    test("upserts one row per FG/channel/period and returns applied count", async () => {
        const fg = await prisma.finishGood.create({ data: { code: "ISS-BULK-FG", slug: "iss-bulk-fg", name: "Bulk FG", updated_by: ACTOR } });
        const channel = await prisma.issuanceChannel.create({ data: { code: "ISS_BULK_ONLINE", name: "Bulk Online", created_by: ACTOR } });

        const result = await applyFGIssuanceImport([
            { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 7, qty: 42 },
        ], ACTOR);

        expect(result.applied).toBe(1);
        expect(await prisma.fGIssuance.findUnique({ where: { fg_id_channel_id_year_month: { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 7 } } })).toMatchObject({ qty: 42 });
    });

    test("skips locked rows without changing quantity", async () => {
        const fg = await prisma.finishGood.create({ data: { code: "ISS-BULK-LOCK", slug: "iss-bulk-lock", name: "Bulk Lock", updated_by: ACTOR } });
        const channel = await prisma.issuanceChannel.create({ data: { code: "ISS_BULK_LOCK", name: "Bulk Lock", created_by: ACTOR } });
        await prisma.fGIssuance.create({ data: { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 7, qty: 7, locked_at: new Date(), locked_by: ACTOR, created_by: ACTOR } });

        const result = await applyFGIssuanceImport([{ fg_id: fg.id, channel_id: channel.id, year: 2026, month: 7, qty: 99 }], ACTOR);

        expect(result.applied).toBe(0);
        expect(result.skipped).toBe(1);
        expect((await prisma.fGIssuance.findFirstOrThrow({ where: { fg_id: fg.id } })).qty).toBe(7);
    });
});

describe("applyFGIssuanceImport zero rows", () => {
    test("QTY 0 without an existing row writes nothing and counts as skipped", async () => {
        const fg = await prisma.finishGood.create({ data: { code: "ISS-BULK-ZERO", slug: "iss-bulk-zero", name: "Bulk Zero", updated_by: ACTOR } });
        const channel = await prisma.issuanceChannel.create({ data: { code: "ISS_BULK_ZERO", name: "Bulk Zero", created_by: ACTOR } });

        const result = await applyFGIssuanceImport([{ fg_id: fg.id, channel_id: channel.id, year: 2026, month: 7, qty: 0 }], ACTOR);

        expect(result).toMatchObject({ applied: 0, skipped: 1 });
        expect(await prisma.fGIssuance.count({ where: { fg_id: fg.id } })).toBe(0);
    });

    test("QTY 0 overwrites an existing non-zero issuance", async () => {
        const fg = await prisma.finishGood.create({ data: { code: "ISS-BULK-ZFIX", slug: "iss-bulk-zfix", name: "Bulk Zero Fix", updated_by: ACTOR } });
        const channel = await prisma.issuanceChannel.create({ data: { code: "ISS_BULK_ZFIX", name: "Bulk Zero Fix", created_by: ACTOR } });
        await prisma.fGIssuance.create({ data: { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 7, qty: 50, created_by: ACTOR } });

        const result = await applyFGIssuanceImport([{ fg_id: fg.id, channel_id: channel.id, year: 2026, month: 7, qty: 0 }], ACTOR);

        expect(result).toMatchObject({ applied: 1, skipped: 0 });
        expect((await prisma.fGIssuance.findFirstOrThrow({ where: { fg_id: fg.id } })).qty).toBe(0);
    });
});

describe("atomic bulk lock race", () => {
    test("a lock committed after preflight prevents the conflict update and reports a skipped row", async () => {
        const fg = await prisma.finishGood.create({ data: { code: "ISS-BULK-RACE", slug: "iss-bulk-race", name: "Lock race", updated_by: ACTOR } });
        const channel = await prisma.issuanceChannel.create({ data: { code: "ISS_BULK_RACE", name: "Lock race", created_by: ACTOR } });
        const issuance = await prisma.fGIssuance.create({ data: { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 7, qty: 7, created_by: ACTOR } });
        let unlockTransaction: () => void = () => undefined;
        let markUpdated: () => void = () => undefined;
        const updated = new Promise<void>((resolve) => { markUpdated = resolve; });
        const release = new Promise<void>((resolve) => { unlockTransaction = resolve; });
        const locking = prisma.$transaction(async (tx) => {
            await tx.fGIssuance.update({ where: { id: issuance.id }, data: { locked_at: new Date(), locked_by: ACTOR } });
            markUpdated();
            await release;
        }, { timeout: 10_000 });
        await updated;
        const importing = applyFGIssuanceImport([{ fg_id: fg.id, channel_id: channel.id, year: 2026, month: 7, qty: 99 }], ACTOR);
        try {
            // The uncommitted lock stays invisible to the preflight SELECT; detect the blocked write before committing it.
            let waiting = false;
            for (let attempt = 0; attempt < 100; attempt++) {
                const blocked = await prisma.$queryRaw<Array<{ waiting: boolean }>>`
                    SELECT EXISTS(SELECT 1 FROM pg_stat_activity
                        WHERE datname = current_database() AND wait_event_type = 'Lock'
                        AND query LIKE '%INSERT INTO fg_issuances%') AS waiting
                `;
                if (blocked[0]?.waiting) { waiting = true; break; }
                await Bun.sleep(10);
            }
            expect(waiting).toBe(true);
        } finally {
            unlockTransaction();
            await locking;
        }
        const result = await importing;
        expect(result).toMatchObject({ applied: 0, skipped: 1 });
        expect(result.warnings).toContain("1 baris dilewati karena terkunci saat import diproses");
        expect((await prisma.fGIssuance.findUniqueOrThrow({ where: { id: issuance.id } })).qty).toBe(7);
    });
});
