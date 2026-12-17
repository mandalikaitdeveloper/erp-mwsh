import { Prisma } from "@prisma/client";
import { BadRequestError } from "../../../../lib/errors.js";
import { lockStockWarehouse, postStockEntries, type StockPostingEntry } from "../../../../lib/stock-ledger.js";
import { warehouseDestinationKind } from "../../../../lib/warehouse-destination.js";
import { assertPostedFgsActive, resolvePairedFgs } from "./fg-pair.shared.js";
import { applyLotChanges } from "./goods-issue.shared.js";
import { assertWarehouseNotArchived, writeAuditEvents, type BusinessDate, type LockedLot, type QCActor, type QCClient, type QCIdempotency } from "./qc.shared.js";

// The sending of a Penyerahan, shared by `qc/penyerahan` and by the final decision of a lot (final-decision BR19, BR37), and its receipt.
// The caller holds the locks of the Incoming documents and the lots, and it gives the document number.

/** The newest Penyerahan of a lot, also a reversed one. QC can choose its warehouse in the final decision (final-decision BR26). */
export const lastHandoverSelect = {
    handover_items: {
        orderBy: [{ created_at: "desc" }, { id: "desc" }],
        take: 1,
        select: { handover: { select: { destination_kind: true, destination_warehouse: { select: { id: true, slug: true, name: true } } } } },
    },
} satisfies Prisma.QCLotSelect;

// The fields that name a lot, its PO, and its warehouse.
export const handoverLotSource = {
    ...lastHandoverSelect,
    incoming: {
        select: {
            slug: true, incoming_number: true, coverage_rule: true, destination_kind: true,
            destination_warehouse: { select: { id: true, slug: true, name: true } },
            po: { select: { slug: true, po_number: true, supplier: { select: { slug: true, name: true, source: true, is_fragrance: true } } } },
        },
    },
    incoming_item: {
        select: {
            uom_snapshot: true, destination_kind: true,
            destination_warehouse: { select: { id: true, slug: true, name: true } },
            po_item: {
                select: {
                    rm_code_snapshot: true, rm_name_snapshot: true,
                    rm: { select: { slug: true, barcode: true, name: true, unit: { select: { name: true } }, paired_fg: { select: { code: true, name: true, deleted_at: true } } } },
                },
            },
        },
    },
} satisfies Prisma.QCLotSelect;
export type HandoverLotSource = Prisma.QCLotGetPayload<{ select: typeof handoverLotSource }>;

export type HandoverDestination = { id: string; slug: string; name: string; kind: "RM" | "FG" };

/** The warehouse that the newest Penyerahan of the lot went to. Null before the first one. */
export function lastHandoverDestination(lot: Prisma.QCLotGetPayload<{ select: typeof lastHandoverSelect }>): HandoverDestination | null {
    const last = lot.handover_items[0]?.handover;
    return last ? { ...last.destination_warehouse, kind: last.destination_kind } : null;
}

/**
 * The destination of a lot: the warehouse of its newest Penyerahan, so that a reversed one goes to the same place again. Before
 * that, a DIRECT lot takes the one of its item, and an older lot the one of its Incoming (lot-release BR16). Null without one.
 */
export function handoverDestinationOf(lot: HandoverLotSource): HandoverDestination | null {
    const last = lastHandoverDestination(lot);
    if (last) return last;
    const source = lot.incoming.coverage_rule === "DIRECT" ? lot.incoming_item : lot.incoming;
    return source.destination_warehouse && source.destination_kind ? { ...source.destination_warehouse, kind: source.destination_kind } : null;
}

/** Locks both warehouses in id order. The master can change after the shipment, so the destination is checked under its lock. */
export async function lockHandoverWarehouses(tx: QCClient, sourceId: string, destination: HandoverDestination): Promise<void> {
    for (const id of [sourceId, destination.id].sort()) await lockStockWarehouse(tx, id);
    await assertWarehouseNotArchived(tx, destination.id);
    const warehouse = await tx.warehouse.findUniqueOrThrow({ where: { id: destination.id }, select: { type: true, stock_role: true, deleted_at: true } });
    const type = destination.kind === "FG" ? "FINISH_GOODS" : "RAW_MATERIAL";
    if (warehouseDestinationKind(warehouse) === null || !warehouse.type.includes(type)) {
        throw new BadRequestError(`Gudang ${destination.name} bukan lagi gudang ${destination.kind}`, "WAREHOUSE_STOCK_ROLE_INVALID");
    }
}

/** The stock of one line (lot-release BR17): the RM leaves Gudang QC, and the RM or its paired FG arrives. A reversal passes the negative quantity. */
export function handoverEntries(
    lot: Pick<LockedLot, "rm_id" | "qc_warehouse_id">, qty: Prisma.Decimal, destinationId: string, fgId: string | null, period: Date,
): StockPostingEntry[] {
    const good = { stock_condition: "GOOD", period_month: period } as const;
    return [
        { ...good, entity_type: "RM", entity_id: lot.rm_id, location_id: lot.qc_warehouse_id, delta: qty.negated() },
        { ...good, entity_type: fgId ? "FG" : "RM", entity_id: fgId ?? lot.rm_id, location_id: destinationId, delta: qty },
    ];
}

/** The name on the document (lot-release BR18): the user of the account, or its email. */
export async function actorName(tx: QCClient, actor: QCActor): Promise<string> {
    const user = await tx.user.findUnique({ where: { account_id: actor.id }, select: { first_name: true, last_name: true } });
    return [user?.first_name, user?.last_name].filter(Boolean).join(" ") || actor.email;
}

export type HandoverLine = { lot: LockedLot; qty: Prisma.Decimal };
type HandoverContext = {
    number: string;
    destination: HandoverDestination;
    posting: BusinessDate;
    actor: QCActor;
    /** Only when the document is the primary result of the command. The final decision keeps the key on its own event. */
    idempotency?: QCIdempotency;
};

/**
 * Sends one Penyerahan to its warehouse (final-decision BR37): the document with its lines, the reserved GOOD of each lot, and the
 * audit event. No stock moves: the goods stay in Gudang QC until the warehouse receives them. The caller checked the quantities
 * and called `lockHandoverWarehouses`. All lines take their stock from one Gudang QC.
 */
export async function sendHandover(tx: QCClient, lines: readonly HandoverLine[], { number, destination, posting, actor, idempotency }: HandoverContext): Promise<{ id: string }> {
    const sourceWarehouseId = lines[0]!.lot.qc_warehouse_id;
    // A missing pair is refused here, before the goods wait for a receipt that cannot post. The receipt reads the pair again.
    const pairs = destination.kind === "FG" ? await resolvePairedFgs(tx, lines.map(({ lot }) => lot.rm_id)) : new Map<string, string>();
    const document = await tx.qCHandover.create({
        data: {
            slug: `qch-${crypto.randomUUID()}`, handover_number: number, status: "SENT",
            source_warehouse_id: sourceWarehouseId, destination_warehouse_id: destination.id, destination_kind: destination.kind,
            occurred_on: posting.date, surrendered_by_id: actor.id, surrendered_by_name: await actorName(tx, actor),
            created_by: actor.email, created_by_id: actor.id,
        },
        select: { id: true },
    });
    await tx.qCHandoverItem.createMany({
        data: lines.map(({ lot, qty }) => ({
            slug: `qchi-${crypto.randomUUID()}`, handover_id: document.id, lot_id: lot.id,
            source_warehouse_id: sourceWarehouseId, destination_warehouse_id: destination.id, qty, fg_id: pairs.get(lot.rm_id) ?? null,
        })),
    });
    await applyLotChanges(tx, lines.map(({ lot, qty }) => ({ lotId: lot.id, allocated: qty })));
    await writeAuditEvents(tx, [{
        event_type: "HANDOVER_SUBMITTED", owner: { handover_id: document.id }, actor, ...(idempotency && { idempotency }),
        payload: { items: lines.map(({ lot, qty }) => ({ lot: lot.lot_code, qty: qty.toFixed(2) })) },
    }]);
    return document;
}

/** One line of a sent document under its locks. `received` is at most `sent`. */
export type ReceivedLine = { item_id: string; lot: LockedLot; sent: Prisma.Decimal; received: Prisma.Decimal };

/**
 * Posts the receipt of a sent document (final-decision BR38): each received quantity leaves Gudang QC and arrives in the warehouse.
 * The rest of a line is free GOOD in Gudang QC again. The caller holds the document, the lots, and both warehouses. Returns the
 * posting group, or null when nothing was received.
 */
export async function postReceipt(
    tx: QCClient, lines: readonly ReceivedLine[], { number, destination, posting, actor }: Pick<HandoverContext, "number" | "destination" | "posting" | "actor">,
): Promise<string | null> {
    const arrived = lines.filter(({ received }) => received.gt(0));
    const pairs = destination.kind === "FG" ? await resolvePairedFgs(tx, arrived.map(({ lot }) => lot.rm_id)) : new Map<string, string>();
    const postingGroupId = arrived.length > 0 ? crypto.randomUUID() : null;
    if (postingGroupId) {
        const entries = arrived.flatMap(({ lot, received }) => handoverEntries(lot, received, destination.id, pairs.get(lot.rm_id) ?? null, posting.period));
        await postStockEntries(tx, entries, { posting_group_id: postingGroupId, actor: actor.email, reason: `QC Penyerahan ${number}` });
        await assertPostedFgsActive(tx, entries);
    }
    // The line keeps the FG that this posting used, so a reversal gives the same one back.
    const rows = lines.map(({ item_id, lot, received }) => Prisma.sql`(${item_id}::uuid, ${received.toFixed(2)}::numeric, ${pairs.get(lot.rm_id) ?? null}::text)`);
    await tx.$executeRaw`
        UPDATE qc_handover_items AS item
        SET received_qty = line.received_qty, fg_id = COALESCE(line.fg_id, item.fg_id), updated_at = NOW() AT TIME ZONE 'UTC'
        FROM (VALUES ${Prisma.join(rows)}) AS line(id, received_qty, fg_id)
        WHERE item.id = line.id`;
    await applyLotChanges(tx, lines.map(({ lot, sent, received }) => ({ lotId: lot.id, allocated: sent.negated(), good: received.negated(), handed_over: received })));
    return postingGroupId;
}
