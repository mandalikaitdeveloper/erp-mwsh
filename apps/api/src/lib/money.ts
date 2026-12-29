import { Prisma } from "@prisma/client";

/**
 * Rounds an amount half up to 2 decimals (D07, S10). The body equals `round2` of
 * `purchase/internal/purchase-order.shared.ts`; T39 of the purchase-estimate plan turns that copy into a re-export of this one.
 * `forecast/` may not import `purchase/` (A02), so the Estimasi Pembelian read uses this copy.
 */
export const round2 = (value: Prisma.Decimal): Prisma.Decimal =>
    value.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
