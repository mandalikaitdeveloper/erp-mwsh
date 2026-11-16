import type { Prisma } from "@prisma/client";

export type ProdevProjectionLabel = { projection_id: string; name: string; fg_names: string[]; finished: boolean };

type Db = Pick<Prisma.TransactionClient, "prodevProjection">;

/**
 * Name, FG names, and finished flag of Projections, in one batched read (D09). Purchase reads Prodev
 * tables through Prisma and imports no Prodev file (A02). The Projection name is its group name.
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
            members: { select: { fg: { select: { item: { select: { name: true } } } } }, orderBy: { fg_id: "asc" } },
        },
    });
    return new Map(rows.map((row) => [row.id, {
        projection_id: row.id,
        name: row.forecast_group.name,
        fg_names: row.members.map((member) => member.fg.item.name).sort((left, right) => left.localeCompare(right)),
        finished: row.status === "FINISHED",
    }]));
};
