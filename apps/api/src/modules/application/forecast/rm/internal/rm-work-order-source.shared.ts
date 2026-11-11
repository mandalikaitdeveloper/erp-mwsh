import { Prisma } from "@prisma/client";

/**
 * The one definition of a General Work Order (D1, BR10). Prodev and Discontinue Work Orders share the
 * RM and month of a General one, so every General reader and writer filters on `source`, never on
 * a missing Projection.
 */
export const GENERAL_WORK_ORDER_WHERE = { source: "GENERAL" } satisfies Prisma.RMWorkOrderWhereInput;

/** SQL form of `GENERAL_WORK_ORDER_WHERE`; `alias` is the table alias of `rm_work_orders` in the caller's query. */
export const generalWorkOrderSql = (alias?: "wo"): Prisma.Sql =>
    alias ? Prisma.sql`wo.source = 'GENERAL'` : Prisma.sql`source = 'GENERAL'`;
