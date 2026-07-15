import { z } from "zod";

export const RequestLoginSchema = z.object({
  email: z.string().email().max(100).transform(v => v.toLowerCase()),
  password: z.string().min(1).max(128),
});
export type RequestLoginDTO = z.infer<typeof RequestLoginSchema>;

export const RequestRefreshSchema = z.object({
  refreshToken: z.string().min(1).optional(),
});
export type RequestRefreshDTO = z.infer<typeof RequestRefreshSchema>;
