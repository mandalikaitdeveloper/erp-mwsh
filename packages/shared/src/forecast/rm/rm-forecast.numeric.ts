import { z } from "zod";

export const Decimal18x2Schema = z.number()
  .finite()
  .min(0)
  .max(Number.MAX_SAFE_INTEGER / 100)
  // Decimal text avoids multiplication rounding for large valid quantities.
  .refine((value) => /^\d+(?:\.\d{1,2})?$/.test(String(value)), {
    message: "Maksimal 2 angka desimal",
  });
