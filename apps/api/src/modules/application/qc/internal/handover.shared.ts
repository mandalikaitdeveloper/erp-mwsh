import { Prisma } from "@prisma/client";
import { BadRequestError, ConflictError } from "../../../../lib/errors.js";
import { lockStockItem, lockStockWarehouse, postStockEntries, type StockPostingEntry } from "../../../../lib/stock-ledger.js";
import { warehouseDestinationKind } from "../../../../lib/warehouse-destination.js";
import { assertPostedFgsActive, resolvePairedFgs } from "./fg-pair.shared.js";
import { applyLotChanges } from "./goods-issue.shared.js";
import { assertWarehouseNotArchived, writeAuditEvents, type BusinessDate, type LockedLot, type QCActor, type QCClient, type QCIdempotency } from "./qc.shared.js";

// Posting of a Penyerahan, shared by `qc/penyerahan` and by the final decision of a lot (lot-release BR17, final-decision BR19).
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

/**
 * Locks the paired FG of each lot, then its RM. The ledger locks FG before RM, so a command that posts RM in an earlier statement
 * than the Penyerahan calls this before its first posting (D14). Without it, a reversal of another lot of the same items can
 * deadlock. The RM lock keeps the pair, so a pair that changed before it is refused.
 */
export async function lockHandoverFgs(tx: QCClient, rmIds: readonly string[], destination: HandoverDestination): Promise<void> {
    if (destination.kind !== "FG") return;
    const locked = await resolvePairedFgs(tx, rmIds);
    for (const id of [...new Set(locked.values())].sort()) await lockStockItem(tx, "FG", id);
    for (const id of [...new Set(rmIds)].sort()) await lockStockItem(tx, "RM", id);
    const pairs = await resolvePairedFgs(tx, rmIds);
    if ([...pairs].some(([rmId, fgId]) => locked.get(rmId) !== fgId)) {
        throw new ConflictError("FG pasangan RM Kertas Tester baru saja berubah. Muat ulang lalu simpan lagi", "FG_PAIR_INVALID");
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
async function actorName(tx: QCClient, actor: QCActor): Promise<string> {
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
 * Posts one Penyerahan: the stock, the document with its lines, the lot balances, and the audit event. The stock moves at once,
 * without an approval by the receiver. The caller checked the quantities and called `lockHandoverWarehouses`. All lines take
 * their stock from one Gudang QC.
 */
export async function postHandover(tx: QCClient, lines: readonly HandoverLine[], { number, destination, posting, actor, idempotency }: HandoverContext): Promise<{ id: string }> {
    const sourceWarehouseId = lines[0]!.lot.qc_warehouse_id;
    const pairs = destination.kind === "FG" ? await resolvePairedFgs(tx, lines.map(({ lot }) => lot.rm_id)) : new Map<string, string>();
    const fgOf = (lot: LockedLot) => pairs.get(lot.rm_id) ?? null;
    const postingGroupId = crypto.randomUUID();
    const entries = lines.flatMap(({ lot, qty }) => handoverEntries(lot, qty, destination.id, fgOf(lot), posting.period));
    await postStockEntries(tx, entries, { posting_group_id: postingGroupId, actor: actor.email, reason: `QC Penyerahan ${number}` });
    await assertPostedFgsActive(tx, entries);
    const document = await tx.qCHandover.create({
        data: {
            slug: `qch-${crypto.randomUUID()}`, handover_number: number, status: "RECEIVED",
            source_warehouse_id: sourceWarehouseId, destination_warehouse_id: destination.id, destination_kind: destination.kind,
            occurred_on: posting.date, surrendered_by_id: actor.id, surrendered_by_name: await actorName(tx, actor),
            received_at: new Date(), receive_posting_group_id: postingGroupId, created_by: actor.email, created_by_id: actor.id,
        },
        select: { id: true },
    });
    await tx.qCHandoverItem.createMany({
        data: lines.map(({ lot, qty }) => ({
            slug: `qchi-${crypto.randomUUID()}`, handover_id: document.id, lot_id: lot.id,
            source_warehouse_id: sourceWarehouseId, destination_warehouse_id: destination.id, qty, fg_id: fgOf(lot),
        })),
    });
    await applyLotChanges(tx, lines.map(({ lot, qty }) => ({ lotId: lot.id, good: qty.negated(), handed_over: qty })));
    await writeAuditEvents(tx, [{
        event_type: "HANDOVER_RECEIVED", owner: { handover_id: document.id }, actor, ...(idempotency && { idempotency }), posting_group_id: postingGroupId,
        payload: { items: lines.map(({ lot, qty }) => ({ lot: lot.lot_code, qty: qty.toFixed(2) })) },
    }]);
    return document;
}
