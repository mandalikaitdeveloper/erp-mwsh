import { z } from "zod";

export const Decimal18x2Schema = z.number()
  .finite()
  .min(0)
  .max(Number.MAX_SAFE_INTEGER / 100)
  .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8, {
    message: "Maksimal 2 angka desimal",
  });
