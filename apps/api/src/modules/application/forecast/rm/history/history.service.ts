import prisma from "../../../../../config/prisma.js";
import { EXCLUDED_FORECAST_SKUS } from "@erp/shared/forecast/rm/planning-constants";
import { NotFoundError } from "../../../../../lib/errors.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../../types/index.js";
import type {
  QueryRmWorkOrderHistoryDTO,
  ResponseRmWorkOrderHistoryDTO,
} from "@erp/shared/forecast/rm/work-order.schema";
import { ResponseRmWorkOrderHistorySchema } from "@erp/shared/forecast/rm/work-order.schema";

export const listHistory = async (
  itemId: string,
  query: QueryRmWorkOrderHistoryDTO,
): Promise<PaginatedResponse<ResponseRmWorkOrderHistoryDTO, QueryRmWorkOrderHistoryDTO>> => {
  // BR3: item change rows only. An unknown id answers 404; history of an item in Trash stays readable (as the old RM history).
  const item = await prisma.item.findFirst({
    where: { id: itemId, sku: { notIn: [...EXCLUDED_FORECAST_SKUS] }, OR: [{ type: "RM" }, { type: "FG", plan_purchase: true }] },
    select: { id: true },
  });
  if (!item) throw new NotFoundError("Item tidak ditemukan / tidak eligible forecast");
  const page = Number(query.page ?? 1);
  const takeRequested = Number(query.take ?? 25);
  const { skip, take } = GetPagination(page, takeRequested);
  const where = { item_id: item.id, month: query.month, year: query.year };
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
