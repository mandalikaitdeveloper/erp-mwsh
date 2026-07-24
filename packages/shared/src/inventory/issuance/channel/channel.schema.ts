import { z } from "zod";

const queryBool = z.preprocess((value) => {
  if (value === "true") return true;
  if (value === "false") return false;
  return value;
}, z.boolean());

export const RequestIssuanceChannelSchema = z.object({
  code: z.string().trim().min(1, "Kode channel wajib diisi").max(40, "Maksimal 40 karakter"),
  name: z.string().trim().min(1, "Nama channel wajib diisi").max(100, "Maksimal 100 karakter"),
  is_active: z.boolean().optional(),
}).strict();
export type RequestIssuanceChannelDTO = z.input<typeof RequestIssuanceChannelSchema>;

export const ResponseIssuanceChannelSchema = z.object({
  id: z.number().int().positive(),
  code: z.string(),
  name: z.string(),
  is_active: z.boolean(),
  created_at: z.coerce.date(),
});
export type ResponseIssuanceChannelDTO = z.infer<typeof ResponseIssuanceChannelSchema>;

export const QueryIssuanceChannelSchema = z.object({
  is_active: queryBool.optional(),
  page: z.coerce.number<number>().int().min(1).default(1).optional(),
  take: z.coerce.number<number>().int().min(1).max(500).default(20).optional(),
}).strict();
export type QueryIssuanceChannelDTO = z.input<typeof QueryIssuanceChannelSchema>;

export const ParamIssuanceChannelSchema = z.object({
  id: z.coerce.number<number>().int().positive("ID harus positif"),
});
export type ParamIssuanceChannelDTO = z.input<typeof ParamIssuanceChannelSchema>;
