import type { WarehouseType } from "@prisma/client";
import prisma from "../../config/prisma.js";
import * as trackingService from "../../modules/application/purchase/tracking/tracking.service.js";
import type { ArrivalFilesInput } from "../../modules/application/qc/incoming/internal/incoming-arrival-files.shared.js";
import { setMainWarehouse } from "../fixtures/main-warehouse.js";
import { ensureQcWarehouse } from "../fixtures/qc-warehouse.js";
import { poItemFixture } from "../purchase/po/po-item.fixture.js";
import { type ItemTrackingPoFixture } from "../purchase/tracking/tracking.fixture.js";
import { SHIPPER, documentFor, finishProduction } from "../purchase/tracking/tracking.shipping.fixture.js";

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
    sj_number?: string;
    sj_date?: string;
};

/**
 * Saves a new shipment of an ITEM PO through the real service save (`createShipment`): the production is finished, one Surat Jalan
 * file is attached, and the incoming of the shipment is created at Q. Returns the save result and the incoming row.
 */
export const shipItemPo = async (po: ItemTrackingPoFixture, input: ItemShipmentInput) => {
    await finishProduction(po.po_slug);
    const key = input.key ?? crypto.randomUUID();
    const outcome = await trackingService.createShipment(po.po_slug, {
        idempotency_key: key, transport_method: "SEA", destination_warehouse_slug: input.destination, items: input.items,
        ...(input.sj_number !== undefined && { sj_number: input.sj_number }),
        ...(input.sj_date !== undefined && { sj_date: input.sj_date }),
    }, SHIPPER, undefined, input.files === false ? undefined : (input.fileInput ?? documentFor(key)));
    const incoming = await prisma.qCIncoming.findFirstOrThrow({
        where: { tracking_shipment: { slug: outcome.shipment.slug } },
        include: { items: { include: { item: { select: { sku: true } } } } },
    });
    return { outcome, incoming };
};

/** Removes the warehouses of this fixture, marks first. A warehouse that a row still holds stays (its slug is random). */
export const cleanupQcItemFixture = async (): Promise<void> => {
    await prisma.warehouse.updateMany({ where: { slug: { startsWith: QC_ITEM_WH_PREFIX }, main_kind: { not: null } }, data: { main_kind: null } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: QC_ITEM_WH_PREFIX } } }).catch(() => undefined);
};
