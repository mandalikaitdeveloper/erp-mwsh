import { Prisma } from "@prisma/client";
import { ConflictError } from "../../../../lib/errors.js";

/** Reason shown to a user and written in an import result when a write hits an FG of an OPEN Prodev Projection (BR12). */
export const PRODEV_OPEN_FG_MESSAGE = "FG dipakai Proyeksi Prodev yang masih OPEN";

export const prodevOpenFgError = () => new ConflictError(PRODEV_OPEN_FG_MESSAGE, "PRODEV_OPEN_MEMBER");

/**
 * Ids of the given FG that are members of an OPEN Projection, in one query (D09).
 * The caller holds the FG row locks (`FOR UPDATE`) first, then calls this (BR19, plan N2): a Prodev
 * create commits its membership while it holds the same row, so this read never misses it.
 */
export const findOpenProdevMemberFgIds = async (tx: Prisma.TransactionClient, fgIds: readonly string[]): Promise<Set<string>> => {
    if (fgIds.length === 0) return new Set();
    const rows = await tx.$queryRaw<Array<{ fg_id: string }>>(Prisma.sql`
        SELECT m.fg_id FROM "prodev_projection_members" m
        JOIN "prodev_projections" p ON p.id = m.projection_id
        WHERE m.fg_id IN (${Prisma.join([...fgIds])}) AND p.status = 'OPEN'
    `);
    return new Set(rows.map((row) => row.fg_id));
};

/** Throws 409 when the FG is a member of an OPEN Projection. Call it after the FG row lock. */
export const assertNotOpenProdevMember = async (tx: Prisma.TransactionClient, fgId: string): Promise<void> => {
    if ((await findOpenProdevMemberFgIds(tx, [fgId])).size > 0) throw prodevOpenFgError();
};
