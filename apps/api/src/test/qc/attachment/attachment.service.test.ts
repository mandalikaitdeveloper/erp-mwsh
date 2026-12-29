import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import * as attachmentService from "../../../modules/application/qc/attachment/attachment.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import { issueInput, LOCAL_PURCHASE_KEYS, staffActor, SYSTEM_ACTOR } from "../issue/issue.item.fixture.js";
import { cleanupPenyerahan } from "../penyerahan/penyerahan.fixture.js";
import { incomingVersion, seedAwaiting, seedLot } from "./attachment.fixture.js";
import { cleanupTracking } from "../../purchase/tracking/tracking.fixture.js";
import { cleanupShipping, createShipmentDoc, SHIPPER, seedFinishedPo } from "../../purchase/tracking/tracking.shipping.fixture.js";

// Attachments of the QC owners on the item flow (back-merge T7b; contract §10). The arrival owner reads the BR15 name DELIVERY_NOTE for a Surat Jalan file.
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
    await cleanupPenyerahan();
});
afterEach(cleanupPenyerahan);

const PDF = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n");
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const fileOf = (buffer: Buffer, name: string, type: string) => new File([new Uint8Array(buffer)], name, { type });
const pdf = (name = "sj.pdf") => fileOf(PDF, name, "application/pdf");
type DocumentType = "DELIVERY_NOTE" | "PACKING_LIST" | "OTHER";
// Owner INCOMING requires a document type; the default keeps the older cases on type OTHER.
const uploadInput = (version: number, key = crypto.randomUUID(), documentType: DocumentType = "OTHER") =>
    ({ document_type: documentType, title: "Foto SJ", expected_version: version, idempotency_key: key });

/** Uploads one file of the given type and returns the attachment with the new owner version. */
const addFile = async (slug: string, documentType: DocumentType) =>
    (await attachmentService.upload("INCOMING", slug, uploadInput(await incomingVersion(slug), crypto.randomUUID(), documentType), pdf("doc.pdf"), SYSTEM_ACTOR)).attachment;
const removeInput = async (slug: string, reason = "Salah unggah") => ({ expected_version: await incomingVersion(slug), idempotency_key: crypto.randomUUID(), reason });
const cancelInput = (version: number) => ({ expected_version: version, idempotency_key: crypto.randomUUID(), reason: "Salah catat" });
const filesOf = (slug: string) => prisma.qCAttachment.count({ where: { incoming: { slug } } });

describe("QC attachment upload (QC-23, QC-24)", () => {
    test("an upload to an Incoming stores metadata, increments the owner version, and never returns the file key", async () => {
        const lot = await seedLot();
        const version = await incomingVersion(lot.incoming_slug);
        const { attachment, replayed } = await attachmentService.upload("INCOMING", lot.incoming_slug, uploadInput(version), pdf(), SYSTEM_ACTOR);
        expect(replayed).toBe(false);
        expect(attachment).toMatchObject({ owner_type: "INCOMING", title: "Foto SJ", original_name: "sj.pdf", mime_type: "application/pdf", size_bytes: PDF.length, owner_version: version + 1, deleted_at: null });
        expect(attachment).not.toHaveProperty("file_key");
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(await incomingVersion(lot.incoming_slug)).toBe(version + 1);
        expect(await prisma.qCAuditEvent.count({ where: { incoming: { slug: lot.incoming_slug }, event_type: "ATTACHMENT_ADDED" } })).toBe(1);
    });

    test("a fake MIME, an empty file, and an oversize file are refused before the object upload", async () => {
        const lot = await seedLot();
        const version = await incomingVersion(lot.incoming_slug);
        await expect(attachmentService.upload("INCOMING", lot.incoming_slug, uploadInput(version), fileOf(PDF, "fake.png", "image/png"), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "DOCUMENT_FILE_INVALID", statusCode: 400 });
        await expect(attachmentService.upload("INCOMING", lot.incoming_slug, uploadInput(version), fileOf(Buffer.alloc(0), "empty.pdf", "application/pdf"), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "DOCUMENT_FILE_INVALID" });
        const oversize = Buffer.alloc(50 * 1024 * 1024 + 1);
        PDF.copy(oversize);
        await expect(attachmentService.upload("INCOMING", lot.incoming_slug, uploadInput(version), fileOf(oversize, "big.pdf", "application/pdf"), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "DOCUMENT_FILE_TOO_LARGE", statusCode: 413 });
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("the 31st active attachment is refused", async () => {
        const lot = await seedLot();
        const incoming = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: lot.incoming_slug }, select: { id: true, version: true } });
        await prisma.qCAttachment.createMany({
            data: Array.from({ length: 30 }, (_value, index) => ({
                slug: `qcat-seed-${index}-${crypto.randomUUID()}`, owner_type: "INCOMING" as const, incoming_id: incoming.id, title: `Seed ${index}`,
                file_key: `qc-attachments/seed/${crypto.randomUUID()}.pdf`, original_name: "seed.pdf", mime_type: "application/pdf", size_bytes: 10,
                uploaded_by: "seed@test.local", idempotency_key: crypto.randomUUID(), request_hash: "a".repeat(64),
            })),
        });
        await expect(attachmentService.upload("INCOMING", lot.incoming_slug, uploadInput(incoming.version), pdf(), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "DOCUMENT_LIMIT_REACHED", statusCode: 400 });
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("an identical retry replays; a stale owner version after the object upload removes the orphan object", async () => {
        const lot = await seedLot();
        const version = await incomingVersion(lot.incoming_slug);
        const input = uploadInput(version);
        const first = await attachmentService.upload("INCOMING", lot.incoming_slug, input, pdf(), SYSTEM_ACTOR);
        const retry = await attachmentService.upload("INCOMING", lot.incoming_slug, input, pdf(), SYSTEM_ACTOR);
        expect(retry.replayed).toBe(true);
        expect(retry.attachment.slug).toBe(first.attachment.slug);
        await expect(attachmentService.upload("INCOMING", lot.incoming_slug, { ...input, title: "Lain" }, pdf(), SYSTEM_ACTOR)).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
        putSpy.mockClear();
        await expect(attachmentService.upload("INCOMING", lot.incoming_slug, uploadInput(version), pdf("sj2.pdf"), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "STALE_VERSION", statusCode: 409 });
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(deleteSpy).toHaveBeenCalledTimes(1);
        // The two files of the arrival and the first upload.
        expect(await filesOf(lot.incoming_slug)).toBe(3);
    });

    test("a retry of an upload or a delete returns the first response, also after the delete (F5)", async () => {
        // The delete needs an arrival that waits for the receive (BR7).
        const { slug, version } = await seedAwaiting();
        const input = uploadInput(version);
        const first = await attachmentService.upload("INCOMING", slug, input, pdf(), SYSTEM_ACTOR);
        expect(await attachmentService.upload("INCOMING", slug, input, pdf(), SYSTEM_ACTOR)).toEqual({ attachment: first.attachment, replayed: true });

        const removeBody = { expected_version: version + 1, idempotency_key: crypto.randomUUID(), reason: "Salah unggah" };
        const removed = await attachmentService.remove("INCOMING", slug, first.attachment.slug, removeBody, SYSTEM_ACTOR);
        expect(removed.attachment.owner_version).toBe(version + 2);
        expect(await attachmentService.remove("INCOMING", slug, first.attachment.slug, removeBody, SYSTEM_ACTOR)).toEqual({ attachment: removed.attachment, replayed: true });
        // The upload retry after the delete returns the first upload response, not the tombstone.
        const late = await attachmentService.upload("INCOMING", slug, input, pdf(), SYSTEM_ACTOR);
        expect(late).toEqual({ attachment: first.attachment, replayed: true });
        expect(late.attachment).toMatchObject({ deleted_at: null, owner_version: version + 1 });
    });
});

describe("QC attachment download and delete (QC-24)", () => {
    test("download and delete stay inside the owner; access needs the owner permission and the PO category read key", async () => {
        const lot = await seedLot({ category: "IMPORT" });
        const other = await seedLot({ category: "IMPORT" });
        const version = await incomingVersion(lot.incoming_slug);
        const { attachment } = await attachmentService.upload("INCOMING", lot.incoming_slug, uploadInput(version), pdf(), SYSTEM_ACTOR);

        const download = await attachmentService.download("INCOMING", lot.incoming_slug, attachment.slug, SYSTEM_ACTOR);
        expect(download.url).toStartWith("https://s3.test/");
        expect(download.expires_at).toBeInstanceOf(Date);
        // Another owner never reaches this attachment.
        await expect(attachmentService.download("INCOMING", other.incoming_slug, attachment.slug, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        await expect(attachmentService.download("ISSUE", lot.incoming_slug, attachment.slug, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 404 });

        const noCategory = staffActor([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCreate, ...LOCAL_PURCHASE_KEYS]);
        await expect(attachmentService.download("INCOMING", lot.incoming_slug, attachment.slug, noCategory)).rejects.toMatchObject({ statusCode: 403 });
        const issueOnly = staffActor([PERMISSIONS.qc.issueRead, "qc:category:import:read"]);
        await expect(attachmentService.download("INCOMING", lot.incoming_slug, attachment.slug, issueOnly)).rejects.toMatchObject({ statusCode: 403 });
        const reader = staffActor([PERMISSIONS.qc.incomingRead, "qc:category:import:read"]);
        expect((await attachmentService.download("INCOMING", lot.incoming_slug, attachment.slug, reader)).url).toStartWith("https://s3.test/");
        await expect(attachmentService.remove("INCOMING", lot.incoming_slug, attachment.slug, { expected_version: version + 1, idempotency_key: crypto.randomUUID(), reason: "Salah" }, reader))
            .rejects.toMatchObject({ statusCode: 403 });
    });

    test("a delete before the receive is guarded by the version, tombstones the row, replays, and is audited", async () => {
        const { slug, version } = await seedAwaiting();
        const { attachment } = await attachmentService.upload("INCOMING", slug, uploadInput(version), pdf(), SYSTEM_ACTOR);

        await expect(attachmentService.remove("INCOMING", slug, attachment.slug, { expected_version: version, idempotency_key: crypto.randomUUID(), reason: "Salah" }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "STALE_VERSION" });
        const removeBody = { expected_version: version + 1, idempotency_key: crypto.randomUUID(), reason: "Salah unggah" };
        const removed = await attachmentService.remove("INCOMING", slug, attachment.slug, removeBody, SYSTEM_ACTOR);
        expect(removed.replayed).toBe(false);
        expect(removed.attachment.deleted_at).not.toBeNull();
        expect(removed.attachment.owner_version).toBe(version + 2);
        expect((await attachmentService.remove("INCOMING", slug, attachment.slug, removeBody, SYSTEM_ACTOR)).replayed).toBe(true);
        // Tombstone: the metadata stays, the download is gone, and the delete is audited.
        const row = await prisma.qCAttachment.findUniqueOrThrow({ where: { slug: attachment.slug } });
        expect(row).toMatchObject({ delete_reason: "Salah unggah", deleted_by: SYSTEM_ACTOR.email });
        await expect(attachmentService.download("INCOMING", slug, attachment.slug, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        expect(await prisma.qCAuditEvent.count({ where: { incoming: { slug }, event_type: "ATTACHMENT_DELETED" } })).toBe(1);
        expect(await incomingVersion(slug)).toBe(version + 2);
    });

    test("an unknown owner is 404 and the owner type selects the owner table", async () => {
        await expect(attachmentService.download("ISSUE", "qcg-unknown", "qcat-unknown", SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_DOCUMENT_NOT_FOUND", statusCode: 404 });
    });
});

describe("QC attachment document type (BR3, AC6; BR15 name DELIVERY_NOTE)", () => {
    test("an upload stores the document type and returns it on the response and on the arrival detail", async () => {
        const { slug, version } = await seedAwaiting();
        const { attachment } = await attachmentService.upload("INCOMING", slug, uploadInput(version, crypto.randomUUID(), "PACKING_LIST"), pdf("packing.pdf"), SYSTEM_ACTOR);
        expect(attachment.document_type).toBe("PACKING_LIST");
        const row = await prisma.qCAttachment.findUniqueOrThrow({ where: { slug: attachment.slug }, select: { document_type: true } });
        expect(row.document_type).toBe("PACKING_LIST");
        const detail = await incomingService.detail(slug, SYSTEM_ACTOR);
        expect(detail.attachments?.map((item) => item.document_type).sort()).toEqual(["DELIVERY_NOTE", "PACKING_LIST", "PACKING_LIST"]);
    });

    test("two parallel identical uploads make one row and one stored object (T08)", async () => {
        const { slug, version } = await seedAwaiting();
        const input = uploadInput(version, crypto.randomUUID(), "DELIVERY_NOTE");
        const results = await Promise.all([
            attachmentService.upload("INCOMING", slug, input, pdf(), SYSTEM_ACTOR),
            attachmentService.upload("INCOMING", slug, input, pdf(), SYSTEM_ACTOR),
        ]);
        expect(results.filter((result) => result.replayed)).toHaveLength(1);
        expect(results[0].attachment.slug).toBe(results[1].attachment.slug);
        // The two files of the arrival, plus one upload.
        expect(await filesOf(slug)).toBe(3);
        // A retry that lost the race removes its own object; one that arrived late replays before any put. Either way one object stays.
        expect(putSpy.mock.calls.length - deleteSpy.mock.calls.length).toBe(1);
    });

    test("an Incoming upload without a document type is refused before the object upload", async () => {
        const { slug, version } = await seedAwaiting();
        const { document_type: _omitted, ...withoutType } = uploadInput(version);
        await expect(attachmentService.upload("INCOMING", slug, withoutType, pdf(), SYSTEM_ACTOR)).rejects.toMatchObject({ code: "VALIDATION_ERROR", statusCode: 400 });
        expect(putSpy).not.toHaveBeenCalled();
        expect(await filesOf(slug)).toBe(2);
    });

    test("an owner other than Incoming accepts no type or OTHER, and refuses DELIVERY_NOTE and PACKING_LIST", async () => {
        const lot = await seedLot();
        const draft = (await issueService.create(await issueInput(lot, { type: "CONSUMPTION", qty: 1, condition: "HOLD" }), SYSTEM_ACTOR)).issue;
        for (const refused of ["DELIVERY_NOTE", "PACKING_LIST"] as const) {
            await expect(attachmentService.upload("ISSUE", draft.slug, uploadInput(draft.version, crypto.randomUUID(), refused), fileOf(PNG, "label.png", "image/png"), SYSTEM_ACTOR))
                .rejects.toMatchObject({ code: "VALIDATION_ERROR", statusCode: 400 });
        }
        expect(putSpy).not.toHaveBeenCalled();
        const { document_type: _omitted, ...withoutType } = uploadInput(draft.version);
        const stored = await attachmentService.upload("ISSUE", draft.slug, withoutType, fileOf(PNG, "label.png", "image/png"), SYSTEM_ACTOR);
        expect(stored.attachment.document_type).toBe("OTHER");
    });

    test("the request hash covers the document type: the same key with another type is a conflict", async () => {
        const { slug, version } = await seedAwaiting();
        const key = crypto.randomUUID();
        const first = await attachmentService.upload("INCOMING", slug, uploadInput(version, key, "OTHER"), pdf(), SYSTEM_ACTOR);
        const retry = await attachmentService.upload("INCOMING", slug, uploadInput(version, key, "OTHER"), pdf(), SYSTEM_ACTOR);
        expect(retry).toEqual({ attachment: first.attachment, replayed: true });
        await expect(attachmentService.upload("INCOMING", slug, uploadInput(version, key, "DELIVERY_NOTE"), pdf(), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", statusCode: 409 });
        expect(await filesOf(slug)).toBe(3);
    });
});

describe("QC attachment file guards on an Incoming (BR6, BR7, AB3, AB4)", () => {
    test("an upload to a cancelled arrival is refused with QC_ATTACHMENT_LOCKED before the object upload", async () => {
        const { slug, version } = await seedAwaiting();
        await incomingService.cancel(slug, cancelInput(version), SYSTEM_ACTOR);
        putSpy.mockClear();
        await expect(attachmentService.upload("INCOMING", slug, uploadInput(version + 1, crypto.randomUUID(), "OTHER"), pdf("late.pdf"), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_ATTACHMENT_LOCKED", statusCode: 409 });
        expect(putSpy).not.toHaveBeenCalled();
        expect(await filesOf(slug)).toBe(2);
    });

    test("a retry of an upload after the arrival is cancelled returns the first result and stores no object (S11, T08)", async () => {
        const { slug, version } = await seedAwaiting();
        const input = uploadInput(version, crypto.randomUUID(), "OTHER");
        const first = await attachmentService.upload("INCOMING", slug, input, pdf(), SYSTEM_ACTOR);
        await incomingService.cancel(slug, cancelInput(first.attachment.owner_version!), SYSTEM_ACTOR);
        putSpy.mockClear();
        deleteSpy.mockClear();

        const retry = await attachmentService.upload("INCOMING", slug, input, pdf(), SYSTEM_ACTOR);
        expect(retry).toEqual({ attachment: first.attachment, replayed: true });
        expect(putSpy).not.toHaveBeenCalled();
        expect(deleteSpy).not.toHaveBeenCalled();
        expect(await filesOf(slug)).toBe(3);
        // The same key with another payload stays a conflict, also after the cancel.
        await expect(attachmentService.upload("INCOMING", slug, { ...input, title: "Lain" }, pdf(), SYSTEM_ACTOR)).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", statusCode: 409 });
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("a retry of a delete after the status change returns the first result, not QC_ATTACHMENT_LOCKED", async () => {
        const { slug, version } = await seedAwaiting();
        const added = await attachmentService.upload("INCOMING", slug, uploadInput(version, crypto.randomUUID(), "OTHER"), pdf("a.pdf"), SYSTEM_ACTOR);
        const body = { expected_version: added.attachment.owner_version!, idempotency_key: crypto.randomUUID(), reason: "Salah unggah" };
        const removed = await attachmentService.remove("INCOMING", slug, added.attachment.slug, body, SYSTEM_ACTOR);
        await incomingService.cancel(slug, cancelInput(removed.attachment.owner_version!), SYSTEM_ACTOR);

        expect(await attachmentService.remove("INCOMING", slug, added.attachment.slug, body, SYSTEM_ACTOR)).toEqual({ attachment: removed.attachment, replayed: true });
        // A new delete with another key on the same file is refused by the status guard.
        await expect(attachmentService.remove("INCOMING", slug, added.attachment.slug, { ...body, idempotency_key: crypto.randomUUID(), expected_version: await incomingVersion(slug) }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_ATTACHMENT_LOCKED", statusCode: 409 });
    });

    test("after the receive a file can be added (AC13) but not deleted (AC12)", async () => {
        const lot = await seedLot();
        const added = await addFile(lot.incoming_slug, "OTHER");
        expect(added.document_type).toBe("OTHER");
        await expect(attachmentService.remove("INCOMING", lot.incoming_slug, added.slug, await removeInput(lot.incoming_slug), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_ATTACHMENT_LOCKED", statusCode: 409 });
        expect((await prisma.qCAttachment.findUniqueOrThrow({ where: { slug: added.slug }, select: { deleted_at: true } })).deleted_at).toBeNull();
    });

    test("AC14: before the receive, the last Surat Jalan file goes when one Packing List file stays", async () => {
        const { slug, deliveryNote, packingList } = await seedAwaiting();
        const removed = await attachmentService.remove("INCOMING", slug, deliveryNote, await removeInput(slug), SYSTEM_ACTOR);
        expect(removed.attachment.deleted_at).not.toBeNull();
        const active = await prisma.qCAttachment.findMany({ where: { incoming: { slug }, deleted_at: null }, select: { slug: true, document_type: true } });
        expect(active).toEqual([{ slug: packingList, document_type: "PACKING_LIST" }]);
    });

    test("AC13: before the receive, the last Packing List file goes only when a Surat Jalan file stays; the refusal names the rule", async () => {
        const { slug, deliveryNote, packingList } = await seedAwaiting();
        await attachmentService.remove("INCOMING", slug, deliveryNote, await removeInput(slug), SYSTEM_ACTOR);

        await expect(attachmentService.remove("INCOMING", slug, packingList, await removeInput(slug), SYSTEM_ACTOR)).rejects.toMatchObject({
            code: "QC_ARRIVAL_DOCUMENT_REQUIRED", statusCode: 400, message: "Minimal satu file Surat Jalan atau Packing List harus tetap ada",
        });
        expect(await prisma.qCAttachment.count({ where: { incoming: { slug }, deleted_at: null } })).toBe(1);
    });

    test("AB5: two parallel deletes of the last Surat Jalan file and the last Packing List file leave one file of either type", async () => {
        const { slug, deliveryNote, packingList, version } = await seedAwaiting();
        const body = () => ({ expected_version: version, idempotency_key: crypto.randomUUID(), reason: "Salah unggah" });

        const results = await Promise.allSettled([
            attachmentService.remove("INCOMING", slug, deliveryNote, body(), SYSTEM_ACTOR),
            attachmentService.remove("INCOMING", slug, packingList, body(), SYSTEM_ACTOR),
        ]);
        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const refused = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
        expect(["STALE_VERSION", "QC_ARRIVAL_DOCUMENT_REQUIRED"]).toContain(refused?.reason?.code);
        expect(await prisma.qCAttachment.count({ where: { incoming: { slug }, deleted_at: null, document_type: { in: ["DELIVERY_NOTE", "PACKING_LIST"] } } })).toBe(1);
    });

    // AB4. The receive needs a purchase receipt row, so the held transaction moves the status with the cancel fields instead:
    // the mechanism under test is the same, the delete reads the status after the lock it queued on.
    test("a delete that waits behind the owner lock is refused once the status change commits (AB4)", async () => {
        const { slug } = await seedAwaiting();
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
        expect((await prisma.qCAttachment.findUniqueOrThrow({ where: { slug: extra.slug }, select: { deleted_at: true } })).deleted_at).toBeNull();
    });
});

describe("QC attachment download disposition (BR11, AC20, AC21, AB5)", () => {
    const seedIncomingFile = async (name: string) => {
        const lot = await seedLot();
        const { attachment } = await attachmentService.upload("INCOMING", lot.incoming_slug, uploadInput(await incomingVersion(lot.incoming_slug)), pdf(name), SYSTEM_ACTOR);
        presignSpy.mockClear();
        return { lot, attachment };
    };
    const headerOf = () => presignSpy.mock.calls.at(-1)![2]!.contentDisposition as string;

    test("AC21: disposition attachment signs the URL with the attachment disposition and the encoded file name", async () => {
        const { lot, attachment } = await seedIncomingFile("Surat Jalan (final) é.pdf");
        await attachmentService.download("INCOMING", lot.incoming_slug, attachment.slug, SYSTEM_ACTOR, "attachment");
        expect(headerOf()).toBe(`attachment; filename*=UTF-8''Surat%20Jalan%20%28final%29%20%C3%A9.pdf`);
    });

    test("AC20: no disposition and disposition inline keep the inline disposition", async () => {
        const { lot, attachment } = await seedIncomingFile("sj.pdf");
        await attachmentService.download("INCOMING", lot.incoming_slug, attachment.slug, SYSTEM_ACTOR);
        expect(headerOf()).toBe("inline; filename*=UTF-8''sj.pdf");
        await attachmentService.download("INCOMING", lot.incoming_slug, attachment.slug, SYSTEM_ACTOR, "inline");
        expect(headerOf()).toBe("inline; filename*=UTF-8''sj.pdf");
    });

    test("RFC 5987: the apostrophe, parentheses, and asterisk of a file name are percent-encoded, for both dispositions", async () => {
        const { lot, attachment } = await seedIncomingFile("Bu's (final)*.pdf");
        for (const disposition of ["inline", "attachment"] as const) {
            await attachmentService.download("INCOMING", lot.incoming_slug, attachment.slug, SYSTEM_ACTOR, disposition);
            expect(headerOf()).toBe(`${disposition}; filename*=UTF-8''Bu%27s%20%28final%29%2A.pdf`);
        }
    });

    test("a long non-Latin file name is shortened so the query-encoded header stays within 512 characters, and keeps its extension", async () => {
        const { lot, attachment } = await seedIncomingFile("200000pcs 清单模板(货代发的, 要加产品图,打印一份纸质版随货, 发货前确认数量和包装要求) (2).pdf");
        for (const disposition of ["inline", "attachment"] as const) {
            await attachmentService.download("INCOMING", lot.incoming_slug, attachment.slug, SYSTEM_ACTOR, disposition);
            // Bun keeps A-Za-z0-9-_.~ raw and counts every other byte as 3 characters.
            const queryLength = Array.from(new TextEncoder().encode(headerOf())).reduce((n, b) => n + (/[A-Za-z0-9\-_.~]/.test(String.fromCharCode(b)) ? 1 : 3), 0);
            expect(queryLength).toBeLessThanOrEqual(512);
            expect(headerOf()).toStartWith(`${disposition}; filename*=UTF-8''`);
            expect(headerOf()).toEndWith(".pdf");
        }
    });

    test("AB5: a quote and CR/LF in the file name never reach the header raw, for both dispositions", async () => {
        const { lot, attachment } = await seedIncomingFile('sj"\r\nX-Evil: 1.pdf');
        for (const disposition of ["inline", "attachment"] as const) {
            await attachmentService.download("INCOMING", lot.incoming_slug, attachment.slug, SYSTEM_ACTOR, disposition);
            expect(headerOf()).not.toMatch(/[\r\n"]/);
            expect(headerOf()).toStartWith(`${disposition}; filename*=UTF-8''`);
        }
    });
});

describe("QC attachment download scope for ISSUE (AC23, AB6)", () => {
    test("an ISSUE download needs the owner read key and the Purchase category read key", async () => {
        const lot = await seedLot();
        const issue = (await issueService.create(await issueInput(lot, { type: "CONSUMPTION", qty: 1, condition: "HOLD" }), SYSTEM_ACTOR)).issue;
        const issueFile = (await attachmentService.upload("ISSUE", issue.slug, uploadInput(issue.version), pdf("bukti.pdf"), SYSTEM_ACTOR)).attachment;
        const ownerKey = PERMISSIONS.qc.issueRead;
        // Missing owner read key: the key of another owner type does not help.
        const wrongOwnerKey = staffActor([PERMISSIONS.qc.incomingRead, ...LOCAL_PURCHASE_KEYS]);
        await expect(attachmentService.download("ISSUE", issue.slug, issueFile.slug, wrongOwnerKey, "attachment")).rejects.toMatchObject({ statusCode: 403 });
        // Missing PO category read key.
        await expect(attachmentService.download("ISSUE", issue.slug, issueFile.slug, staffActor([ownerKey]), "attachment")).rejects.toMatchObject({ statusCode: 403 });
        // Both keys present.
        const reader = staffActor([ownerKey, ...LOCAL_PURCHASE_KEYS]);
        expect((await attachmentService.download("ISSUE", issue.slug, issueFile.slug, reader, "attachment")).url).toStartWith("https://s3.test/");
    });
});

// PU4 T17 (BR11, D13): a shipment incoming that waits for Terima Fisik keeps one active Packing List. The Surat Jalan rule of a
// non-shipment arrival stays (AC13, AC14 above). The database branch of T4 is the floor under the service check.
describe("the last Packing List of a shipment incoming (PU4 BR11)", () => {
    afterEach(async () => {
        await cleanupTracking();
        await cleanupShipping();
    });

    /** A shipment incoming in AWAITING_RECEIPT with one Packing List (the save) and one Surat Jalan file added after it. */
    const seedShipmentIncoming = async () => {
        const po = await seedFinishedPo({ quantities: [100], category: "LOCAL" });
        const { shipment } = await createShipmentDoc(po.po_slug, {
            idempotency_key: crypto.randomUUID(), transport_method: "SEA", items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: 60 }],
        } as Parameters<typeof createShipmentDoc>[1], SHIPPER);
        const slug = shipment.qc_incoming!.slug;
        const files = async () => prisma.qCAttachment.findMany({ where: { incoming: { slug } }, select: { slug: true, document_type: true, deleted_at: true } });
        const packingList = (await files()).find((file) => file.document_type === "PACKING_LIST")!.slug;
        const deliveryNote = (await addFile(slug, "DELIVERY_NOTE")).slug;
        return { slug, packingList, deliveryNote, files };
    };
    const refused = { statusCode: 422, code: "QC_ARRIVAL_DOCUMENT_REQUIRED", details: [{ path: ["documents"], message: "Minimal satu file Packing List harus tetap ada" }] };

    test("deleting the last active Packing List is refused with 422, also when a Surat Jalan file stays; nothing is deleted", async () => {
        const { slug, packingList, files } = await seedShipmentIncoming();

        await expect(attachmentService.remove("INCOMING", slug, packingList, await removeInput(slug), SYSTEM_ACTOR)).rejects.toMatchObject(refused);

        expect((await files()).filter((file) => file.deleted_at === null)).toHaveLength(2);
    });

    test("with a second Packing List the first one goes", async () => {
        const { slug, packingList, files } = await seedShipmentIncoming();
        await addFile(slug, "PACKING_LIST");

        const removed = await attachmentService.remove("INCOMING", slug, packingList, await removeInput(slug), SYSTEM_ACTOR);

        expect(removed.attachment.deleted_at).not.toBeNull();
        expect((await files()).filter((file) => file.deleted_at === null).map((file) => file.document_type).sort()).toEqual(["DELIVERY_NOTE", "PACKING_LIST"]);
    });

    test("a Surat Jalan file still goes while a Packing List stays", async () => {
        const { slug, deliveryNote } = await seedShipmentIncoming();

        const removed = await attachmentService.remove("INCOMING", slug, deliveryNote, await removeInput(slug), SYSTEM_ACTOR);

        expect(removed.attachment.deleted_at).not.toBeNull();
    });

    test("the database floor refuses a direct delete of the last active Packing List", async () => {
        const { slug, packingList, files } = await seedShipmentIncoming();

        // A PrismaPromise is lazy: the async wrapper runs the delete (L050).
        await expect((async () => { await prisma.qCAttachment.deleteMany({ where: { slug: packingList } }); })()).rejects.toThrow();

        expect((await files()).some((file) => file.slug === packingList)).toBe(true);
        expect(slug).toBeString();
    });
});
