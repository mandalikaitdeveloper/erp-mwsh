import prisma from "../../../../../config/prisma.js";
import { NotFoundError } from "../../../../../lib/errors.js";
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
  const rm = await prisma.rawMaterial.findFirst({
    where: { slug: rmSlug }, select: { id: true },
  });
  if (!rm) throw new NotFoundError("RM tidak ditemukan");
  const page = Number(query.page ?? 1);
  const takeRequested = Number(query.take ?? 25);
  const { skip, take } = GetPagination(page, takeRequested);
  const where = { rm_id: rm.id, month: query.month, year: query.year };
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
