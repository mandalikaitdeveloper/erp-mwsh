import { z } from "zod";

export const QuerySizeSchema = z.object({
  page: z.coerce.number().int().min(1).default(1).optional(),
  take: z.coerce.number().int().min(1).max(500).default(20).optional(),
});
export type QuerySizeDTO = z.input<typeof QuerySizeSchema>;

export const ResponseSizeSchema = z.object({ size: z.number() });
export type ResponseSizeDTO = z.infer<typeof ResponseSizeSchema>;
