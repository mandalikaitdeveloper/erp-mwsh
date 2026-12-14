import { ConflictError } from "../../../../lib/errors.js";
import type { QCClient } from "./qc.shared.js";

// The "Kertas Tester" rule of the receive (receipt flow BR8, handover-to-fg BR2): a Raw Material with an active paired FG.

/** The paired, not deleted FG of each RM, in one query; a missing pair answers 409 (the pair changed after the draft). */
export async function resolvePairedFgs(tx: QCClient, rmIds: readonly string[]): Promise<Map<string, string>> {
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
