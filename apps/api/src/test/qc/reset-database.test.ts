import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { resetDatabase } from "../setup.js";
import { cleanupDirectScenario } from "./incoming/incoming.direct.fixture.js";
import { seedItemQcContext, shipToQc } from "./qc-item.fixture.js";

// SF4: the deferred trigger qc_arrival_sj_document refuses a commit that leaves an arrival with
// sj_document_required = true and no active Surat Jalan file. resetDatabase must delete the QC rows in one transaction.
// S4-2b T15: the arrival is an item incoming at Q made by the shipment save; the assertions stay.

beforeEach(cleanupDirectScenario);
afterEach(cleanupDirectScenario);

describe("resetDatabase with Surat Jalan arrivals left in the test database", () => {
    test("deletes an arrival that still holds its required Surat Jalan file", async () => {
        const ctx = await seedItemQcContext({ ordered: [100] });
        await shipToQc(ctx, 60);
        expect(await prisma.qCIncoming.count({ where: { sj_document_required: true } })).toBe(1);
        expect(await prisma.qCAttachment.count()).toBe(1);

        await expect(resetDatabase()).resolves.toBeUndefined();

        expect(await prisma.qCIncoming.count()).toBe(0);
        expect(await prisma.qCAttachment.count()).toBe(0);
    });

    test("deletes an arrival with sj_document_required = true and no file", async () => {
        const ctx = await seedItemQcContext({ ordered: [100] });
        await shipToQc(ctx, 60);
        // A crashed run can leave this state. One transaction switches the trigger off for the delete and on again.
        await prisma.$transaction(async (tx) => {
            await tx.$executeRaw`ALTER TABLE "qc_attachments" DISABLE TRIGGER "qc_arrival_sj_document_attachment"`;
            await tx.$executeRaw`DELETE FROM "qc_attachments"`;
            await tx.$executeRaw`ALTER TABLE "qc_attachments" ENABLE TRIGGER "qc_arrival_sj_document_attachment"`;
        });
        expect(await prisma.qCIncoming.count({ where: { sj_document_required: true } })).toBe(1);
        expect(await prisma.qCAttachment.count()).toBe(0);

        await expect(resetDatabase()).resolves.toBeUndefined();

        expect(await prisma.qCIncoming.count()).toBe(0);
    });
});
