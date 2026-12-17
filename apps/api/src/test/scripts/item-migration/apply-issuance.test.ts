import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { runApply } from "../../../../scripts/item-migration/apply.js";
import { createChannel, createFgIssuance, createRmIssuance } from "./legacy-fixture.js";
import { itemBySku, resetApplyWorld, seedFg, seedPair, seedRm } from "./apply-fixture.js";

beforeEach(resetApplyWorld);
afterEach(resetApplyWorld);

describe("runApply stage 4: item issuances (BR10)", () => {
    test("AC17: an FG issuance keeps channel, year, month, quantity, and lock state", async () => {
        const gor = await seedFg("GOR-30");
        const channel = await createChannel("ONLINE");
        const issuance = await createFgIssuance(gor.id, channel, 2026, 11, 120);
        const lockedAt = new Date("2026-12-01T03:00:00.000Z");
        await prisma.fGIssuance.update({ where: { id: issuance.id }, data: { locked_at: lockedAt, locked_by: "locker@test.local", updated_by: "editor@test.local" } });

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const item = (await itemBySku("GOR-30"))!;
        const rows = await prisma.itemIssuance.findMany({ where: { item_id: item.id } });
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
            item_type: "FG", channel_id: channel, year: 2026, month: 11, locked_by: "locker@test.local", created_by: "imig-test", updated_by: "editor@test.local",
        });
        expect(Number(rows[0]!.qty)).toBe(120);
        expect(rows[0]!.locked_at?.toISOString()).toBe(lockedAt.toISOString());
    });

    test("an unpaired RM issuance becomes an RM item row; a paired RM issuance becomes a row of the FG item", async () => {
        const botol = await seedRm("BTL-30");
        const { rm: pairedRm } = await seedPair("A30-GOR");
        const channel = await createChannel("ONLINE");
        await createRmIssuance(botol.id, channel, 2026, 11, 7);
        await createRmIssuance(pairedRm.id, channel, 2026, 11, 9);

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const botolItem = (await itemBySku("BTL-30"))!;
        const pairedItem = (await itemBySku("A30-GOR"))!;
        const rows = await prisma.itemIssuance.findMany({ orderBy: { qty: "asc" } });
        expect(rows.map((row) => [row.item_id, row.item_type, Number(row.qty)])).toEqual([
            [botolItem.id, "RM", 7],
            [pairedItem.id, "FG", 9],
        ]);
    });

    test("a locked row stays locked and an unlocked row stays unlocked", async () => {
        const gor = await seedFg("GOR-30");
        const channel = await createChannel("ONLINE");
        await createFgIssuance(gor.id, channel, 2026, 10, 5);
        const locked = await createFgIssuance(gor.id, channel, 2026, 11, 6);
        await prisma.fGIssuance.update({ where: { id: locked.id }, data: { locked_at: new Date("2026-12-01T00:00:00.000Z"), locked_by: "locker@test.local" } });

        await runApply(prisma, { mapping: null });

        const item = (await itemBySku("GOR-30"))!;
        const rows = await prisma.itemIssuance.findMany({ where: { item_id: item.id }, orderBy: { month: "asc" } });
        expect(rows.map((row) => row.locked_at !== null)).toEqual([false, true]);
    });

    test("control totals: the row count and the quantity per month match the legacy sum", async () => {
        const gor = await seedFg("GOR-30");
        const botol = await seedRm("BTL-30");
        const channel = await createChannel("ONLINE");
        await createFgIssuance(gor.id, channel, 2026, 10, 5);
        await createFgIssuance(gor.id, channel, 2026, 11, 120);
        await createRmIssuance(botol.id, channel, 2026, 11, 7.5);

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        expect(result.report.control_totals).toContainEqual({ name: "issuance_rows", source: "3", target: "3" });
        expect(result.report.control_totals).toContainEqual({ name: "issuance_qty:2026-10", source: "5.00", target: "5.00" });
        expect(result.report.control_totals).toContainEqual({ name: "issuance_qty:2026-11", source: "127.50", target: "127.50" });
    });

    test("an FG row and its paired RM row on one channel and month stop the run (Q20); no issuance is written", async () => {
        const { fg, rm } = await seedPair("A30-GOR");
        const channel = await createChannel("ONLINE");
        await createFgIssuance(fg.id, channel, 2026, 11, 1);
        await createRmIssuance(rm.id, channel, 2026, 11, 2);

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(1);
        expect(result.lines.join("\n")).toContain("ISSUANCE_COLLISION");
        expect(await prisma.itemIssuance.count()).toBe(0);
    });
});
