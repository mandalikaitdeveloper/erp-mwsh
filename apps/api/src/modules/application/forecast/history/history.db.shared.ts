import type { PrismaClient } from "@prisma/client";

export type ForecastHistoryDb = Pick<
    PrismaClient,
    | "forecastArchive"
    | "forecastArchiveRow"
    | "forecastPeriodGate"
    | "$queryRaw"
    | "$executeRaw"
    | "$transaction"
>;

/** Prisma delegates required by archive-only readers. */
export type HistoryReadDb = Pick<PrismaClient, "forecastArchive" | "forecastArchiveRow">;
