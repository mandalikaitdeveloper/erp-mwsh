import { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import type { RequestUser } from "../../../../../types/index.js";
import { purchaseOrderCategoriesForAction, supplierCategoryWhere } from "../../internal/purchase-order.shared.js";
import { loadProdevProjectionLabels } from "../../internal/prodev-projection.shared.js";
import type { QueryPurchaseOrderProdevSourceDTO, ResponsePurchaseOrderProdevSourceDTO } from "./prodev-source.schema.js";

/**
 * The Projections behind each PO line, for the "Termasuk Prodev" label (BR11). Three batched reads for any
 * number of lines (N10): the readable lines, their active Prodev allocations, and the Projection labels.
 * A line of a category the actor cannot read, and an unknown slug, are left out (S01, S22). Only item Work Orders count
 * (S9a BR12): an old `rm_id` Prodev Work Order names no Projection.
 */
export const listProdevSources = async (
  query: QueryPurchaseOrderProdevSourceDTO,
  actor: RequestUser,
): Promise<ResponsePurchaseOrderProdevSourceDTO> => {
  const slugs = [...new Set(query.po_item_slugs)];
  const categories = purchaseOrderCategoriesForAction(actor, "read");
  if (categories.length === 0) return { items: [] };

  const lines = await prisma.purchaseOrderItem.findMany({
    where: { slug: { in: slugs }, po: { supplier: supplierCategoryWhere(categories) } },
    select: { slug: true },
  });
  const readable = new Set(lines.map((line) => line.slug));
  const readableSlugs = slugs.filter((slug) => readable.has(slug));
  if (readableSlugs.length === 0) return { items: [] };

  // An allocation counts while it still holds quantity (allocated > cancelled).
  const allocations = await prisma.$queryRaw<Array<{ po_item_slug: string; projection_id: string }>>(Prisma.sql`
    SELECT DISTINCT poi.slug AS po_item_slug, wo.prodev_projection_id AS projection_id
    FROM "purchase_order_items" poi
    JOIN "po_work_order_allocations" a ON a.po_item_id = poi.id AND a.allocated_qty > a.cancelled_qty
    JOIN "rm_work_orders" wo ON wo.id = a.work_order_id AND wo.prodev_projection_id IS NOT NULL AND wo.item_id IS NOT NULL
    WHERE poi.slug IN (${Prisma.join(readableSlugs)})
  `);
  const labels = await loadProdevProjectionLabels(prisma, allocations.map((row) => row.projection_id));
  const projectionsByLine = new Map<string, Array<{ projection_id: string; name: string; finished: boolean }>>();
  for (const { po_item_slug, projection_id } of allocations) {
    const label = labels.get(projection_id);
    if (!label) continue;
    const list = projectionsByLine.get(po_item_slug) ?? [];
    list.push({ projection_id, name: label.name, finished: label.finished });
    projectionsByLine.set(po_item_slug, list);
  }
  return {
    items: readableSlugs.map((slug) => ({
      po_item_slug: slug,
      projections: (projectionsByLine.get(slug) ?? []).sort((left, right) => left.name.localeCompare(right.name) || left.projection_id.localeCompare(right.projection_id)),
    })),
  };
};
