import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { resetDatabase } from "../setup.js";
import { cleanupItemIncoming } from "./incoming/incoming.item-cleanup.fixture.js";
import { cleanupPlanIncoming, seedPlanIncoming } from "./incoming/incoming.sampling-plan.fixture.js";
import { cleanupQcRows } from "./qc.fixture.js";
import { seedItemQcContext, shipToQc } from "./qc-item.fixture.js";

// SF4: the deferred trigger qc_arrival_delivery_note_document refuses a commit that leaves an arrival with
// delivery_note_document_required = true and no active Surat Jalan file. resetDatabase must delete the QC rows in one transaction.

beforeEach(cleanupItemIncoming);
afterEach(cleanupItemIncoming);

// The arrival comes from the item shipment save (`shipToQc`): it stores the Surat Jalan and the Packing List file.
describe("resetDatabase with Surat Jalan arrivals left in the test database", () => {
    test("deletes an arrival that still holds its required Surat Jalan file", async () => {
        await shipToQc(await seedItemQcContext({ ordered: [100] }), 60);
        expect(await prisma.qCIncoming.count({ where: { delivery_note_document_required: true } })).toBe(1);
        expect(await prisma.qCAttachment.count()).toBe(2);

        await expect(resetDatabase()).resolves.toBeUndefined();

        expect(await prisma.qCIncoming.count()).toBe(0);
        expect(await prisma.qCAttachment.count()).toBe(0);
    });

    test("deletes an arrival with delivery_note_document_required = true and no file", async () => {
        await shipToQc(await seedItemQcContext({ ordered: [100] }), 60);
        // A crashed run can leave this state. One transaction switches the trigger off for the delete and on again.
        await prisma.$transaction(async (tx) => {
            await tx.$executeRaw`ALTER TABLE "qc_attachments" DISABLE TRIGGER "qc_arrival_delivery_note_document_attachment"`;
            await tx.$executeRaw`DELETE FROM "qc_attachments"`;
            await tx.$executeRaw`ALTER TABLE "qc_attachments" ENABLE TRIGGER "qc_arrival_delivery_note_document_attachment"`;
        });
        expect(await prisma.qCIncoming.count({ where: { delivery_note_document_required: true } })).toBe(1);
        expect(await prisma.qCAttachment.count()).toBe(0);

        await expect(resetDatabase()).resolves.toBeUndefined();

        expect(await prisma.qCIncoming.count()).toBe(0);
    });
});

// T8 of docs/plans/2026-12-19-qc-supplier-batch.md (N9, L290): a batch change row restricts its lot, and its frozen guard
// refuses a row delete (final-decision I14). Both test resets delete every lot, so each must remove the history first.
const seedLotWithBatchChange = async (): Promise<void> => {
    const seeded = await seedPlanIncoming([{ lots: [{ received: "10" }] }]);
    const [lotId] = seeded.lot_ids;
    if (lotId === undefined) throw new Error("seedLotWithBatchChange: seedPlanIncoming gave no lot");
    await prisma.qCLotBatchChange.create({
        data: {
            slug: `qclbc-reset-${crypto.randomUUID().slice(0, 8)}`,
            lot_id: lotId,
            old_value: null,
            new_value: "B-2412",
            changed_by: "gudang@test.local",
            changed_by_id: "reset-fixture",
        },
    });
};

describe("test resets with a supplier batch change", () => {
    afterEach(async () => {
        await cleanupPlanIncoming();
    });

    test("cleanupQcRows leaves no lot and no batch change row", async () => {
        await seedLotWithBatchChange();

        await cleanupQcRows();

        expect(await prisma.qCLotBatchChange.count()).toBe(0);
        expect(await prisma.qCLot.count()).toBe(0);
    });

    test("resetDatabase leaves no lot and no batch change row", async () => {
        await seedLotWithBatchChange();

        await resetDatabase();

        expect(await prisma.qCLotBatchChange.count()).toBe(0);
        expect(await prisma.qCLot.count()).toBe(0);
    });
});
