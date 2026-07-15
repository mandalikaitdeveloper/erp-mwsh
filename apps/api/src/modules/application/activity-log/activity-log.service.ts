import prisma from "../../../config/prisma.js";
import { GetPagination } from "../../../lib/utils/pagination.js";
import type { Prisma } from "@prisma/client";
import type {
  QueryActivityLogDTO,
  ResponseActivityLogDTO,
} from "./activity-log.schema.js";

export async function listActivityLogs(query: QueryActivityLogDTO): Promise<{
  items: ResponseActivityLogDTO[];
  total: number;
  page:  number;
  take:  number;
  query: QueryActivityLogDTO;
}> {
  const { search, email, activity, date_from, date_to } = query;
  const page = Number(query.page ?? 1);
  const { skip, take } = GetPagination(page, Number(query.take ?? 20));

  const where: Prisma.LoggingActivityWhereInput = {
    ...(activity ? { activity } : {}),
    ...(email ? { email: { contains: email, mode: "insensitive" } } : {}),
    ...(search ? { description: { contains: search, mode: "insensitive" } } : {}),
    ...(date_from || date_to
      ? {
          created_at: {
            ...(date_from ? { gte: date_from } : {}),
            ...(date_to ? { lte: date_to } : {}),
          },
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.loggingActivity.findMany({
      where,
      orderBy: { created_at: "desc" },
      skip,
      take,
    }),
    prisma.loggingActivity.count({ where }),
  ]);

  return { items, total, page, take, query };
}

// Single bulk delete; deleteMany never raises P2025/P2002 → no try/catch (R007 N/A).
export async function pruneActivityLogs(
  input: { mode: "olderThan"; days: number } | { mode: "all" },
): Promise<{ deleted: number }> {
  const where = input.mode === "olderThan"
    ? { created_at: { lt: new Date(Date.now() - input.days * 24 * 60 * 60 * 1000) } }
    : {};
  const { count } = await prisma.loggingActivity.deleteMany({ where });
  return { deleted: count };
}

// Full wipe + id reset. Fixed identifier, zero interpolation → raw-SQL-safe.
export async function wipeAllActivityLogs(): Promise<void> {
  await prisma.$executeRaw`TRUNCATE TABLE "logging_activities" RESTART IDENTITY`;
}
