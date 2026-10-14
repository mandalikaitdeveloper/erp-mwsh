import { z } from "zod";

// Unit prices (RM ↔ supplier master and PO lines) carry up to 4 decimals (columns Decimal(20,4));
// line totals, charges, terms and totals stay at 2.
export const UNIT_PRICE_DECIMALS = 4;
const UNIT_PRICE_SCALE = 10 ** UNIT_PRICE_DECIMALS;

export const roundUnitPrice = (value: number): number => Math.round(value * UNIT_PRICE_SCALE) / UNIT_PRICE_SCALE;

// Round-trip through the decimal text instead of a scaled epsilon: stable at any magnitude up to the cap.
export const UnitPriceSchema = z.number().finite().min(0).max(1_000_000_000)
  .refine((value) => Number(value.toFixed(UNIT_PRICE_DECIMALS)) === value, "Maksimal 4 angka desimal");
export type UnitPriceDTO = z.infer<typeof UnitPriceSchema>;
