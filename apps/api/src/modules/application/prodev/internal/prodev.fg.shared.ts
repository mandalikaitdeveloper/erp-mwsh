import type { Prisma } from "@prisma/client";

/** A reference FG is a live FG that sells (BR2). */
export const REFERENCE_FG_WHERE = {
    deleted_at: null,
    status: { in: ["ACTIVE", "FAVOURITE"] },
} satisfies Prisma.FinishGoodWhereInput;

export const DEFAULT_SALES_HISTORY_MONTHS = 3;

/** The number of months of sales that a Projection copies and a preview shows. */
export const loadSalesHistoryMonths = async (db: Prisma.TransactionClient): Promise<number> => {
    const setting = await db.forecastSetting.findUnique({ where: { id: 1 }, select: { sales_history_months: true } });
    return setting?.sales_history_months ?? DEFAULT_SALES_HISTORY_MONTHS;
};
