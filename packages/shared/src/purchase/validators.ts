import { z } from "zod";

// Field-level validators shared across the purchase module's schema files.
// They live outside `*.schema.ts` because that file may export only the four
// base pairs (sop-design-rules.md "Export Contract (4 pairs)").

export const PurchaseQuantitySchema = z.coerce
  .number()
  .finite()
  .min(0.01)
  .max(1_000_000_000)
  .refine(
    (value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8,
    "Maksimal 2 angka desimal",
  );

export const PurchaseExchangeRateSchema = z.coerce
  .number()
  .finite()
  .min(0.000001)
  .max(1_000_000)
  .refine(
    (value) =>
      Math.abs(value * 1_000_000 - Math.round(value * 1_000_000)) < 1e-6,
    "Maksimal 6 angka desimal",
  );
