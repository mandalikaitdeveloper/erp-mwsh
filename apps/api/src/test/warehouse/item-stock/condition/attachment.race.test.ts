import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, mock, setSystemTime, spyOn, test } from "bun:test";
import * as s3Lib from "../../../../lib/s3.js";
import { create, uploadAttachment } from "../../../../modules/application/warehouse/item-stock/condition/condition.service.js";
import {
    PDF_BYTES,
    REJECT_ACTOR,
    attachmentFile,
    attachmentsOf,
    cleanupRejects,
    documentIdOf,
    holdDocumentLock,
    newRejectFixture,
    rejectBody,
    seedAttachmentRows,
    settle,
    waitUntilLockWaiters,
    type RejectFixture,
} from "./condition.fixture.js";

// Held-lock race of the attachment cap (L381, api.md → Attachments): the document row is held FOR UPDATE, and two uploads
// start at 29 files. Both pass the pre-check and call S3; they wait on the lock; exactly one takes the 30th slot.

const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});

let fixture: RejectFixture;
let documentSlug: string;
let documentId: string;

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    putSpy.mockClear();
    deleteSpy.mockClear();
    fixture = await newRejectFixture();
    documentSlug = (await create(rejectBody(fixture), REJECT_ACTOR)).document.slug;
    documentId = await documentIdOf(documentSlug);
    await seedAttachmentRows(documentId, 29);
});

afterEach(() => {
    setSystemTime();
});

afterAll(async () => {
    await cleanupRejects();
    mock.restore();
});

describe("reject attachment cap race (L381, AB23)", () => {
    test("identical uploads replay under the document lock and delete the losing object", async () => {
        const lock = await holdDocumentLock(documentId);
        const body = { title: "Berkas sama", idempotency_key: randomUUID() };
        const first = settle(uploadAttachment(documentSlug, body, attachmentFile("same.pdf", PDF_BYTES), REJECT_ACTOR));
        const second = settle(uploadAttachment(documentSlug, body, attachmentFile("same.pdf", PDF_BYTES), REJECT_ACTOR));
        try {
            await waitUntilLockWaiters(2);
        } finally {
            lock.release();
            await lock.done;
        }
        const outcomes = [await first, await second];
        expect(outcomes.every((outcome) => outcome.ok)).toBe(true);
        const values = outcomes.flatMap((outcome) => outcome.ok ? [outcome.value] : []);
        expect(values.filter((value) => value.replayed)).toHaveLength(1);
        expect(new Set(values.map((value) => value.attachment.slug)).size).toBe(1);
        const rows = await attachmentsOf(documentId);
        expect(rows).toHaveLength(30);
        const winner = rows.find((row) => row.slug === values[0]!.attachment.slug)!;
        expect(putSpy).toHaveBeenCalledTimes(2);
        const loserKey = putSpy.mock.calls.map((call) => call[0]).find((key) => key !== winner.file_key);
        if (!loserKey) throw new Error("Missing losing object key");
        expect(deleteSpy).toHaveBeenCalledTimes(1);
        expect(deleteSpy.mock.calls[0]![0]).toBe(loserKey);
    });
    test("two uploads at 29 files with the document lock held: exactly one succeeds, the other deletes its object", async () => {
        const lock = await holdDocumentLock(documentId);
        const first = settle(uploadAttachment(documentSlug, { title: "Berkas A", idempotency_key: randomUUID() }, attachmentFile("a.pdf", PDF_BYTES), REJECT_ACTOR));
        const second = settle(uploadAttachment(documentSlug, { title: "Berkas B", idempotency_key: randomUUID() }, attachmentFile("b.pdf", PDF_BYTES), REJECT_ACTOR));
        try {
            // Both uploads passed the pre-check and wrote to S3, then wait on the document lock.
            await waitUntilLockWaiters(2);
        } finally {
            lock.release();
            await lock.done;
        }
        const outcomes = [await first, await second];

        const winners = outcomes.filter((outcome) => outcome.ok);
        const losers = outcomes.filter((outcome) => !outcome.ok);
        expect(winners).toHaveLength(1);
        expect(losers).toHaveLength(1);
        expect(losers[0]).toMatchObject({ error: { statusCode: 400, code: "DOCUMENT_LIMIT_REACHED" } });

        const rows = await attachmentsOf(documentId);
        expect(rows).toHaveLength(30);
        const winner = winners[0];
        if (!winner || !winner.ok) throw new Error("Tidak ada upload yang berhasil");
        const winnerRow = rows.find((row) => row.slug === winner.value.attachment.slug);
        expect(winnerRow).toBeDefined();

        expect(putSpy).toHaveBeenCalledTimes(2);
        const loserKey = putSpy.mock.calls.map((call) => call[0]).find((key) => key !== winnerRow!.file_key) ?? "";
        expect(loserKey).not.toBe("");
        expect(deleteSpy).toHaveBeenCalledTimes(1);
        expect(deleteSpy.mock.calls[0]![0]).toBe(loserKey);
        expect(rows.map((row) => row.file_key)).not.toContain(loserKey);
    });
});
