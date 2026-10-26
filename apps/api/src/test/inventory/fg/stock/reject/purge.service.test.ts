import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../../../config/prisma.js";
import * as s3Lib from "../../../../../lib/s3.js";
import { purgeTombstonedAttachments } from "../../../../../modules/application/inventory/fg/stock/reject/purge/purge.service.js";

// #136: the purge deletes the S3 object of an old tombstone and marks the row; the row stays for audit.
const ACTOR = "purge.test@test.local";
const DAY = 24 * 60 * 60 * 1000;
const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
let documentId = "";

async function cleanup() {
    const docs = await prisma.stockConditionDocument.findMany({ where: { created_by: ACTOR }, select: { id: true } });
    await prisma.stockDocumentAttachment.deleteMany({ where: { document_id: { in: docs.map((doc) => doc.id) } } });
    await prisma.stockConditionDocument.deleteMany({ where: { created_by: ACTOR } });
}

const attachment = (label: string, fields: { deletedDaysAgo?: number; purged?: boolean } = {}) =>
    prisma.stockDocumentAttachment.create({
        data: {
            slug: `purge-${label}-${crypto.randomUUID()}`, document_id: documentId, title: label, file_key: `purge/${label}-${crypto.randomUUID()}.pdf`,
            original_name: `${label}.pdf`, mime_type: "application/pdf", size_bytes: 10, uploaded_by: ACTOR,
            idempotency_key: crypto.randomUUID(), request_hash: "p".repeat(64),
            ...(fields.deletedDaysAgo === undefined ? {} : {
                deleted_at: new Date(Date.now() - fields.deletedDaysAgo * DAY), deleted_by: ACTOR, delete_reason: "uji",
            }),
            ...(fields.purged ? { object_purged_at: new Date() } : {}),
        },
        select: { id: true, file_key: true },
    });

beforeEach(async () => {
    await cleanup();
    deleteSpy.mockReset();
    deleteSpy.mockImplementation(async () => {});
    const document = await prisma.stockConditionDocument.create({
        data: {
            slug: `purge-doc-${crypto.randomUUID()}`, document_number: `PRG-${crypto.randomUUID().slice(0, 8)}`, operation: "RECLASSIFY",
            entity_type: "FG", entity_id: "purge-fg", location_type: "WAREHOUSE", location_id: "purge-wh",
            from_condition: "GOOD", to_condition: "REJECT", qty: 1, occurred_on: new Date("2026-10-01T00:00:00.000Z"), reason: "uji",
            posting_group_id: crypto.randomUUID(), idempotency_scope: "purge", idempotency_key: crypto.randomUUID(),
            request_hash: "p".repeat(64), created_by: ACTOR,
        },
        select: { id: true },
    });
    documentId = document.id;
});
afterEach(cleanup);
afterAll(() => deleteSpy.mockRestore());

const purgedAt = async (id: string) =>
    (await prisma.stockDocumentAttachment.findUniqueOrThrow({ where: { id }, select: { object_purged_at: true } })).object_purged_at;

describe("purgeTombstonedAttachments (#136)", () => {
    test("deletes the object of an old tombstone and marks it; newer, active, and purged rows stay", async () => {
        const old = await attachment("old", { deletedDaysAgo: 31 });
        const recent = await attachment("recent", { deletedDaysAgo: 5 });
        const active = await attachment("active");
        const done = await attachment("done", { deletedDaysAgo: 60, purged: true });

        const result = await purgeTombstonedAttachments({ olderThanDays: 30, limit: 200 });

        expect(result).toEqual({ purged: 1, failed: 0 });
        expect(deleteSpy.mock.calls).toEqual([[old.file_key]]);
        expect(await purgedAt(old.id)).toBeInstanceOf(Date);
        expect(await purgedAt(recent.id)).toBeNull();
        expect(await purgedAt(active.id)).toBeNull();
        expect(await purgedAt(done.id)).toBeInstanceOf(Date);
        expect(await prisma.stockDocumentAttachment.count({ where: { document_id: documentId } })).toBe(4);
    });

    test("a failed S3 delete leaves the row unmarked and the run continues", async () => {
        const failing = await attachment("failing", { deletedDaysAgo: 40 });
        const next = await attachment("next", { deletedDaysAgo: 35 });
        deleteSpy.mockImplementation(async (key: string) => {
            if (key === failing.file_key) throw new Error("S3 down");
        });

        const result = await purgeTombstonedAttachments({ olderThanDays: 30, limit: 200 });

        expect(result).toEqual({ purged: 1, failed: 1 });
        expect(await purgedAt(failing.id)).toBeNull();
        expect(await purgedAt(next.id)).toBeInstanceOf(Date);
    });

    test("refuses a retention or limit below 1 before any delete (code review r1 F1)", async () => {
        await attachment("young", { deletedDaysAgo: 0 });

        await expect(purgeTombstonedAttachments({ olderThanDays: -1, limit: 200 })).rejects.toThrow(RangeError);
        await expect(purgeTombstonedAttachments({ olderThanDays: 0, limit: 200 })).rejects.toThrow(RangeError);
        await expect(purgeTombstonedAttachments({ olderThanDays: 1.5, limit: 200 })).rejects.toThrow(RangeError);
        await expect(purgeTombstonedAttachments({ olderThanDays: 30, limit: 0 })).rejects.toThrow(RangeError);
        expect(deleteSpy).not.toHaveBeenCalled();
    });

    test("one call handles at most `limit` rows, oldest first", async () => {
        const oldest = await attachment("oldest", { deletedDaysAgo: 50 });
        const middle = await attachment("middle", { deletedDaysAgo: 45 });
        const newest = await attachment("newest", { deletedDaysAgo: 40 });

        const result = await purgeTombstonedAttachments({ olderThanDays: 30, limit: 2 });

        expect(result).toEqual({ purged: 2, failed: 0 });
        expect(await purgedAt(oldest.id)).toBeInstanceOf(Date);
        expect(await purgedAt(middle.id)).toBeInstanceOf(Date);
        expect(await purgedAt(newest.id)).toBeNull();
    });
});
