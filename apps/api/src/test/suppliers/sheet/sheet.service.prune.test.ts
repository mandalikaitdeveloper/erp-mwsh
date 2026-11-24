import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { prisma } from "../../../config/prisma.js";
import { pruneSupplierSheetFailures } from "../../../modules/application/suppliers/sheet/sheet.service.js";

// BR9, AC16 (docs/plans/2026-11-24-data-retention.md): one table holds the supplier rows and the
// fragrance rows (`is_fragrance`). The prune deletes both, and keeps an open row of either kind.
const DAY = 86_400_000;

const failureRow = (resolvedDaysAgo: number | null, isFragrance = false) => ({
    supplier_id: 990_000 + Math.floor(Math.random() * 1_000),
    is_fragrance: isFragrance,
    action: "upsert",
    error_message: "sheet tidak tersedia",
    attempt_count: 3,
    last_attempted_at: new Date(),
    resolved_at: resolvedDaysAgo === null ? null : new Date(Date.now() - resolvedDaysAgo * DAY),
});

beforeEach(async () => {
    await prisma.supplierSheetSyncFailure.deleteMany();
});

afterEach(async () => {
    await prisma.supplierSheetSyncFailure.deleteMany();
});

describe("pruneSupplierSheetFailures (AC16, BR9)", () => {
    test("AC16: deletes the 31-day supplier row and the 31-day fragrance row, and keeps both open rows", async () => {
        const inside = await prisma.supplierSheetSyncFailure.create({ data: failureRow(29) });
        const outside = await prisma.supplierSheetSyncFailure.create({ data: failureRow(31) });
        const outsideFragrance = await prisma.supplierSheetSyncFailure.create({ data: failureRow(31, true) });
        const open = await prisma.supplierSheetSyncFailure.create({ data: failureRow(null) });
        const openFragrance = await prisma.supplierSheetSyncFailure.create({ data: failureRow(null, true) });

        const result = await pruneSupplierSheetFailures();

        expect(result).toEqual({ deleted: 2, batches: 1, interrupted: false });
        const left = await prisma.supplierSheetSyncFailure.findMany({ select: { id: true } });
        expect(left.map((row) => row.id).sort()).toEqual([inside.id, open.id, openFragrance.id].sort());
        expect(left.some((row) => row.id === outside.id)).toBe(false);
        expect(left.some((row) => row.id === outsideFragrance.id)).toBe(false);
    });

    test("deletes 2 500 old rows in three batches and leaves nothing behind", async () => {
        await prisma.supplierSheetSyncFailure.createMany({
            data: Array.from({ length: 2_500 }, (_unused, index) => failureRow(31, index % 2 === 0)),
        });

        const result = await pruneSupplierSheetFailures();

        expect(result).toEqual({ deleted: 2_500, batches: 3, interrupted: false });
        expect(await prisma.supplierSheetSyncFailure.count()).toBe(0);
    });

    test("deletes nothing when every row is inside the window or still open", async () => {
        await prisma.supplierSheetSyncFailure.create({ data: failureRow(1) });
        await prisma.supplierSheetSyncFailure.create({ data: failureRow(null, true) });

        expect(await pruneSupplierSheetFailures()).toEqual({ deleted: 0, batches: 0, interrupted: false });
        expect(await prisma.supplierSheetSyncFailure.count()).toBe(2);
    });
});
