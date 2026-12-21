import prisma from "../../../config/prisma.js";
import { recordCounts } from "../../../modules/application/qc/incoming/incoming.count.service.js";
import { receive } from "../../../modules/application/qc/incoming/incoming.receive.service.js";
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
};

/** One item PO, one Incoming, and the received lots. The received lots hold HOLD at Gudang QC (item unit). */
export const seedReceivedFlow = async (input: SeedFlowInput): Promise<ItemFlow> => {
    const total = input.batches.reduce((sum, qty) => sum + qty, 0);
    const ctx = await seedAwaitingReceive({ qty: total, ...(input.ratio !== undefined && { ratio: input.ratio }), coverage_rule: input.coverage_rule ?? "COUNT" });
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

/** The count request of one lot on the current versions. A new idempotency key unless `over.idempotency_key` names one. */
export const countRequestOf = async (
    flow: ItemFlow, row: CountRow = MATCHES_SJ,
    over: { batch?: string; expected_lot_version?: number; expected_version?: number; expected_po_version?: number; idempotency_key?: string } = {},
) => {
    const lot = await lotOf(flow, over.batch);
    const { incoming } = await versionsOf(flow);
    const body = countBody(incoming, [countItem({ slug: lot.slug, version: over.expected_lot_version ?? lot.version, received_qty: lot.received_qty }, row)]);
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

export const cleanupItemFlow = async (): Promise<void> => {
    await cleanupPlanIncoming();
    await prisma.loggingActivity.deleteMany({ where: { email: RECEIVE_ACTOR.email } });
};
