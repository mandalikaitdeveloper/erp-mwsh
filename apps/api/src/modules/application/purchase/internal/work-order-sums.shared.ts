import { Prisma } from "@prisma/client";

/** Σ(allocated − cancelled) over all PO lines, per Work Order id. */
export type WorkOrderSums = Map<number, Prisma.Decimal>;

/** Σ(allocated − cancelled) over every PO line, per Work Order. A WO without a row reads 0. */
export const readWorkOrderSums = async (tx: Prisma.TransactionClient, workOrderIds: readonly number[]): Promise<WorkOrderSums> => {
    const sums: WorkOrderSums = new Map(workOrderIds.map((id) => [id, new Prisma.Decimal(0)]));
    if (workOrderIds.length === 0) return sums;
    const rows = await tx.pOWorkOrderAllocation.groupBy({
        by: ["work_order_id"],
        where: { work_order_id: { in: [...workOrderIds] } },
        _sum: { allocated_qty: true, cancelled_qty: true },
    });
    for (const row of rows) {
        sums.set(row.work_order_id, (row._sum.allocated_qty ?? new Prisma.Decimal(0)).minus(row._sum.cancelled_qty ?? new Prisma.Decimal(0)));
    }
    return sums;
};
