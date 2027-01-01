import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import {
    PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD,
    PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD,
    PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD,
    ResponsePurchaseTrackingShipmentSchema,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { QC_INCOMING_RECEIVE_PAYLOAD_FIELD, QC_INCOMING_RECEIVE_SJ_FILES_FIELD } from "@erp/shared/qc/incoming/incoming.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as s3Lib from "../../../lib/s3.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
import type { ArrivalFilesInput } from "../../../modules/application/qc/incoming/internal/incoming-arrival-files.shared.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { fakeS3Storage, jakartaDate, pdfFile, SYSTEM_ACTOR } from "../../qc/incoming/incoming.fixture.js";
import { cleanupTracking, day, seedShipment, TRACKING_READER, type TrackingPoCommon } from "./tracking.fixture.js";
import { cleanupShipping, destinationFor, finishProduction, SHIPPER, seedFinishedPo } from "./tracking.shipping.fixture.js";

// bun test --serial src/test/purchase/tracking/tracking.shipment-packing-list.test.ts
// PU4 T16 (purchase tracking-simplify BR9–BR13, BR18): every shipment save before `Terima Fisik` leaves at least one active
// Packing List file; the rule runs before any file is stored. The SJ request fields stay accepted (design choice D4).
//   AC14, AB5 → "after Terima Fisik"        AC15, AC32, AC16 → "a new delivery"
//   AC18, BR11 → "a shipment saved before the release"   AC17 → "Terima Fisik still asks for the SJ"
//   AC20 → "reference change"   AC31 → "search"   AC33, AB6 → "the multipart route"
const BASE = "/api/app/purchase/tracking";
const P = PERMISSIONS.purchase;
const key = (): string => crypto.randomUUID();

fakeS3Storage();
const putSpy = spyOn(s3Lib, "putObject");
const deleteSpy = spyOn(s3Lib, "deleteObject");
const presignSpy = spyOn(s3Lib, "presignUrl");

const tokens = { shipper: "", reader: "" };
const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });
beforeAll(async () => {
    tokens.shipper = await token(SHIPPER.perms);
    tokens.reader = await encryptAccess({ sub: TEST_STAFF_ID, role: "superadmin", perms: [], is_system: true, email: "reader@test.local" });
});
afterAll(() => presignSpy.mockRestore());

beforeEach(async () => {
    await cleanupTracking();
    putSpy.mockReset();
    putSpy.mockImplementation(async () => {});
    deleteSpy.mockReset();
    deleteSpy.mockImplementation(async () => {});
    presignSpy.mockReset();
    presignSpy.mockImplementation((objectKey: string) => `https://s3.test/${objectKey}`);
});
afterEach(async () => {
    await cleanupTracking();
    await cleanupShipping();
});

const packingList = (variant = "a"): ArrivalFilesInput => ({ sj_files: [], packing_list_files: [pdfFile("pl.pdf", `pl-${variant}`)] });
const deliveryNote = (variant = "a"): ArrivalFilesInput => ({ sj_files: [pdfFile("sj.pdf", `sj-${variant}`)] });

const setup = async (category: "LOCAL" | "IMPORT" = "IMPORT") => {
    const po = await seedFinishedPo({ quantities: [100], category });
    return { po, destination: await destinationFor("pl") };
};
const createBody = (po: TrackingPoCommon, destination: string, over: Record<string, unknown> = {}) => ({
    idempotency_key: key(),
    transport_method: "SEA",
    reference: "BL-2027-0001",
    items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: 60 }],
    destination_warehouse_slug: destination,
    ...over,
});
const create = (po: TrackingPoCommon, destination: string, files: ArrivalFilesInput, over: Record<string, unknown> = {}) =>
    trackingService.createShipment(po.po_slug, createBody(po, destination, over) as Parameters<typeof trackingService.createShipment>[1], SHIPPER, undefined, files);
const update = (po: TrackingPoCommon, shipmentSlug: string, revision: number, files: ArrivalFilesInput | undefined, over: Record<string, unknown> = {}) =>
    trackingService.updateShipment(po.po_slug, shipmentSlug, { idempotency_key: key(), expected_revision: revision, ...over } as Parameters<typeof trackingService.updateShipment>[2], SHIPPER, undefined, files);

const refusedAtDocuments = { statusCode: 422, details: [{ path: ["documents"], message: "Unggah minimal 1 file Packing List." }] };
const incomingsOf = (po: TrackingPoCommon) => prisma.qCIncoming.findMany({ where: { po_id: po.po_id }, include: { attachments: { where: { deleted_at: null } } } });
const shipmentsOf = (po: TrackingPoCommon) => prisma.purchaseTrackingShipment.count({ where: { po_id: po.po_id } });

/** A shipment saved before the release: one Surat Jalan file, no Packing List, no Terima Fisik. The trigger floor stays on, so the row is set up with it off. */
const legacySjOnly = async (po: TrackingPoCommon, destination: string) => {
    const { shipment } = await create(po, destination, { sj_files: [pdfFile("sj.pdf", "legacy")], packing_list_files: [pdfFile("pl.pdf", "legacy")] });
    await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
        await tx.qCAttachment.deleteMany({ where: { incoming: { slug: shipment.qc_incoming!.slug }, document_type: "PACKING_LIST" } });
    });
    return shipment;
};

describe("a new delivery (AC15, AC16, AC32, BR10)", () => {
    test("AC15: a save with one Packing List stores it, and QC sees one incoming with that file", async () => {
        const { po, destination } = await setup();

        const { shipment } = await create(po, destination, packingList());

        const [incoming] = await incomingsOf(po);
        expect(await incomingsOf(po)).toHaveLength(1);
        expect(incoming!.slug).toBe(shipment.qc_incoming!.slug);
        expect(incoming!.attachments.map((file) => file.document_type)).toEqual(["PACKING_LIST"]);
        expect(shipment.missing_packing_list).toBe(false);
        expect(shipment.documents!.map((file) => file.document_type)).toEqual(["PACKING_LIST"]);
    });

    test("AC16: a save with a Surat Jalan file only is refused with 422 at documents, and nothing is stored", async () => {
        const { po, destination } = await setup();

        await expect(create(po, destination, deliveryNote())).rejects.toMatchObject(refusedAtDocuments);

        expect(await shipmentsOf(po)).toBe(0);
        expect(await incomingsOf(po)).toHaveLength(0);
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("AC32: the rule holds for a Lokal PO", async () => {
        const { po, destination } = await setup("LOCAL");

        await expect(create(po, destination, deliveryNote())).rejects.toMatchObject(refusedAtDocuments);

        expect(await shipmentsOf(po)).toBe(0);
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("a save without any file is refused at documents (the rule runs in the transaction too)", async () => {
        const { po, destination } = await setup();

        await expect(create(po, destination, { sj_files: [] })).rejects.toMatchObject(refusedAtDocuments);

        expect(await shipmentsOf(po)).toBe(0);
    });

    test("D4: the SJ number, SJ date, and an SJ file stay accepted next to a Packing List", async () => {
        const { po, destination } = await setup();

        const { shipment } = await create(po, destination, { sj_files: [pdfFile("sj.pdf", "d4")], packing_list_files: [pdfFile("pl.pdf", "d4")] },
            { delivery_note_number: "SJ-D4-1", delivery_note_date: "2026-12-10" });

        expect(shipment).toMatchObject({ delivery_note_number: "SJ-D4-1", missing_packing_list: false });
        expect(shipment.documents!.map((file) => file.document_type).sort()).toEqual(["DELIVERY_NOTE", "PACKING_LIST"]);
    });
});

describe("a shipment saved before the release (AC18, BR11)", () => {
    test("AC18: the row shows missing_packing_list; a reference edit without a Packing List is refused at documents", async () => {
        const { po, destination } = await setup();
        const legacy = await legacySjOnly(po, destination);

        const read = await trackingService.getShipment(po.po_slug, legacy.slug, SHIPPER);
        const listed = (await trackingService.listShipments(po.po_slug, { page: 1, take: 10 }, SHIPPER)).items;
        await expect(update(po, legacy.slug, legacy.revision, undefined, { reference: "BL-2027-0009" })).rejects.toMatchObject(refusedAtDocuments);

        expect(read.missing_packing_list).toBe(true);
        expect(listed.map((row) => row.missing_packing_list)).toEqual([true]);
        expect((await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { slug: legacy.slug } })).reference).toBe("BL-2027-0001");
    });

    test("a Surat Jalan file added to the legacy shipment does not count; a Packing List file does", async () => {
        const { po, destination } = await setup();
        const legacy = await legacySjOnly(po, destination);

        await expect(update(po, legacy.slug, legacy.revision, deliveryNote("more"), { reference: "BL-2027-0009" })).rejects.toMatchObject(refusedAtDocuments);
        const { shipment } = await update(po, legacy.slug, legacy.revision, packingList("fix"), { reference: "BL-2027-0009" });

        expect(shipment).toMatchObject({ reference: "BL-2027-0009", missing_packing_list: false });
    });
});

describe("Terima Fisik still asks for the SJ (AC17)", () => {
    test("AC17: a delivery with a Packing List only is refused at Terima Fisik until the SJ number, date, and file exist", async () => {
        const { po, destination } = await setup();
        const { shipment } = await create(po, destination, packingList());
        const incoming = await incomingService.detail(shipment.qc_incoming!.slug, SYSTEM_ACTOR);
        const poRow = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { version: true } });

        await expect(incomingService.receive(incoming.slug, {
            expected_version: incoming.version, expected_po_version: poRow.version, idempotency_key: key(),
            delivery_note_number: "SJ-AC17-1", delivery_note_date: "2026-12-10", received_on: jakartaDate(),
            items: [{ po_item_slug: po.po_item_slugs[0]!, received_qty: 60 }],
        } as Parameters<typeof incomingService.receive>[1], SYSTEM_ACTOR)).rejects.toMatchObject({
            statusCode: 400, code: "QC_SJ_REQUIRED", details: [{ path: ["sj_files"] }],
        });

        const after = await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { slug: shipment.slug }, select: { arrived_on: true } });
        expect(after.arrived_on).toBeNull();
    });

    test("AC17 through the route: a Packing List only delivery needs the SJ number and the SJ date at Terima Fisik, even with an SJ file", async () => {
        const { po, destination } = await setup();
        const { shipment } = await create(po, destination, packingList("ac17-route"));
        const incoming = await incomingService.detail(shipment.qc_incoming!.slug, SYSTEM_ACTOR);
        const poRow = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { version: true } });
        const send = (fields: Record<string, unknown>) => {
            const data = new FormData();
            data.append(QC_INCOMING_RECEIVE_PAYLOAD_FIELD, JSON.stringify({
                expected_version: incoming.version, expected_po_version: poRow.version, idempotency_key: key(), received_on: jakartaDate(),
                items: [{ po_item_slug: po.po_item_slugs[0]!, received_qty: 60 }], ...fields,
            }));
            data.append(QC_INCOMING_RECEIVE_SJ_FILES_FIELD, pdfFile("sj.pdf", "ac17-route-sj"));
            return app.request(`/api/app/qc/incoming/${incoming.slug}/receive`, { method: "POST", headers: { Authorization: `Bearer ${tokens.reader}` }, body: data });
        };

        const refused = await send({});

        expect(refused.status).toBe(400);
        const error = (await refused.json()) as { code: string; details: Array<{ path: string[]; message: string }> };
        expect(error.code).toBe("QC_SJ_REQUIRED");
        expect(error.details).toEqual(expect.arrayContaining([
            { path: ["delivery_note_number"], message: "Nomor SJ wajib diisi" },
            { path: ["delivery_note_date"], message: "Tanggal SJ wajib diisi" },
        ]));
        expect(error.details).toHaveLength(2);
        expect((await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: incoming.slug }, select: { status: true } })).status).toBe("AWAITING_RECEIPT");

        const received = await send({ delivery_note_number: "SJ-AC17-2", delivery_note_date: "2026-12-10" });

        expect(received.status).toBe(201);
    });
});

describe("after Terima Fisik (AC14, AB5, BR9)", () => {
    test("AC14, AB5: an ETA or document change answers 409, and the ETA and the documents stay", async () => {
        const { po, destination } = await setup();
        // BR39: the ship date is not before the PO date (the seed day) and not after today, so the test uses today.
        const { shipment } = await create(po, destination, packingList(), { shipped_on: jakartaDate(), transit_days: 10 });
        await prisma.purchaseTrackingShipment.update({ where: { slug: shipment.slug }, data: { arrived_on: day(jakartaDate(10)) } });
        const before = await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { slug: shipment.slug } });

        await expect(update(po, shipment.slug, shipment.revision, undefined, { transit_days: 12, note: "ETA revisi" })).rejects.toMatchObject({ statusCode: 409, code: "SHIPMENT_ALREADY_RECEIVED" });
        await expect(update(po, shipment.slug, shipment.revision, packingList("late"))).rejects.toMatchObject({ statusCode: 409, code: "SHIPMENT_ALREADY_RECEIVED" });

        const after = await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { slug: shipment.slug } });
        expect(after.eta_date).toEqual(before.eta_date);
        expect(after.revision).toBe(before.revision);
        expect((await incomingsOf(po))[0]!.attachments).toHaveLength(1);
        expect(putSpy).toHaveBeenCalledTimes(1);
    });

    test("a received legacy shipment without a Packing List saves a reference change and does not show missing_packing_list", async () => {
        const { po, destination } = await setup();
        const legacy = await legacySjOnly(po, destination);
        // The ship date of a create is the day of the save; the ATA is the same day (CHECK arrival_after_shipping).
        const stored = await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { slug: legacy.slug }, select: { shipped_on: true } });
        await prisma.purchaseTrackingShipment.update({ where: { slug: legacy.slug }, data: { arrived_on: stored.shipped_on } });

        const { shipment } = await update(po, legacy.slug, legacy.revision, undefined, { reference: "BL-AFTER-ATA" });

        expect(shipment).toMatchObject({ reference: "BL-AFTER-ATA", missing_packing_list: false });
    });
});

describe("reference change and search (AC20, AC31, BR13, BR18)", () => {
    test("AC20: a reference change writes one journal row with the old and the new value and the actor", async () => {
        const { po, destination } = await setup();
        const { shipment } = await create(po, destination, packingList());

        await update(po, shipment.slug, shipment.revision, undefined, { reference: "BL-2027-0002" });

        const history = await trackingService.listChanges(po.po_slug, { page: 1, take: 10 }, SHIPPER);
        const row = history.items.find((item) => item.target === "SHIPMENT" && item.operation === "UPDATE");
        expect(row).toMatchObject({ actor_email: SHIPPER.email, before: { reference: "BL-2027-0001" }, after: { reference: "BL-2027-0002" } });
    });

    test("AC31: GET /deliveries finds the shipment by its reference, and the row shows it", async () => {
        const { po, destination } = await setup();
        await create(po, destination, packingList("one"));
        const other = await seedFinishedPo({ quantities: [10], category: "IMPORT" });
        await seedShipment(other, { reference: "BL-OTHER-9", shipped_on: day("2027-03-01"), items: [{ index: 0, qty: 5 }] });

        const found = await trackingService.listDeliveries({ tab: "all", page: 1, take: 50, search: "BL-2027-0001" }, TRACKING_READER);

        expect(found.items.map((row) => row.reference)).toEqual(["BL-2027-0001"]);
    });
});

describe("the multipart route (AC33, AB6, S06, S22)", () => {
    const form = (payload: Record<string, unknown>, files: ArrivalFilesInput): FormData => {
        const data = new FormData();
        data.append(PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD, JSON.stringify(payload));
        for (const file of files.sj_files) data.append(PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD, file);
        for (const file of files.packing_list_files ?? []) data.append(PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD, file);
        return data;
    };
    const post = async (po: TrackingPoCommon, body: FormData) => {
        await finishProduction(po.po_slug);
        return app.request(`${BASE}/${po.po_slug}/shipments`, { method: "POST", headers: { Authorization: `Bearer ${tokens.shipper}` }, body });
    };

    test("AC33: the stored Packing List file is listed with a download URL that opens the file", async () => {
        const { po, destination } = await setup();

        const saved = await post(po, form(createBody(po, destination), packingList("route")));
        const data = ResponsePurchaseTrackingShipmentSchema.parse(((await saved.json()) as { data: unknown }).data);

        expect(saved.status).toBe(201);
        expect(data.documents).toHaveLength(1);
        expect(data.documents![0]).toMatchObject({ file_name: "pl.pdf", document_type: "PACKING_LIST" });
        const opened = await app.request(data.documents![0]!.url, { headers: { Authorization: `Bearer ${tokens.reader}` } });
        expect(opened.status).toBe(200);
        expect(((await opened.json()) as { data: { url: string } }).data.url).toStartWith("https://s3.test/qc-attachments/incoming/");
    });

    test("AC16 through the route: a Surat Jalan file only answers 422 at documents", async () => {
        const { po, destination } = await setup();

        const response = await post(po, form(createBody(po, destination), deliveryNote()));

        expect(response.status).toBe(422);
        expect(JSON.stringify(await response.json())).toContain("Unggah minimal 1 file Packing List.");
        expect(putSpy).not.toHaveBeenCalled();
        expect(await shipmentsOf(po)).toBe(0);
    });

    test("AB6: a Packing List file with a wrong type is refused before any object is stored", async () => {
        const { po, destination } = await setup();
        const spoofed = new File([new Uint8Array(Buffer.from("MZ not a document"))], "pl.pdf", { type: "application/pdf" });

        const response = await post(po, form(createBody(po, destination), { sj_files: [], packing_list_files: [spoofed] }));

        expect(response.status).toBe(400);
        expect(putSpy).not.toHaveBeenCalled();
        expect(await shipmentsOf(po)).toBe(0);
        expect(await incomingsOf(po)).toHaveLength(0);
    });

    test("AB6: a Packing List file above the size limit is refused before any object is stored", async () => {
        const { po, destination } = await setup();
        const big = new Uint8Array(50 * 1024 * 1024 + 1);
        big.set(Buffer.from("%PDF-1.7\n"));

        const response = await post(po, form(createBody(po, destination), { sj_files: [], packing_list_files: [new File([big], "pl.pdf", { type: "application/pdf" })] }));

        expect(response.status).toBe(413);
        expect(putSpy).not.toHaveBeenCalled();
        expect(await shipmentsOf(po)).toBe(0);
    });
});
