import { z } from "zod";
import { ConflictError } from "../../../../lib/errors.js";
import type { StockPostingEntry } from "../../../../lib/stock-ledger.js";
import type { QCClient } from "./qc.shared.js";

// The "Kertas Tester" rule of the receive (receipt flow BR8, handover-to-fg BR2): a Raw Material with an active paired FG.

/** The paired, not deleted FG of each RM, in one query; a missing pair answers 409 (the pair changed after the draft). */
export async function resolvePairedFgs(tx: QCClient, rmIds: readonly string[]): Promise<Map<string, string>> {
    if (rmIds.length === 0) return new Map();
    const unique = [...new Set(rmIds)];
    const rms = await tx.rawMaterial.findMany({
        where: { id: { in: unique } },
        select: { id: true, paired_fg_id: true, paired_fg: { select: { deleted_at: true } } },
    });
    const byRm = new Map(rms.flatMap((rm) => rm.paired_fg_id && rm.paired_fg?.deleted_at === null ? [[rm.id, rm.paired_fg_id] as const] : []));
    if (byRm.size !== unique.length) {
        throw new ConflictError("RM Kertas Tester tidak lagi punya FG pasangan yang aktif; perbaiki pasangannya dulu", "FG_PAIR_INVALID");
    }
    return byRm;
}

export const LOT_FG_DELETED_MESSAGE = "FG lot Kertas Tester sudah dihapus; pulihkan FG itu dulu";
const fgSourceUnclear = () => new ConflictError(
    "FG asal lot Kertas Tester tidak dapat dipastikan karena pasangannya berubah. Selisihnya diselesaikan lewat stok opname gudang tujuan", "FG_PAIR_INVALID",
);

const fgDeleted = () => new ConflictError(LOT_FG_DELETED_MESSAGE, "FG_PAIR_INVALID");

async function assertFgsActive(tx: QCClient, fgIds: readonly string[]): Promise<void> {
    const ids = [...new Set(fgIds)];
    if (ids.length > 0 && await tx.finishGood.count({ where: { id: { in: ids }, deleted_at: null } }) !== ids.length) throw fgDeleted();
}

/**
 * Call it after the ledger posted `entries`. The ledger locks each FG and does not look at `deleted_at`, so only now a delete
 * that committed after the first check is visible (D14). The refusal takes the posting back.
 */
export const assertPostedFgsActive = (tx: QCClient, entries: readonly StockPostingEntry[]): Promise<void> =>
    assertFgsActive(tx, entries.flatMap((entry) => entry.entity_type === "FG" ? [entry.entity_id] : []));

/** The paired FG per lot id that a posting stores on its audit event, so that a posting back takes the same FG. */
export type StoredFgs = { paired_fgs?: Record<string, string> };
const StoredFgsSchema = z.object({ paired_fgs: z.record(z.string(), z.string()) });

type FgLot = { id: string; rm_id: string; receipt_item_id: string; destination_warehouse_id: string | null };

/** The FG that the receipt of each lot posted, from its stock movement. */
async function receiptFgs(tx: QCClient, lots: readonly FgLot[]): Promise<Map<string, string>> {
    const items = await tx.purchaseReceiptItem.findMany({
        where: { id: { in: lots.map((lot) => lot.receipt_item_id) } },
        select: { id: true, stock_movement: { select: { entity_type: true, entity_id: true } } },
    });
    const byItem = new Map(items.flatMap(({ id, stock_movement: movement }) => movement?.entity_type === "FG" ? [[id, movement.entity_id] as const] : []));
    return new Map(lots.map((lot) => {
        const fgId = byItem.get(lot.receipt_item_id);
        if (!fgId) throw fgSourceUnclear();
        return [lot.id, fgId];
    }));
}

/**
 * The FG that the posting group `groupId` used for each lot. Its audit events name it. An older posting has only its stock
 * movements, without the lot of each one: one FG in the warehouse of the lot is its FG. With more FGs, the FG of the receipt
 * counts only while it is still the present pair (lot-release AC28, AC29).
 */
async function postedFgs(tx: QCClient, lots: readonly FgLot[], groupId: string): Promise<Map<string, string>> {
    const events = await tx.qCAuditEvent.findMany({ where: { posting_group_id: groupId }, select: { payload: true } });
    const found = new Map(events.flatMap(({ payload }) => Object.entries(StoredFgsSchema.safeParse(payload).data?.paired_fgs ?? {})));
    const older = lots.filter((lot) => !found.has(lot.id));
    if (older.length === 0) return found;

    const movements = await tx.stockMovement.findMany({
        where: { posting_group_id: groupId, entity_type: "FG" }, distinct: ["entity_id", "location_id"], select: { entity_id: true, location_id: true },
    });
    const receipt = await receiptFgs(tx, older);
    const unclear: FgLot[] = [];
    for (const lot of older) {
        const fgIds = movements.filter((movement) => movement.location_id === lot.destination_warehouse_id).map((movement) => movement.entity_id);
        // Without a movement the source moved no stock, so there is nothing to give back.
        found.set(lot.id, fgIds.length === 1 ? fgIds[0]! : receipt.get(lot.id)!);
        if (fgIds.length > 1) unclear.push(lot);
    }
    const present = await resolvePairedFgs(tx, unclear.map((lot) => lot.rm_id));
    if (unclear.some((lot) => present.get(lot.rm_id) !== found.get(lot.id))) throw fgSourceUnclear();
    return found;
}

/**
 * The FG of each Kertas Tester lot in the direct flow, by lot id (lot-release flow.md). A new posting uses the FG of the
 * receipt. A posting back names its source posting and uses the FG of that one. A deleted FG is refused.
 */
export async function resolveLotFgs(tx: QCClient, lots: readonly FgLot[], sourceGroupId?: string | null): Promise<Map<string, string>> {
    if (lots.length === 0) return new Map();
    const fgs = sourceGroupId ? await postedFgs(tx, lots, sourceGroupId) : await receiptFgs(tx, lots);
    await assertFgsActive(tx, lots.map((lot) => fgs.get(lot.id)!));
    return fgs;
}
