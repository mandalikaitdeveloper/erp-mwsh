import { seedQcContext, type QcContext } from "./incoming/incoming.fixture.js";
import { receiveAndCount, type CountedLot } from "./qc-flow.fixture.js";

// S4-2b T11: old-row support, like `qc-flow.fixture.ts` (BR3); it moves with its only caller, `issue/issue.service.test.ts` (T15).
/** A counted lot of a PO in another supplier category, in the QC and destination warehouses of `base`, so one QC document can span categories. */
export const seedLotInCategory = async (base: QcContext, category: "IMPORT" | "FRAGRANCE", qty: number, good = 0): Promise<CountedLot> => {
    const other = await seedQcContext({ ordered: [qty], category });
    const ctx = { ...other, qcWarehouse: base.qcWarehouse, destination: base.destination };
    return { ctx, ...(await receiveAndCount(ctx, qty, { good })) };
};
