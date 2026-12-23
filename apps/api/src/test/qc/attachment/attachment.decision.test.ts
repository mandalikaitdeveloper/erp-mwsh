import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { QC_BA_MAX_ACTIVE, QC_BA_MAX_BYTES } from "@erp/shared/qc/attachment/attachment.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as s3Lib from "../../../lib/s3.js";
import * as attachmentService from "../../../modules/application/qc/attachment/attachment.service.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { LOCAL_PURCHASE_KEYS, seedCountedLot, staffActor, SYSTEM_ACTOR, type IssueLot } from "../issue/issue.item.fixture.js";
import { seedBaFiles, seedDecisionCorrection, seedHold, seedLaterDecision, type SeededDecision } from "../incoming/incoming.decision-place.fixture.js";
import { cleanupPenyerahan } from "../penyerahan/penyerahan.fixture.js";
import { seedHold as seedHoldOf, type HoldKind, type SeededHold } from "../qc.fixture.js";

// Signed Berita Acara of a HOLD (lot-inspection BR52, BR53, AC62, AB14, AB17). The owner is the decision; its version is the one of the lot.
// The lot is an item lot (back-merge T7b); the HOLD rows are written directly, as before.
const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
const presignSpy = spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://s3.test/${key}`);
afterAll(() => {
    putSpy.mockRestore();
    deleteSpy.mockRestore();
    presignSpy.mockRestore();
});

let lot: IssueLot;
let hold: SeededDecision;
beforeEach(async () => {
    await cleanupPenyerahan();
    lot = await seedCountedLot({ qty: 1_000 });
    hold = await seedHold(lot.lot_id);
    putSpy.mockClear();
    deleteSpy.mockClear();
});
afterEach(cleanupPenyerahan);

const PDF = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n");
const DOCX = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0, 0x06, 0]);
const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const fileOf = (buffer: Buffer = PDF, name = "ba.pdf", type = "application/pdf") => new File([new Uint8Array(buffer)], name, { type });
const lotVersion = async (lotId = lot.lot_id) => (await prisma.qCLot.findUniqueOrThrow({ where: { id: lotId }, select: { version: true } })).version;
const uploadInput = async (over: Partial<attachmentService.UploadAttachmentInput> = {}): Promise<attachmentService.UploadAttachmentInput> =>
    ({ document_type: "BERITA_ACARA", title: "BA HOLD", expected_version: await lotVersion(), idempotency_key: crypto.randomUUID(), ...over });
const upload = async (over: Partial<attachmentService.UploadAttachmentInput> = {}, file = fileOf(), actor = SYSTEM_ACTOR) =>
    attachmentService.upload("DECISION", hold.slug, await uploadInput(over), file, actor);
const removeInput = async () => ({ expected_version: await lotVersion(), idempotency_key: crypto.randomUUID(), reason: "Salah file" });

describe("upload of a signed BA (BR52, AC62)", () => {
    test("stores the file on the HOLD and raises the version of the lot, not of the Incoming", async () => {
        const version = await lotVersion();
        const incomingVersion = (await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: lot.incoming_slug } })).version;
        const { attachment } = await upload();

        expect(attachment).toMatchObject({ owner_type: "DECISION", document_type: "BERITA_ACARA", title: "BA HOLD", owner_version: version + 1 });
        expect(await lotVersion()).toBe(version + 1);
        expect((await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: lot.incoming_slug } })).version).toBe(incomingVersion);
        expect(await prisma.qCAttachment.count({ where: { decision_id: hold.id, deleted_at: null } })).toBe(1);
        // The history of the Incoming shows the file at its lot.
        const event = await prisma.qCAuditEvent.findFirstOrThrow({ where: { event_type: "ATTACHMENT_ADDED", lot_id: lot.lot_id } });
        expect(event.incoming_id).toBe((await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: lot.incoming_slug } })).id);
    });

    test("a missing document type is the BA; another type is refused, and so is a BA on another owner", async () => {
        expect((await upload({ document_type: undefined })).attachment.document_type).toBe("BERITA_ACARA");
        await expect(upload({ document_type: "OTHER" })).rejects.toMatchObject({ statusCode: 400, code: "VALIDATION_ERROR" });
        const { version } = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: lot.incoming_slug }, select: { version: true } });
        await expect(attachmentService.upload("INCOMING", lot.incoming_slug, await uploadInput({ expected_version: version }), fileOf(), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "VALIDATION_ERROR" });
        expect(putSpy).toHaveBeenCalledTimes(1);
    });

    test("a .docx file, a file above 10 MiB, and a sixth file are refused before the object upload", async () => {
        await expect(upload({}, fileOf(DOCX, "ba.docx", DOCX_TYPE))).rejects.toMatchObject({ statusCode: 400, code: "DOCUMENT_FILE_INVALID" });
        const oversize = Buffer.alloc(QC_BA_MAX_BYTES + 1);
        PDF.copy(oversize);
        await expect(upload({}, fileOf(oversize))).rejects.toMatchObject({ statusCode: 413, code: "DOCUMENT_FILE_TOO_LARGE" });
        await seedBaFiles(hold, 5);
        await expect(upload()).rejects.toMatchObject({ statusCode: 400, code: "DOCUMENT_LIMIT_REACHED" });
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("a stale lot version is refused, and the stored object is removed; the same request replays", async () => {
        const input = await uploadInput();
        const first = await attachmentService.upload("DECISION", hold.slug, input, fileOf(), SYSTEM_ACTOR);
        expect(await attachmentService.upload("DECISION", hold.slug, input, fileOf(), SYSTEM_ACTOR)).toEqual({ attachment: first.attachment, replayed: true });
        await expect(upload({ expected_version: input.expected_version })).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        expect(putSpy).toHaveBeenCalledTimes(2);
        expect(deleteSpy).toHaveBeenCalledTimes(1);
    });

    test("the key of another officer is a conflict: nobody gets the result of somebody else (T08)", async () => {
        const keys = [PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingDecide, ...LOCAL_PURCHASE_KEYS];
        const other = staffActor(keys);
        const conflict = { statusCode: 409, code: "IDEMPOTENCY_CONFLICT" };
        const input = await uploadInput();
        const { attachment } = await attachmentService.upload("DECISION", hold.slug, input, fileOf(), SYSTEM_ACTOR);
        await expect(attachmentService.upload("DECISION", hold.slug, input, fileOf(), other)).rejects.toMatchObject(conflict);

        const remove = await removeInput();
        await attachmentService.remove("DECISION", hold.slug, attachment.slug, remove, SYSTEM_ACTOR);
        await expect(attachmentService.remove("DECISION", hold.slug, attachment.slug, remove, other)).rejects.toMatchObject(conflict);
        expect((await attachmentService.remove("DECISION", hold.slug, attachment.slug, remove, SYSTEM_ACTOR)).replayed).toBe(true);
    });

    test("two equal uploads at the same time store one file on the HOLD (T08)", async () => {
        const input = await uploadInput();
        const results = await Promise.all([1, 2].map(() => attachmentService.upload("DECISION", hold.slug, input, fileOf(), SYSTEM_ACTOR)));
        expect(results.map((result) => result.replayed).sort()).toEqual([false, true]);
        expect(await prisma.qCAttachment.count({ where: { decision_id: hold.id } })).toBe(1);
        expect(putSpy.mock.calls.length - deleteSpy.mock.calls.length).toBe(1);
    });

    test("a corrected HOLD takes no new file, but its files stay readable (BR57)", async () => {
        const { attachment } = await upload();
        await seedDecisionCorrection(hold);
        putSpy.mockClear();
        await expect(upload()).rejects.toMatchObject({ statusCode: 409, code: "QC_ATTACHMENT_LOCKED" });
        expect(putSpy).not.toHaveBeenCalled();
        expect((await attachmentService.download("DECISION", hold.slug, attachment.slug, SYSTEM_ACTOR)).url).toStartWith("https://s3.test/");
    });

    test("a decided result is no owner of a file", async () => {
        const later = await seedLaterDecision(lot.lot_id, hold, { good: 0, reject: 9 });
        await expect(attachmentService.upload("DECISION", later.slug, await uploadInput(), fileOf(), SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("access to a BA (AB14)", () => {
    test("a file is reached only through its own HOLD", async () => {
        const { attachment } = await upload();
        const other = await seedCountedLot({ qty: 10 });
        const otherHold = await seedHold(other.lot_id);
        await expect(attachmentService.download("DECISION", otherHold.slug, attachment.slug, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        await expect(attachmentService.remove("DECISION", otherHold.slug, attachment.slug, { ...await removeInput(), expected_version: await lotVersion(other.lot_id) }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 404 });
        await expect(attachmentService.download("INCOMING", lot.incoming_slug, attachment.slug, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 404 });
    });

    test("the upload needs the decide key and the PO category read key; the download needs the Incoming read key", async () => {
        const decider = staffActor([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingDecide, ...LOCAL_PURCHASE_KEYS]);
        const { attachment } = await upload({}, fileOf(), decider);
        const arrivalWriter = staffActor([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCreate, ...LOCAL_PURCHASE_KEYS]);
        await expect(upload({}, fileOf(), arrivalWriter)).rejects.toMatchObject({ statusCode: 403 });
        const noCategory = staffActor([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingDecide]);
        await expect(upload({}, fileOf(), noCategory)).rejects.toMatchObject({ statusCode: 403 });
        await expect(attachmentService.download("DECISION", hold.slug, attachment.slug, noCategory)).rejects.toMatchObject({ statusCode: 403 });
        expect(putSpy).toHaveBeenCalledTimes(1);
    });
});

describe("delete of a BA (BR53, AC62, AB17)", () => {
    test("works while the HOLD is open, and is refused after a later decision", async () => {
        const first = await upload();
        const removed = await attachmentService.remove("DECISION", hold.slug, first.attachment.slug, await removeInput(), SYSTEM_ACTOR);
        expect(removed.attachment.owner_version).toBe(await lotVersion());

        const second = await upload();
        const later = await seedLaterDecision(lot.lot_id, hold, { good: 0, reject: 9 });
        const remove = async () => attachmentService.remove("DECISION", hold.slug, second.attachment.slug, await removeInput(), SYSTEM_ACTOR);
        await expect(remove()).rejects.toMatchObject({ statusCode: 409, code: "QC_ATTACHMENT_LOCKED" });
        expect(await prisma.qCAttachment.count({ where: { decision_id: hold.id, deleted_at: null } })).toBe(1);

        // AC67: the correction of the only later decision opens the HOLD again.
        await seedDecisionCorrection(later);
        expect((await remove()).replayed).toBe(false);
    });

    test("is refused on a corrected HOLD: the BA stays as the record", async () => {
        const { attachment } = await upload();
        await seedDecisionCorrection(hold);
        await expect(attachmentService.remove("DECISION", hold.slug, attachment.slug, await removeInput(), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "QC_ATTACHMENT_LOCKED" });
    });
});

describe("delete of a BA of each owner kind (BR53; form-templates plan N5)", () => {
    const TYPES = { decision: "DECISION", count: "COUNT" } as const;
    const correct = async (incoming_id: string, hold: SeededHold) => {
        await prisma.qCIncomingCorrection.create({
            data: {
                slug: `qcx-${crypto.randomUUID()}`, incoming_id, reason: "Koreksi fixture", occurred_on: new Date(new Date().toISOString().slice(0, 10)),
                created_by: "qc@test.local", created_by_id: "qc", ...(hold.kind === "decision" ? { kind: "DECISION", decision_id: hold.id } : { kind: "COUNT", count_id: hold.id }),
            },
        });
    };

    test.each([["decision", "count"], ["count", "decision"]] as const)(
        "a %s HOLD: works while it is open or open again, refused while a later check ends it and after its correction",
        async (kind: HoldKind, other: HoldKind) => {
            const { incoming_id } = await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_id }, select: { incoming_id: true } });
            const seed = (of: HoldKind, second: number) => seedHoldOf(of, { incoming_id, lot_id: lot.lot_id }, new Date(Date.now() + second * 1_000));
            const owner = await seed(kind, 60);
            const upload = async () => (await attachmentService.upload(TYPES[kind], owner.slug, await uploadInput(), fileOf(), SYSTEM_ACTOR)).attachment.slug;
            const remove = async (file: string) => attachmentService.remove(TYPES[kind], owner.slug, file, await removeInput(), SYSTEM_ACTOR);
            const activeFiles = () => prisma.qCAttachment.count({ where: { deleted_at: null, OR: [{ decision_id: owner.id }, { count_id: owner.id }] } });
            const locked = { statusCode: 409, code: "QC_ATTACHMENT_LOCKED" };
            const [first, second, third] = [await upload(), await upload(), await upload()];
            for (let file = 4; file <= QC_BA_MAX_ACTIVE; file += 1) await upload();
            await expect(upload()).rejects.toMatchObject({ statusCode: 400, code: "DOCUMENT_LIMIT_REACHED" });

            // Open. A later check of the other kind does not end it.
            await seed(other, 120);
            await remove(first);
            // A deleted file is not an active one, so it gives its place back.
            await upload();
            expect(await activeFiles()).toBe(QC_BA_MAX_ACTIVE);

            // Ended by a later check of its own kind.
            const later = await seed(kind, 180);
            await expect(remove(second)).rejects.toMatchObject(locked);
            expect(await activeFiles()).toBe(QC_BA_MAX_ACTIVE);

            // Open again after the correction of the later check.
            await correct(incoming_id, later);
            await remove(second);
            expect(await activeFiles()).toBe(QC_BA_MAX_ACTIVE - 1);

            await correct(incoming_id, owner);
            await expect(remove(third)).rejects.toMatchObject(locked);
            expect(await activeFiles()).toBe(QC_BA_MAX_ACTIVE - 1);
        },
    );
});

describe("routes", () => {
    const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });
    let decider = "";
    let creator = "";
    beforeAll(async () => {
        decider = await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingDecide, ...LOCAL_PURCHASE_KEYS]);
        creator = await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCreate, ...LOCAL_PURCHASE_KEYS]);
    });
    const post = async (path: string, authorization: string | null, file = fileOf()) => {
        const body = new FormData();
        for (const [key, value] of Object.entries(await uploadInput())) body.append(key, String(value));
        body.append("file", file);
        return app.request(`/api/app/qc/attachment/${path}`, { method: "POST", ...(authorization && { headers: { Authorization: `Bearer ${authorization}` } }), body });
    };

    test("401 without a token, 403 without the decide key, 201 with it", async () => {
        expect((await post(`DECISION/${hold.slug}`, null)).status).toBe(401);
        expect((await post(`DECISION/${hold.slug}`, creator)).status).toBe(403);
        expect((await post(`DECISION/${hold.slug}`, decider)).status).toBe(201);
    });

    test("the decide key opens no other owner type", async () => {
        expect((await post(`INCOMING/${lot.incoming_slug}`, decider)).status).toBe(403);
        expect((await post(`ISSUE/any`, decider)).status).toBe(403);
    });

    test("413 from the body limit of this owner type, before the file is parsed", async () => {
        const response = await post(`DECISION/${hold.slug}`, decider, fileOf(Buffer.alloc(12 * 1024 * 1024)));
        expect(response.status).toBe(413);
        expect((await response.json() as { code: string }).code).toBe("DOCUMENT_FILE_TOO_LARGE");
    });
});
