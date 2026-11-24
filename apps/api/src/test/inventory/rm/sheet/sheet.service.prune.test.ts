import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { prisma } from "../../../../config/prisma.js";
import { pruneRMSheetFailures } from "../../../../modules/application/inventory/rm/sheet/sheet.service.js";

// BR9, AC16 (docs/plans/2026-11-24-data-retention.md): the RM sheet failure table keeps the rows
// resolved in the last 30 days. An open row has no window and stays.
const DAY = 86_400_000;

const failureRow = (resolvedDaysAgo: number | null) => ({
    raw_material_id: crypto.randomUUID(),
    action: "upsert",
    error_message: "sheet tidak tersedia",
    attempt_count: 3,
    last_attempted_at: new Date(),
    resolved_at: resolvedDaysAgo === null ? null : new Date(Date.now() - resolvedDaysAgo * DAY),
});

beforeEach(async () => {
    await prisma.rawMaterialSheetSyncFailure.deleteMany();
});

afterEach(async () => {
    await prisma.rawMaterialSheetSyncFailure.deleteMany();
});

describe("pruneRMSheetFailures (AC16, BR9)", () => {
    test("AC16: only the row resolved 31 days ago is gone", async () => {
        const inside = await prisma.rawMaterialSheetSyncFailure.create({ data: failureRow(29) });
        const outside = await prisma.rawMaterialSheetSyncFailure.create({ data: failureRow(31) });
        const open = await prisma.rawMaterialSheetSyncFailure.create({ data: failureRow(null) });

        const result = await pruneRMSheetFailures();

        expect(result).toEqual({ deleted: 1, batches: 1, interrupted: false });
        const left = await prisma.rawMaterialSheetSyncFailure.findMany({ select: { id: true } });
        expect(left.map((row) => row.id).sort()).toEqual([inside.id, open.id].sort());
        expect(left.some((row) => row.id === outside.id)).toBe(false);
    });

    test("deletes 2 500 old rows in three batches and leaves nothing behind", async () => {
        await prisma.rawMaterialSheetSyncFailure.createMany({
            data: Array.from({ length: 2_500 }, () => failureRow(31)),
        });

        const result = await pruneRMSheetFailures();

        expect(result).toEqual({ deleted: 2_500, batches: 3, interrupted: false });
        expect(await prisma.rawMaterialSheetSyncFailure.count()).toBe(0);
    });

    test("deletes nothing when every row is inside the window or still open", async () => {
        await prisma.rawMaterialSheetSyncFailure.create({ data: failureRow(1) });
        await prisma.rawMaterialSheetSyncFailure.create({ data: failureRow(null) });

        expect(await pruneRMSheetFailures()).toEqual({ deleted: 0, batches: 0, interrupted: false });
        expect(await prisma.rawMaterialSheetSyncFailure.count()).toBe(2);
    });
});
