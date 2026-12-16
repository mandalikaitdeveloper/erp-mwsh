import type { QCIncomingCoverageRule, QCLotStockPlace } from "@prisma/client";

/** The fields of a lot that name its place. */
export type PlacedLot = { stock_place: QCLotStockPlace | null; incoming: { coverage_rule: QCIncomingCoverageRule } };

/**
 * Where the stock of a lot is (lot-release BR1, BR5). A lot without a stored place keeps the place that its coverage rule
 * gives today: the destination for DIRECT, Gudang QC for the others. Every posting asks this helper, never `coverage_rule`.
 */
export const lotPlace = (lot: PlacedLot): QCLotStockPlace =>
    lot.stock_place ?? (lot.incoming.coverage_rule === "DIRECT" ? "DESTINATION" : "QC_WAREHOUSE");
