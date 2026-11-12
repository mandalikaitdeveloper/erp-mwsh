import { Prisma } from "@prisma/client";
import { PAIR_UNIT_LOCKED } from "@erp/shared/inventory/fg/fg.schema";
import { ConflictError, ValidationError } from "../../../../lib/errors.js";
import { isPrismaCheckViolationOn, isPrismaLockConflictError } from "../../../../lib/prisma-errors.js";

// FG paired RM link P11–P14 (docs/modules/inventory/fg/README.md). The trigger of
// 20261112090000_fg_rm_pair_invariant raises check_violation with this name as the message prefix.
export const PAIR_INVARIANT_CONSTRAINT = "fg_rm_pair_invariant";

export const PAIR_UNIT_LOCKED_UNIT_MESSAGE = "Unit tidak bisa diubah: produk ini punya pasangan FG/RM";
export const PAIR_UNIT_LOCKED_OTHERS_MESSAGE = "RM pasangan FG tidak bisa dijadikan Others";
const LOCK_CONFLICT_MESSAGE = "Data sedang diproses. Coba lagi.";

export type PairState = {
    fg_id: string;
    fg_unit_id: number | null;
    rm_id: string;
    rm_unit_id: number | null;
    rm_is_others: boolean;
};

export type PairUnits = Pick<PairState, "fg_unit_id" | "rm_unit_id" | "rm_is_others">;

const pairUnitLockedError = (message: string) => new ValidationError(message, undefined, 422, PAIR_UNIT_LOCKED);

/** P13: the RM Others bulk action refuses the whole batch when it would set Others on a paired RM. */
export const pairOthersLockedError = () => pairUnitLockedError(PAIR_UNIT_LOCKED_OTHERS_MESSAGE);

/** P11 on the state after the write: one non-empty unit on both sides, and the paired RM not Others. */
export const assertPairConsistent = (next: PairUnits): void => {
    if (next.rm_is_others) throw pairUnitLockedError(PAIR_UNIT_LOCKED_OTHERS_MESSAGE);
    if (next.fg_unit_id === null || next.rm_unit_id === null || next.fg_unit_id !== next.rm_unit_id) {
        throw pairUnitLockedError(PAIR_UNIT_LOCKED_UNIT_MESSAGE);
    }
};

/** Throws the P14 trigger refusal as 422, a deadlock or serialization failure as 409 (P10), and any other error as is. */
export const throwPairWriteError = (err: unknown): never => {
    if (isPrismaCheckViolationOn(err, PAIR_INVARIANT_CONSTRAINT)) {
        const message = err instanceof Error && err.message.includes("is_others")
            ? PAIR_UNIT_LOCKED_OTHERS_MESSAGE
            : PAIR_UNIT_LOCKED_UNIT_MESSAGE;
        throw pairUnitLockedError(message);
    }
    throw isPrismaLockConflictError(err) ? new ConflictError(LOCK_CONFLICT_MESSAGE) : err;
};

type LockedFg = { id: string; unit_id: number | null };
type LockedRm = { id: string; unit_id: number | null; is_others: boolean; paired_fg_id: string | null };

const toPair = (fg: LockedFg, rm: LockedRm): PairState => ({
    fg_id: fg.id, fg_unit_id: fg.unit_id, rm_id: rm.id, rm_unit_id: rm.unit_id, rm_is_others: rm.is_others,
});

/**
 * P13: locks the FG row, then its paired RM row (live or in Trash), and reads both after the lock (L045).
 * Returns null when the FG has no paired RM; the FG row stays locked.
 */
export const lockPairForFg = async (tx: Prisma.TransactionClient, fgId: string): Promise<PairState | null> => {
    const [fg] = await tx.$queryRaw<LockedFg[]>`SELECT id, unit_id FROM finish_goods WHERE id = ${fgId} FOR UPDATE`;
    if (!fg) return null;
    const [rm] = await tx.$queryRaw<LockedRm[]>`
        SELECT id, unit_id, is_others, paired_fg_id FROM raw_materials WHERE paired_fg_id = ${fgId} FOR UPDATE`;
    return rm ? toPair(fg, rm) : null;
};

/**
 * P13 for a writer that starts from the RM: read the pair without a lock, lock its FG, then lock the RM,
 * and check that the pair did not change in between. Returns null when the RM is unpaired; the RM row stays locked.
 */
export const lockPairForRm = async (tx: Prisma.TransactionClient, rmId: string): Promise<PairState | null> => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
        const [seen] = await tx.$queryRaw<Array<{ paired_fg_id: string | null }>>`
            SELECT paired_fg_id FROM raw_materials WHERE id = ${rmId}`;
        if (!seen) return null;
        const [fg] = seen.paired_fg_id
            ? await tx.$queryRaw<LockedFg[]>`SELECT id, unit_id FROM finish_goods WHERE id = ${seen.paired_fg_id} FOR UPDATE`
            : [];
        const [rm] = await tx.$queryRaw<LockedRm[]>`
            SELECT id, unit_id, is_others, paired_fg_id FROM raw_materials WHERE id = ${rmId} FOR UPDATE`;
        if (!rm) return null;
        if (rm.paired_fg_id === seen.paired_fg_id) return fg && rm.paired_fg_id ? toPair(fg, rm) : null;
    }
    throw new ConflictError(LOCK_CONFLICT_MESSAGE);
};

/**
 * P13 for the imports: lock the FG rows in id order, then the RM rows in id order.
 * The FG set is the given FG plus the FG paired to the given RM. After the FG locks no new pair can
 * start on those FG (a pair locks its FG first), so the RM set is read under the lock.
 */
export const lockPairsForImport = async (
    tx: Prisma.TransactionClient,
    ids: { fgIds: readonly string[]; rmIds: readonly string[] },
): Promise<PairState[]> => {
    if (ids.fgIds.length === 0 && ids.rmIds.length === 0) return [];
    const pairedFgOfRms = ids.rmIds.length === 0 ? [] : await tx.$queryRaw<Array<{ paired_fg_id: string }>>`
        SELECT paired_fg_id FROM raw_materials WHERE id IN (${Prisma.join([...ids.rmIds])}) AND paired_fg_id IS NOT NULL`;
    const fgIds = [...new Set([...ids.fgIds, ...pairedFgOfRms.map((row) => row.paired_fg_id)])];
    const fgs = fgIds.length === 0 ? [] : await tx.$queryRaw<LockedFg[]>`
        SELECT id, unit_id FROM finish_goods WHERE id IN (${Prisma.join(fgIds)}) ORDER BY id FOR UPDATE`;
    const fgFilter = fgIds.length > 0 ? Prisma.sql`paired_fg_id IN (${Prisma.join(fgIds)})` : Prisma.sql`FALSE`;
    const rmFilter = ids.rmIds.length > 0 ? Prisma.sql`id IN (${Prisma.join([...ids.rmIds])})` : Prisma.sql`FALSE`;
    const rms = await tx.$queryRaw<LockedRm[]>`
        SELECT id, unit_id, is_others, paired_fg_id FROM raw_materials WHERE ${fgFilter} OR ${rmFilter} ORDER BY id FOR UPDATE`;

    const fgById = new Map(fgs.map((fg) => [fg.id, fg]));
    const pairs: PairState[] = [];
    for (const rm of rms) {
        if (!rm.paired_fg_id) continue;
        const fg = fgById.get(rm.paired_fg_id);
        // A given RM was paired to an FG outside the lock set after the first read.
        if (!fg) throw new ConflictError(LOCK_CONFLICT_MESSAGE);
        pairs.push(toPair(fg, rm));
    }
    return pairs;
};
