import { z } from "zod";
import { ResponseFGSchema } from "../../../inventory/fg/fg.schema.js";

// Subset publik DTO FG yang sudah ada (spec D9) — tanpa id, updated_by, forecast_*.
export const ResponseIntegrationFGSchema = ResponseFGSchema.pick({
  slug: true, code: true, name: true, gender: true, status: true, size: true, category: true, unit: true,
  description: true, is_others: true, created_at: true, updated_at: true, deleted_at: true,
}).strict();
export type ResponseIntegrationFGDTO = z.infer<typeof ResponseIntegrationFGSchema>;
