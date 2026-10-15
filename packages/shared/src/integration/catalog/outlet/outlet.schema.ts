import { z } from "zod";
import { ResponseOutletSchema } from "../../../outlet/outlet.schema.js";

// Subset publik DTO outlet yang sudah ada (spec D9) — tanpa id, updated_by, supplies.
export const ResponseIntegrationOutletSchema = ResponseOutletSchema.pick({
  slug: true, code: true, name: true, type: true, phone: true, address: true, latitude: true, longitude: true,
  created_at: true, updated_at: true, deleted_at: true,
}).strict();
export type ResponseIntegrationOutletDTO = z.infer<typeof ResponseIntegrationOutletSchema>;
