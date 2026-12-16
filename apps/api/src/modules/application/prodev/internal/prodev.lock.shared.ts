import { Prisma } from "@prisma/client";
import { ConflictError, NotFoundError } from "../../../../lib/errors.js";
import { conversionIdsOf, lockConversionsInOrder, lockItemsInOrder, type LockedItem } from "../../../../lib/recipe-write.js";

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
    group_adopted: boolean;
    version: number;
    launch_month: number;
    launch_year: number;
    horizon: number;
};

// Lock order, one global order (S9a BR20, plan N7): the PRODUCTION_RECIPE_GRAPH domain lock (a write that writes a
// recipe) → Projection → ForecastGroup → every item the write touches, members and components in one pass by id
// (`lockItemsAndConversions`) → unit conversions `FOR SHARE` by id → Work Order. The item and recipe writers
// (`production/recipe/recipe.service.ts`, `lib/recipe-write.ts`) take the same order.

/** Locks the Projection row. Throws NotFoundError for an unknown id. */
export const lockProjection = async (tx: Db, id: string): Promise<LockedProjection> => {
    const [row] = await tx.$queryRaw<LockedProjection[]>`
        SELECT id, forecast_group_id, status, group_adopted, version, launch_month, launch_year, horizon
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

/** Locks the ForecastGroup row. Returns false when the group does not exist. */
export const lockGroup = async (tx: Db, groupId: string): Promise<boolean> => {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "forecast_groups" WHERE id = ${groupId} FOR UPDATE`;
    return rows.length > 0;
};

/**
 * TRANSITIONAL (S9a T9): `projection/projection.service.ts` (T10) and `projection/finish.service.ts` (T11) still import
 * this old-FG lock. They move to `lockItemsAndConversions` and delete it.
 * @deprecated Locks `finish_goods` rows in id order. Matches by slug or by id.
 */
export const lockFgs = async (tx: Db, slugs: string[], ids: string[]): Promise<void> => {
    const conditions: Prisma.Sql[] = [];
    if (slugs.length > 0) conditions.push(Prisma.sql`slug IN (${Prisma.join(slugs)})`);
    if (ids.length > 0) conditions.push(Prisma.sql`id IN (${Prisma.join(ids)})`);
    if (conditions.length === 0) return;
    await tx.$queryRaw(Prisma.sql`SELECT id FROM "finish_goods" WHERE ${Prisma.join(conditions, " OR ")} ORDER BY id FOR UPDATE`);
};

/**
 * Locks the given items (members and components together) in one statement by id, then the unit conversions of those
 * items `FOR SHARE` by id (BR20, D14). Returns the locked rows; the caller reads `deleted_at`, `status`, and the other
 * flags from them only, never from an earlier read (L354). Unknown ids are absent from the map.
 */
export const lockItemsAndConversions = async (tx: Db, itemIds: string[]): Promise<Map<string, LockedItem>> => {
    const locked = await lockItemsInOrder(tx, [...new Set(itemIds)]);
    await lockConversionsInOrder(tx, conversionIdsOf(locked.values()));
    return locked;
};
