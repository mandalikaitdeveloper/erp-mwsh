import prisma from "../../../../../config/prisma.js";
import { itemNotFound } from "../../../inventory/shared/item-access.shared.js";
import { resolveItemId } from "../../../inventory/shared/item-resolve.shared.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../../types/index.js";
import type {
  QueryRmWorkOrderHistoryDTO,
  ResponseRmWorkOrderHistoryDTO,
} from "@erp/shared/forecast/rm/work-order.schema";
import { ResponseRmWorkOrderHistorySchema } from "@erp/shared/forecast/rm/work-order.schema";

export const listHistory = async (
  rmSlug: string,
  query: QueryRmWorkOrderHistoryDTO,
): Promise<PaginatedResponse<ResponseRmWorkOrderHistoryDTO, QueryRmWorkOrderHistoryDTO>> => {
  // A read: canonical slug, then the legacy RM slug (IM21). The history stays readable after a role removal or Trash.
  const rmId = await resolveItemId(prisma, rmSlug, "RM");
  const rm = rmId === null ? null : await prisma.rawMaterialDetail.findUnique({ where: { item_id: rmId }, select: { item_id: true } });
  if (!rm) throw itemNotFound("RM tidak ditemukan");
  const page = Number(query.page ?? 1);
  const takeRequested = Number(query.take ?? 25);
  const { skip, take } = GetPagination(page, takeRequested);
  const where = { rm_id: rm.item_id, month: query.month, year: query.year };
  const [rows, total] = await Promise.all([
    prisma.rMWorkOrderChange.findMany({ where, skip, take, orderBy: [{ created_at: "desc" }, { id: "desc" }] }),
    prisma.rMWorkOrderChange.count({ where }),
  ]);
  return {
    items: rows.map((row) => ResponseRmWorkOrderHistorySchema.parse({
      id: row.id, work_order_id: row.work_order_id, type: row.type,
      before: row.before, after: row.after,
      reason: row.reason, created_by: row.created_by, created_at: row.created_at,
    })),
    total, page, take, query,
  };
};
