import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import * as attachmentService from "../../../modules/application/qc/attachment/attachment.service.js";
import * as handoverService from "../../../modules/application/qc/handover/handover.service.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { cleanupQcIncoming, createArrivalWithFile, createInput, jakartaDate, LOCAL_PURCHASE_KEYS, seedQcContext, staffActor, SYSTEM_ACTOR } from "../incoming/incoming.fixture.js";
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
type DocumentType = "SURAT_JALAN" | "PACKING_LIST" | "OTHER";
// Owner INCOMING requires a document type; the default keeps the older cases on type OTHER.
const uploadInput = (version: number, key = crypto.randomUUID(), documentType: DocumentType = "OTHER") =>
    ({ document_type: documentType, title: "Foto SJ", expected_version: version, idempotency_key: key });

const incomingVersion = async (lot: CountedLot) =>
    (await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: lot.incoming.slug }, select: { version: true } })).version;

/** The create stores its Surat Jalan file through S3; the S3 call counts of a test start after the seed. */
const seedLot = async (input: Parameters<typeof seedCountedLot>[0]) => {
    const lot = await seedCountedLot({ ...input, viaArrival: true });
    putSpy.mockClear();
    deleteSpy.mockClear();
    return lot;
};
/** An arrival that still waits for the receive (status AWAITING_RECEIPT) with the one Surat Jalan file of its create. */
const seedAwaiting = async () => {
    const ctx = await seedQcContext({ ordered: [100] });
    const { incoming } = await createArrivalWithFile(ctx);
    putSpy.mockClear();
    deleteSpy.mockClear();
    return { ctx, slug: incoming.slug, version: incoming.version, initialSj: incoming.attachments![0]!.slug };
};
/**
 * An unlinked incoming (no shipment link, LEGACY fixture path, BR12) that waits for the receive with one Surat Jalan file.
 * The cancel cases use it: BR10 refuses the cancel of an incoming linked to a shipment.
 */
const seedCancellable = async () => {
    const ctx = await seedQcContext({ ordered: [100] });
    const { incoming } = await incomingService.create(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 60 }] }), SYSTEM_ACTOR);
    const { attachment } = await attachmentService.upload(
        "INCOMING", incoming.slug, uploadInput(incoming.version, crypto.randomUUID(), "SURAT_JALAN"), fileOf(PDF, "sj.pdf", "application/pdf"), SYSTEM_ACTOR,
    );
    putSpy.mockClear();
    deleteSpy.mockClear();
    return { ctx, slug: incoming.slug, version: attachment.owner_version!, initialSj: attachment.slug };
};
const versionOfSlug = async (slug: string) => (await prisma.qCIncoming.findUniqueOrThrow({ where: { slug }, select: { version: true } })).version;
/** Uploads one file of the given type and returns the attachment with the new owner version. */
const addFile = async (slug: string, documentType: DocumentType) => {
    const { attachment } = await attachmentService.upload(
        "INCOMING", slug, uploadInput(await versionOfSlug(slug), crypto.randomUUID(), documentType), fileOf(PDF, "doc.pdf", "application/pdf"), SYSTEM_ACTOR,
    );
    return attachment;
};
const removeInput = async (slug: string, reason = "Salah unggah") => ({ expected_version: await versionOfSlug(slug), idempotency_key: crypto.randomUUID(), reason });

describe("QC attachment upload (QC-23, QC-24)", () => {
    test("an upload to an Incoming stores metadata, increments the owner version, and never returns the file key", async () => {
        const lot = await seedLot({ qty: 10 });
        const version = await incomingVersion(lot);
        const { attachment, replayed } = await attachmentService.upload("INCOMING", lot.incoming.slug, uploadInput(version), fileOf(PDF, "sj.pdf", "application/pdf"), SYSTEM_ACTOR);
        expect(replayed).toBe(false);
        expect(attachment).toMatchObject({ owner_type: "INCOMING", title: "Foto SJ", original_name: "sj.pdf", mime_type: "application/pdf", size_bytes: PDF.length, owner_version: version + 1, deleted_at: null });
        expect(attachment).not.toHaveProperty("file_key");
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(await incomingVersion(lot)).toBe(version + 1);
        const events = await prisma.qCAuditEvent.findMany({ where: { incoming: { slug: lot.incoming.slug }, event_type: "ATTACHMENT_ADDED" } });
        // One event for the Surat Jalan file of the create, one for this upload.
        expect(events).toHaveLength(2);
    });

    test("an attachment on a handover changes the version, not the approval revision", async () => {
        const lot = await seedLot({ qty: 10, good: 10 });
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
        const lot = await seedLot({ qty: 10 });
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
        const lot = await seedLot({ qty: 10 });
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
        const lot = await seedLot({ qty: 10 });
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
        // The Surat Jalan file of the create plus the first upload.
        expect(await prisma.qCAttachment.count({ where: { incoming: { slug: lot.incoming.slug } } })).toBe(2);
    });

    test("a retry of an upload or a delete returns the first response, also after the delete (F5)", async () => {
        // The delete needs an arrival that waits for the receive (BR7).
        const { slug, version } = await seedAwaiting();
        const input = uploadInput(version);
        const file = () => fileOf(PDF, "sj.pdf", "application/pdf");
        const first = await attachmentService.upload("INCOMING", slug, input, file(), SYSTEM_ACTOR);
        expect(await attachmentService.upload("INCOMING", slug, input, file(), SYSTEM_ACTOR)).toEqual({ attachment: first.attachment, replayed: true });

        const removeBody = { expected_version: version + 1, idempotency_key: crypto.randomUUID(), reason: "Salah unggah" };
        const removed = await attachmentService.remove("INCOMING", slug, first.attachment.slug, removeBody, SYSTEM_ACTOR);
        expect(removed.attachment.owner_version).toBe(version + 2);
        expect(await attachmentService.remove("INCOMING", slug, first.attachment.slug, removeBody, SYSTEM_ACTOR)).toEqual({ attachment: removed.attachment, replayed: true });
        // The upload retry after the delete returns the first upload response, not the tombstone.
        const late = await attachmentService.upload("INCOMING", slug, input, file(), SYSTEM_ACTOR);
        expect(late).toEqual({ attachment: first.attachment, replayed: true });
        expect(late.attachment).toMatchObject({ deleted_at: null, owner_version: version + 1 });
    });
});

describe("QC attachment download and delete (QC-24)", () => {
    test("download and delete stay inside the owner; access needs the owner permission and the PO category read key", async () => {
        const lot = await seedLot({ qty: 10, category: "IMPORT" });
        const other = await seedLot({ qty: 10, category: "IMPORT" });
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
    });

    test("a delete before the receive is guarded by the version, tombstones the row, replays, and is audited", async () => {
        const { slug, version } = await seedAwaiting();
        const { attachment } = await attachmentService.upload("INCOMING", slug, uploadInput(version), fileOf(PDF, "sj.pdf", "application/pdf"), SYSTEM_ACTOR);

        await expect(attachmentService.remove("INCOMING", slug, attachment.slug, { expected_version: version, idempotency_key: crypto.randomUUID(), reason: "Salah" }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "STALE_VERSION" });
        const removeBody = { expected_version: version + 1, idempotency_key: crypto.randomUUID(), reason: "Salah unggah" };
        const removed = await attachmentService.remove("INCOMING", slug, attachment.slug, removeBody, SYSTEM_ACTOR);
        expect(removed.replayed).toBe(false);
        expect(removed.attachment.deleted_at).not.toBeNull();
        expect(removed.attachment.owner_version).toBe(version + 2);
        const replay = await attachmentService.remove("INCOMING", slug, attachment.slug, removeBody, SYSTEM_ACTOR);
        expect(replay.replayed).toBe(true);
        // Tombstone: the metadata stays, the download is gone, and the delete is audited.
        const row = await prisma.qCAttachment.findUniqueOrThrow({ where: { slug: attachment.slug } });
        expect(row).toMatchObject({ delete_reason: "Salah unggah", deleted_by: SYSTEM_ACTOR.email });
        await expect(attachmentService.download("INCOMING", slug, attachment.slug, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        expect(await prisma.qCAuditEvent.count({ where: { incoming: { slug }, event_type: "ATTACHMENT_DELETED" } })).toBe(1);
        expect(await versionOfSlug(slug)).toBe(version + 2);
    });

    test("an unknown owner is 404 and the owner type selects the owner table", async () => {
        await expect(attachmentService.download("HANDOVER", "qch-unknown", "qcat-unknown", SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_DOCUMENT_NOT_FOUND", statusCode: 404 });
    });
});

describe("QC attachment document type (BR3, AC6)", () => {
    test("an upload stores the document type and returns it on the response and on the arrival detail", async () => {
        const { slug, version } = await seedAwaiting();
        const { attachment } = await attachmentService.upload("INCOMING", slug, uploadInput(version, crypto.randomUUID(), "PACKING_LIST"), fileOf(PDF, "packing.pdf", "application/pdf"), SYSTEM_ACTOR);
        expect(attachment.document_type).toBe("PACKING_LIST");
        const row = await prisma.qCAttachment.findUniqueOrThrow({ where: { slug: attachment.slug }, select: { document_type: true } });
        expect(row.document_type).toBe("PACKING_LIST");
        // The detail lists the Surat Jalan file of the create, then the new Packing List file.
        const detail = await incomingService.detail(slug, SYSTEM_ACTOR);
        expect(detail.attachments?.map((item) => item.document_type)).toEqual(["SURAT_JALAN", "PACKING_LIST"]);
    });

    test("two parallel identical uploads make one row and one stored object (T08)", async () => {
        const { slug, version } = await seedAwaiting();
        const input = uploadInput(version, crypto.randomUUID(), "SURAT_JALAN");
        const results = await Promise.all([
            attachmentService.upload("INCOMING", slug, input, fileOf(PDF, "sj.pdf", "application/pdf"), SYSTEM_ACTOR),
            attachmentService.upload("INCOMING", slug, input, fileOf(PDF, "sj.pdf", "application/pdf"), SYSTEM_ACTOR),
        ]);
        expect(results.filter((result) => result.replayed)).toHaveLength(1);
        expect(results[0].attachment.slug).toBe(results[1].attachment.slug);
        // The Surat Jalan file of the create, plus one upload.
        expect(await prisma.qCAttachment.count({ where: { incoming: { slug } } })).toBe(2);
        // A retry that lost the race removes its own object; one that arrived late replays before any put. Either way one object stays.
        expect(putSpy.mock.calls.length - deleteSpy.mock.calls.length).toBe(1);
    });

    test("an Incoming upload without a document type is refused before the object upload", async () => {
        const { slug, version } = await seedAwaiting();
        const { document_type: _omitted, ...withoutType } = uploadInput(version);
        await expect(attachmentService.upload("INCOMING", slug, withoutType, fileOf(PDF, "sj.pdf", "application/pdf"), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "VALIDATION_ERROR", statusCode: 400 });
        expect(putSpy).not.toHaveBeenCalled();
        expect(await prisma.qCAttachment.count({ where: { incoming: { slug } } })).toBe(1);
    });

    test("an owner other than Incoming accepts no type or OTHER, and refuses SURAT_JALAN and PACKING_LIST", async () => {
        const lot = await seedLot({ qty: 10, good: 10 });
        const draft = (await handoverService.create({
            source_warehouse_slug: lot.ctx.qcWarehouse.slug, destination_warehouse_slug: lot.ctx.destination.slug, occurred_on: jakartaDate(),
            idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.lotSlug, expected_lot_version: 3, qty: 5 }],
        }, SYSTEM_ACTOR)).handover;
        for (const refused of ["SURAT_JALAN", "PACKING_LIST"] as const) {
            await expect(attachmentService.upload("HANDOVER", draft.slug, uploadInput(draft.version, crypto.randomUUID(), refused), fileOf(PNG, "label.png", "image/png"), SYSTEM_ACTOR))
                .rejects.toMatchObject({ code: "VALIDATION_ERROR", statusCode: 400 });
        }
        expect(putSpy).not.toHaveBeenCalled();
        const { document_type: _omitted, ...withoutType } = uploadInput(draft.version);
        const stored = await attachmentService.upload("HANDOVER", draft.slug, withoutType, fileOf(PNG, "label.png", "image/png"), SYSTEM_ACTOR);
        expect(stored.attachment.document_type).toBe("OTHER");
    });

    test("the request hash covers the document type: the same key with another type is a conflict", async () => {
        const { slug, version } = await seedAwaiting();
        const key = crypto.randomUUID();
        const first = await attachmentService.upload("INCOMING", slug, uploadInput(version, key, "OTHER"), fileOf(PDF, "sj.pdf", "application/pdf"), SYSTEM_ACTOR);
        const retry = await attachmentService.upload("INCOMING", slug, uploadInput(version, key, "OTHER"), fileOf(PDF, "sj.pdf", "application/pdf"), SYSTEM_ACTOR);
        expect(retry).toEqual({ attachment: first.attachment, replayed: true });
        await expect(attachmentService.upload("INCOMING", slug, uploadInput(version, key, "SURAT_JALAN"), fileOf(PDF, "sj.pdf", "application/pdf"), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", statusCode: 409 });
        expect(await prisma.qCAttachment.count({ where: { incoming: { slug } } })).toBe(2);
    });
});

describe("QC attachment file guards on an Incoming (BR6, BR7, AB3, AB4)", () => {
    test("an upload to a cancelled arrival is refused with QC_ATTACHMENT_LOCKED before the object upload", async () => {
        const { slug, version } = await seedCancellable();
        await incomingService.cancel(slug, { expected_version: version, idempotency_key: crypto.randomUUID(), reason: "Salah catat" }, SYSTEM_ACTOR);
        putSpy.mockClear();
        await expect(attachmentService.upload("INCOMING", slug, uploadInput(version + 1, crypto.randomUUID(), "OTHER"), fileOf(PDF, "late.pdf", "application/pdf"), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_ATTACHMENT_LOCKED", statusCode: 409 });
        expect(putSpy).not.toHaveBeenCalled();
        // Only the Surat Jalan file of the create exists.
        expect(await prisma.qCAttachment.count({ where: { incoming: { slug } } })).toBe(1);
    });

    test("a retry of an upload after the arrival is cancelled returns the first result and stores no object (S11, T08)", async () => {
        const { slug, version } = await seedCancellable();
        const input = uploadInput(version, crypto.randomUUID(), "OTHER");
        const file = () => fileOf(PDF, "sj.pdf", "application/pdf");
        const first = await attachmentService.upload("INCOMING", slug, input, file(), SYSTEM_ACTOR);
        await incomingService.cancel(slug, { expected_version: first.attachment.owner_version!, idempotency_key: crypto.randomUUID(), reason: "Salah catat" }, SYSTEM_ACTOR);
        putSpy.mockClear();
        deleteSpy.mockClear();

        const retry = await attachmentService.upload("INCOMING", slug, input, file(), SYSTEM_ACTOR);
        expect(retry).toEqual({ attachment: first.attachment, replayed: true });
        expect(putSpy).not.toHaveBeenCalled();
        expect(deleteSpy).not.toHaveBeenCalled();
        // The Surat Jalan file of the create plus the first upload; the retry added nothing.
        expect(await prisma.qCAttachment.count({ where: { incoming: { slug } } })).toBe(2);
        // The same key with another payload stays a conflict, also after the cancel.
        await expect(attachmentService.upload("INCOMING", slug, { ...input, title: "Lain" }, file(), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", statusCode: 409 });
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("a new upload after the cancel is refused with QC_ATTACHMENT_LOCKED while the first key still replays", async () => {
        const { slug, version } = await seedCancellable();
        const first = await attachmentService.upload("INCOMING", slug, uploadInput(version, crypto.randomUUID(), "OTHER"), fileOf(PDF, "a.pdf", "application/pdf"), SYSTEM_ACTOR);
        await incomingService.cancel(slug, { expected_version: first.attachment.owner_version!, idempotency_key: crypto.randomUUID(), reason: "Salah catat" }, SYSTEM_ACTOR);
        putSpy.mockClear();
        deleteSpy.mockClear();

        await expect(attachmentService.upload("INCOMING", slug, uploadInput(await versionOfSlug(slug)), fileOf(PDF, "b.pdf", "application/pdf"), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_ATTACHMENT_LOCKED", statusCode: 409 });
        expect(putSpy).not.toHaveBeenCalled();
        expect(deleteSpy).not.toHaveBeenCalled();
        expect(await prisma.qCAttachment.count({ where: { incoming: { slug } } })).toBe(2);
    });

    test("a retry of a delete after the receive status change returns the first result, not QC_ATTACHMENT_LOCKED", async () => {
        const { slug, version } = await seedCancellable();
        const added = await attachmentService.upload("INCOMING", slug, uploadInput(version, crypto.randomUUID(), "OTHER"), fileOf(PDF, "a.pdf", "application/pdf"), SYSTEM_ACTOR);
        const body = { expected_version: added.attachment.owner_version!, idempotency_key: crypto.randomUUID(), reason: "Salah unggah" };
        const removed = await attachmentService.remove("INCOMING", slug, added.attachment.slug, body, SYSTEM_ACTOR);
        // The receive needs a purchase receipt row; the cancel moves the status out of AWAITING_RECEIPT the same way.
        await incomingService.cancel(slug, { expected_version: removed.attachment.owner_version!, idempotency_key: crypto.randomUUID(), reason: "Salah catat" }, SYSTEM_ACTOR);

        const retry = await attachmentService.remove("INCOMING", slug, added.attachment.slug, body, SYSTEM_ACTOR);
        expect(retry).toEqual({ attachment: removed.attachment, replayed: true });
        // A new delete with another key on the same file is refused by the status guard.
        await expect(attachmentService.remove("INCOMING", slug, added.attachment.slug, { ...body, idempotency_key: crypto.randomUUID(), expected_version: await versionOfSlug(slug) }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_ATTACHMENT_LOCKED", statusCode: 409 });
    });

    test("after the receive a file can be added (AC13) but not deleted (AC12)", async () => {
        const lot = await seedLot({ qty: 10 });
        const slug = lot.incoming.slug;
        const added = await addFile(slug, "OTHER");
        expect(added.document_type).toBe("OTHER");
        await expect(attachmentService.remove("INCOMING", slug, added.slug, await removeInput(slug), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_ATTACHMENT_LOCKED", statusCode: 409 });
        const row = await prisma.qCAttachment.findUniqueOrThrow({ where: { slug: added.slug }, select: { deleted_at: true } });
        expect(row.deleted_at).toBeNull();
    });

    test("a delete on a cancelled arrival is refused with QC_ATTACHMENT_LOCKED", async () => {
        const { slug, version } = await seedCancellable();
        const added = await attachmentService.upload("INCOMING", slug, uploadInput(version, crypto.randomUUID(), "OTHER"), fileOf(PDF, "a.pdf", "application/pdf"), SYSTEM_ACTOR);
        await incomingService.cancel(slug, { expected_version: added.attachment.owner_version!, idempotency_key: crypto.randomUUID(), reason: "Salah catat" }, SYSTEM_ACTOR);
        await expect(attachmentService.remove("INCOMING", slug, added.attachment.slug, await removeInput(slug), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_ATTACHMENT_LOCKED", statusCode: 409 });
    });

    test("AC14: before the receive, the last Surat Jalan file goes when one Packing List file stays", async () => {
        // The arrival starts with the Surat Jalan file of its create; one Packing List file is added.
        const { slug, initialSj } = await seedAwaiting();
        const packing = await addFile(slug, "PACKING_LIST");

        const removed = await attachmentService.remove("INCOMING", slug, initialSj, await removeInput(slug), SYSTEM_ACTOR);
        expect(removed.attachment.deleted_at).not.toBeNull();
        const active = await prisma.qCAttachment.findMany({ where: { incoming: { slug }, deleted_at: null }, select: { slug: true, document_type: true } });
        expect(active).toEqual([{ slug: packing.slug, document_type: "PACKING_LIST" }]);
    });

    test("AC13: before the receive, the last Packing List file goes only when a Surat Jalan file stays; the refusal names the rule", async () => {
        // The state of an arrival with one Packing List file only: the Surat Jalan file goes first (AC14).
        const { slug, initialSj } = await seedAwaiting();
        const packing = await addFile(slug, "PACKING_LIST");
        await attachmentService.remove("INCOMING", slug, initialSj, await removeInput(slug), SYSTEM_ACTOR);

        await expect(attachmentService.remove("INCOMING", slug, packing.slug, await removeInput(slug), SYSTEM_ACTOR))
            .rejects.toMatchObject({
                code: "QC_ARRIVAL_DOCUMENT_REQUIRED",
                statusCode: 400,
                message: "Minimal satu file Surat Jalan atau Packing List harus tetap ada",
            });
        const active = await prisma.qCAttachment.count({ where: { incoming: { slug }, deleted_at: null } });
        expect(active).toBe(1);
    });

    test("two parallel deletes of the last two Surat Jalan files leave one active file (AB3)", async () => {
        // Two Surat Jalan files: the one of the create and one upload.
        const { slug, initialSj } = await seedAwaiting();
        const second = await addFile(slug, "SURAT_JALAN");
        const version = await versionOfSlug(slug);
        const body = () => ({ expected_version: version, idempotency_key: crypto.randomUUID(), reason: "Salah unggah" });

        const results = await Promise.allSettled([
            attachmentService.remove("INCOMING", slug, initialSj, body(), SYSTEM_ACTOR),
            attachmentService.remove("INCOMING", slug, second.slug, body(), SYSTEM_ACTOR),
        ]);
        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const refused = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
        expect(["STALE_VERSION", "QC_ARRIVAL_DOCUMENT_REQUIRED"]).toContain(refused?.reason?.code);
        expect(await prisma.qCAttachment.count({ where: { incoming: { slug }, document_type: "SURAT_JALAN", deleted_at: null } })).toBe(1);
    });

    test("AB5: two parallel deletes of the last Surat Jalan file and the last Packing List file leave one file of either type", async () => {
        const { slug, initialSj } = await seedAwaiting();
        const packing = await addFile(slug, "PACKING_LIST");
        const version = await versionOfSlug(slug);
        const body = () => ({ expected_version: version, idempotency_key: crypto.randomUUID(), reason: "Salah unggah" });

        const results = await Promise.allSettled([
            attachmentService.remove("INCOMING", slug, initialSj, body(), SYSTEM_ACTOR),
            attachmentService.remove("INCOMING", slug, packing.slug, body(), SYSTEM_ACTOR),
        ]);
        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const refused = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
        expect(["STALE_VERSION", "QC_ARRIVAL_DOCUMENT_REQUIRED"]).toContain(refused?.reason?.code);
        const active = await prisma.qCAttachment.count({ where: { incoming: { slug }, deleted_at: null, document_type: { in: ["SURAT_JALAN", "PACKING_LIST"] } } });
        expect(active).toBe(1);
    });

    // AB4. The receive needs a purchase receipt row, so the held transaction moves the status with the cancel fields instead:
    // the mechanism under test is the same, the delete reads the status after the lock it queued on.
    test("a delete that waits behind the owner lock is refused once the status change commits (AB4)", async () => {
        const { slug } = await seedAwaiting();
        await addFile(slug, "SURAT_JALAN");
        const extra = await addFile(slug, "OTHER");
        const body = await removeInput(slug);

        let lockHeld!: () => void;
        const held = new Promise<void>((resolve) => { lockHeld = resolve; });
        let commit!: () => void;
        const gate = new Promise<void>((resolve) => { commit = resolve; });
        // The status change takes the arrival row lock first; the delete queues behind it.
        const statusChange = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM qc_incomings WHERE slug = ${slug} FOR UPDATE`;
            lockHeld();
            await gate;
            await tx.qCIncoming.update({ where: { slug }, data: { status: "CANCELLED", cancel_reason: "Race", cancelled_by: "race@test.local", cancelled_at: new Date() } });
        }, { timeout: 20_000 });
        await held;
        const racing = attachmentService.remove("INCOMING", slug, extra.slug, body, SYSTEM_ACTOR);
        await Bun.sleep(150);
        commit();
        await statusChange;
        await expect(racing).rejects.toMatchObject({ code: "QC_ATTACHMENT_LOCKED", statusCode: 409 });
        const row = await prisma.qCAttachment.findUniqueOrThrow({ where: { slug: extra.slug }, select: { deleted_at: true } });
        expect(row.deleted_at).toBeNull();
    });
});

describe("QC attachment download disposition (BR11, AC20, AC21, AB5)", () => {
    const seedIncomingFile = async (name: string) => {
        const lot = await seedLot({ qty: 10 });
        const { attachment } = await attachmentService.upload("INCOMING", lot.incoming.slug, uploadInput(await incomingVersion(lot)), fileOf(PDF, name, "application/pdf"), SYSTEM_ACTOR);
        presignSpy.mockClear();
        return { lot, attachment };
    };
    const headerOf = () => presignSpy.mock.calls.at(-1)![2]!.contentDisposition as string;

    test("AC21: disposition attachment signs the URL with the attachment disposition and the encoded file name", async () => {
        const { lot, attachment } = await seedIncomingFile("Surat Jalan (final) é.pdf");

        await attachmentService.download("INCOMING", lot.incoming.slug, attachment.slug, SYSTEM_ACTOR, "attachment");

        expect(headerOf()).toBe(`attachment; filename*=UTF-8''Surat%20Jalan%20%28final%29%20%C3%A9.pdf`);
    });

    test("AC20: no disposition and disposition inline keep the inline disposition", async () => {
        const { lot, attachment } = await seedIncomingFile("sj.pdf");

        await attachmentService.download("INCOMING", lot.incoming.slug, attachment.slug, SYSTEM_ACTOR);
        expect(headerOf()).toBe("inline; filename*=UTF-8''sj.pdf");
        await attachmentService.download("INCOMING", lot.incoming.slug, attachment.slug, SYSTEM_ACTOR, "inline");
        expect(headerOf()).toBe("inline; filename*=UTF-8''sj.pdf");
    });

    test("RFC 5987: the apostrophe, parentheses, and asterisk of a file name are percent-encoded, for both dispositions", async () => {
        const { lot, attachment } = await seedIncomingFile("Bu's (final)*.pdf");

        for (const disposition of ["inline", "attachment"] as const) {
            await attachmentService.download("INCOMING", lot.incoming.slug, attachment.slug, SYSTEM_ACTOR, disposition);
            expect(headerOf()).toBe(`${disposition}; filename*=UTF-8''Bu%27s%20%28final%29%2A.pdf`);
        }
    });

    test("AB5: a quote and CR/LF in the file name never reach the header raw, for both dispositions", async () => {
        const { lot, attachment } = await seedIncomingFile('sj"\r\nX-Evil: 1.pdf');

        for (const disposition of ["inline", "attachment"] as const) {
            await attachmentService.download("INCOMING", lot.incoming.slug, attachment.slug, SYSTEM_ACTOR, disposition);
            expect(headerOf()).not.toMatch(/[\r\n"]/);
            expect(headerOf()).toStartWith(`${disposition}; filename*=UTF-8''`);
        }
    });
});

describe("QC attachment download scope for ISSUE and HANDOVER (AC23, AB6)", () => {
    const seedOwners = async () => {
        const lot = await seedLot({ qty: 10, good: 10 });
        const handover = (await handoverService.create({
            source_warehouse_slug: lot.ctx.qcWarehouse.slug, destination_warehouse_slug: lot.ctx.destination.slug, occurred_on: jakartaDate(),
            idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.lotSlug, expected_lot_version: 3, qty: 5 }],
        }, SYSTEM_ACTOR)).handover;
        const issue = (await issueService.create({
            type: "CONSUMPTION", purpose: "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab QC", reason: "Sampel uji",
            idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.lotSlug, expected_lot_version: (await prisma.qCLot.findUniqueOrThrow({ where: { slug: lot.lotSlug }, select: { version: true } })).version, source_condition: "GOOD", qty: 1 }],
        }, SYSTEM_ACTOR)).issue;
        const issueFile = (await attachmentService.upload("ISSUE", issue.slug, uploadInput(issue.version), fileOf(PDF, "bukti.pdf", "application/pdf"), SYSTEM_ACTOR)).attachment;
        const handoverFile = (await attachmentService.upload("HANDOVER", handover.slug, uploadInput(handover.version), fileOf(PNG, "label.png", "image/png"), SYSTEM_ACTOR)).attachment;
        return { issue, issueFile, handover, handoverFile };
    };

    test("ISSUE and HANDOVER downloads need the owner read key and the Purchase category read key", async () => {
        const { issue, issueFile, handover, handoverFile } = await seedOwners();
        const cases = [
            { type: "ISSUE", owner: issue.slug, file: issueFile.slug, ownerKey: PERMISSIONS.qc.issueRead },
            { type: "HANDOVER", owner: handover.slug, file: handoverFile.slug, ownerKey: PERMISSIONS.qc.handoverRead },
        ] as const;
        for (const { type, owner, file, ownerKey } of cases) {
            // Missing owner read key: the key of another owner type does not help.
            const wrongOwnerKey = staffActor([PERMISSIONS.qc.incomingRead, ...LOCAL_PURCHASE_KEYS]);
            await expect(attachmentService.download(type, owner, file, wrongOwnerKey, "attachment")).rejects.toMatchObject({ statusCode: 403 });
            // Missing PO category read key.
            const noCategory = staffActor([ownerKey]);
            await expect(attachmentService.download(type, owner, file, noCategory, "attachment")).rejects.toMatchObject({ statusCode: 403 });
            // Both keys present.
            const reader = staffActor([ownerKey, ...LOCAL_PURCHASE_KEYS]);
            expect((await attachmentService.download(type, owner, file, reader, "attachment")).url).toStartWith("https://s3.test/");
        }
    });
});
