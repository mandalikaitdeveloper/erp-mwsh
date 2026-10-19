import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import * as attachmentService from "../../../modules/application/qc/attachment/attachment.service.js";
import * as handoverService from "../../../modules/application/qc/handover/handover.service.js";
import { cleanupQcIncoming, jakartaDate, LOCAL_PURCHASE_KEYS, staffActor, SYSTEM_ACTOR } from "../incoming/incoming.fixture.js";
import { seedCountedLot, type CountedLot } from "../qc-flow.fixture.js";

const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
const presignSpy = spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://s3.test/${key}`);
afterAll(() => {
    putSpy.mockRestore();
    deleteSpy.mockRestore();
    presignSpy.mockRestore();
});
beforeEach(async () => {
    putSpy.mockClear();
    deleteSpy.mockClear();
    await cleanupQcIncoming();
});
afterEach(cleanupQcIncoming);

const PDF = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n");
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const fileOf = (buffer: Buffer, name: string, type: string) => new File([new Uint8Array(buffer)], name, { type });
const uploadInput = (version: number, key = crypto.randomUUID()) => ({ title: "Foto SJ", expected_version: version, idempotency_key: key });

const incomingVersion = async (lot: CountedLot) =>
    (await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: lot.incoming.slug }, select: { version: true } })).version;

describe("QC attachment upload (QC-23, QC-24)", () => {
    test("an upload to an Incoming stores metadata, increments the owner version, and never returns the file key", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        const version = await incomingVersion(lot);
        const { attachment, replayed } = await attachmentService.upload("INCOMING", lot.incoming.slug, uploadInput(version), fileOf(PDF, "sj.pdf", "application/pdf"), SYSTEM_ACTOR);
        expect(replayed).toBe(false);
        expect(attachment).toMatchObject({ owner_type: "INCOMING", title: "Foto SJ", original_name: "sj.pdf", mime_type: "application/pdf", size_bytes: PDF.length, owner_version: version + 1, deleted_at: null });
        expect(attachment).not.toHaveProperty("file_key");
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(await incomingVersion(lot)).toBe(version + 1);
        const events = await prisma.qCAuditEvent.findMany({ where: { incoming: { slug: lot.incoming.slug }, event_type: "ATTACHMENT_ADDED" } });
        expect(events).toHaveLength(1);
    });

    test("an attachment on a handover changes the version, not the approval revision", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const draft = (await handoverService.create({
            source_warehouse_slug: lot.ctx.qcWarehouse.slug, destination_warehouse_slug: lot.ctx.destination.slug, occurred_on: jakartaDate(),
            idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.lotSlug, expected_lot_version: 3, qty: 5 }],
        }, SYSTEM_ACTOR)).handover;
        const { attachment } = await attachmentService.upload("HANDOVER", draft.slug, uploadInput(draft.version), fileOf(PNG, "label.png", "image/png"), SYSTEM_ACTOR);
        expect(attachment.owner_version).toBe(draft.version + 1);
        const after = await prisma.qCHandover.findUniqueOrThrow({ where: { slug: draft.slug } });
        expect(after.revision).toBe(draft.revision);
        expect(after.version).toBe(draft.version + 1);
    });

    test("a fake MIME, an empty file, and an oversize file are refused before the object upload", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        const version = await incomingVersion(lot);
        await expect(attachmentService.upload("INCOMING", lot.incoming.slug, uploadInput(version), fileOf(PDF, "fake.png", "image/png"), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "DOCUMENT_FILE_INVALID", statusCode: 400 });
        await expect(attachmentService.upload("INCOMING", lot.incoming.slug, uploadInput(version), fileOf(Buffer.alloc(0), "empty.pdf", "application/pdf"), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "DOCUMENT_FILE_INVALID" });
        const oversize = Buffer.alloc(50 * 1024 * 1024 + 1);
        PDF.copy(oversize);
        await expect(attachmentService.upload("INCOMING", lot.incoming.slug, uploadInput(version), fileOf(oversize, "big.pdf", "application/pdf"), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "DOCUMENT_FILE_TOO_LARGE", statusCode: 413 });
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("the 31st active attachment is refused", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        const incoming = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: lot.incoming.slug }, select: { id: true, version: true } });
        await prisma.qCAttachment.createMany({
            data: Array.from({ length: 30 }, (_value, index) => ({
                slug: `qcat-seed-${index}-${crypto.randomUUID()}`, owner_type: "INCOMING" as const, incoming_id: incoming.id, title: `Seed ${index}`,
                file_key: `qc-attachments/seed/${crypto.randomUUID()}.pdf`, original_name: "seed.pdf", mime_type: "application/pdf", size_bytes: 10,
                uploaded_by: "seed@test.local", idempotency_key: crypto.randomUUID(), request_hash: "a".repeat(64),
            })),
        });
        await expect(attachmentService.upload("INCOMING", lot.incoming.slug, uploadInput(incoming.version), fileOf(PDF, "sj.pdf", "application/pdf"), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "DOCUMENT_LIMIT_REACHED", statusCode: 400 });
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("an identical retry replays; a stale owner version after the object upload removes the orphan object", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        const version = await incomingVersion(lot);
        const input = uploadInput(version);
        const first = await attachmentService.upload("INCOMING", lot.incoming.slug, input, fileOf(PDF, "sj.pdf", "application/pdf"), SYSTEM_ACTOR);
        const retry = await attachmentService.upload("INCOMING", lot.incoming.slug, input, fileOf(PDF, "sj.pdf", "application/pdf"), SYSTEM_ACTOR);
        expect(retry.replayed).toBe(true);
        expect(retry.attachment.slug).toBe(first.attachment.slug);
        await expect(attachmentService.upload("INCOMING", lot.incoming.slug, { ...input, title: "Lain" }, fileOf(PDF, "sj.pdf", "application/pdf"), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
        putSpy.mockClear();
        await expect(attachmentService.upload("INCOMING", lot.incoming.slug, uploadInput(version), fileOf(PDF, "sj2.pdf", "application/pdf"), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "STALE_VERSION", statusCode: 409 });
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(deleteSpy).toHaveBeenCalledTimes(1);
        expect(await prisma.qCAttachment.count({ where: { incoming: { slug: lot.incoming.slug } } })).toBe(1);
    });

    test("a retry of an upload or a delete returns the first response, also after the delete (F5)", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        const version = await incomingVersion(lot);
        const input = uploadInput(version);
        const file = () => fileOf(PDF, "sj.pdf", "application/pdf");
        const first = await attachmentService.upload("INCOMING", lot.incoming.slug, input, file(), SYSTEM_ACTOR);
        expect(await attachmentService.upload("INCOMING", lot.incoming.slug, input, file(), SYSTEM_ACTOR)).toEqual({ attachment: first.attachment, replayed: true });

        const removeInput = { expected_version: version + 1, idempotency_key: crypto.randomUUID(), reason: "Salah unggah" };
        const removed = await attachmentService.remove("INCOMING", lot.incoming.slug, first.attachment.slug, removeInput, SYSTEM_ACTOR);
        expect(removed.attachment.owner_version).toBe(version + 2);
        expect(await attachmentService.remove("INCOMING", lot.incoming.slug, first.attachment.slug, removeInput, SYSTEM_ACTOR)).toEqual({ attachment: removed.attachment, replayed: true });
        // The upload retry after the delete returns the first upload response, not the tombstone.
        const late = await attachmentService.upload("INCOMING", lot.incoming.slug, input, file(), SYSTEM_ACTOR);
        expect(late).toEqual({ attachment: first.attachment, replayed: true });
        expect(late.attachment).toMatchObject({ deleted_at: null, owner_version: version + 1 });
    });
});

describe("QC attachment download and delete (QC-24)", () => {
    test("download and delete stay inside the owner; access needs the owner permission and the PO category read key", async () => {
        const lot = await seedCountedLot({ qty: 10, category: "IMPORT" });
        const other = await seedCountedLot({ qty: 10, category: "IMPORT" });
        const version = await incomingVersion(lot);
        const { attachment } = await attachmentService.upload("INCOMING", lot.incoming.slug, uploadInput(version), fileOf(PDF, "sj.pdf", "application/pdf"), SYSTEM_ACTOR);

        const download = await attachmentService.download("INCOMING", lot.incoming.slug, attachment.slug, SYSTEM_ACTOR);
        expect(download.url).toStartWith("https://s3.test/");
        expect(download.expires_at).toBeInstanceOf(Date);
        // Another owner never reaches this attachment.
        await expect(attachmentService.download("INCOMING", other.incoming.slug, attachment.slug, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        await expect(attachmentService.download("ISSUE", lot.incoming.slug, attachment.slug, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 404 });

        const noCategory = staffActor([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCreate, ...LOCAL_PURCHASE_KEYS]);
        await expect(attachmentService.download("INCOMING", lot.incoming.slug, attachment.slug, noCategory)).rejects.toMatchObject({ statusCode: 403 });
        const issueOnly = staffActor([PERMISSIONS.qc.issueRead, "purchase:po:import:read"]);
        await expect(attachmentService.download("INCOMING", lot.incoming.slug, attachment.slug, issueOnly)).rejects.toMatchObject({ statusCode: 403 });
        const reader = staffActor([PERMISSIONS.qc.incomingRead, "purchase:po:import:read"]);
        expect((await attachmentService.download("INCOMING", lot.incoming.slug, attachment.slug, reader)).url).toStartWith("https://s3.test/");
        await expect(attachmentService.remove("INCOMING", lot.incoming.slug, attachment.slug, { expected_version: version + 1, idempotency_key: crypto.randomUUID(), reason: "Salah" }, reader))
            .rejects.toMatchObject({ statusCode: 403 });

        await expect(attachmentService.remove("INCOMING", lot.incoming.slug, attachment.slug, { expected_version: version, idempotency_key: crypto.randomUUID(), reason: "Salah" }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "STALE_VERSION" });
        const removeInput = { expected_version: version + 1, idempotency_key: crypto.randomUUID(), reason: "Salah unggah" };
        const removed = await attachmentService.remove("INCOMING", lot.incoming.slug, attachment.slug, removeInput, SYSTEM_ACTOR);
        expect(removed.replayed).toBe(false);
        expect(removed.attachment.deleted_at).not.toBeNull();
        expect(removed.attachment.owner_version).toBe(version + 2);
        const replay = await attachmentService.remove("INCOMING", lot.incoming.slug, attachment.slug, removeInput, SYSTEM_ACTOR);
        expect(replay.replayed).toBe(true);
        // Tombstone: the metadata stays, the download is gone, and the delete is audited.
        const row = await prisma.qCAttachment.findUniqueOrThrow({ where: { slug: attachment.slug } });
        expect(row).toMatchObject({ delete_reason: "Salah unggah", deleted_by: SYSTEM_ACTOR.email });
        await expect(attachmentService.download("INCOMING", lot.incoming.slug, attachment.slug, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        expect(await prisma.qCAuditEvent.count({ where: { incoming: { slug: lot.incoming.slug }, event_type: "ATTACHMENT_DELETED" } })).toBe(1);
        expect(await incomingVersion(lot)).toBe(version + 2);
    });

    test("an unknown owner is 404 and the owner type selects the owner table", async () => {
        await expect(attachmentService.download("HANDOVER", "qch-unknown", "qcat-unknown", SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_DOCUMENT_NOT_FOUND", statusCode: 404 });
    });
});
