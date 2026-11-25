import { z } from "zod";
import { zQueryNumber, withListWindow } from "../../lib/boundary.js";

export const QuerySizeSchema = withListWindow(z.object({
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(20).optional(),
}));
export type QuerySizeDTO = z.infer<typeof QuerySizeSchema>;

export const ResponseSizeSchema = z.object({ size: z.number() });
export type ResponseSizeDTO = z.infer<typeof ResponseSizeSchema>;
