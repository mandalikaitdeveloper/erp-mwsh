import { createReportRequestSchema, ResponseTableReportSchema } from "../../../report/report.schema.js";
import { z } from "zod";
import { zDate, zQueryNumber } from "../../../lib/boundary.js";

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
  created_at: zDate,
});
export type ResponseIssuanceChannelDTO = z.infer<typeof ResponseIssuanceChannelSchema>;

export const QueryIssuanceChannelSchema = z.object({
  is_active: queryBool.optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(20).optional(),
}).strict();
export type QueryIssuanceChannelDTO = z.infer<typeof QueryIssuanceChannelSchema>;

export const ParamIssuanceChannelSchema = z.object({
  id: zQueryNumber.pipe(z.number().int().positive("ID harus positif")),
});
export type ParamIssuanceChannelDTO = z.infer<typeof ParamIssuanceChannelSchema>;

export const ISSUANCE_CHANNEL_REPORT_COLUMN_KEYS = ["code", "name", "is_active"] as const;
const channelReportColumn = z.enum(ISSUANCE_CHANNEL_REPORT_COLUMN_KEYS);
const channelReportQuery = z.object({ is_active: z.boolean().and(QueryIssuanceChannelSchema.shape.is_active).optional() }).strict();
export const RequestIssuanceChannelReportSchema = createReportRequestSchema(z.number().int().positive(), channelReportQuery, channelReportColumn);
export type RequestIssuanceChannelReportDTO = z.input<typeof RequestIssuanceChannelReportSchema>;
export const ResponseIssuanceChannelReportSchema = ResponseTableReportSchema.safeExtend({
  columns: z.array(z.object({ key: channelReportColumn, label: z.string().min(1).max(150) }).strict()).min(1),
}).superRefine((report, context) => {
  report.columns.forEach((column, index) => {
    if (!channelReportColumn.safeParse(column.key).success) context.addIssue({ code: "custom", path: ["columns", index, "key"], message: "Unknown channel report column" });
  });
});
export type ResponseIssuanceChannelReportDTO = z.infer<typeof ResponseIssuanceChannelReportSchema>;
