import { z } from "zod";
import { zDate } from "../../../lib/boundary.js";
import { FG_STATUS, GENDER } from "../../../enums.js";

// Subset publik DTO FG yang sudah ada (spec D9) — tanpa id, updated_by, forecast_*.
// Q4 (item master): the wire shape is frozen. It no longer derives from ResponseFGSchema, because the
// app FG contract renamed `code` to `sku` and narrowed the status (IM1b, IM3). The adapter maps
// items.sku to `code`; status values are a subset of FG_STATUS.
export const ResponseIntegrationFGSchema = z.object({
  slug: z.string(),
  code: z.string(),
  name: z.string(),
  gender: z.enum(GENDER),
  status: z.enum(FG_STATUS),
  size: z.number().nullable(),
  category: z.string().nullable(),
  unit: z.string().nullable(),
  description: z.string().nullable(),
  is_others: z.boolean(),
  created_at: zDate,
  updated_at: zDate,
  deleted_at: zDate.nullable(),
}).strict();
export type ResponseIntegrationFGDTO = z.infer<typeof ResponseIntegrationFGSchema>;
