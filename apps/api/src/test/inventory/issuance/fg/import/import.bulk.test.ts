import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../../config/prisma.js";
import { applyFGIssuanceImport } from "../../../../../modules/application/inventory/issuance/fg/import/bulk/bulk.upsert.js";
import { cleanupIssuanceFixtures, createFgItem } from "../../issuance-item.fixture.js";

const ACTOR = "fg-issuance-import-bulk@test.local";

const cleanup = async () => {
    await prisma.itemIssuance.deleteMany({ where: { created_by: ACTOR } });
    await cleanupIssuanceFixtures("ISS-BULK-", "ISS_BULK_");
};

const row = (fg: { id: string; sku: string }, channelId: number, qty: number) => ({
    item_id: fg.id, sku: fg.sku, channel_id: channelId, year: 2026, month: 7, qty,
});
const key = (fg: { id: string }, channelId: number) => ({ item_id_channel_id_year_month: { item_id: fg.id, channel_id: channelId, year: 2026, month: 7 } });

beforeEach(cleanup);
afterEach(cleanup);

describe("applyFGIssuanceImport", () => {
    test("upserts one row per FG/channel/period and returns applied count", async () => {
        const fg = await createFgItem("ISS-BULK-FG", { name: "Bulk FG" });
        const channel = await prisma.issuanceChannel.create({ data: { code: "ISS_BULK_ONLINE", name: "Bulk Online", created_by: ACTOR } });

        const result = await applyFGIssuanceImport([row(fg, channel.id, 42)], ACTOR);

        expect(result.applied).toBe(1);
        const saved = await prisma.itemIssuance.findUnique({ where: key(fg, channel.id) });
        expect(Number(saved?.qty)).toBe(42);
    });

    test("skips locked rows without changing quantity", async () => {
        const fg = await createFgItem("ISS-BULK-LOCK", { name: "Bulk Lock" });
        const channel = await prisma.issuanceChannel.create({ data: { code: "ISS_BULK_LOCK", name: "Bulk Lock", created_by: ACTOR } });
        await prisma.itemIssuance.create({ data: { item_id: fg.id, channel_id: channel.id, year: 2026, month: 7, qty: 7, locked_at: new Date(), locked_by: ACTOR, created_by: ACTOR } });

        const result = await applyFGIssuanceImport([row(fg, channel.id, 99)], ACTOR);

        expect(result.applied).toBe(0);
        expect(result.skipped).toBe(1);
        expect(Number((await prisma.itemIssuance.findFirstOrThrow({ where: { item_id: fg.id } })).qty)).toBe(7);
    });

    test("skips a row whose item lost the FG role or went to Trash, and writes the others (IM4)", async () => {
        const kept = await createFgItem("ISS-BULK-KEPT", { name: "Kept" });
        const noRole = await createFgItem("ISS-BULK-NOROLE", { name: "No role" });
        const trashed = await createFgItem("ISS-BULK-TRASHED", { name: "Trashed" });
        const channel = await prisma.issuanceChannel.create({ data: { code: "ISS_BULK_ROLE", name: "Role", created_by: ACTOR } });
        await prisma.finishGoodDetail.update({ where: { item_id: noRole.id }, data: { removed_at: new Date() } });
        await prisma.item.update({ where: { id: trashed.id }, data: { deleted_at: new Date() } });

        const result = await applyFGIssuanceImport([row(kept, channel.id, 5), row(noRole, channel.id, 5), row(trashed, channel.id, 5)], ACTOR);

        expect(result).toMatchObject({ applied: 1, skipped: 2 });
        expect(result.warnings.join(" ")).toContain("ISS-BULK-NOROLE");
        expect(await prisma.itemIssuance.count({ where: { item_id: { in: [noRole.id, trashed.id] } } })).toBe(0);
    });
});

describe("applyFGIssuanceImport zero rows", () => {
    test("QTY 0 without an existing row writes nothing and counts as skipped", async () => {
        const fg = await createFgItem("ISS-BULK-ZERO", { name: "Bulk Zero" });
        const channel = await prisma.issuanceChannel.create({ data: { code: "ISS_BULK_ZERO", name: "Bulk Zero", created_by: ACTOR } });

        const result = await applyFGIssuanceImport([row(fg, channel.id, 0)], ACTOR);

        expect(result).toMatchObject({ applied: 0, skipped: 1 });
        expect(await prisma.itemIssuance.count({ where: { item_id: fg.id } })).toBe(0);
    });

    test("QTY 0 overwrites an existing non-zero issuance", async () => {
        const fg = await createFgItem("ISS-BULK-ZFIX", { name: "Bulk Zero Fix" });
        const channel = await prisma.issuanceChannel.create({ data: { code: "ISS_BULK_ZFIX", name: "Bulk Zero Fix", created_by: ACTOR } });
        await prisma.itemIssuance.create({ data: { item_id: fg.id, channel_id: channel.id, year: 2026, month: 7, qty: 50, created_by: ACTOR } });

        const result = await applyFGIssuanceImport([row(fg, channel.id, 0)], ACTOR);

        expect(result).toMatchObject({ applied: 1, skipped: 0 });
        expect(Number((await prisma.itemIssuance.findFirstOrThrow({ where: { item_id: fg.id } })).qty)).toBe(0);
    });
});

describe("atomic bulk lock race", () => {
    test("a lock committed after preflight prevents the conflict update and reports a skipped row", async () => {
        const fg = await createFgItem("ISS-BULK-RACE", { name: "Lock race" });
        const channel = await prisma.issuanceChannel.create({ data: { code: "ISS_BULK_RACE", name: "Lock race", created_by: ACTOR } });
        const issuance = await prisma.itemIssuance.create({ data: { item_id: fg.id, channel_id: channel.id, year: 2026, month: 7, qty: 7, created_by: ACTOR } });
        let unlockTransaction: () => void = () => undefined;
        let markUpdated: () => void = () => undefined;
        const updated = new Promise<void>((resolve) => { markUpdated = resolve; });
        const release = new Promise<void>((resolve) => { unlockTransaction = resolve; });
        const locking = prisma.$transaction(async (tx) => {
            await tx.itemIssuance.update({ where: { id: issuance.id }, data: { locked_at: new Date(), locked_by: ACTOR } });
            markUpdated();
            await release;
        }, { timeout: 10_000 });
        await updated;
        const importing = applyFGIssuanceImport([row(fg, channel.id, 99)], ACTOR);
        try {
            // The uncommitted lock stays invisible to the preflight SELECT; detect the blocked write before committing it.
            let waiting = false;
            for (let attempt = 0; attempt < 100; attempt++) {
                const blocked = await prisma.$queryRaw<Array<{ waiting: boolean }>>`
                    SELECT EXISTS(SELECT 1 FROM pg_stat_activity
                        WHERE datname = current_database() AND wait_event_type = 'Lock'
                        AND query LIKE '%INSERT INTO item_issuances%') AS waiting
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
        expect(Number((await prisma.itemIssuance.findUniqueOrThrow({ where: { id: issuance.id } })).qty)).toBe(7);
    });
});
