import { afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import {
    PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD,
    PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD,
    PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD,
} from "@erp/shared/purchase/tracking/tracking.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { logger } from "../../../lib/logger.js";
import * as s3Lib from "../../../lib/s3.js";
import { loadSupplierCoverage } from "../../../lib/purchase-coverage/coverage.js";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
import type { ArrivalFilesInput } from "../../../modules/application/qc/incoming/internal/incoming-arrival-files.shared.js";
import { arrivalLockKey } from "../../../modules/application/qc/incoming/internal/incoming-arrival-lock.shared.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { setMainWarehouse } from "../../fixtures/main-warehouse.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { fakeS3Storage, pdfFile } from "../../qc/incoming/incoming.fixture.js";
import { cleanupTracking, day, seedShipment, trackingActor, type TrackingPoCommon as TrackingPoFixture } from "./tracking.fixture.js";
import { seedFinishedPo } from "./tracking.shipping.fixture.js";

// BR37: only a finished item ships, so every PO of this file has its production finished.
const seedTrackingPo = seedFinishedPo;

// bun test --serial src/test/purchase/tracking/tracking.shipment-documents.files.test.ts
// The file rules that the removed Tandai Tiba tests proved (T11, plan N4, L234), now through the shipment save
// (PATCH /:poSlug/shipments/:shipmentSlug and POST /:poSlug/shipments). Rule → old test group → test here:
//   files, attachments, audit event, one commit (AC1, AC5, AB2, BR2)  → "the save stores the files with the incoming"
//   count, size, type, part name before any object is stored (BR9, AC4, AC15) → "the files are checked before any object is stored"
//   keys and PO category grant before the file read (SF1) → "a refused save never reaches storage"
//   delete of the stored objects after a failure (T07)    → "a failure after the store deletes every stored object"
//   replay with file hashes, parallel requests, lock (T08, RW-SF3, AB1) → "replay and parallel requests", "the Redis lock"
//   room cap and message (AC6, AB2, #397)                  → "the arrival room caps the save"
//   route parts and limits (AC17, S06, S22, RW-SF1, RW-N2) → "the multipart route"
const BASE = "/api/app/purchase/tracking";
const P = PERMISSIONS.purchase;
const QC_WAREHOUSE_PREFIX = "trk-sdf-wh-";
const MB = 1024 * 1024;
const SAVER = trackingActor([P.trackingRead, P.trackingWrite, P.localRead, P.localReceive, PERMISSIONS.qc.incomingCreate], "sdf-saver");
const OTHER_SAVER = trackingActor([P.trackingRead, P.trackingWrite, P.localRead, P.localReceive, PERMISSIONS.qc.incomingCreate], "sdf-other");
const NO_QC_CREATE = trackingActor([P.trackingRead, P.trackingWrite, P.localRead, P.localReceive], "sdf-noqc");

const tokens = { saver: "", noReceive: "", noQcCreate: "" };
const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });
beforeAll(async () => {
    tokens.saver = await token([P.trackingRead, P.trackingWrite, P.localRead, P.localReceive, PERMISSIONS.qc.incomingCreate]);
    tokens.noReceive = await token([P.trackingRead, P.trackingWrite, P.localRead, PERMISSIONS.qc.incomingCreate]);
    tokens.noQcCreate = await token([P.trackingRead, P.trackingWrite, P.localRead, P.localReceive]);
});

fakeS3Storage();
const putSpy = spyOn(s3Lib, "putObject");
const deleteSpy = spyOn(s3Lib, "deleteObject");

const cleanup = async () => {
    await cleanupTracking();
    await prisma.warehouse.updateMany({ where: { slug: { startsWith: QC_WAREHOUSE_PREFIX }, main_kind: { not: null } }, data: { main_kind: null } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: QC_WAREHOUSE_PREFIX } } });
};
beforeEach(async () => {
    await cleanup();
    // The incoming needs one active QC_INCOMING warehouse for its QC documents.
    await ensureQcWarehouse();
    putSpy.mockReset();
    putSpy.mockImplementation(async () => {});
    deleteSpy.mockReset();
    deleteSpy.mockImplementation(async () => {});
});
afterEach(cleanup);

const createWarehouse = async (stockRole: "STANDARD" | "QC_INCOMING", name?: string): Promise<string> => {
    const tag = crypto.randomUUID().slice(0, 8);
    const warehouse = await prisma.warehouse.create({
        data: { slug: `${QC_WAREHOUSE_PREFIX}${tag}`, name: name ?? `Files ${tag}`, type: ["RAW_MATERIAL"], stock_role: stockRole, updated_by: "sdf-fixture@test.local" },
        select: { id: true, slug: true },
    });
    // The first STANDARD warehouse of a test is the main RM Warehouse, the only destination of an RM item (BR13, BR34).
    if (stockRole === "STANDARD" && !(await prisma.warehouse.findFirst({ where: { main_kind: "RAW_MATERIAL" }, select: { id: true } }))) {
        await setMainWarehouse("RAW_MATERIAL", warehouse.id);
    }
    return warehouse.slug;
};

const key = (): string => crypto.randomUUID();
const MAX_FILE = 50 * MB;
/** A PDF of the given size (the header keeps the magic bytes valid). */
const bigPdf = (name: string, bytes: number): File => {
    const content = new Uint8Array(bytes);
    content.set(Buffer.from("%PDF-1.7\n"));
    return new File([content], name, { type: "application/pdf" });
};

/** SH-01 of `shipped` kg, shipped 2026-11-10, no document; the PO orders `quantities`. */
const setup = async (quantities = [100], shipped = 60) => {
    const po = await seedTrackingPo({ quantities });
    const shipment = await seedShipment(po, { reference: "SJ-SUP-01", shipped_on: day("2026-11-10"), items: [{ index: 0, qty: shipped }] });
    return { po, shipment, warehouse: await createWarehouse("STANDARD") };
};
const saveBody = (warehouse: string, over: Record<string, unknown> = {}) => ({
    idempotency_key: key(),
    expected_revision: 1,
    destination_warehouse_slug: warehouse,
    delivery_note_number: "SJ-FILES-1",
    delivery_note_date: "2026-12-10",
    ...over,
});
type SaveBody = { idempotency_key: string; expected_revision: number; destination_warehouse_slug: string; delivery_note_number?: string; delivery_note_date?: string };
const save = (po: TrackingPoFixture, shipmentSlug: string, body: SaveBody, files: ArrivalFilesInput, actor = SAVER) =>
    trackingService.updateShipment(po.po_slug, shipmentSlug, body, actor, undefined, files);
// PU4 BR10 (plan N5): the one file of a save is a Packing List; an SJ file alone never satisfies the save rule.
const oneFile = (): ArrivalFilesInput => ({ sj_files: [], packing_list_files: [pdfFile()] });
const twoFiles = (): ArrivalFilesInput => ({ sj_files: [pdfFile()], packing_list_files: [pdfFile("packing.pdf", "p")] });

const incomingsOf = (po: TrackingPoFixture) => prisma.qCIncoming.findMany({ where: { po_id: po.po_id }, include: { items: true } });
const arrivedOn = async (shipmentId: string) => (await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipmentId }, select: { arrived_on: true } })).arrived_on;
const openQuantity = async (po: TrackingPoFixture) => {
    const [coverage] = await loadSupplierCoverage(prisma, [po.po_id]);
    return { open: coverage?.open_qty.toNumber(), active: coverage?.active_incoming_qty.toNumber() };
};
const sameKeys = (puts: typeof putSpy, deletes: typeof deleteSpy) => expect(deletes.mock.calls.map((call) => call[0]).sort()).toEqual(puts.mock.calls.map((call) => call[0]).sort());

describe("the save stores the files with the incoming (AC1, AC5, AB2, BR2)", () => {
    test("stores a Surat Jalan and a Packing List file with type, title, and audit events, and leaves the ATA empty", async () => {
        const { po, shipment, warehouse } = await setup();

        const { shipment: saved, replayed } = await save(po, shipment.slug, saveBody(warehouse, { delivery_note_number: " SJ-DOC-1 " }),
            { sj_files: [pdfFile("sj.pdf", "a")], packing_list_files: [pdfFile("packing.pdf", "b")] });

        expect(replayed).toBe(false);
        expect(saved.revision).toBe(2);
        expect(saved.incoming_created).toBe(true);
        const [incoming] = await incomingsOf(po);
        expect(incoming).toMatchObject({ slug: saved.qc_incoming!.slug, status: "AWAITING_RECEIPT", coverage_rule: "DIRECT", delivery_note_number: "SJ-DOC-1", version: 1, tracking_shipment_id: shipment.id });
        expect(Number(incoming!.items[0]!.delivery_note_qty)).toBe(60);
        const files = await prisma.qCAttachment.findMany({ where: { incoming_id: incoming!.id }, orderBy: { created_at: "asc" } });
        expect(files.map((file) => ({ type: file.document_type, title: file.title, name: file.original_name, by: file.uploaded_by, deleted: file.deleted_at })))
            .toEqual([
                { type: "DELIVERY_NOTE", title: "Surat Jalan SJ-DOC-1", name: "sj.pdf", by: SAVER.email, deleted: null },
                { type: "PACKING_LIST", title: "Packing List SJ-DOC-1", name: "packing.pdf", by: SAVER.email, deleted: null },
            ]);
        for (const file of files) expect(file.file_key).toMatch(new RegExp(`^qc-attachments/incoming/${incoming!.id}/[0-9a-f-]{36}\\.pdf$`));
        expect(putSpy.mock.calls.map((call) => call[0]).sort()).toEqual(files.map((file) => file.file_key).sort());
        expect(deleteSpy).not.toHaveBeenCalled();
        const events = await prisma.qCAuditEvent.findMany({ where: { incoming_id: incoming!.id }, select: { event_type: true, actor_email: true } });
        expect(events.map((event) => event.event_type).sort()).toEqual(["ATTACHMENT_ADDED", "ATTACHMENT_ADDED", "INCOMING_CREATED"]);
        expect(events.every((event) => event.actor_email === SAVER.email)).toBe(true);
        // BR16: the ATA is the receive date, so a save never sets it.
        expect(await arrivedOn(shipment.id)).toBeNull();
        const change = await prisma.purchaseTrackingChange.findFirstOrThrow({ where: { po_id: po.po_id, target_id: shipment.id } });
        expect(change).toMatchObject({ target: "SHIPMENT", operation: "UPDATE", actor_id: SAVER.id });
        expect(change.after).toMatchObject({ shipment_slug: shipment.slug, revision: 2, qc_incoming_slug: saved.qc_incoming!.slug });
    });

    test("one insert holds all attachment rows: five files make five rows and five events from one save (N+1 guard)", async () => {
        const { po, shipment, warehouse } = await setup();

        await save(po, shipment.slug, saveBody(warehouse), {
            sj_files: [pdfFile("1.pdf", "1"), pdfFile("2.pdf", "2")], packing_list_files: [pdfFile("3.pdf", "3"), pdfFile("4.pdf", "4"), pdfFile("5.pdf", "5")],
        });

        const [incoming] = await incomingsOf(po);
        const rows = await prisma.qCAttachment.findMany({ where: { incoming_id: incoming!.id }, orderBy: { created_at: "asc" }, select: { document_type: true, original_name: true } });
        expect(rows.map((row) => `${row.document_type}:${row.original_name}`)).toEqual([
            "DELIVERY_NOTE:1.pdf", "DELIVERY_NOTE:2.pdf", "PACKING_LIST:3.pdf", "PACKING_LIST:4.pdf", "PACKING_LIST:5.pdf",
        ]);
        expect(await prisma.qCAuditEvent.count({ where: { incoming_id: incoming!.id, event_type: "ATTACHMENT_ADDED" } })).toBe(5);
        expect(putSpy).toHaveBeenCalledTimes(5);
    });

    test("a save with documents does not change the PO open quantity, status, or version", async () => {
        const { po, shipment, warehouse } = await setup();

        await save(po, shipment.slug, saveBody(warehouse), oneFile());

        expect(await openQuantity(po)).toEqual({ open: 100, active: 60 });
        expect(await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id } })).toMatchObject({ status: "ORDERED", version: 1 });
    });

    // PU4 BR10: a Packing List file is the required file; an SJ file alone is refused (tracking.shipment-packing-list.test.ts holds AC16).
    test("a Packing List file is enough, and the SJ number and date stay empty without data (BR1, BR10)", async () => {
        const packing = await setup();
        const sjOnly = await setup();

        await save(packing.po, packing.shipment.slug, { idempotency_key: key(), expected_revision: 1, destination_warehouse_slug: packing.warehouse }, { sj_files: [], packing_list_files: [pdfFile("pl.pdf")] });
        await expect(save(sjOnly.po, sjOnly.shipment.slug, { idempotency_key: key(), expected_revision: 1, destination_warehouse_slug: packing.warehouse }, { sj_files: [pdfFile("sj.pdf")] }))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["documents"], message: "Unggah minimal 1 file Packing List." }] });

        const [packingIncoming] = await incomingsOf(packing.po);
        expect(packingIncoming).toMatchObject({ delivery_note_number: null, delivery_note_date: null });
        expect(await incomingsOf(sjOnly.po)).toHaveLength(0);
        const types = async (incomingId: string) => (await prisma.qCAttachment.findMany({ where: { incoming_id: incomingId }, select: { document_type: true } })).map((row) => row.document_type);
        expect(await types(packingIncoming!.id)).toEqual(["PACKING_LIST"]);
    });

    test("a new shipment with the files in the create save stores them in the same commit (BR2)", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const warehouse = await createWarehouse("STANDARD");

        const { shipment: created } = await trackingService.createShipment(po.po_slug, {
            idempotency_key: key(), transport_method: "SEA", destination_warehouse_slug: warehouse,
            items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: 60 }],
        }, SAVER, undefined, twoFiles());

        expect(created.incoming_created).toBe(true);
        expect(await prisma.qCAttachment.count()).toBe(2);
        expect(await arrivedOn((await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { slug: created.slug } })).id)).toBeNull();
    });

    test("BR35: a create with files takes the ship date from now (Jakarta day) before the document check, and the incoming syncs", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const warehouse = await createWarehouse("STANDARD");

        // 2027-03-01T17:30Z is 2027-03-02 in WIB.
        const { shipment: created } = await trackingService.createShipment(po.po_slug, {
            idempotency_key: key(), transport_method: "SEA", transit_days: 10, destination_warehouse_slug: warehouse,
            items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: 60 }],
        }, SAVER, new Date("2027-03-01T17:30:00.000Z"), twoFiles());

        expect(created).toMatchObject({ incoming_created: true, shipped_on: day("2027-03-02"), eta_date: day("2027-03-12") });
        const [incoming] = await incomingsOf(po);
        expect(incoming).toMatchObject({ status: "AWAITING_RECEIPT" });
        expect(incoming!.items).toHaveLength(1);
        expect(await prisma.qCAttachment.count()).toBe(2);
    });
});

describe("the files are checked before any object is stored (BR9, AC4, AC15)", () => {
    const expectUntouched = async (po: TrackingPoFixture, shipmentId: string) => {
        expect(putSpy).not.toHaveBeenCalled();
        expect(await incomingsOf(po)).toHaveLength(0);
        expect(await prisma.qCAttachment.count()).toBe(0);
        expect(await arrivedOn(shipmentId)).toBeNull();
        expect((await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipmentId } })).revision).toBe(1);
    };

    test("a 60 MB Surat Jalan file is refused with 413 at its part and index, and the PO quantity stays", async () => {
        const { po, shipment, warehouse } = await setup();

        await expect(save(po, shipment.slug, saveBody(warehouse), { sj_files: [bigPdf("besar.pdf", MAX_FILE + 10 * MB)] }))
            .rejects.toMatchObject({ code: "DOCUMENT_FILE_TOO_LARGE", statusCode: 413, details: [{ path: ["sj_files", 0] }] });

        await expectUntouched(po, shipment.id);
        expect(await openQuantity(po)).toEqual({ open: 100, active: 0 });
    });

    test("a .docx file and a disguised file are refused with a file type error at their part and index", async () => {
        const { po, shipment, warehouse } = await setup();
        const docx = new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00])], "sj.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
        const disguised = new File([new Uint8Array(Buffer.from("MZ not a pdf"))], "packing.pdf", { type: "application/pdf" });

        await expect(save(po, shipment.slug, saveBody(warehouse), { sj_files: [docx] }))
            .rejects.toMatchObject({ code: "DOCUMENT_FILE_INVALID", statusCode: 400, details: [{ path: ["sj_files", 0] }] });
        await expect(save(po, shipment.slug, saveBody(warehouse), { sj_files: [pdfFile()], packing_list_files: [pdfFile("ok.pdf", "ok"), disguised] }))
            .rejects.toMatchObject({ code: "DOCUMENT_FILE_INVALID", statusCode: 400, details: [{ path: ["packing_list_files", 1] }] });

        await expectUntouched(po, shipment.id);
    });

    test("a sixth file, a fifth Packing List file, and a total over 100 MB are refused before any object is stored", async () => {
        const { po, shipment, warehouse } = await setup();

        await expect(save(po, shipment.slug, saveBody(warehouse), {
            sj_files: [pdfFile("1.pdf", "1"), pdfFile("2.pdf", "2"), pdfFile("3.pdf", "3")], packing_list_files: [pdfFile("4.pdf", "4"), pdfFile("5.pdf", "5"), pdfFile("6.pdf", "6")],
        })).rejects.toMatchObject({ code: "DOCUMENT_LIMIT_REACHED", statusCode: 422, details: [{ path: ["documents"] }] });
        await expect(save(po, shipment.slug, saveBody(warehouse), {
            sj_files: [pdfFile()], packing_list_files: [1, 2, 3, 4, 5].map((index) => pdfFile(`p${index}.pdf`, String(index))),
        })).rejects.toMatchObject({ code: "DOCUMENT_LIMIT_REACHED", statusCode: 422 });
        // Each file stays under 50 MB, the three together pass 100 MB.
        await expect(save(po, shipment.slug, saveBody(warehouse), {
            sj_files: [bigPdf("a.pdf", 40 * MB), bigPdf("b.pdf", 40 * MB)], packing_list_files: [bigPdf("c.pdf", 30 * MB)],
        })).rejects.toMatchObject({ code: "DOCUMENT_FILE_TOO_LARGE", statusCode: 413 });

        await expectUntouched(po, shipment.id);
    });

    test("five files in one save are accepted", async () => {
        const { po, shipment, warehouse } = await setup();

        await save(po, shipment.slug, saveBody(warehouse), { sj_files: [pdfFile("1.pdf", "1")], packing_list_files: [2, 3, 4, 5].map((index) => pdfFile(`${index}.pdf`, String(index))) });

        expect(await prisma.qCAttachment.count()).toBe(5);
        expect(putSpy).toHaveBeenCalledTimes(5);
    });

    test("SJ data without a file is refused at documents and nothing is stored (BR1, BR36)", async () => {
        const { po, shipment, warehouse } = await setup();

        // BR36 supersedes the BR1 refusal at the SJ field: a save without any document is refused at `documents`.
        await expect(save(po, shipment.slug, saveBody(warehouse), { sj_files: [] }))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["documents"] }] });

        await expectUntouched(po, shipment.id);
    });
});

describe("a refused save never reaches storage (SF1, L232)", () => {
    test("a caller without qc:incoming:create is refused before any file is read, and an unknown PO answers 404 first", async () => {
        const { po, shipment, warehouse } = await setup();
        const sj = pdfFile("sj.pdf", "forbidden");
        const readSpy = spyOn(sj, "arrayBuffer");
        const other = pdfFile("sj.pdf", "unknown po");
        const otherSpy = spyOn(other, "arrayBuffer");

        await expect(save(po, shipment.slug, saveBody(warehouse), { sj_files: [sj] }, NO_QC_CREATE)).rejects.toMatchObject({ statusCode: 403 });
        await expect(trackingService.updateShipment("po-unknown", shipment.slug, saveBody(warehouse), SAVER, undefined, { sj_files: [other] })).rejects.toMatchObject({ statusCode: 404 });

        expect(readSpy).not.toHaveBeenCalled();
        expect(otherSpy).not.toHaveBeenCalled();
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("403 for a large valid body without the PO category receive grant makes no storage call", async () => {
        const { po, shipment, warehouse } = await setup();
        const noReceive = trackingActor([P.trackingRead, P.trackingWrite, P.localRead, PERMISSIONS.qc.incomingCreate], "sdf-noreceive");

        await expect(save(po, shipment.slug, saveBody(warehouse), { sj_files: [bigPdf("besar.pdf", 30 * MB)] }, noReceive)).rejects.toMatchObject({ statusCode: 403 });

        expect(putSpy).not.toHaveBeenCalled();
        expect(await incomingsOf(po)).toHaveLength(0);
    });

    // BE-SEC-02: the pre-check refuses what the state already shows, before any object is stored. The transaction stays the authority.
    const expectNoStore = async (po: TrackingPoFixture) => {
        expect(putSpy).not.toHaveBeenCalled();
        expect(deleteSpy).not.toHaveBeenCalled();
        expect(await incomingsOf(po)).toHaveLength(0);
        expect(await prisma.qCAttachment.count()).toBe(0);
    };

    test("a stale revision is refused before any object is stored, and nothing is saved", async () => {
        const { po, shipment, warehouse } = await setup();

        await expect(save(po, shipment.slug, saveBody(warehouse, { expected_revision: 7 }), twoFiles())).rejects.toMatchObject({ code: "STALE_VERSION", statusCode: 409 });

        await expectNoStore(po);
    });

    test("a received shipment is refused with SHIPMENT_ALREADY_RECEIVED before any object is stored", async () => {
        const { po, shipment, warehouse } = await setup();
        await prisma.purchaseTrackingShipment.update({ where: { id: shipment.id }, data: { arrived_on: day("2026-11-20") } });

        await expect(save(po, shipment.slug, saveBody(warehouse), twoFiles())).rejects.toMatchObject({ code: "SHIPMENT_ALREADY_RECEIVED", statusCode: 409 });

        await expectNoStore(po);
    });

    test("a cancelled PO is refused with PO_NOT_EDITABLE before any object is stored (edit and create)", async () => {
        const { po, shipment, warehouse } = await setup();
        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { status: "CANCELLED" } });
        const create = {
            idempotency_key: key(), transport_method: "SEA", destination_warehouse_slug: warehouse, delivery_note_number: "SJ-X", delivery_note_date: "2026-11-10",
            items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: 10 }],
        };

        await expect(save(po, shipment.slug, saveBody(warehouse), oneFile())).rejects.toMatchObject({ code: "PO_NOT_EDITABLE", statusCode: 409 });
        await expect(trackingService.createShipment(po.po_slug, create, SAVER, undefined, oneFile())).rejects.toMatchObject({ code: "PO_NOT_EDITABLE", statusCode: 409 });

        await expectNoStore(po);
    });

    test("a document without a destination is refused at its field before any object is stored (BR3, BR36)", async () => {
        const { po, shipment, warehouse } = await setup();
        const noDestination = { idempotency_key: key(), expected_revision: 1, delivery_note_number: "SJ-F", delivery_note_date: "2026-12-10" };
        // BR35: the ship date is set by the system, so a legacy shipment without one still takes its document (BR3 no longer asks it).
        const noShipDate = await seedShipment(po, { reference: "SJ-SUP-02", items: [{ index: 0, qty: 10 }] });

        await expect(save(po, shipment.slug, noDestination as unknown as SaveBody, oneFile())).rejects.toMatchObject({ statusCode: 422, details: [{ path: ["destination_warehouse_slug"] }] });
        await expectNoStore(po);

        expect((await save(po, noShipDate.slug, saveBody(warehouse, { expected_revision: noShipDate.revision }), oneFile())).shipment.incoming_created).toBe(true);
    });

});

describe("a failure after the store deletes every stored object (BR2, T07)", () => {
    test("a shipment revision that changes while the objects are stored is refused and the objects go away", async () => {
        const { po, shipment, warehouse } = await setup();
        // The first put runs before the transaction: another writer changes the shipment right there.
        putSpy.mockImplementationOnce(async () => {
            await prisma.purchaseTrackingShipment.update({ where: { id: shipment.id }, data: { revision: { increment: 1 } } });
        });

        await expect(save(po, shipment.slug, saveBody(warehouse), twoFiles())).rejects.toMatchObject({ code: "STALE_VERSION", statusCode: 409 });

        expect(putSpy).toHaveBeenCalledTimes(2);
        sameKeys(putSpy, deleteSpy);
        expect(await incomingsOf(po)).toHaveLength(0);
        expect(await prisma.qCAttachment.count()).toBe(0);
    });

    test("a destination that is not the main RM warehouse is refused before any object is stored and leaves no incoming", async () => {
        const { po, shipment } = await setup();
        // The one QC Warehouse (BR35) as the destination. Since S4-2b (BR13) the destination check runs before the store and
        // answers QC_DESTINATION_NOT_ALLOWED: an RM item goes to the main RM holder only. The stock-role refusal
        // WAREHOUSE_STOCK_ROLE_INVALID inside the transaction is replaced (L234); a refusal after the store still removes every
        // object (the storage failure and the revision tests of this block prove it).
        const qcWarehouse = (await ensureQcWarehouse()).slug;

        await expect(save(po, shipment.slug, saveBody(qcWarehouse), twoFiles())).rejects.toMatchObject({ statusCode: 422, code: "QC_DESTINATION_NOT_ALLOWED" });

        expect(putSpy).not.toHaveBeenCalled();
        expect(deleteSpy).not.toHaveBeenCalled();
        expect(await incomingsOf(po)).toHaveLength(0);
        expect(await prisma.qCAttachment.count()).toBe(0);
        expect((await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id } })).revision).toBe(1);
    });

    test("a failed delete after a refused transaction keeps the refusal and logs the object key (best effort)", async () => {
        const { po, shipment, warehouse } = await setup();
        putSpy.mockImplementationOnce(async () => {
            await prisma.purchaseTrackingShipment.update({ where: { id: shipment.id }, data: { revision: { increment: 1 } } });
        });
        deleteSpy.mockImplementation(async () => { throw new Error("storage delete down"); });
        const warn = spyOn(logger, "warn").mockImplementation(() => logger);

        try {
            await expect(save(po, shipment.slug, saveBody(warehouse), oneFile())).rejects.toMatchObject({ code: "STALE_VERSION", statusCode: 409 });

            const stored = putSpy.mock.calls[0]![0];
            expect(deleteSpy).toHaveBeenCalledTimes(1);
            expect(warn).toHaveBeenCalledWith("orphan QC attachment object", { key: stored });
        } finally {
            warn.mockRestore();
        }
    });

    test("a storage failure on one file removes the objects already stored and writes nothing", async () => {
        const { po, shipment, warehouse } = await setup();
        putSpy.mockImplementationOnce(async () => {});
        putSpy.mockImplementationOnce(async () => { throw new Error("storage down"); });

        await expect(save(po, shipment.slug, saveBody(warehouse), twoFiles())).rejects.toThrow("storage down");

        expect(deleteSpy).toHaveBeenCalledTimes(1);
        expect(deleteSpy.mock.calls[0]?.[0]).toBe(putSpy.mock.calls[0]?.[0]);
        expect(await incomingsOf(po)).toHaveLength(0);
        expect(await prisma.qCAttachment.count()).toBe(0);
        expect((await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id } })).revision).toBe(1);
    });
});

describe("replay and parallel requests (AB1, T08, S11)", () => {
    test("a replay with the same files returns the first save and stores no object; other content is a conflict", async () => {
        const { po, shipment, warehouse } = await setup();
        const body = saveBody(warehouse);
        const first = await save(po, shipment.slug, body, twoFiles());
        putSpy.mockClear();

        // New File objects with the same content: the hash covers the SHA-256 of each file, not the objects.
        const retry = await save(po, shipment.slug, body, twoFiles());
        expect(retry.replayed).toBe(true);
        expect(retry.shipment.qc_incoming?.slug).toBe(first.shipment.qc_incoming?.slug);
        expect(putSpy).not.toHaveBeenCalled();

        await expect(save(po, shipment.slug, body, { sj_files: [pdfFile("sj.pdf", "other content")], packing_list_files: [pdfFile("packing.pdf", "p")] }))
            .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", statusCode: 409 });
        await expect(save(po, shipment.slug, body, oneFile())).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", statusCode: 409 });
        expect(putSpy).not.toHaveBeenCalled();
        expect(await incomingsOf(po)).toHaveLength(1);
        expect(await prisma.qCAttachment.count()).toBe(2);
    });

    test("S11: the same key with another destination or SJ number answers 409 IDEMPOTENCY_CONFLICT and creates no second incoming", async () => {
        const { po, shipment, warehouse } = await setup();
        const other = await createWarehouse("STANDARD");
        const body = saveBody(warehouse);
        await save(po, shipment.slug, body, oneFile());

        await expect(save(po, shipment.slug, { ...body, destination_warehouse_slug: other }, oneFile())).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        await expect(save(po, shipment.slug, { ...body, delivery_note_number: "SJ-OTHER" }, oneFile())).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });

        expect(await incomingsOf(po)).toHaveLength(1);
    });

    test("the same key from another actor is not a replay", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        const one = await seedShipment(po, { reference: "SJ-A", shipped_on: day("2026-11-10"), items: [{ index: 0, qty: 100 }] });
        const two = await seedShipment(po, { reference: "SJ-B", shipped_on: day("2026-11-10"), items: [{ index: 0, qty: 100 }] });
        const warehouse = await createWarehouse("STANDARD");
        const body = saveBody(warehouse);
        await save(po, one.slug, body, oneFile());

        // The other actor uses the first key on a second shipment: a new save, not the first response.
        const other = await save(po, two.slug, body, oneFile(), OTHER_SAVER);

        expect(other.replayed).toBe(false);
        expect(other.shipment.slug).toBe(two.slug);
        expect(await incomingsOf(po)).toHaveLength(2);
    });

    test("AB1: ten parallel saves with different keys leave exactly one incoming for the shipment", async () => {
        const { po, shipment, warehouse } = await setup();

        const results = await Promise.allSettled(Array.from({ length: 10 }, (_unused, index) =>
            save(po, shipment.slug, saveBody(warehouse), { sj_files: [], packing_list_files: [pdfFile(`${index}.pdf`, String(index))] })));

        expect(results.filter((result) => result.status === "fulfilled").length).toBeGreaterThanOrEqual(1);
        for (const result of results) if (result.status === "rejected") expect(result.reason).toMatchObject({ statusCode: 409 });
        expect(await incomingsOf(po)).toHaveLength(1);
    });

    test("two parallel identical requests make one incoming and one set of files, and keep one set of objects", async () => {
        const { po, shipment, warehouse } = await setup();
        const body = saveBody(warehouse);

        const results = await Promise.all([save(po, shipment.slug, body, twoFiles()), save(po, shipment.slug, body, twoFiles())]);

        expect(results.filter((result) => result.replayed)).toHaveLength(1);
        expect(results[0].shipment.qc_incoming?.slug).toBe(results[1].shipment.qc_incoming?.slug);
        expect(await incomingsOf(po)).toHaveLength(1);
        expect(await prisma.qCAttachment.count()).toBe(2);
        expect(putSpy).toHaveBeenCalledTimes(2);
        expect(deleteSpy).not.toHaveBeenCalled();
        const kept = (await prisma.qCAttachment.findMany({ select: { file_key: true } })).map((row) => row.file_key).sort();
        expect(putSpy.mock.calls.map((call) => call[0]).sort()).toEqual(kept);
    });
});

describe("the Redis lock of identical requests (RW-SF3)", () => {
    const lockKeyOf = (po: TrackingPoFixture, body: { idempotency_key: string }) => arrivalLockKey(po.po_id, SAVER.id, body.idempotency_key);

    test("five parallel identical requests call putObject for one set of files and share one incoming", async () => {
        const { po, shipment, warehouse } = await setup();
        const body = saveBody(warehouse);

        const results = await Promise.all([1, 2, 3, 4, 5].map(() => save(po, shipment.slug, body, twoFiles())));

        expect(new Set(results.map((result) => result.shipment.qc_incoming?.slug)).size).toBe(1);
        expect(results.filter((result) => !result.replayed)).toHaveLength(1);
        expect(putSpy).toHaveBeenCalledTimes(2);
        expect(deleteSpy).not.toHaveBeenCalled();
        expect(await incomingsOf(po)).toHaveLength(1);
    });

    test("the lock is released after the command and after a refused command (finally)", async () => {
        const { po, shipment, warehouse } = await setup();
        const done = saveBody(warehouse);
        await save(po, shipment.slug, done, twoFiles());
        const refused = saveBody(warehouse, { expected_revision: 9 });
        await expect(save(po, shipment.slug, refused, oneFile())).rejects.toMatchObject({ code: "STALE_VERSION" });

        expect(await redisClient.get(lockKeyOf(po, done))).toBeNull();
        expect(await redisClient.get(lockKeyOf(po, refused))).toBeNull();
    });

    test("a request that still finds the lock held after the bounded wait answers 409 ARRIVAL_IN_PROGRESS and stores nothing", async () => {
        const { po, shipment, warehouse } = await setup();
        const body = saveBody(warehouse);
        const lockKey = lockKeyOf(po, body);
        await redisClient.set(lockKey, "another-request", "PX", 60_000);
        try {
            await expect(save(po, shipment.slug, body, twoFiles())).rejects.toMatchObject({ code: "ARRIVAL_IN_PROGRESS", statusCode: 409 });

            expect(putSpy).not.toHaveBeenCalled();
            expect(await incomingsOf(po)).toHaveLength(0);
            expect(await redisClient.get(lockKey)).toBe("another-request");
        } finally {
            await redisClient.del(lockKey);
        }
    }, 30_000);

    test("fail-open: a Redis outage does not block or corrupt the save; the transaction stays the authority", async () => {
        const { po, shipment, warehouse } = await setup();
        const body = saveBody(warehouse);
        const redisDown = spyOn(redisClient, "set").mockImplementation((async () => { throw new Error("redis down"); }) as unknown as typeof redisClient.set);
        const warn = spyOn(logger, "warn").mockImplementation(() => logger);
        try {
            const results = await Promise.all([save(po, shipment.slug, body, twoFiles()), save(po, shipment.slug, body, twoFiles())]);

            expect(results[0].shipment.qc_incoming?.slug).toBe(results[1].shipment.qc_incoming?.slug);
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
            const { replayed } = await save(po, shipment.slug, saveBody(warehouse), twoFiles());
            expect(replayed).toBe(false);
        } finally {
            evalSpy.mockRestore();
            warn.mockRestore();
        }
    });
});

describe("the arrival room caps the save (AC6, AB2, #397)", () => {
    test("refuses 500 with 422 when 600 is already in an active incoming, and accepts 400", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        const first = await seedShipment(po, { reference: "SJ-1", shipped_on: day("2026-11-10"), items: [{ index: 0, qty: 600 }] });
        const tooMuch = await seedShipment(po, { reference: "SJ-2", shipped_on: day("2026-11-10"), items: [{ index: 0, qty: 500 }] });
        const fits = await seedShipment(po, { reference: "SJ-3", shipped_on: day("2026-11-10"), items: [{ index: 0, qty: 400 }] });
        const warehouse = await createWarehouse("STANDARD");
        await save(po, first.slug, saveBody(warehouse), oneFile());

        const error = await save(po, tooMuch.slug, saveBody(warehouse), oneFile()).catch((caught: unknown) => caught);

        expect(error).toMatchObject({ statusCode: 422, code: "ARRIVAL_ROOM_EXCEEDED", details: { room_qty: 400 } });
        expect(await prisma.qCIncoming.count({ where: { tracking_shipment_id: tooMuch.id } })).toBe(0);
        const saved = await save(po, fits.slug, saveBody(warehouse), oneFile());
        const incoming = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: saved.shipment.qc_incoming!.slug }, include: { items: true } });
        expect(Number(incoming.items[0]!.allocated_qty)).toBe(400);
        // #397: the message names the RM, not the PO item slug.
        const item = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po: { slug: po.po_slug } }, select: { slug: true, rm_code_snapshot: true, rm_name_snapshot: true } });
        const message = (error as Error).message;
        expect(message).toContain(item.rm_name_snapshot);
        if (item.rm_code_snapshot) expect(message).toContain(item.rm_code_snapshot);
        expect(message).not.toContain(item.slug);
        expect(message).toContain("melebihi sisa yang dapat tiba");
    });

    test("AB2: two shipments of 400 against a room of 400 saved in parallel: one succeeds, one is refused with 422", async () => {
        const po = await seedTrackingPo({ quantities: [400] });
        const a = await seedShipment(po, { reference: "SJ-A", shipped_on: day("2026-11-10"), items: [{ index: 0, qty: 400 }] });
        const b = await seedShipment(po, { reference: "SJ-B", shipped_on: day("2026-11-10"), items: [{ index: 0, qty: 400 }] });
        const warehouse = await createWarehouse("STANDARD");

        const results = await Promise.allSettled([a, b].map((shipment) => save(po, shipment.slug, saveBody(warehouse), oneFile())));

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        for (const result of results) if (result.status === "rejected") expect(result.reason).toMatchObject({ statusCode: 422 });
        const incomings = await incomingsOf(po);
        expect(incomings).toHaveLength(1);
        expect(Number(incomings[0]!.items[0]!.allocated_qty)).toBe(400);
    });
});

describe("the multipart route (AC17, S06, S22, RW-SF1, RW-N2)", () => {
    const form = (payload: Record<string, unknown>, files: ArrivalFilesInput = oneFile()): FormData => {
        const data = new FormData();
        data.append(PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD, JSON.stringify(payload));
        for (const file of files.sj_files) data.append(PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD, file);
        for (const file of files.packing_list_files ?? []) data.append(PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD, file);
        return data;
    };
    const patch = (bearer: string, po: TrackingPoFixture, shipmentSlug: string, body: FormData) =>
        app.request(`${BASE}/${po.po_slug}/shipments/${shipmentSlug}`, { method: "PATCH", headers: { Authorization: `Bearer ${bearer}` }, body });
    const activityCount = (needle: string) => prisma.loggingActivity.count({ where: { description: { contains: needle } } });
    const expectNothingSaved = async (po: TrackingPoFixture, shipmentId: string) => {
        expect(await incomingsOf(po)).toHaveLength(0);
        expect((await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipmentId } })).revision).toBe(1);
    };

    test("404 for a shipment outside the PO", async () => {
        const { po, warehouse } = await setup();

        const response = await patch(tokens.saver, po, "trk-no-such-shipment", form(saveBody(warehouse)));

        expect(response.status).toBe(404);
    });

    test("400 on a missing payload part, a broken payload part, and a text value in a file part", async () => {
        const { po, shipment, warehouse } = await setup();
        const withoutPayload = new FormData();
        withoutPayload.append(PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD, pdfFile());
        const broken = new FormData();
        broken.append(PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD, "{not json");
        broken.append(PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD, pdfFile());
        const textFile = new FormData();
        textFile.append(PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD, JSON.stringify(saveBody(warehouse)));
        textFile.append(PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD, "not a file");

        for (const body of [withoutPayload, broken, textFile]) expect((await patch(tokens.saver, po, shipment.slug, body)).status).toBe(400);

        await expectNothingSaved(po, shipment.id);
    });

    test("422 on an unknown part and on an invalid payload field, with the field path as the JSON route answered", async () => {
        const { po, shipment, warehouse } = await setup();
        const unknown = form(saveBody(warehouse));
        unknown.append("title", "x");

        const unknownPart = await patch(tokens.saver, po, shipment.slug, unknown);
        const invalid = await patch(tokens.saver, po, shipment.slug, form({ ...saveBody(warehouse), idempotency_key: "not-a-uuid" }));

        expect(unknownPart.status).toBe(422);
        expect(invalid.status).toBe(422);
        const error = await invalid.json() as { details: Array<{ path: unknown[] }> };
        expect(error.details.map((detail) => detail.path)).toEqual([["idempotency_key"]]);
        await expectNothingSaved(po, shipment.id);
    });

    test("422 on a payload part over its cap, before JSON.parse, and the service is not called (RW-SF1)", async () => {
        const { po, shipment, warehouse } = await setup();
        const updateSpy = spyOn(trackingService, "updateShipment");
        updateSpy.mockClear();
        const parseSpy = spyOn(JSON, "parse");
        parseSpy.mockClear();
        // Valid JSON of 1 MiB: only the size cap can refuse it before the schema does.
        const body = form({ ...saveBody(warehouse), padding: "x".repeat(MB) });

        const response = await patch(tokens.saver, po, shipment.slug, body);
        const parsedHuge = parseSpy.mock.calls.some(([text]) => typeof text === "string" && text.length > 64 * 1024);
        parseSpy.mockRestore();
        const calls = updateSpy.mock.calls.length;
        updateSpy.mockRestore();

        expect(response.status).toBe(422);
        expect(parsedHuge).toBe(false);
        expect(calls).toBe(0);
        expect(putSpy).not.toHaveBeenCalled();
        await expectNothingSaved(po, shipment.id);
    });

    test("a multipart request without a boundary answers 4xx, not 500, and stores nothing", async () => {
        const { po, shipment } = await setup();

        const response = await app.request(`${BASE}/${po.po_slug}/shipments/${shipment.slug}`, {
            method: "PATCH",
            headers: { Authorization: `Bearer ${tokens.saver}`, "content-type": "multipart/form-data" },
            body: "--broken\r\nnot a part",
        });

        expect(response.status).toBeGreaterThanOrEqual(400);
        expect(response.status).toBeLessThan(500);
        expect(putSpy).not.toHaveBeenCalled();
        await expectNothingSaved(po, shipment.id);
    });

    test("403 for a caller without the PO category receive key makes no storage call", async () => {
        const { po, shipment, warehouse } = await setup();

        const response = await patch(tokens.noReceive, po, shipment.slug, form(saveBody(warehouse), { sj_files: [bigPdf("besar.pdf", 30 * MB)] }));

        expect(response.status).toBe(403);
        expect(putSpy).not.toHaveBeenCalled();
        await expectNothingSaved(po, shipment.id);
    });

    // BE-SEC-01: the guard runs before the body is read. A large body from a caller without the upload grants answers 403
    // and the multipart parse never starts (Hono reads the body with `Request.arrayBuffer` in `c.req.parseBody`).
    const withLength = async (data: FormData): Promise<{ type: string; bytes: ArrayBuffer }> => {
        const response = new Response(data);
        return { type: response.headers.get("content-type")!, bytes: await response.arrayBuffer() };
    };
    const rawPatch = async (bearer: string, po: TrackingPoFixture, shipmentSlug: string, data: FormData, declareLength = true) => {
        const { type, bytes } = await withLength(data);
        return app.request(`${BASE}/${po.po_slug}/shipments/${shipmentSlug}`, {
            method: "PATCH",
            headers: { Authorization: `Bearer ${bearer}`, "content-type": type, ...(declareLength && { "content-length": String(bytes.byteLength) }) },
            body: bytes,
        });
    };

    test("a large body without qc:incoming:create answers 403 before the body is parsed, and nothing is stored (BE-SEC-01)", async () => {
        const { po, shipment, warehouse } = await setup();
        const formSpy = spyOn(Request.prototype, "arrayBuffer");
        formSpy.mockClear();
        try {
            const response = await rawPatch(tokens.noQcCreate, po, shipment.slug, form(saveBody(warehouse), { sj_files: [bigPdf("besar.pdf", 30 * MB)] }));

            expect(response.status).toBe(403);
            expect((await response.json() as { message: string }).message).toContain(PERMISSIONS.qc.incomingCreate);
            expect(formSpy).not.toHaveBeenCalled();
        } finally {
            formSpy.mockRestore();
        }
        expect(putSpy).not.toHaveBeenCalled();
        await expectNothingSaved(po, shipment.id);
    });

    test("a large body without the PO category receive key answers 403 before the body is parsed (BE-SEC-01)", async () => {
        const { po, shipment, warehouse } = await setup();
        const formSpy = spyOn(Request.prototype, "arrayBuffer");
        formSpy.mockClear();
        try {
            const response = await rawPatch(tokens.noReceive, po, shipment.slug, form(saveBody(warehouse), { sj_files: [bigPdf("besar.pdf", 30 * MB)] }));

            expect(response.status).toBe(403);
            expect(formSpy).not.toHaveBeenCalled();
        } finally {
            formSpy.mockRestore();
        }
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("a large POST body without the grants answers 403 before the body is parsed (BE-SEC-01)", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const { type, bytes } = await withLength(form({ idempotency_key: key() }, { sj_files: [bigPdf("besar.pdf", 30 * MB)] }));
        const formSpy = spyOn(Request.prototype, "arrayBuffer");
        formSpy.mockClear();
        try {
            const response = await app.request(`${BASE}/${po.po_slug}/shipments`, {
                method: "POST",
                headers: { Authorization: `Bearer ${tokens.noQcCreate}`, "content-type": type, "content-length": String(bytes.byteLength) },
                body: bytes,
            });

            expect(response.status).toBe(403);
            expect(formSpy).not.toHaveBeenCalled();
        } finally {
            formSpy.mockRestore();
        }
    });

    test("a small body from a caller without the grants passes the guard and a file-less save works; a body without Content-Length is checked too", async () => {
        const { po, shipment } = await setup();
        const small = () => { const data = new FormData(); data.append(PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD, JSON.stringify({ idempotency_key: key(), expected_revision: 1, reference: "SJ-NEW" })); return data; };

        const allowed = await rawPatch(tokens.noQcCreate, po, shipment.slug, small());
        const unknownLength = await rawPatch(tokens.noQcCreate, po, shipment.slug, form(saveBody(await createWarehouse("STANDARD"), { expected_revision: 2 }), { sj_files: [bigPdf("besar.pdf", 30 * MB)] }), false);

        // The small body passes the guard and reaches the service, which asks for a document (BR36, 422); it is no longer a 200.
        expect(allowed.status).toBe(422);
        expect(unknownLength.status).toBe(403);
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("an unsized (streamed) large body without the grants answers 403 and is read only up to the small cap (BE-SEC-01)", async () => {
        const { po, shipment, warehouse } = await setup();
        const { type, bytes } = await withLength(form(saveBody(warehouse), { sj_files: [bigPdf("besar.pdf", 3 * MB)] }));
        let sent = 0;
        const stream = new ReadableStream<Uint8Array>({
            pull(controller) {
                if (sent >= bytes.byteLength) return controller.close();
                const chunk = new Uint8Array(bytes.slice(sent, sent + 64 * 1024));
                sent += chunk.byteLength;
                controller.enqueue(chunk);
            },
        });

        const response = await app.request(`${BASE}/${po.po_slug}/shipments/${shipment.slug}`, {
            method: "PATCH",
            headers: { Authorization: `Bearer ${tokens.noQcCreate}`, "content-type": type },
            body: stream,
            duplex: "half",
        } as RequestInit);

        expect(response.status).toBe(403);
        expect(sent).toBeLessThan(bytes.byteLength);
        expect(putSpy).not.toHaveBeenCalled();
        await expectNothingSaved(po, shipment.id);
    });

    test("a save that changes nothing answers 200 and writes no activity log row; a change writes one (BE-SEC-03)", async () => {
        const { po, shipment, warehouse } = await setup();
        // BR36: the legacy shipment gets its document first (revision 2); the service writes no activity row.
        await save(po, shipment.slug, saveBody(warehouse), oneFile());
        const same = () => form({ idempotency_key: key(), expected_revision: 2, reference: "SJ-SUP-01" }, { sj_files: [] });
        const changed = () => form({ idempotency_key: key(), expected_revision: 2, reference: "SJ-SUP-02" }, { sj_files: [] });

        const noop = await patch(tokens.saver, po, shipment.slug, same());
        expect(noop.status).toBe(200);
        expect(await activityCount(`Updated tracking shipment ${shipment.slug}`)).toBe(0);

        const real = await patch(tokens.saver, po, shipment.slug, changed());
        expect(real.status).toBe(200);
        expect(await activityCount(`Updated tracking shipment ${shipment.slug}`)).toBe(1);
    });

    test("201 on create with Surat Jalan and Packing List parts, 200 with the replay, and one activity log row", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const warehouse = await createWarehouse("STANDARD");
        const payload = {
            idempotency_key: key(), transport_method: "SEA", destination_warehouse_slug: warehouse, delivery_note_number: "SJ-RT-1", delivery_note_date: "2026-11-10",
            items: [{ po_item_slug: po.po_item_slugs[0], quantity: 60 }],
        };
        const files = (): ArrivalFilesInput => ({ sj_files: [pdfFile("sj.pdf", "a")], packing_list_files: [pdfFile("packing.pdf", "b")] });
        const post = () => app.request(`${BASE}/${po.po_slug}/shipments`, { method: "POST", headers: { Authorization: `Bearer ${tokens.saver}` }, body: form(payload, files()) });

        const first = await post();
        const replay = await post();

        expect(first.status).toBe(201);
        expect(replay.status).toBe(200);
        const created = (await first.json() as { data: { slug: string; qc_incoming: { slug: string } } }).data;
        expect((await replay.json() as { data: { qc_incoming: { slug: string } } }).data.qc_incoming.slug).toBe(created.qc_incoming.slug);
        const attachments = await prisma.qCAttachment.findMany({ where: { incoming: { slug: created.qc_incoming.slug } } });
        expect(attachments.map((attachment) => attachment.document_type).sort()).toEqual(["DELIVERY_NOTE", "PACKING_LIST"]);
        expect(await activityCount(created.slug)).toBe(1);
        expect(await incomingsOf(po)).toHaveLength(1);
    });
});
