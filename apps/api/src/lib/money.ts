import { Prisma } from "@prisma/client";

/**
 * Rounds an amount half up to 2 decimals (D07, S10). `purchase/internal/purchase-order.shared.ts`
 * re-exports this `round2`, so both modules share one body.
 * `forecast/` may not import `purchase/` (A02), so the Estimasi Pembelian read imports it from here.
 */
export const round2 = (value: Prisma.Decimal): Prisma.Decimal =>
    value.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
