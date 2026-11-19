import { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { ForbiddenError } from "../../../../../lib/errors.js";
import type { RequestUser } from "../../../../../types/index.js";
import { jakartaDay, purchaseOrderCategoriesForAction, supplierCategoryFilter } from "../../internal/purchase-order.shared.js";
import { loadProdevProjectionLabels, workOrderSourceOf } from "../../internal/prodev-projection.shared.js";
import {
  ResponsePurchaseReadyWorkOrderListSchema,
  type QueryPurchaseReadyWorkOrderDTO,
  type ResponsePurchaseReadyWorkOrderListDTO,
} from "./candidates.schema.js";

type ReadyCategory = "FRAGRANCE" | "LOCAL" | "IMPORT";

const forbiddenMessage = "Anda tidak memiliki akses ke Kebutuhan dari WO ini";

/** The FROM and WHERE of a ready work order: approved, with quantity left (BR1), in the user's categories. */
const readyWorkOrderBase = (
  month: number,
  year: number,
  categories: readonly ReadyCategory[],
  search: string | undefined,
): { from: Prisma.Sql; allocated: Prisma.Sql } => {
  // Every PO except CANCELLED counts against the work order, as the quantity add-to-draft accepts.
  const allocated = Prisma.sql`COALESCE((
    SELECT SUM(a.allocated_qty - a.cancelled_qty)
    FROM "po_work_order_allocations" a
    JOIN "purchase_order_items" poi ON poi.id = a.po_item_id
    JOIN "purchase_orders" po ON po.id = poi.po_id
    WHERE a.work_order_id = wo.id AND po.status <> 'CANCELLED'
  ), 0)`;
  const categorySql = Prisma.join(categories.map((category) => {
    const { is_fragrance, source } = supplierCategoryFilter(category);
    return source === undefined
      ? Prisma.sql`s.is_fragrance = ${is_fragrance}`
      : Prisma.sql`(s.is_fragrance = ${is_fragrance} AND s.source = ${source}::"SupplierSource")`;
  }), " OR ");
  // A user's % and _ are literal characters.
  const pattern = search === undefined ? null : `%${search.replace(/[\\%_]/g, "\\$&")}%`;
  const searchSql = pattern === null ? Prisma.empty
    : Prisma.sql`AND (rm.name ILIKE ${pattern} ESCAPE '\\' OR rm.barcode ILIKE ${pattern} ESCAPE '\\' OR rm.slug ILIKE ${pattern} ESCAPE '\\')`;
  const from = Prisma.sql`
    FROM "rm_work_orders" wo
    JOIN "raw_materials" rm ON rm.id = wo.rm_id AND rm.deleted_at IS NULL
    JOIN "supplier_materials" sm ON sm.raw_material_id = wo.rm_id AND sm.is_preferred = true
    JOIN "suppliers" s ON s.id = sm.supplier_id AND s.deleted_at IS NULL
    WHERE wo.month = ${month} AND wo.year = ${year} AND wo.status = 'APPROVED'
      AND (${categorySql})
      ${searchSql}
      AND wo.quantity > ${allocated}`;
  return { from, allocated };
};

/**
 * D10, S05: one page of the ready work orders. The category scope, the eligibility, and the search
 * run in SQL before the count and the page, so the total never includes a category the user cannot read.
 * Order: material name, material id, work order id.
 */
export const listReadyWorkOrders = async (
  query: QueryPurchaseReadyWorkOrderDTO,
  actor: RequestUser,
): Promise<ResponsePurchaseReadyWorkOrderListDTO> => {
  const readable = purchaseOrderCategoriesForAction(actor, "read");
  if (query.category && !readable.includes(query.category)) throw new ForbiddenError(forbiddenMessage);
  const categories = query.category ? [query.category] : readable;
  if (categories.length === 0) throw new ForbiddenError(forbiddenMessage);
  // The current ERP business month, in Jakarta time (api.md).
  const today = jakartaDay(new Date());
  const month = query.month ?? today.getUTCMonth() + 1;
  const year = query.year ?? today.getUTCFullYear();
  const search = query.search === undefined || query.search === "" ? undefined : query.search;
  const { from, allocated } = readyWorkOrderBase(month, year, categories, search);

  const [countRows, pageRows] = await Promise.all([
    prisma.$queryRaw<Array<{ total: bigint }>>(Prisma.sql`SELECT COUNT(*)::bigint AS total ${from}`),
    prisma.$queryRaw<Array<{ id: number; category: ReadyCategory; allocated: Prisma.Decimal }>>(Prisma.sql`
      SELECT wo.id,
        CASE WHEN s.is_fragrance THEN 'FRAGRANCE' WHEN s.source = 'IMPORT' THEN 'IMPORT' ELSE 'LOCAL' END AS category,
        ${allocated} AS allocated
      ${from}
      ORDER BY rm.name ASC, rm.id ASC, wo.id ASC
      LIMIT ${query.take} OFFSET ${(query.page - 1) * query.take}
    `),
  ]);
  const rows = pageRows.length === 0 ? [] : await prisma.rMWorkOrder.findMany({
    where: { id: { in: pageRows.map((row) => row.id) } },
    include: { rm: { include: { unit: true } } },
  });
  const rowById = new Map(rows.map((row) => [row.id, row]));
  const labels = await loadProdevProjectionLabels(prisma, rows.flatMap((row) => (row.prodev_projection_id ? [row.prodev_projection_id] : [])));
  return ResponsePurchaseReadyWorkOrderListSchema.parse({
    items: pageRows.flatMap((page) => {
      const row = rowById.get(page.id);
      if (!row) return [];
      const allocatedQty = new Prisma.Decimal(page.allocated);
      return [{
        rm_slug: row.rm.slug, rm_code: row.rm.barcode, rm_name: row.rm.name, uom: row.rm.unit?.name ?? null,
        month: row.month, year: row.year, approved_qty: row.quantity.toNumber(),
        category: page.category,
        work_order_id: row.id, work_order_version: row.version, work_order_source: workOrderSourceOf(row, labels),
        allocated_qty: allocatedQty.toNumber(), remaining_qty: row.quantity.sub(allocatedQty).toNumber(),
      }];
    }),
    total: Number(countRows[0]?.total ?? 0n),
    page: query.page,
    take: query.take,
    query: { ...query, month, year },
  });
};
