import { Prisma } from "@prisma/client";
import { ConflictError, NotFoundError } from "../../../../lib/errors.js";

type Db = Prisma.TransactionClient;

export const projectionNotFound = () => new NotFoundError("Proyeksi tidak ditemukan");
/** 409 STALE_VERSION: the client acted on an old row version (rule D12). */
export const staleVersion = (message: string) => new ConflictError(message, "STALE_VERSION");
export const staleProjection = () => staleVersion("Proyeksi sudah berubah. Muat ulang lalu coba lagi.");
export const finishedProjection = () => new ConflictError("Proyeksi sudah selesai dan tidak bisa diubah");

export type LockedProjection = {
    id: string;
    forecast_group_id: string;
    status: "OPEN" | "FINISHED";
    version: number;
    launch_month: number;
    launch_year: number;
    horizon: number;
};

// Lock order, one global order (plan N2): Projection → ForecastGroup → FG → RM → Work Order.

/** Locks the Projection row. Throws NotFoundError for an unknown id. */
export const lockProjection = async (tx: Db, id: string): Promise<LockedProjection> => {
    const [row] = await tx.$queryRaw<LockedProjection[]>`
        SELECT id, forecast_group_id, status, version, launch_month, launch_year, horizon
        FROM "prodev_projections" WHERE id = ${id} FOR UPDATE`;
    if (!row) throw projectionNotFound();
    return row;
};

/** Locks the Projection row and refuses a Projection that is not OPEN (BR18). */
export const lockOpenProjection = async (tx: Db, id: string): Promise<LockedProjection> => {
    const locked = await lockProjection(tx, id);
    if (locked.status !== "OPEN") throw finishedProjection();
    return locked;
};

export const lockGroup = async (tx: Db, groupId: string): Promise<void> => {
    await tx.$queryRaw`SELECT id FROM "forecast_groups" WHERE id = ${groupId} FOR UPDATE`;
};

/** Locks FG rows in id order (BR19). Matches by slug or by id. */
export const lockFgs = async (tx: Db, slugs: string[], ids: string[]): Promise<void> => {
    const conditions: Prisma.Sql[] = [];
    if (slugs.length > 0) conditions.push(Prisma.sql`slug IN (${Prisma.join(slugs)})`);
    if (ids.length > 0) conditions.push(Prisma.sql`id IN (${Prisma.join(ids)})`);
    if (conditions.length === 0) return;
    await tx.$queryRaw(Prisma.sql`SELECT id FROM "finish_goods" WHERE ${Prisma.join(conditions, " OR ")} ORDER BY id FOR UPDATE`);
};
