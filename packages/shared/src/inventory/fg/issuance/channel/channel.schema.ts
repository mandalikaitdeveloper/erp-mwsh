import { z } from "zod";

export const RequestChannelSchema = z.object({
  code: z.string().min(1).max(40),
  name: z.string().min(1).max(100),
  is_active: z.boolean().optional(),
}).strict();
export type RequestChannelDTO = z.input<typeof RequestChannelSchema>;

export const ResponseChannelSchema = z.object({
  id: z.number(),
  code: z.string(),
  name: z.string(),
  is_active: z.boolean(),
  created_at: z.coerce.date(),
});
export type ResponseChannelDTO = z.infer<typeof ResponseChannelSchema>;

export const QueryChannelSchema = z.object({
  is_active: z.coerce.boolean<boolean>().optional(),
}).strict();
export type QueryChannelDTO = z.input<typeof QueryChannelSchema>;

export const ParamChannelSchema = z.object({
  id: z.coerce.number<number>().int().positive(),
});
export type ParamChannelDTO = z.input<typeof ParamChannelSchema>;
