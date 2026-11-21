import { Prisma } from "@prisma/client";
import { ConflictError, ValidationError } from "../../../../../lib/errors.js";
import type { QCClient } from "../../internal/qc.shared.js";

// The "Kertas Tester" rule of the handover (receipt flow BR8): a Raw Material with an active paired FG.
// The PO no longer knows a destination, so this rule lives with the handover that picks it (A08).

/**
 * BR8: an FG destination accepts only lots whose RM has a paired, not deleted FG. Any other lot answers
 * 422 HANDOVER_DESTINATION_FG_ITEM, so no handover row and no allocation exists.
 */
export async function assertFgDestinationLots(tx: QCClient, rmIds: readonly string[]): Promise<void> {
    const unique = [...new Set(rmIds)].sort();
    if (unique.length === 0) return;
    // D14: the caller holds the lot locks. Share-lock the RM rows, then their paired FG rows, in id order, so a
    // parallel unpair or FG delete commits first (the count then fails) or waits for this transaction.
    const locked = await tx.$queryRaw<Array<{ paired_fg_id: string | null }>>(Prisma.sql`
        SELECT paired_fg_id FROM "raw_materials" WHERE id IN (${Prisma.join(unique)}) ORDER BY id FOR SHARE
    `);
    const fgIds = [...new Set(locked.flatMap((row) => row.paired_fg_id ? [row.paired_fg_id] : []))].sort();
    if (fgIds.length > 0) {
        await tx.$queryRaw(Prisma.sql`SELECT id FROM "finish_goods" WHERE id IN (${Prisma.join(fgIds)}) ORDER BY id FOR SHARE`);
    }
    const paired = await tx.rawMaterial.count({
        where: { id: { in: unique }, paired_fg_id: { not: null }, paired_fg: { deleted_at: null } },
    });
    if (paired !== unique.length) {
        throw new ValidationError(
            "Gudang tujuan FG hanya untuk RM Kertas Tester yang punya FG pasangan aktif; pilih gudang RM untuk lot lain",
            [{ path: ["destination_warehouse_slug"], message: "Semua lot harus RM Kertas Tester dengan FG pasangan" }],
            422,
            "HANDOVER_DESTINATION_FG_ITEM",
        );
    }
}

/** The paired, not deleted FG of each RM, in one query; a missing pair answers 409 (the pair changed after the draft). */
export async function resolvePairedFgs(tx: QCClient, rmIds: readonly string[]): Promise<Map<string, string>> {
    const unique = [...new Set(rmIds)];
    const rms = await tx.rawMaterial.findMany({
        where: { id: { in: unique } },
        select: { id: true, paired_fg_id: true, paired_fg: { select: { deleted_at: true } } },
    });
    const byRm = new Map(rms.flatMap((rm) => rm.paired_fg_id && rm.paired_fg?.deleted_at === null ? [[rm.id, rm.paired_fg_id] as const] : []));
    if (byRm.size !== unique.length) {
        throw new ConflictError("RM Kertas Tester tidak lagi punya FG pasangan yang aktif; perbaiki pasangannya dulu", "HANDOVER_FG_PAIR_INVALID");
    }
    return byRm;
}
