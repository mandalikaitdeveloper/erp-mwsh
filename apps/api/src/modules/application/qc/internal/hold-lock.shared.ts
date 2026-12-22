import type { QCClient } from "./qc.shared.js";

// The rules of a HOLD that depend on its later checks, its corrections, and its signed Berita Acara (form-templates flow.md → Shared
// rule). The attachment service and the service of the Berita Acara texts use them. For a write, the caller holds the lock of the lot,
// so a check, a correction, or a file that committed first is visible (D14).

/** One HOLD: of a quality check (DECISION) or of a quantity check (COUNT). */
export type HoldRef = { type: "DECISION" | "COUNT"; id: string; lot_id: string };

/** The owner column of a HOLD in the tables that belong to one. */
export const holdOwnerFk = ({ type, id }: Pick<HoldRef, "type" | "id">): { decision_id: string } | { count_id: string } =>
    (type === "DECISION" ? { decision_id: id } : { count_id: id });

/** The HOLD itself or the receipt of its lot was corrected (lot-inspection BR57). Such a HOLD stays as the record. */
export const isCorrectedHold = async (client: QCClient, hold: HoldRef): Promise<boolean> =>
    await client.qCIncomingCorrection.count({ where: { OR: [holdOwnerFk(hold), { lot_id: hold.lot_id, kind: "RECEIVE" }] } }) > 0;

/** lot-inspection BR53: a HOLD is open while it is the newest active check of its kind. */
export async function isOpenHold(client: QCClient, hold: HoldRef): Promise<boolean> {
    const newestFirst = {
        where: { lot_id: hold.lot_id, corrections: { none: {} } },
        orderBy: [{ created_at: "desc" as const }, { id: "desc" as const }],
        select: { id: true },
    };
    const newest = hold.type === "DECISION" ? await client.qCDecision.findFirst(newestFirst) : await client.qCCount.findFirst(newestFirst);
    return newest?.id === hold.id;
}

/** The signed Berita Acara files of a HOLD that are not deleted. */
export const countActiveHoldFiles = (client: QCClient, hold: Pick<HoldRef, "type" | "id">): Promise<number> =>
    client.qCAttachment.count({ where: { ...holdOwnerFk(hold), deleted_at: null } });
