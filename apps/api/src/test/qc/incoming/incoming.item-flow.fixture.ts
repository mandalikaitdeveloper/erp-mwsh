import prisma from "../../../config/prisma.js";
import { recordCounts } from "../../../modules/application/qc/incoming/incoming.count.service.js";
import { receive } from "../../../modules/application/qc/incoming/incoming.receive.service.js";
import { readLotUnits } from "../../../modules/application/qc/internal/lot-unit.shared.js";
import { postQcLotStock } from "../../../modules/application/qc/internal/qc-item-stock.shared.js";
import type { QCActor } from "../../../modules/application/qc/internal/qc.shared.js";
import { itemBalance } from "../../fixtures/transfer.js";
import { countBody, countItem, MATCHES_SJ, type CountRow } from "./incoming.count-body.fixture.js";
import { cleanupPlanIncoming } from "./incoming.sampling-plan.fixture.js";
import { receiveBody, RECEIVE_ACTOR, seedAwaitingReceive, type AwaitingReceive } from "./incoming.receive-item.fixture.js";

// T6c: an item Incoming at the point where the count, decision, and final decision tests start. The Incoming is made by the real
// receive service (T6b), so the HOLD of every lot is a real posting of the item ledger in the item unit (BR2, AC6). The count is
// the real count service. The services are called directly: the incoming service, routes, and PO Tracking do not load until
// T6d to T8b (plan N1). The Incoming and its lots use the BR15 names. Test code only.

export type ItemFlow = AwaitingReceive & { actor: QCActor };

export type SeedFlowInput = {
    /** Quantities of the lots (line unit), one receipt row each, in order. The batches are `B-1`, `B-2`, and so on. */
    batches: number[];
    /** Item-unit quantity of 1 line unit (frozen factor). Default 1. */
    ratio?: number;
    coverage_rule?: "DIRECT" | "COUNT";
    /** The PO quantity when it is above the sum of the lots. Default: the sum of the lots. */
    ordered?: number;
    /** The quantity of the delivery note when it differs from the sum of the lots. Default: the sum of the lots. */
    delivery_note_qty?: number;
};

/** One item PO, one Incoming, and the received lots. The received lots hold HOLD at Gudang QC (item unit). */
export const seedReceivedFlow = async (input: SeedFlowInput): Promise<ItemFlow> => {
    const total = input.batches.reduce((sum, qty) => sum + qty, 0);
    const ctx = await seedAwaitingReceive({
        qty: input.delivery_note_qty ?? total, ...(input.ordered !== undefined && { ordered: input.ordered }),
        ...(input.ratio !== undefined && { ratio: input.ratio }), coverage_rule: input.coverage_rule ?? "COUNT",
    });
    await receive(ctx.incoming_slug, receiveBody(ctx, input.batches.map((qty, index) => ({ qty, batch: `B-${index + 1}` }))), RECEIVE_ACTOR);
    return { ...ctx, actor: RECEIVE_ACTOR };
};

/** The versions that a request of this Incoming carries, read after the last write. */
export const versionsOf = async (flow: Pick<ItemFlow, "incoming_id" | "po">) => {
    const incoming = await prisma.qCIncoming.findUniqueOrThrow({ where: { id: flow.incoming_id }, select: { version: true } });
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: flow.po.po_id }, select: { version: true } });
    return { incoming: { version: incoming.version, po: { version: po.version } }, expected_version: incoming.version, expected_po_version: po.version };
};

/** The lot of the given supplier batch (`B-1` is the first). */
export const lotOf = (flow: Pick<ItemFlow, "incoming_id">, batch = "B-1") =>
    prisma.qCLot.findFirstOrThrow({ where: { incoming_id: flow.incoming_id, supplier_batch: batch } });

/** One count item of a lot on its current version (the replacement of a Koreksi Hitung is one too). */
export const countItemOf = async (flow: Pick<ItemFlow, "incoming_id">, row: CountRow = MATCHES_SJ, over: { batch?: string; expected_lot_version?: number } = {}) => {
    const lot = await lotOf(flow, over.batch);
    // Only a lot in KG has weights (BR16): the item unit of the lot decides, not the default of the body fixture.
    const unit = row.unit ?? (await readLotUnits(prisma, [lot.id])).get(lot.id) ?? "";
    return countItem({ slug: lot.slug, version: over.expected_lot_version ?? lot.version, received_qty: lot.received_qty }, { ...row, unit });
};

/** The count request of one lot on the current versions. A new idempotency key unless `over.idempotency_key` names one. */
export const countRequestOf = async (
    flow: ItemFlow, row: CountRow = MATCHES_SJ,
    over: { batch?: string; expected_lot_version?: number; expected_version?: number; expected_po_version?: number; idempotency_key?: string } = {},
) => {
    const { incoming } = await versionsOf(flow);
    const body = countBody(incoming, [await countItemOf(flow, row, over)]);
    return {
        ...body,
        ...(over.expected_version !== undefined && { expected_version: over.expected_version }),
        ...(over.expected_po_version !== undefined && { expected_po_version: over.expected_po_version }),
        ...(over.idempotency_key !== undefined && { idempotency_key: over.idempotency_key }),
    };
};

/** Counts one lot with the real count service. */
export const countLot = async (flow: ItemFlow, row: CountRow = MATCHES_SJ, over: Parameters<typeof countRequestOf>[2] = {}, actor: QCActor = flow.actor) =>
    recordCounts((await prisma.qCIncoming.findUniqueOrThrow({ where: { id: flow.incoming_id }, select: { slug: true } })).slug, await countRequestOf(flow, row, over), actor);

/** Item stock of the item of line 0 at one Warehouse, in the item unit. */
export const stockOf = async (flow: Pick<ItemFlow, "po">, warehouseId: string, condition: "GOOD" | "HOLD" | "REJECT"): Promise<number> =>
    (await itemBalance(flow.po.item_ids[0]!, warehouseId, condition)).qty;

/** HOLD, GOOD, and REJECT of line 0 at Gudang QC. */
export const qcStockOf = async (flow: Pick<ItemFlow, "po">) => ({
    hold: await stockOf(flow, flow.po.qc_warehouse_id, "HOLD"),
    good: await stockOf(flow, flow.po.qc_warehouse_id, "GOOD"),
    reject: await stockOf(flow, flow.po.qc_warehouse_id, "REJECT"),
});

/** A second Incoming (shipment) of the same PO, received in the given lots. Its batches are `B-1`, `B-2`, and so on. */
export const seedSiblingFlow = async (flow: Pick<ItemFlow, "po">, batches: number[], coverageRule: "DIRECT" | "COUNT" = "COUNT"): Promise<ItemFlow> => {
    const { version } = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: flow.po.po_id }, select: { version: true } });
    const ctx = await seedAwaitingReceive({ qty: batches.reduce((sum, qty) => sum + qty, 0), po: { ...flow.po, version }, coverage_rule: coverageRule });
    await receive(ctx.incoming_slug, receiveBody(ctx, batches.map((qty, index) => ({ qty, batch: `B-${index + 1}` }))), RECEIVE_ACTOR);
    return { ...ctx, actor: RECEIVE_ACTOR };
};

/** Moves the whole lot from Gudang QC to its destination, as the Release of a DIRECT lot does (BR17). */
export const placeLotAtDestination = async (flow: ItemFlow, batch = "B-1"): Promise<void> => {
    const lot = await lotOf(flow, batch);
    const qty = Number(lot.hold_qty);
    await prisma.$transaction((tx) => postQcLotStock(tx, [
        { lot_id: lot.id, warehouse_id: flow.po.qc_warehouse_id, stock_condition: "HOLD", delta: -qty },
        { lot_id: lot.id, warehouse_id: flow.po.warehouse_id, stock_condition: "GOOD", delta: qty },
    ], { actor: "test", reason: "lot at destination" }));
    await prisma.qCLot.update({ where: { id: lot.id }, data: { stock_place: "DESTINATION", destination_warehouse_id: flow.po.warehouse_id } });
};

export const cleanupItemFlow = async (): Promise<void> => {
    await cleanupPlanIncoming();
    await prisma.loggingActivity.deleteMany({ where: { email: RECEIVE_ACTOR.email } });
};
