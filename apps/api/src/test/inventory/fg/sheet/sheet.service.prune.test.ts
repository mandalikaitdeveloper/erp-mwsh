import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { prisma } from "../../../../config/prisma.js";
import { pruneFGSheetFailures } from "../../../../modules/application/inventory/fg/sheet/sheet.service.js";

// BR9, AC16 (docs/plans/2026-11-24-data-retention.md): the FG sheet failure table keeps the rows
// resolved in the last 30 days. An open row has no window and stays.
const DAY = 86_400_000;

const failureRow = (resolvedDaysAgo: number | null) => ({
    fg_id: crypto.randomUUID(),
    action: "upsert",
    error_message: "sheet tidak tersedia",
    attempt_count: 3,
    last_attempted_at: new Date(),
    resolved_at: resolvedDaysAgo === null ? null : new Date(Date.now() - resolvedDaysAgo * DAY),
});

beforeEach(async () => {
    await prisma.fGSheetSyncFailure.deleteMany();
});

afterEach(async () => {
    await prisma.fGSheetSyncFailure.deleteMany();
});

describe("pruneFGSheetFailures (AC16, BR9)", () => {
    test("AC16: only the row resolved 31 days ago is gone", async () => {
        const inside = await prisma.fGSheetSyncFailure.create({ data: failureRow(29) });
        const outside = await prisma.fGSheetSyncFailure.create({ data: failureRow(31) });
        const open = await prisma.fGSheetSyncFailure.create({ data: failureRow(null) });

        const result = await pruneFGSheetFailures();

        expect(result).toEqual({ deleted: 1, batches: 1, interrupted: false });
        const left = await prisma.fGSheetSyncFailure.findMany({ select: { id: true } });
        expect(left.map((row) => row.id).sort()).toEqual([inside.id, open.id].sort());
        expect(left.some((row) => row.id === outside.id)).toBe(false);
    });

    test("deletes 2 500 old rows in three batches and leaves nothing behind", async () => {
        await prisma.fGSheetSyncFailure.createMany({
            data: Array.from({ length: 2_500 }, () => failureRow(31)),
        });

        const result = await pruneFGSheetFailures();

        expect(result).toEqual({ deleted: 2_500, batches: 3, interrupted: false });
        expect(await prisma.fGSheetSyncFailure.count()).toBe(0);
    });

    test("deletes nothing when every row is inside the window or still open", async () => {
        await prisma.fGSheetSyncFailure.create({ data: failureRow(1) });
        await prisma.fGSheetSyncFailure.create({ data: failureRow(null) });

        expect(await pruneFGSheetFailures()).toEqual({ deleted: 0, batches: 0, interrupted: false });
        expect(await prisma.fGSheetSyncFailure.count()).toBe(2);
    });

    // Finding 2 of the security review: the lock is renewed before every batch, so a lost lock stops the run.
    test("stops before its next batch when the lock is no longer ours", async () => {
        await prisma.fGSheetSyncFailure.createMany({
            data: Array.from({ length: 1_500 }, () => failureRow(31)),
        });
        let calls = 0;

        const result = await pruneFGSheetFailures({
            keepLock: () => {
                calls += 1;
                return calls <= 1;
            },
        });

        expect(result).toEqual({ deleted: 1_000, batches: 1, interrupted: true });
        expect(await prisma.fGSheetSyncFailure.count()).toBe(500);
    });

    test("a gate that throws stops the run instead of failing it", async () => {
        await prisma.fGSheetSyncFailure.createMany({
            data: Array.from({ length: 2 }, () => failureRow(31)),
        });

        const result = await pruneFGSheetFailures({
            keepLock: () => {
                throw new Error("renewal failed");
            },
        });

        expect(result).toEqual({ deleted: 0, batches: 0, interrupted: true });
        expect(await prisma.fGSheetSyncFailure.count()).toBe(2);
    });
});
