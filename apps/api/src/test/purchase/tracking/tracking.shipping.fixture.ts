import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
import type { ArrivalFilesInput } from "../../../modules/application/qc/incoming/internal/incoming-arrival-files.shared.js";
import type { RequestUser } from "../../../types/index.js";
import { setMainWarehouse } from "../../fixtures/main-warehouse.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { fakeS3Storage, pdfFile } from "../../qc/incoming/incoming.fixture.js";
import { TRACKING_WRITER, seedItemTrackingPo, type ItemTrackingPoFixture } from "./tracking.fixture.js";

// Shipment save support since Amendment S3-C: every shipment save leaves a document and a destination (BR36), and only an
// item whose production is finished ships (BR37). The helpers below finish the production of a PO and attach one document,
// so a test that is not about those two rules still reaches its own rule. A test of BR36 or BR37 calls the service directly.
fakeS3Storage();

const P = PERMISSIONS.purchase;
export const SHIPPING_WAREHOUSE_PREFIX = "trk-ship-wh-";

/** The writer with the keys of a save with documents: the same identity as TRACKING_WRITER, plus the QC and receive keys. */
export const SHIPPER: RequestUser = {
    ...TRACKING_WRITER,
    perms: [...TRACKING_WRITER.perms, PERMISSIONS.qc.incomingCreate, P.importReceive, P.localReceive, P.fragranceReceive],
};
/** An actor with the tracking keys and every category read key also gets the QC and receive keys (a local-only actor stays as it is). */
const asShipper = (actor: RequestUser): RequestUser => {
    const perms = actor.perms;
    const writes = perms.includes(P.trackingWrite) && perms.includes(P.importRead) && perms.includes(P.localRead) && perms.includes(P.fragranceRead);
    return writes ? { ...actor, perms: [...perms, ...SHIPPER.perms.filter((perm) => !perms.includes(perm))] } : actor;
};

/**
 * An ITEM PO of the tracking fixture whose production of every item is finished (BR37). Since S4-2b the shipment save serves item
 * POs only (BR27, BR28: an old-row PO answers 404), so the shipment suites seed item rows.
 */
export const seedFinishedPo = async (input: Parameters<typeof seedItemTrackingPo>[0]): Promise<ItemTrackingPoFixture> => {
    const po = await seedItemTrackingPo(input);
    await finishProduction(po.po_slug);
    return po;
};

/**
 * Sets `actual_finish_date` on the production row of every item of the PO; creates a row where none exists. Production batches
 * (PB-BR3): the same call keeps one finished batch 1 of the whole net quantity, because the shipment gate reads the batches.
 */
export const finishProduction = async (poSlug: string): Promise<void> => {
    const po = await prisma.purchaseOrder.findFirst({ where: { slug: poSlug }, select: { id: true, items: { select: { id: true, ordered_qty: true, cancelled_qty: true } } } });
    if (!po) return; // a missing PO answers 404 from the service itself
    const start = new Date("2020-01-01T00:00:00.000Z");
    const finish = new Date("2020-01-10T00:00:00.000Z");
    for (const item of po.items) {
        const row = await prisma.purchaseTrackingProduction.findUnique({ where: { po_item_id: item.id } });
        if (!row) {
            // Two parallel saves of one test both finish the production: the loser of the unique key has nothing left to do.
            await prisma.purchaseTrackingProduction.create({
                data: {
                    po_id: po.id, po_item_id: item.id, stage: "READY_TO_SHIP", planned_start_date: start, actual_start_date: start,
                    actual_finish_date: finish, created_by: "ship-fixture@test.local", updated_by: "ship-fixture@test.local",
                },
            }).catch((error: { code?: string }) => { if (error.code !== "P2002") throw error; });
        } else if (row.actual_finish_date === null) {
            // The finish never lies before the actual start (CHECK actual_dates_coherent).
            await prisma.purchaseTrackingProduction.update({ where: { id: row.id }, data: { actual_finish_date: row.actual_start_date ?? finish } });
        }
        const net = item.ordered_qty.minus(item.cancelled_qty);
        if (net.greaterThan(0)) {
            const batchFinish = row?.actual_finish_date ?? row?.actual_start_date ?? finish;
            await prisma.purchaseTrackingProductionBatch.upsert({
                where: { po_item_id_batch_no: { po_item_id: item.id, batch_no: 1 } },
                create: {
                    slug: `pbt-${crypto.randomUUID()}`, po_id: po.id, po_item_id: item.id, batch_no: 1, quantity: net, stage: "READY_TO_SHIP",
                    planned_start_date: start, actual_start_date: start, actual_finish_date: batchFinish > start ? batchFinish : start,
                    created_by: "ship-fixture@test.local", updated_by: "ship-fixture@test.local",
                },
                update: { actual_finish_date: batchFinish > start ? batchFinish : start, stage: "READY_TO_SHIP" },
            }).catch((error: { code?: string }) => { if (error.code !== "P2002") throw error; });
        }
    }
};

let mainDestination: Promise<string> | null = null;
/** The attachments of an update by its idempotency key: a replay of the same body sends the same file and destination. */
const attachments = new Map<string, { destination: string; files: ArrivalFilesInput } | null>();
/**
 * The destination of a shipment save of an item PO: the main RM Warehouse (BR13, BR34; a RM item passes only to the holder of
 * the mark). One warehouse serves every key of a test, so a replayed body keeps its destination. The holder is checked on each
 * call: a reset between two tests drops the mark, and the next call creates and marks a new warehouse.
 */
export const destinationFor = async (_key: string): Promise<string> => {
    if (mainDestination) {
        const slug = await mainDestination;
        if (await prisma.warehouse.findFirst({ where: { slug, main_kind: "RAW_MATERIAL", deleted_at: null }, select: { id: true } })) return slug;
    }
    // The promise is stored before the first await, so two parallel calls share one warehouse.
    mainDestination = (async () => {
        await ensureQcWarehouse();
        const slug = `${SHIPPING_WAREHOUSE_PREFIX}${crypto.randomUUID().slice(0, 8)}`;
        const created = await prisma.warehouse.create({
            data: { slug, name: `Shipping ${slug}`, type: ["RAW_MATERIAL"], stock_role: "STANDARD", updated_by: "ship-fixture@test.local" },
            select: { id: true },
        });
        await setMainWarehouse("RAW_MATERIAL", created.id);
        return slug;
    })();
    return mainDestination;
};
/** The same key gives the same bytes, so a replay of the same body keeps its file hash. Every shipment save carries one Packing List (PU4 BR10, plan N5). */
export const documentFor = (key: string): ArrivalFilesInput => ({ sj_files: [], packing_list_files: [pdfFile("pl.pdf", key)] });

/** Removes the warehouses of the helpers; call it after `cleanupTracking` (the incomings are gone by then). */
export const cleanupShipping = async (): Promise<void> => {
    mainDestination = null;
    attachments.clear();
    routeAttach.clear();
    // The mark goes first; a warehouse that a stock row still holds stays: its slug is random, so a leftover never collides.
    await prisma.warehouse.updateMany({ where: { slug: { startsWith: SHIPPING_WAREHOUSE_PREFIX }, main_kind: { not: null } }, data: { main_kind: null } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: SHIPPING_WAREHOUSE_PREFIX } } }).catch(() => undefined);
};

/**
 * The multipart payload of a route test for `POST /:poSlug/shipments` or `PATCH /:poSlug/shipments/:slug`: finishes the production and
 * adds one document and a destination, the same rule as `createShipmentDoc` and `updateShipmentDoc`. Other paths pass through.
 */
export const routeShipmentSave = async (method: string, path: string, payload: Record<string, unknown>): Promise<{ payload: Record<string, unknown>; files: ArrivalFilesInput | null }> => {
    fakeS3Storage(); // a global hook may have restored the fake since the module loaded
    const match = /^\/([^/]+)\/shipments(?:\/([^/]+))?$/.exec(path);
    if (!match || (method !== "POST" && method !== "PATCH")) return { payload, files: null };
    const [, poSlug, shipmentSlug] = match;
    const key = String(payload.idempotency_key ?? "");
    await finishProduction(poSlug!);
    // A replay of one key sends the same attachments as its first request (the decision is kept by key).
    let attach = routeAttach.get(key);
    if (attach === undefined) {
        attach = true;
        if (method === "PATCH") {
            const linked = await prisma.qCIncoming.findFirst({ where: { tracking_shipment: { slug: shipmentSlug! } }, select: { id: true } });
            const received = await prisma.purchaseTrackingShipment.findFirst({ where: { slug: shipmentSlug!, arrived_on: { not: null } }, select: { id: true } });
            const exists = await prisma.purchaseTrackingShipment.findFirst({ where: { slug: shipmentSlug!, po: { slug: poSlug! } }, select: { id: true } });
            attach = !(linked || received || !exists);
        }
        routeAttach.set(key, attach);
    }
    if (!attach) return { payload, files: null };
    return { payload: { destination_warehouse_slug: await destinationFor(key), ...payload }, files: documentFor(key) };
};
const routeAttach = new Map<string, boolean>();

type CreateBody =Parameters<typeof trackingService.createShipment>[1];
type UpdateBody = Parameters<typeof trackingService.updateShipment>[2];

/** `createShipment` for a PO whose production is finished: attaches one document and a destination unless the test gives them. */
export const createShipmentDoc = async (poSlug: string, body: CreateBody, actor: RequestUser, now?: Date, files?: ArrivalFilesInput) => {
    await finishProduction(poSlug);
    const destination = body.destination_warehouse_slug ?? (await destinationFor(body.idempotency_key));
    return trackingService.createShipment(poSlug, { ...body, destination_warehouse_slug: destination }, asShipper(actor), now, files ?? documentFor(body.idempotency_key));
};

/** `updateShipment`: a shipment without an incoming (a legacy seed) gets one document and a destination with this save (BR36). */
export const updateShipmentDoc = async (poSlug: string, shipmentSlug: string, body: UpdateBody, actor: RequestUser, now?: Date, files?: ArrivalFilesInput) => {
    await finishProduction(poSlug);
    const known = attachments.get(body.idempotency_key);
    if (known) return trackingService.updateShipment(poSlug, shipmentSlug, { ...body, destination_warehouse_slug: known.destination }, asShipper(actor), now, known.files);
    if (known === null) return trackingService.updateShipment(poSlug, shipmentSlug, body, asShipper(actor), now, files);
    const linked = await prisma.qCIncoming.findFirst({ where: { tracking_shipment: { slug: shipmentSlug } }, select: { id: true } });
    // A received shipment keeps its documents locked (BR6): BR36 does not ask a document of it.
    const received = await prisma.purchaseTrackingShipment.findFirst({ where: { slug: shipmentSlug, arrived_on: { not: null } }, select: { id: true } });
    if (linked || files || received) {
        attachments.set(body.idempotency_key, null);
        return trackingService.updateShipment(poSlug, shipmentSlug, body, asShipper(actor), now, files);
    }
    const attached = { destination: body.destination_warehouse_slug ?? (await destinationFor(body.idempotency_key)), files: documentFor(body.idempotency_key) };
    attachments.set(body.idempotency_key, attached);
    return trackingService.updateShipment(poSlug, shipmentSlug, { ...body, destination_warehouse_slug: attached.destination }, asShipper(actor), now, attached.files);
};
