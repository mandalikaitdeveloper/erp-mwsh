import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import { arrivalLockKey } from "../../../modules/application/qc/incoming/internal/incoming-arrival-lock.shared.js";
import { logger } from "../../../lib/logger.js";
import * as s3Lib from "../../../lib/s3.js";
import { loadSupplierCoverage } from "../../../modules/application/purchase/internal/purchase.coverage.shared.js";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { fakeS3Storage, jakartaDate, pdfFile, SYSTEM_ACTOR } from "../../qc/incoming/incoming.fixture.js";
import { cleanupTracking, day, seedShipment, seedTrackingPo, trackingActor, type TrackingPoFixture } from "./tracking.fixture.js";

// bun test --serial src/test/purchase/tracking/tracking.arrival-files.test.ts
// Tandai Tiba with the Surat Jalan files (rework T26): AC1–AC5, AC14–AC16, AB1, BR2, BR9, SF1, SF2, T07, T08.
// The files, the attachments, `sj_document_required`, the audit events, and `arrived_on` commit in ONE transaction.
const P = PERMISSIONS.purchase;
const QC_WAREHOUSE_PREFIX = "trk-arrf-wh-";
const ARRIVER = trackingActor([P.trackingRead, P.trackingWrite, P.localRead, P.localReceive, PERMISSIONS.qc.incomingCreate], "arrf-arriver");
const NO_QC_CREATE = trackingActor([P.trackingRead, P.trackingWrite, P.localRead, P.localReceive], "arrf-noqc");

fakeS3Storage();
const putSpy = spyOn(s3Lib, "putObject");
const deleteSpy = spyOn(s3Lib, "deleteObject");

const cleanup = async () => {
    await cleanupTracking();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: QC_WAREHOUSE_PREFIX } } });
};
beforeEach(async () => {
    await cleanup();
    // The arrival needs one active QC_INCOMING warehouse for its QC documents (A6, A7).
    await seedQcWarehouse("QC Arrival base");
    putSpy.mockReset();
    putSpy.mockImplementation(async () => {});
    deleteSpy.mockReset();
    deleteSpy.mockImplementation(async () => {});
});
afterEach(cleanup);

const createWarehouse = async (stockRole: "STANDARD" | "QC_INCOMING", name?: string): Promise<string> => {
    const tag = crypto.randomUUID().slice(0, 8);
    const warehouse = await prisma.warehouse.create({
        data: { slug: `${QC_WAREHOUSE_PREFIX}${tag}`, name: name ?? `Arrival ${tag}`, type: ["RAW_MATERIAL"], stock_role: stockRole, updated_by: "arrival-fixture@test.local" },
        select: { slug: true },
    });
    return warehouse.slug;
};
const seedQcWarehouse = (name?: string): Promise<string> => createWarehouse("QC_INCOMING", name);
// The destination of the arrival: an active STANDARD RM warehouse (BR12).
const seedDestination = (): Promise<string> => createWarehouse("STANDARD");

const arrivalBody = (destinationSlug: string, over: Record<string, unknown> = {}) => ({
    idempotency_key: crypto.randomUUID(),
    expected_revision: 1,
    arrived_on: jakartaDate(),
    destination_warehouse_slug: destinationSlug,
    sj_number: "SJ-FILES-1",
    sj_date: jakartaDate(),
    ...over,
});

/** A PDF of the given size (the header keeps the magic bytes valid). */
const bigPdf = (name: string, bytes: number): File => {
    const content = new Uint8Array(bytes);
    content.set(Buffer.from("%PDF-1.7\n"));
    return new File([content], name, { type: "application/pdf" });
};

const MB = 1024 * 1024;
const setup = async (quantities = [100], shipped = 60) => {
    const po = await seedTrackingPo({ quantities });
    const shipment = await seedShipment(po, { reference: "SJ-SUP-01", shipped_on: day("2026-11-10"), items: [{ index: 0, qty: shipped }] });
    return { po, shipment, warehouse: await seedDestination() };
};
const incomingsOf = (po: TrackingPoFixture) => prisma.qCIncoming.findMany({ where: { po_id: po.po_id } });
const arrivedOn = async (shipmentId: string) => (await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipmentId }, select: { arrived_on: true } })).arrived_on;
const openQuantity = async (po: TrackingPoFixture) => {
    const [coverage] = await loadSupplierCoverage(prisma, [po.po_id]);
    return { open: coverage?.open_qty.toNumber(), active: coverage?.active_incoming_qty.toNumber() };
};

describe("the arrival saves the files with the arrival (AC1, AC5, AB2, BR2)", () => {
    test("stores a Surat Jalan and a Packing List file with type, title, and audit event, and sets arrived_on in one commit", async () => {
        const { po, shipment, warehouse } = await setup();

        const { arrival, replayed } = await trackingService.arriveShipment(
            po.po_slug, shipment.slug, arrivalBody(warehouse, { sj_number: " SJ-DOC-1 " }), ARRIVER,
            { sj_files: [pdfFile("sj.pdf", "a")], packing_list_files: [pdfFile("packing.pdf", "b")] },
        );

        expect(replayed).toBe(false);
        expect(arrival.revision).toBe(2);
        const [incoming] = await incomingsOf(po);
        expect(incoming).toMatchObject({ slug: arrival.qc_incoming.slug, sj_document_required: true, version: 1, tracking_shipment_id: shipment.id });
        const files = await prisma.qCAttachment.findMany({ where: { incoming_id: incoming!.id }, orderBy: { created_at: "asc" } });
        expect(files.map((file) => ({ type: file.document_type, title: file.title, name: file.original_name, by: file.uploaded_by, deleted: file.deleted_at })))
            .toEqual([
                { type: "SURAT_JALAN", title: "Surat Jalan SJ-DOC-1", name: "sj.pdf", by: ARRIVER.email, deleted: null },
                { type: "PACKING_LIST", title: "Packing List SJ-DOC-1", name: "packing.pdf", by: ARRIVER.email, deleted: null },
            ]);
        for (const file of files) expect(file.file_key).toMatch(new RegExp(`^qc-attachments/incoming/${incoming!.id}/[0-9a-f-]{36}\\.pdf$`));
        expect(putSpy).toHaveBeenCalledTimes(2);
        expect(putSpy.mock.calls.map((call) => call[0]).sort()).toEqual(files.map((file) => file.file_key).sort());
        expect(deleteSpy).not.toHaveBeenCalled();
        const events = await prisma.qCAuditEvent.findMany({ where: { incoming_id: incoming!.id }, select: { event_type: true, actor_email: true } });
        expect(events.map((event) => event.event_type).sort()).toEqual(["ATTACHMENT_ADDED", "ATTACHMENT_ADDED", "INCOMING_CREATED"]);
        expect(events.every((event) => event.actor_email === ARRIVER.email)).toBe(true);
        expect((await arrivedOn(shipment.id))?.toISOString().slice(0, 10)).toBe(arrivalBody(warehouse).arrived_on);
        expect(await prisma.purchaseTrackingChange.count({ where: { po_id: po.po_id, operation: "UPDATE", target: "SHIPMENT" } })).toBe(1);
    });

    test("one insert holds all attachment rows: five files make five rows and five events from one arrival (N+1 guard)", async () => {
        const { po, shipment, warehouse } = await setup();
        await trackingService.arriveShipment(po.po_slug, shipment.slug, arrivalBody(warehouse), ARRIVER, {
            sj_files: [pdfFile("1.pdf", "1"), pdfFile("2.pdf", "2")], packing_list_files: [pdfFile("3.pdf", "3"), pdfFile("4.pdf", "4"), pdfFile("5.pdf", "5")],
        });

        const [incoming] = await incomingsOf(po);
        const rows = await prisma.qCAttachment.findMany({ where: { incoming_id: incoming!.id }, orderBy: { created_at: "asc" }, select: { document_type: true, original_name: true } });
        expect(rows.map((row) => `${row.document_type}:${row.original_name}`)).toEqual([
            "SURAT_JALAN:1.pdf", "SURAT_JALAN:2.pdf", "PACKING_LIST:3.pdf", "PACKING_LIST:4.pdf", "PACKING_LIST:5.pdf",
        ]);
        expect(await prisma.qCAuditEvent.count({ where: { incoming_id: incoming!.id, event_type: "ATTACHMENT_ADDED" } })).toBe(5);
        expect(putSpy).toHaveBeenCalledTimes(5);
    });

    test("an arrival does not change the PO open quantity, status, or version (AC14)", async () => {
        const { po, shipment, warehouse } = await setup();
        await trackingService.arriveShipment(po.po_slug, shipment.slug, arrivalBody(warehouse), ARRIVER, { sj_files: [pdfFile()] });

        expect(await openQuantity(po)).toEqual({ open: 100, active: 60 });
        const row = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id } });
        expect(row).toMatchObject({ status: "ORDERED", version: 1 });
    });
});

describe("BR1 and BR2: one file of either type is enough, and the SJ number and date are optional (AC1, AC2, AC5, AC6)", () => {
    test("AC1: one Packing List file and no SJ file saves the arrival with 60 kg and one Packing List file", async () => {
        const { po, shipment, warehouse } = await setup();

        const { arrival } = await trackingService.arriveShipment(
            po.po_slug, shipment.slug, arrivalBody(warehouse), ARRIVER, { sj_files: [], packing_list_files: [pdfFile("packing.pdf", "pl")] },
        );

        const [incoming] = await incomingsOf(po);
        expect(incoming!.slug).toBe(arrival.qc_incoming.slug);
        const items = await prisma.qCIncomingItem.findMany({ where: { incoming_id: incoming!.id }, select: { sj_qty: true } });
        expect(items.map((item) => item.sj_qty.toNumber())).toEqual([60]);
        const files = await prisma.qCAttachment.findMany({ where: { incoming_id: incoming!.id }, select: { document_type: true, title: true } });
        expect(files).toEqual([{ document_type: "PACKING_LIST", title: "Packing List SJ-FILES-1" }]);
    });

    test("AC2: one Surat Jalan file saves the arrival with one Surat Jalan file", async () => {
        const { po, shipment, warehouse } = await setup();

        await trackingService.arriveShipment(po.po_slug, shipment.slug, arrivalBody(warehouse), ARRIVER, { sj_files: [pdfFile("sj.pdf", "sj")] });

        const [incoming] = await incomingsOf(po);
        const files = await prisma.qCAttachment.findMany({ where: { incoming_id: incoming!.id }, select: { document_type: true, title: true } });
        expect(files).toEqual([{ document_type: "SURAT_JALAN", title: "Surat Jalan SJ-FILES-1" }]);
    });

    test("AC5: no reference, no ship date, a Packing List file, and empty SJ number and date save the arrival with null SJ data", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const shipment = await seedShipment(po, { items: [{ index: 0, qty: 60 }] });
        const warehouse = await seedDestination();

        await trackingService.arriveShipment(
            po.po_slug, shipment.slug, arrivalBody(warehouse, { sj_number: null, sj_date: null }), ARRIVER, { sj_files: [], packing_list_files: [pdfFile("packing.pdf", "pl")] },
        );

        const [incoming] = await incomingsOf(po);
        expect(incoming).toMatchObject({ sj_number: null, sj_date: null, sj_document_required: true });
        const files = await prisma.qCAttachment.findMany({ where: { incoming_id: incoming!.id }, select: { document_type: true, title: true } });
        expect(files).toEqual([{ document_type: "PACKING_LIST", title: `Packing List ${incoming!.incoming_number}` }]);
    });

    test("AC6: the shipment read carries the reference SJ-01 and the ship date 2026-12-08 that Tandai Tiba prefills", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const shipment = await seedShipment(po, { reference: "SJ-01", shipped_on: day("2026-12-08"), items: [{ index: 0, qty: 60 }] });

        const read = await trackingService.getShipment(po.po_slug, shipment.slug, ARRIVER);

        expect(read.reference).toBe("SJ-01");
        expect(read.shipped_on?.toISOString().slice(0, 10)).toBe("2026-12-08");
    });
});

describe("the files are checked before any object is stored (AC2–AC4, AC15, AC16, BR9)", () => {
    const expectUntouched = async (po: TrackingPoFixture, shipmentId: string) => {
        expect(putSpy).not.toHaveBeenCalled();
        expect(await incomingsOf(po)).toHaveLength(0);
        expect(await prisma.qCAttachment.count()).toBe(0);
        expect(await arrivedOn(shipmentId)).toBeNull();
    };

    test("AC3: no file is refused with QC_ARRIVAL_DOCUMENT_REQUIRED at the documents path; no arrival exists and SH-01 stays not arrived", async () => {
        const { po, shipment, warehouse } = await setup();
        await expect(trackingService.arriveShipment(po.po_slug, shipment.slug, arrivalBody(warehouse), ARRIVER, { sj_files: [] }))
            .rejects.toMatchObject({
                code: "QC_ARRIVAL_DOCUMENT_REQUIRED",
                statusCode: 400,
                message: "Lampirkan minimal 1 file Surat Jalan atau Packing List",
                details: [{ path: ["documents"] }],
            });
        await expectUntouched(po, shipment.id);
    });

    test("a 60 MB Surat Jalan file is refused with 413 at its part and index, and the remainder stays (AC4)", async () => {
        const { po, shipment, warehouse } = await setup();
        await expect(trackingService.arriveShipment(po.po_slug, shipment.slug, arrivalBody(warehouse), ARRIVER, { sj_files: [bigPdf("besar.pdf", 60 * MB)] }))
            .rejects.toMatchObject({ code: "DOCUMENT_FILE_TOO_LARGE", statusCode: 413, details: [{ path: ["sj_files", 0] }] });
        await expectUntouched(po, shipment.id);
        expect(await openQuantity(po)).toEqual({ open: 100, active: 0 });
    });

    test("a .docx file and a disguised file are refused with a file type error at their part and index (AC15, AB6)", async () => {
        const { po, shipment, warehouse } = await setup();
        const docx = new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00])], "sj.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
        await expect(trackingService.arriveShipment(po.po_slug, shipment.slug, arrivalBody(warehouse), ARRIVER, { sj_files: [docx] }))
            .rejects.toMatchObject({ code: "DOCUMENT_FILE_INVALID", statusCode: 400, details: [{ path: ["sj_files", 0] }] });
        const disguised = new File([new Uint8Array(Buffer.from("MZ not a pdf"))], "packing.pdf", { type: "application/pdf" });
        await expect(trackingService.arriveShipment(po.po_slug, shipment.slug, arrivalBody(warehouse), ARRIVER, { sj_files: [pdfFile()], packing_list_files: [pdfFile("ok.pdf", "ok"), disguised] }))
            .rejects.toMatchObject({ code: "DOCUMENT_FILE_INVALID", statusCode: 400, details: [{ path: ["packing_list_files", 1] }] });
        await expectUntouched(po, shipment.id);
    });

    test("a sixth file, a fifth Packing List file, and a total over 100 MB are refused before any object is stored (BR9)", async () => {
        const { po, shipment, warehouse } = await setup();
        await expect(trackingService.arriveShipment(po.po_slug, shipment.slug, arrivalBody(warehouse), ARRIVER, {
            sj_files: [pdfFile("1.pdf", "1"), pdfFile("2.pdf", "2"), pdfFile("3.pdf", "3")], packing_list_files: [pdfFile("4.pdf", "4"), pdfFile("5.pdf", "5"), pdfFile("6.pdf", "6")],
        })).rejects.toMatchObject({ code: "DOCUMENT_LIMIT_REACHED", statusCode: 400 });
        await expect(trackingService.arriveShipment(po.po_slug, shipment.slug, arrivalBody(warehouse), ARRIVER, {
            sj_files: [pdfFile()], packing_list_files: [1, 2, 3, 4, 5].map((index) => pdfFile(`p${index}.pdf`, String(index))),
        })).rejects.toMatchObject({ code: "DOCUMENT_LIMIT_REACHED", statusCode: 400 });
        // Each file stays under 50 MB, the three together pass 100 MB.
        await expect(trackingService.arriveShipment(po.po_slug, shipment.slug, arrivalBody(warehouse), ARRIVER, {
            sj_files: [bigPdf("a.pdf", 40 * MB), bigPdf("b.pdf", 40 * MB)], packing_list_files: [bigPdf("c.pdf", 30 * MB)],
        })).rejects.toMatchObject({ code: "DOCUMENT_FILE_TOO_LARGE", statusCode: 413 });
        await expectUntouched(po, shipment.id);
    });

    test("five files in one save are accepted (BR9)", async () => {
        const { po, shipment, warehouse } = await setup();
        await trackingService.arriveShipment(po.po_slug, shipment.slug, arrivalBody(warehouse), ARRIVER, {
            sj_files: [pdfFile("1.pdf", "1")], packing_list_files: [2, 3, 4, 5].map((index) => pdfFile(`${index}.pdf`, String(index))),
        });
        expect(await prisma.qCAttachment.count()).toBe(5);
        expect(putSpy).toHaveBeenCalledTimes(5);
    });
});

describe("a second arrival after a QC cancel needs its own Surat Jalan file (AC16)", () => {
    const cancelFirst = (incomingSlug: string) =>
        incomingService.cancel(incomingSlug, { expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Barang belum datang" }, SYSTEM_ACTOR);

    test("refuses the arrival without a file, then accepts a new file as a second incoming with its own attachment; the first attachment stays", async () => {
        const { po, shipment, warehouse } = await setup();
        const first = await trackingService.arriveShipment(po.po_slug, shipment.slug, arrivalBody(warehouse), ARRIVER, { sj_files: [pdfFile("sj-first.pdf", "first")] });
        await cancelFirst(first.arrival.qc_incoming.slug);
        const reopened = await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id }, select: { revision: true, arrived_on: true } });
        expect(reopened.arrived_on).toBeNull();
        const firstIncoming = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: first.arrival.qc_incoming.slug } });
        const firstBefore = await prisma.qCAttachment.findMany({ where: { incoming_id: firstIncoming.id, document_type: "SURAT_JALAN" } });
        expect(firstBefore).toHaveLength(1);
        putSpy.mockClear();

        // a. no file: refused, nothing changes, no object is stored
        await expect(trackingService.arriveShipment(po.po_slug, shipment.slug, arrivalBody(warehouse, { expected_revision: reopened.revision }), ARRIVER, { sj_files: [] }))
            .rejects.toMatchObject({ code: "QC_ARRIVAL_DOCUMENT_REQUIRED", statusCode: 400, details: [{ path: ["documents"] }] });
        expect(await arrivedOn(shipment.id)).toBeNull();
        expect(await incomingsOf(po)).toHaveLength(1);
        expect(await prisma.qCAttachment.count()).toBe(1);
        expect(putSpy).not.toHaveBeenCalled();

        // b. a new file: a second incoming with exactly one active Surat Jalan attachment of its own
        const second = await trackingService.arriveShipment(po.po_slug, shipment.slug, arrivalBody(warehouse, { expected_revision: reopened.revision }), ARRIVER, { sj_files: [pdfFile("sj-second.pdf", "second")] });
        expect(second.arrival.qc_incoming.slug).not.toBe(first.arrival.qc_incoming.slug);
        expect(await incomingsOf(po)).toHaveLength(2);
        const secondIncoming = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: second.arrival.qc_incoming.slug } });
        expect(secondIncoming.sj_document_required).toBe(true);
        const secondFiles = await prisma.qCAttachment.findMany({ where: { incoming_id: secondIncoming.id, document_type: "SURAT_JALAN", deleted_at: null } });
        expect(secondFiles.map((file) => file.original_name)).toEqual(["sj-second.pdf"]);
        expect(putSpy).toHaveBeenCalledTimes(1);

        // c. the first attachment still belongs to the first incoming and is active
        const firstAfter = await prisma.qCAttachment.findMany({ where: { incoming_id: firstIncoming.id, document_type: "SURAT_JALAN" } });
        expect(firstAfter.map((file) => ({ id: file.id, incoming: file.incoming_id, deleted: file.deleted_at })))
            .toEqual(firstBefore.map((file) => ({ id: file.id, incoming: firstIncoming.id, deleted: null })));
        expect(await prisma.qCAttachment.count({ where: { id: firstBefore[0]!.id, incoming_id: firstIncoming.id, deleted_at: null } })).toBe(1);
        expect(deleteSpy).not.toHaveBeenCalled();
    });
});

describe("a refused arrival never reaches storage (SF1, SF2, L232)", () => {
    test("a forbidden actor is refused before any file is read, for a missing key and for an unknown PO (SF1)", async () => {
        const { po, shipment, warehouse } = await setup();
        const sj = pdfFile("sj.pdf", "forbidden");
        const readSpy = spyOn(sj, "arrayBuffer");
        await expect(trackingService.arriveShipment(po.po_slug, shipment.slug, arrivalBody(warehouse), NO_QC_CREATE, { sj_files: [sj] }))
            .rejects.toMatchObject({ statusCode: 403 });
        const other = pdfFile("sj.pdf", "unknown po");
        const otherSpy = spyOn(other, "arrayBuffer");
        await expect(trackingService.arriveShipment("po-unknown", shipment.slug, arrivalBody(warehouse), ARRIVER, { sj_files: [other] }))
            .rejects.toMatchObject({ statusCode: 404 });
        expect(readSpy).not.toHaveBeenCalled();
        expect(otherSpy).not.toHaveBeenCalled();
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("a stale revision and an already arrived shipment are refused before any object is stored (SF2)", async () => {
        const { po, shipment, warehouse } = await setup();
        await expect(trackingService.arriveShipment(po.po_slug, shipment.slug, arrivalBody(warehouse, { expected_revision: 7 }), ARRIVER, { sj_files: [pdfFile()] }))
            .rejects.toMatchObject({ code: "STALE_VERSION", statusCode: 409 });
        expect(putSpy).not.toHaveBeenCalled();

        await trackingService.arriveShipment(po.po_slug, shipment.slug, arrivalBody(warehouse), ARRIVER, { sj_files: [pdfFile()] });
        putSpy.mockClear();
        await expect(trackingService.arriveShipment(po.po_slug, shipment.slug, arrivalBody(warehouse, { expected_revision: 2 }), ARRIVER, { sj_files: [pdfFile("again.pdf", "again")] }))
            .rejects.toMatchObject({ code: "SHIPMENT_ALREADY_ARRIVED", statusCode: 409 });
        expect(putSpy).not.toHaveBeenCalled();
        expect(deleteSpy).not.toHaveBeenCalled();
        expect(await prisma.qCAttachment.count()).toBe(1);
    });
});

describe("a failure after the store deletes every stored object (BR2, T07)", () => {
    test("a shipment revision that changes after the cheap read and before the transaction is refused and the objects go away", async () => {
        const { po, shipment, warehouse } = await setup();
        // The first put runs after the cheap read: another writer changes the shipment right there.
        putSpy.mockImplementationOnce(async () => {
            await prisma.purchaseTrackingShipment.update({ where: { id: shipment.id }, data: { revision: { increment: 1 } } });
        });

        await expect(trackingService.arriveShipment(po.po_slug, shipment.slug, arrivalBody(warehouse), ARRIVER, { sj_files: [pdfFile("sj.pdf", "s")], packing_list_files: [pdfFile("packing.pdf", "p")] }))
            .rejects.toMatchObject({ code: "STALE_VERSION", statusCode: 409 });

        expect(putSpy).toHaveBeenCalledTimes(2);
        expect(deleteSpy.mock.calls.map((call) => call[0]).sort()).toEqual(putSpy.mock.calls.map((call) => call[0]).sort());
        expect(await incomingsOf(po)).toHaveLength(0);
        expect(await prisma.qCAttachment.count()).toBe(0);
        expect(await arrivedOn(shipment.id)).toBeNull();
    });

    test("a failed transaction (quantity above the arrival room) deletes every stored object and leaves no arrival", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const first = await seedShipment(po, { reference: "SJ-A", shipped_on: day("2026-11-10"), items: [{ index: 0, qty: 100 }] });
        const second = await seedShipment(po, { reference: "SJ-B", shipped_on: day("2026-11-10"), items: [{ index: 0, qty: 50 }] });
        const warehouse = await seedDestination();
        await trackingService.arriveShipment(po.po_slug, first.slug, arrivalBody(warehouse), ARRIVER, { sj_files: [pdfFile()] });
        putSpy.mockClear();

        await expect(trackingService.arriveShipment(po.po_slug, second.slug, arrivalBody(warehouse), ARRIVER, { sj_files: [pdfFile("sj2.pdf", "2")], packing_list_files: [pdfFile("packing.pdf", "p")] }))
            .rejects.toMatchObject({ code: "ARRIVAL_ROOM_EXCEEDED", statusCode: 422 });

        expect(putSpy).toHaveBeenCalledTimes(2);
        expect(deleteSpy.mock.calls.map((call) => call[0]).sort()).toEqual(putSpy.mock.calls.map((call) => call[0]).sort());
        expect(await incomingsOf(po)).toHaveLength(1);
        expect(await prisma.qCAttachment.count()).toBe(1);
        expect(await arrivedOn(second.id)).toBeNull();
    });

    test("a failed delete after a refused transaction keeps the refusal and logs the object key (best effort)", async () => {
        const { po, shipment, warehouse } = await setup();
        putSpy.mockImplementationOnce(async () => {
            await prisma.purchaseTrackingShipment.update({ where: { id: shipment.id }, data: { revision: { increment: 1 } } });
        });
        deleteSpy.mockImplementation(async () => { throw new Error("storage delete down"); });
        const warn = spyOn(logger, "warn").mockImplementation(() => logger);

        try {
            await expect(trackingService.arriveShipment(po.po_slug, shipment.slug, arrivalBody(warehouse), ARRIVER, { sj_files: [pdfFile()] }))
                .rejects.toMatchObject({ code: "STALE_VERSION", statusCode: 409 });

            const key = putSpy.mock.calls[0]![0];
            expect(deleteSpy).toHaveBeenCalledTimes(1);
            expect(warn).toHaveBeenCalledWith("orphan QC attachment object", { key });
        } finally {
            warn.mockRestore();
        }
    });

    test("a storage failure on one file removes the objects already stored and writes nothing", async () => {
        const { po, shipment, warehouse } = await setup();
        putSpy.mockImplementationOnce(async () => {});
        putSpy.mockImplementationOnce(async () => { throw new Error("storage down"); });

        await expect(trackingService.arriveShipment(po.po_slug, shipment.slug, arrivalBody(warehouse), ARRIVER, { sj_files: [pdfFile()], packing_list_files: [pdfFile("packing.pdf", "p")] }))
            .rejects.toThrow("storage down");

        expect(deleteSpy).toHaveBeenCalledTimes(1);
        expect(deleteSpy.mock.calls[0]?.[0]).toBe(putSpy.mock.calls[0]?.[0]);
        expect(await incomingsOf(po)).toHaveLength(0);
        expect(await prisma.qCAttachment.count()).toBe(0);
        expect(await arrivedOn(shipment.id)).toBeNull();
    });
});

describe("replay and parallel requests (AB1, T08)", () => {
    test("a replay with the same files returns the first arrival and stores no object; other content is a conflict", async () => {
        const { po, shipment, warehouse } = await setup();
        const payload = arrivalBody(warehouse);
        const first = await trackingService.arriveShipment(po.po_slug, shipment.slug, payload, ARRIVER, { sj_files: [pdfFile()], packing_list_files: [pdfFile("packing.pdf", "p")] });
        putSpy.mockClear();

        // New File objects with the same content: the hash covers the SHA-256 of each file, not the objects.
        const retry = await trackingService.arriveShipment(po.po_slug, shipment.slug, payload, ARRIVER, { sj_files: [pdfFile()], packing_list_files: [pdfFile("packing.pdf", "p")] });
        expect(retry.replayed).toBe(true);
        expect(retry.arrival).toEqual({ ...first.arrival, replayed: true });
        expect(putSpy).not.toHaveBeenCalled();

        await expect(trackingService.arriveShipment(po.po_slug, shipment.slug, payload, ARRIVER, { sj_files: [pdfFile("sj.pdf", "other content")], packing_list_files: [pdfFile("packing.pdf", "p")] }))
            .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", statusCode: 409 });
        await expect(trackingService.arriveShipment(po.po_slug, shipment.slug, payload, ARRIVER, { sj_files: [pdfFile()] }))
            .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", statusCode: 409 });
        expect(putSpy).not.toHaveBeenCalled();
        expect(await incomingsOf(po)).toHaveLength(1);
        expect(await prisma.qCAttachment.count()).toBe(2);
    });

    test("two parallel identical requests make one arrival and one set of files, and keep one set of objects", async () => {
        const { po, shipment, warehouse } = await setup();
        const payload = arrivalBody(warehouse);
        const files = () => ({ sj_files: [pdfFile()], packing_list_files: [pdfFile("packing.pdf", "p")] });

        const results = await Promise.all([
            trackingService.arriveShipment(po.po_slug, shipment.slug, payload, ARRIVER, files()),
            trackingService.arriveShipment(po.po_slug, shipment.slug, payload, ARRIVER, files()),
        ]);

        expect(results.filter((result) => result.replayed)).toHaveLength(1);
        expect(results[0].arrival.qc_incoming.slug).toBe(results[1].arrival.qc_incoming.slug);
        expect(await incomingsOf(po)).toHaveLength(1);
        expect(await prisma.qCAttachment.count()).toBe(2);
        // The lock lets one request store; the other waits and answers with the replay (RW-SF3).
        expect(putSpy).toHaveBeenCalledTimes(2);
        expect(deleteSpy).not.toHaveBeenCalled();
        const kept = (await prisma.qCAttachment.findMany({ select: { file_key: true } })).map((row) => row.file_key).sort();
        expect(putSpy.mock.calls.map((call) => call[0]).sort()).toEqual(kept);
    });
});

describe("parallel identical requests store one set of files (RW-SF3)", () => {
    const files = () => ({ sj_files: [pdfFile()], packing_list_files: [pdfFile("packing.pdf", "p")] });
    const lockKeyOf = async (po: TrackingPoFixture, payload: { idempotency_key: string }) =>
        arrivalLockKey(po.po_id, ARRIVER.id, payload.idempotency_key);

    test("five parallel identical requests call putObject for one set of files, make one arrival, and share one arrival slug", async () => {
        const { po, shipment, warehouse } = await setup();
        const payload = arrivalBody(warehouse);

        const results = await Promise.all(
            [1, 2, 3, 4, 5].map(() => trackingService.arriveShipment(po.po_slug, shipment.slug, payload, ARRIVER, files())),
        );

        expect(new Set(results.map((result) => result.arrival.qc_incoming.slug)).size).toBe(1);
        expect(results.filter((result) => !result.replayed)).toHaveLength(1);
        expect(results.filter((result) => result.replayed)).toHaveLength(4);
        expect(putSpy).toHaveBeenCalledTimes(2);
        expect(deleteSpy).not.toHaveBeenCalled();
        expect(await incomingsOf(po)).toHaveLength(1);
        expect(await prisma.qCAttachment.count()).toBe(2);
    });

    test("the lock is released after the command: a later identical request is a plain replay and the key is gone", async () => {
        const { po, shipment, warehouse } = await setup();
        const payload = arrivalBody(warehouse);
        await trackingService.arriveShipment(po.po_slug, shipment.slug, payload, ARRIVER, files());

        expect(await redisClient.get(await lockKeyOf(po, payload))).toBeNull();
    });

    test("the lock is released after a refused command too (finally)", async () => {
        const { po, shipment, warehouse } = await setup();
        const payload = arrivalBody(warehouse, { expected_revision: 1 });
        putSpy.mockImplementationOnce(async () => {
            await prisma.purchaseTrackingShipment.update({ where: { id: shipment.id }, data: { revision: { increment: 1 } } });
        });
        await expect(trackingService.arriveShipment(po.po_slug, shipment.slug, payload, ARRIVER, files())).rejects.toMatchObject({ code: "STALE_VERSION" });

        expect(await redisClient.get(await lockKeyOf(po, payload))).toBeNull();
    });

    test("a request that still finds the lock held after the bounded wait answers 409 ARRIVAL_IN_PROGRESS and stores nothing", async () => {
        const { po, shipment, warehouse } = await setup();
        const payload = arrivalBody(warehouse);
        const key = await lockKeyOf(po, payload);
        await redisClient.set(key, "another-request", "PX", 60_000);
        try {
            await expect(trackingService.arriveShipment(po.po_slug, shipment.slug, payload, ARRIVER, files()))
                .rejects.toMatchObject({ code: "ARRIVAL_IN_PROGRESS", statusCode: 409 });
            expect(putSpy).not.toHaveBeenCalled();
            expect(await incomingsOf(po)).toHaveLength(0);
            // The lock of the other request is not touched by the loser.
            expect(await redisClient.get(key)).toBe("another-request");
        } finally {
            await redisClient.del(key);
        }
    }, 30_000);

    test("fail-open: a Redis outage does not block or corrupt the arrival; the transaction stays the authority", async () => {
        const { po, shipment, warehouse } = await setup();
        const payload = arrivalBody(warehouse);
        const redisDown = spyOn(redisClient, "set").mockImplementation((async () => { throw new Error("redis down"); }) as unknown as typeof redisClient.set);
        const warn = spyOn(logger, "warn").mockImplementation(() => logger);
        try {
            const results = await Promise.all([
                trackingService.arriveShipment(po.po_slug, shipment.slug, payload, ARRIVER, files()),
                trackingService.arriveShipment(po.po_slug, shipment.slug, payload, ARRIVER, files()),
            ]);

            expect(results[0].arrival.qc_incoming.slug).toBe(results[1].arrival.qc_incoming.slug);
            expect(results.filter((result) => result.replayed)).toHaveLength(1);
            expect(warn).toHaveBeenCalledWith("arrival lock unavailable, continuing without it", expect.anything());
        } finally {
            redisDown.mockRestore();
            warn.mockRestore();
        }
        expect(await incomingsOf(po)).toHaveLength(1);
        expect(await prisma.qCAttachment.count()).toBe(2);
    });

    test("a failed release does not change the answer", async () => {
        const { po, shipment, warehouse } = await setup();
        const evalSpy = spyOn(redisClient, "eval").mockImplementation((async () => { throw new Error("redis down"); }) as unknown as typeof redisClient.eval);
        const warn = spyOn(logger, "warn").mockImplementation(() => logger);
        try {
            const { replayed } = await trackingService.arriveShipment(po.po_slug, shipment.slug, arrivalBody(warehouse), ARRIVER, files());
            expect(replayed).toBe(false);
        } finally {
            evalSpy.mockRestore();
            warn.mockRestore();
        }
    });
});
