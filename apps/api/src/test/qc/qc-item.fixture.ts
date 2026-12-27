import type { WarehouseType } from "@prisma/client";
import prisma from "../../config/prisma.js";
import * as trackingService from "../../modules/application/purchase/tracking/tracking.service.js";
import type { ResponseQCIncomingDTO } from "../../modules/application/qc/incoming/incoming.schema.js";
import type { ArrivalFilesInput } from "../../modules/application/qc/incoming/internal/incoming-arrival-files.shared.js";
import { setMainWarehouse } from "../fixtures/main-warehouse.js";
import { ensureQcWarehouse } from "../fixtures/qc-warehouse.js";
import { poItemFixture } from "../purchase/po/po-item.fixture.js";
import { seedItemTrackingPo, type ItemTrackingPoFixture } from "../purchase/tracking/tracking.fixture.js";
import { SHIPPER, finishProduction } from "../purchase/tracking/tracking.shipping.fixture.js";
import { countBody, countItem, MATCHES_SJ, NO_WEIGHT } from "./incoming/incoming.count-body.fixture.js";
import * as incomingService from "../../modules/application/qc/incoming/incoming.service.js";
import { fakeS3Storage, jakartaDate, pdfFile, SYSTEM_ACTOR } from "./incoming/incoming.fixture.js";
import { recordSplit, splitBody } from "./incoming/incoming.split-decision.fixture.js";

// S4-2b T8: an item shipment and its QC incoming at the QC Warehouse Q, through the real shipment save (never a direct row
// insert). The main marks are written with `setMainWarehouse` (S4-2a). Every warehouse of this fixture carries one slug prefix, so
// `cleanupQcItemFixture` removes only its own rows; call it after `cleanupTracking` (the incomings are gone by then).
// Test code only.
export const QC_ITEM_WH_PREFIX = "qci-wh-";
const ACTOR = "qc-item-fixture@test.local";
const PO_PREFIX = "PIQC-";

export type FixtureWarehouse = { id: string; slug: string };
export type MainWarehouses = { qc: FixtureWarehouse; w1: FixtureWarehouse; f1: FixtureWarehouse; w2: FixtureWarehouse; f2: FixtureWarehouse };

const createWarehouse = async (label: string, type: WarehouseType): Promise<FixtureWarehouse> => {
    const slug = `${QC_ITEM_WH_PREFIX}${label}-${crypto.randomUUID().slice(0, 8)}`;
    return prisma.warehouse.create({
        data: { slug, name: `QC item ${slug}`, type: [type], stock_role: "STANDARD", updated_by: ACTOR },
        select: { id: true, slug: true },
    });
};

/** One warehouse of this fixture without a main mark (for example the destination of a final decision); `cleanupQcItemFixture` removes it. */
export const seedFixtureWarehouse = (label: string, type: WarehouseType): Promise<FixtureWarehouse> => createWarehouse(label, type);

/**
 * The warehouses of the AC12 example: W1 (main RM), F1 (main FG), W2 (RM, not main), F2 (FG, not main), and the live QC
 * Warehouse Q. Two items of one request then share W1 as the shipment destination.
 */
export const seedMainWarehouses = async (): Promise<MainWarehouses> => {
    const qc = await ensureQcWarehouse();
    const [w1, f1, w2, f2] = [
        await createWarehouse("w1", "RAW_MATERIAL"), await createWarehouse("f1", "FINISH_GOODS"),
        await createWarehouse("w2", "RAW_MATERIAL"), await createWarehouse("f2", "FINISH_GOODS"),
    ] as const;
    await setMainWarehouse("RAW_MATERIAL", w1.id);
    await setMainWarehouse("FINISH_GOODS", f1.id);
    return { qc, w1, f1, w2, f2 };
};

/** Removes the holder of one mark: the shipment save then answers 409 `WAREHOUSE_MAIN_NOT_SET` (BR34). */
export const clearMainWarehouse = async (kind: WarehouseType): Promise<void> => {
    await prisma.warehouse.updateMany({ where: { main_kind: kind }, data: { main_kind: null } });
};

/** A second line on an ITEM PO: an FG item (`KTP-GOR` of AC12) in PCS, factor 1, with its production finished by `shipItemPo`. */
export const addFgLine = async (po: ItemTrackingPoFixture, quantity: number): Promise<{ po_item_id: string; po_item_slug: string; item_id: string; sku: string }> => {
    const tag = crypto.randomUUID().slice(0, 8);
    const fg = await poItemFixture(PO_PREFIX).createFg({ sku: `${PO_PREFIX}${tag}-FG` });
    const unitId = (await prisma.item.findUniqueOrThrow({ where: { id: fg.id }, select: { unit_id: true } })).unit_id;
    const line = await prisma.purchaseOrderItem.create({
        data: {
            slug: `${PO_PREFIX}item-${tag}-fg`.toLowerCase(), po_id: po.po_id, item_id: fg.id, item_type: "FG", unit_id: unitId,
            item_unit_ratio_n: 1, item_unit_ratio_d: 1, rm_code_snapshot: fg.sku, rm_name_snapshot: `${PO_PREFIX}${tag} FG`, rm_uom_snapshot: "PCS",
            ordered_qty: quantity, cancelled_qty: 0, manual_qty: quantity, unit_price: 1000,
        },
        select: { id: true, slug: true },
    });
    return { po_item_id: line.id, po_item_slug: line.slug, item_id: fg.id, sku: fg.sku };
};

export type ItemShipmentInput = {
    /** The shipment destination slug: the main RM Warehouse for a valid save. */
    destination: string;
    /** The lines by PO item slug, with an optional per-item destination (the FG option). */
    items: Array<{ po_item_slug: string; quantity: number; destination_warehouse_slug?: string }>;
    key?: string;
    files?: boolean;
    /** The files of the save when the default Surat Jalan PDF does not fit (for example a Packing List only save, BR1). */
    fileInput?: ArrivalFilesInput;
    /** The SJ number and SJ date of the save (BR2); the default save sends none. */
    delivery_note_number?: string;
    delivery_note_date?: string;
};

/**
 * Saves a new shipment of an ITEM PO through the real service save (`createShipment`): the production is finished, one Surat Jalan
 * file is attached, and the incoming of the shipment is created at Q. Returns the save result and the incoming row.
 */
export const shipItemPo = async (po: ItemTrackingPoFixture, input: ItemShipmentInput) => {
    // The save stores its Surat Jalan file through `src/lib/s3.ts`. A file that ran before may have restored its spies, so the
    // fake goes back on here, and no suite of the folder depends on the file order.
    fakeS3Storage();
    await finishProduction(po.po_slug);
    const key = input.key ?? crypto.randomUUID();
    const outcome = await trackingService.createShipment(po.po_slug, {
        idempotency_key: key, transport_method: "SEA", destination_warehouse_slug: input.destination, items: input.items,
        ...(input.delivery_note_number !== undefined && { delivery_note_number: input.delivery_note_number }),
        ...(input.delivery_note_date !== undefined && { delivery_note_date: input.delivery_note_date }),
    }, SHIPPER, undefined, input.files === false ? undefined : (input.fileInput ?? { sj_files: [pdfFile("sj.pdf", key)], packing_list_files: [pdfFile("pl.pdf", `${key}-pl`)] }));
    const incoming = await prisma.qCIncoming.findFirstOrThrow({
        where: { tracking_shipment: { slug: outcome.shipment.slug } },
        include: { items: { include: { item: { select: { sku: true } } } } },
    });
    return { outcome, incoming };
};

// ─── The item flow of the part 2 suites (S4-2b T13): shipment → incoming at Q → receive → count → decision ─────────────────────

/** The shape the part 2 suites read from a context: the item PO, the QC Warehouse Q, and the main RM Warehouse W1 as the destination. */
export type ItemQcContext = { po: ItemTrackingPoFixture; qcWarehouse: FixtureWarehouse; destination: FixtureWarehouse; warehouses: MainWarehouses };

/**
 * An issued item PO (one line per quantity, ratio 1 in the item unit unless `lines` says more) and the main Warehouses of the AC12 example.
 * `base` keeps the Warehouses of an earlier context, so two contexts can ship in any order (a new context moves the main marks).
 */
export const seedItemQcContext = async (input: {
    ordered?: number[]; category?: "LOCAL" | "IMPORT" | "FRAGRANCE"; lines?: Array<{ unit: string; ratio: number; item_unit?: string } | undefined>; base?: ItemQcContext;
} = {}): Promise<ItemQcContext> => {
    const warehouses = input.base?.warehouses ?? await seedMainWarehouses();
    const po = await seedItemTrackingPo({
        quantities: input.ordered ?? [100],
        ...(input.category && { category: input.category }),
        ...(input.lines && { lines: input.lines }),
    });
    return { po, qcWarehouse: warehouses.qc, destination: warehouses.w1, warehouses };
};

/** `delivery_note_number` and `delivery_note_date` default to a random number and today; `null` leaves the field out of the save (Packing List only, BR1). */
export type ShipOptions = { delivery_note_number?: string | null; delivery_note_date?: string | null; key?: string; fileInput?: ArrivalFilesInput; /** `false` saves the shipment with no file at all (an arrival without documents). */ files?: false };

/**
 * One shipment of the context PO through the real shipment save: `quantities` by PO line index (a number is the quantity of line
 * 0). The incoming waits at Q in AWAITING_RECEIPT with its SJ data. Returns the incoming detail (the shape the part 2 suites read).
 */
export const shipToQc = async (ctx: ItemQcContext, quantities: number | number[], options: ShipOptions = {}) => {
    const list = Array.isArray(quantities) ? quantities : [quantities];
    const { incoming } = await shipItemPo(ctx.po, {
        destination: ctx.destination.slug,
        items: list.flatMap((quantity, index) => (quantity > 0 ? [{ po_item_slug: ctx.po.po_item_slugs[index]!, quantity }] : [])),
        ...(options.delivery_note_number !== null && { delivery_note_number: options.delivery_note_number ?? `SJ-${crypto.randomUUID().slice(0, 6)}` }),
        ...(options.delivery_note_date !== null && { delivery_note_date: options.delivery_note_date ?? jakartaDate() }),
        ...(options.key !== undefined && { key: options.key }),
        ...(options.fileInput !== undefined && { fileInput: options.fileInput }),
        ...(options.files === false && { files: false as const }),
    });
    return incomingService.detail(incoming.slug, SYSTEM_ACTOR);
};

/** A receive of the current versions: `rows` are PO line indexes with the received quantity and an optional supplier batch. */
export const receiveAtQc = async (ctx: ItemQcContext, incomingSlug: string, rows: Array<{ index?: number; qty: number; batch?: string }>, receivedOn = jakartaDate()) => {
    const current = await incomingService.detail(incomingSlug, SYSTEM_ACTOR);
    return (await incomingService.receive(incomingSlug, {
        expected_version: current.version, expected_po_version: current.po.version, idempotency_key: crypto.randomUUID(), received_on: receivedOn,
        items: rows.map((row) => ({ po_item_slug: ctx.po.po_item_slugs[row.index ?? 0]!, received_qty: row.qty, ...(row.batch !== undefined && { supplier_batch: row.batch }) })),
    }, SYSTEM_ACTOR)).incoming;
};

/** The lots of item 0 counted without a difference when the incoming has one lot, else with their own received quantity. */
export const countAllLots = async (incomingSlug: string, only?: string[]) => {
    const current = await incomingService.detail(incomingSlug, SYSTEM_ACTOR);
    const lots = current.items!.flatMap((item) => item.lots).filter((lot) => only === undefined || only.includes(lot.supplier_batch ?? ""));
    // A count of boxes with the received quantity of each lot (no difference); the count body builds the boxes (final-decision BR2).
    const countItems = lots.map((lot) => countItem(lot, { ...MATCHES_SJ, ...NO_WEIGHT }));
    const [first] = countItems;
    if (!first) throw new Error("countAllLots: no lot to count");
    // The body type holds one lot (`countBody`); the service takes several, and a test that has several lots counts them in one request.
    const body = { ...countBody(current, [first]), count_items: countItems as unknown as [typeof first] };
    return (await incomingService.recordCounts(incomingSlug, body, SYSTEM_ACTOR)).incoming;
};

/** The item balance at Q (ratio 1 gives the line quantity); a missing row reads as zero. */
export const qcQty = async (ctx: ItemQcContext, index: number, condition: "GOOD" | "HOLD" | "REJECT" = "GOOD"): Promise<number> => {
    const row = await prisma.itemStockBalance.findUnique({
        where: { item_id_warehouse_id_stock_condition: { item_id: ctx.po.item_ids[index]!, warehouse_id: ctx.qcWarehouse.id, stock_condition: condition } },
        select: { qty: true },
    });
    return Number(row?.qty ?? 0);
};

/** The ledger movements of one item of the context PO (all conditions and warehouses). */
export const itemMovements = (ctx: ItemQcContext, index = 0) => prisma.itemStockMovement.count({ where: { item_id: ctx.po.item_ids[index]! } });

// ─── The counted item lot (S4-2b T15): a counted and decided lot of an item incoming at Q ──────────────────────

export type CountedItemLot = { ctx: ItemQcContext; incoming: ResponseQCIncomingDTO; lotSlug: string; lotId: string };

/**
 * A counted lot of a new item PO through the real services: shipment save, `Terima Fisik`, count (matches the SJ), and an optional
 * decision. HOLD = qty − good − reject. `base` puts the lot of another category in the Warehouses of an earlier context, so one QC
 * document can span categories. The default line has factor 1, so the item ledger quantity equals the lot quantity.
 */
export const seedCountedItemLot = async (
    input: { qty?: number; good?: number; reject?: number; category?: "LOCAL" | "IMPORT" | "FRAGRANCE"; base?: ItemQcContext } = {},
): Promise<CountedItemLot> => {
    const qty = input.qty ?? 100;
    const ctx: ItemQcContext = input.base
        ? {
            po: await seedItemTrackingPo({ quantities: [qty], ...(input.category && { category: input.category }) }),
            qcWarehouse: input.base.qcWarehouse, destination: input.base.destination, warehouses: input.base.warehouses,
        }
        : await seedItemQcContext({ ordered: [qty], ...(input.category && { category: input.category }) });
    const created = await shipToQc(ctx, qty);
    await receiveAtQc(ctx, created.slug, [{ qty }]);
    let current = await countAllLots(created.slug);
    const good = input.good ?? 0;
    const reject = input.reject ?? 0;
    if (good + reject > 0) {
        const counted = current.items![0]!.lots[0]!;
        // The endpoint takes no free split since final-decision: the fixture decides through `recordSplit`, as the other suites of stock do.
        current = (await recordSplit(created.slug, splitBody(current, counted, { good, reject, reason: "Reject fixture" }), SYSTEM_ACTOR)).incoming;
    }
    const lot = current.items![0]!.lots[0]!;
    const row = await prisma.qCLot.findUniqueOrThrow({ where: { slug: lot.slug }, select: { id: true } });
    return { ctx, incoming: current, lotSlug: lot.slug, lotId: row.id };
};

/** The lot columns the issue and decision suites compare (same shape as the old-row `lotState`). */
export const lotState = async (slug: string) => {
    const lot = await prisma.qCLot.findUniqueOrThrow({ where: { slug } });
    return {
        version: lot.version, accepted: Number(lot.accepted_qty), good: Number(lot.good_qty), hold: Number(lot.hold_qty),
        reject: Number(lot.reject_qty), allocated: Number(lot.allocated_good_qty), issued: Number(lot.issued_permanent_qty),
        loan: Number(lot.loan_outstanding_qty),
    };
};

/** The ledger balance of the item of a counted lot at Q (a missing row reads as zero). The ledger holds no HOLD at Q: an undecided lot is GOOD there. */
export const ledgerAtQ = async (lot: CountedItemLot, condition: "GOOD" | "REJECT"): Promise<number> => {
    const row = await prisma.itemStockBalance.findUnique({
        where: { item_id_warehouse_id_stock_condition: { item_id: lot.ctx.po.item_ids[0]!, warehouse_id: lot.ctx.qcWarehouse.id, stock_condition: condition } },
        select: { qty: true },
    });
    return Number(row?.qty ?? 0);
};

/**
 * An item incoming that waits for the receive (AWAITING_RECEIPT) with the one Surat Jalan file of its shipment save. Pass
 * `unlinked` for the cancel cases: BR10 refuses the cancel of an incoming linked to a shipment, so the setup cuts the link with a
 * direct row update (the state a LEGACY incoming had).
 */
export const seedAwaitingItemIncoming = async (input: { unlinked?: boolean } = {}) => {
    const ctx = await seedItemQcContext({ ordered: [100] });
    const created = await shipToQc(ctx, 60);
    if (input.unlinked) await prisma.qCIncoming.update({ where: { slug: created.slug }, data: { tracking_shipment_id: null } });
    const incoming = await incomingService.detail(created.slug, SYSTEM_ACTOR);
    return { ctx, incoming, slug: incoming.slug, version: incoming.version, initialSj: incoming.attachments![0]!.slug };
};

/**
 * An Incoming without a shipment (the LEGACY Incoming of the older suites; the create service is gone on staging): the shipment link
 * is cut, so the receive compares each item with its allocation (the shipped quantity, BR26). `deliveryNote` sets the SJ quantity of
 * single items by PO item id; the other items keep the shipped quantity.
 */
export const unlinkFromShipment = async (incomingSlug: string, deliveryNote: Array<{ po_item_id: string; qty: number }> = []): Promise<void> => {
    const incoming = await prisma.qCIncoming.update({ where: { slug: incomingSlug }, data: { tracking_shipment_id: null }, select: { id: true } });
    for (const row of deliveryNote) {
        await prisma.qCIncomingItem.updateMany({ where: { incoming_id: incoming.id, po_item_id: row.po_item_id }, data: { delivery_note_qty: row.qty } });
    }
};

/** Removes the warehouses of this fixture, marks first. A warehouse that a row still holds stays (its slug is random). */
export const cleanupQcItemFixture = async (): Promise<void> => {
    await prisma.warehouse.updateMany({ where: { slug: { startsWith: QC_ITEM_WH_PREFIX }, main_kind: { not: null } }, data: { main_kind: null } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: QC_ITEM_WH_PREFIX } } }).catch(() => undefined);
};
