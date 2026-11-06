import { z } from "zod";
import { zDate } from "../lib/boundary.js";
import { prodevVersion } from "./prodev.fields.js";

// Selesai Proyeksi (BR13): no request body; the Projection comes from the path.
export const ResponseProdevFinishSchema = z.object({
  id: z.guid(),
  status: z.literal("FINISHED"),
  version: prodevVersion,
  member_count: z.number().int().nonnegative(),
  finished_at: zDate,
  finished_by: z.string(),
});
export type ResponseProdevFinishDTO = z.infer<typeof ResponseProdevFinishSchema>;
