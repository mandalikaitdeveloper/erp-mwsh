import type { Prisma, RMWorkOrderSource } from "@prisma/client";
import type { ResponsePurchaseRmCandidateWorkOrderSourceDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";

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

// The `source` column decides the kind (D1). A PRODEV row always has a Projection (CHECK rm_work_orders_source_projection_check).
export const workOrderSourceOf = (
  row: { source: RMWorkOrderSource; prodev_projection_id: string | null },
  labels: Map<string, ProdevProjectionLabel>,
): ResponsePurchaseRmCandidateWorkOrderSourceDTO => {
  if (row.source === "DISCONTINUE") return { kind: "DISCONTINUE" };
  if (row.source === "GENERAL" || row.prodev_projection_id === null) return { kind: "GENERAL" };
  const label = labels.get(row.prodev_projection_id);
  return { kind: "PRODEV", projection_id: row.prodev_projection_id, name: label?.name ?? "Prodev", fg_names: label?.fg_names ?? [], finished: label?.finished ?? false };
};
