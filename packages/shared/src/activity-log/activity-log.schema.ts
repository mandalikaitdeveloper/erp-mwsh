import { z } from "zod";
import { LogActivities } from "../enums.js";

export const QueryActivityLogSchema = z.object({
  search: z.string({ message: "Pencarian harus berupa teks" }).trim().optional(),
  email: z.string({ message: "Email harus berupa teks" }).trim().optional(),
  activity: z.enum(LogActivities).optional(),
  date_from: z.coerce.date({ message: "Tanggal awal tidak valid" }).optional(),
  date_to: z.coerce.date({ message: "Tanggal akhir tidak valid" }).optional(),
  page: z.coerce.number({ message: "Halaman harus berupa angka" }).int().min(1).default(1).optional(),
  take: z.coerce.number({ message: "Jumlah data harus berupa angka" }).int().min(1).max(500).default(20).optional(),
});
export type QueryActivityLogDTO = z.infer<typeof QueryActivityLogSchema>;

export const ResponseActivityLogSchema = z.object({
  id: z.number().int(),
  email: z.string(),
  activity: z.enum(LogActivities),
  description: z.string(),
  created_at: z.coerce.date(),
});
export type ResponseActivityLogDTO = z.infer<typeof ResponseActivityLogSchema>;

export const RequestActivityLogSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("olderThan"), days: z.number({ message: "days harus berupa angka" }).int().min(1, "days minimal 1") }),
  z.object({ mode: z.literal("all") }),
]);
export type RequestActivityLogDTO = z.input<typeof RequestActivityLogSchema>;

export const ParamActivityLogSchema = z.object({ jobId: z.string().min(1, "jobId wajib") });
export type ParamActivityLogDTO = z.input<typeof ParamActivityLogSchema>;

export const ResponseActivityLogListSchema = z.object({
  items: z.array(ResponseActivityLogSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().positive(),
});
export type ResponseActivityLogListDTO = z.infer<typeof ResponseActivityLogListSchema>;
