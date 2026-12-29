import type { Prisma } from "@prisma/client";

export type ProdevProjectionLabel = { projection_id: string; name: string; fg_names: string[]; finished: boolean };

type Db = Pick<Prisma.TransactionClient, "prodevProjection">;

/**
 * Name, member SKUs, and finished flag of Projections, in one batched read (D09). Purchase reads Prodev
 * tables through Prisma and imports no Prodev file (A02). The Projection name is its group name. Only item members
 * count (S9a BR1, BR19): an old `fg_id` member row is not shown. The wire key `fg_names` holds the member SKUs.
 */
export const loadProdevProjectionLabels = async (db: Db, projectionIds: readonly string[]): Promise<Map<string, ProdevProjectionLabel>> => {
    const ids = [...new Set(projectionIds)];
    if (ids.length === 0) return new Map();
    const rows = await db.prodevProjection.findMany({
        where: { id: { in: ids } },
        select: {
            id: true,
            status: true,
            forecast_group: { select: { name: true } },
            members: { where: { item_id: { not: null } }, select: { item: { select: { sku: true } } }, orderBy: { item_id: "asc" } },
        },
    });
    return new Map(rows.map((row) => [row.id, {
        projection_id: row.id,
        name: row.forecast_group.name,
        fg_names: row.members.flatMap((member) => (member.item ? [member.item.sku] : [])).sort((left, right) => left.localeCompare(right)),
        finished: row.status === "FINISHED",
    }]));
};
