import { z } from "zod";
import { createReportRequestSchema, ResponseTableReportSchema } from "../report/report.schema.js";

import { zDate, zQueryNumber } from "../lib/boundary.js";
import { LogActivities } from "../enums.js";

export const QueryActivityLogSchema = z.object({
  search: z.string({ message: "Pencarian harus berupa teks" }).trim().optional(),
  email: z.string({ message: "Email harus berupa teks" }).trim().optional(),
  activity: z.enum(LogActivities).optional(),
  date_from: zDate.optional(),
  date_to: zDate.optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(20).optional(),
});
export type QueryActivityLogDTO = z.infer<typeof QueryActivityLogSchema>;

export const ResponseActivityLogSchema = z.object({
  id: z.number().int(),
  email: z.string(),
  activity: z.enum(LogActivities),
  description: z.string(),
  created_at: zDate,
});
export type ResponseActivityLogDTO = z.infer<typeof ResponseActivityLogSchema>;

export const RequestActivityLogSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("olderThan"), days: z.number({ message: "days harus berupa angka" }).int().min(1, "days minimal 1") }),
  z.object({ mode: z.literal("all") }),
]);
export type RequestActivityLogDTO = z.input<typeof RequestActivityLogSchema>;

export const ParamActivityLogSchema = z.object({ jobId: z.string().min(1, "jobId wajib") });
export type ParamActivityLogDTO = z.infer<typeof ParamActivityLogSchema>;

export const ResponseActivityLogListSchema = z.object({
  items: z.array(ResponseActivityLogSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().positive(),
  query: QueryActivityLogSchema,
});
export type ResponseActivityLogListDTO = z.infer<typeof ResponseActivityLogListSchema>;

const activityLogReportColumns = z.enum(["id", "created_at", "activity", "email", "description"]);
const activityLogReportQuery = z.object({ search: QueryActivityLogSchema.shape.search, email: QueryActivityLogSchema.shape.email, activity: QueryActivityLogSchema.shape.activity, date_from: QueryActivityLogSchema.shape.date_from, date_to: QueryActivityLogSchema.shape.date_to, }).strict();
export const RequestActivityLogReportSchema = createReportRequestSchema(z.number().int().positive(), activityLogReportQuery, activityLogReportColumns);
export type RequestActivityLogReportDTO = z.input<typeof RequestActivityLogReportSchema>;
export const ResponseActivityLogReportSchema = ResponseTableReportSchema.superRefine((report, context) => {
    report.columns.forEach((column, index) => {
        if (!activityLogReportColumns.safeParse(column.key).success) context.addIssue({ code: "custom", path: ["columns", index, "key"], message: "Unknown ActivityLog report column" });
    });
});
export type ResponseActivityLogReportDTO = z.infer<typeof ResponseActivityLogReportSchema>;
