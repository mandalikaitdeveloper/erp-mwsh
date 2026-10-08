import { createReportRequestSchema, ResponseTableReportSchema } from "../../report/report.schema.js";
import { z } from "zod";
import {
  ForecastRoleEnumSchema,
  ForecastDiagnosticCodeEnumSchema,
  ForecastDiagnosticSeverityEnumSchema,
  FORECAST_ROLE,
} from "../../enums.js";
import { zDate, zQueryNumber } from "../../lib/boundary.js";

export const ResponseForecastGroupMembershipSchema = z
  .object({
    id: z.guid(),
    name: z.string().trim().min(1).max(100),
    role: ForecastRoleEnumSchema.nullable(),
  })
  .strict();
export type ResponseForecastGroupMembershipDTO = z.infer<
  typeof ResponseForecastGroupMembershipSchema
>;

export const RequestForecastGroupAssignmentSchema = z.object({
  id: z.guid({ message: "Grup forecast tidak valid" }),
  version: z.number({ message: "Versi grup wajib berupa angka" })
    .int("Versi grup harus bilangan bulat").positive("Versi grup harus lebih dari 0"),
  role: z.enum(FORECAST_ROLE, { message: "Peran forecast tidak valid" }).nullable(),
  mirror_source_fg_slug: z.string({ message: "Sumber mirror wajib berupa teks" }).trim()
    .min(1, "Sumber mirror wajib diisi").max(150, "Sumber mirror maksimal 150 karakter").nullable(),
}, { message: "Pilihan grup forecast tidak valid" }).strict().refine((value) => value.role === "VIAL" || value.mirror_source_fg_slug === null, {
  message: "Sumber mirror hanya berlaku untuk peran Vial",
  path: ["mirror_source_fg_slug"],
});
export type RequestForecastGroupAssignmentDTO = z.input<typeof RequestForecastGroupAssignmentSchema>;

export const RequestForecastGroupMemberSchema = z
  .object({
    fg_slug: z.string().trim().min(1).max(150),
    role: ForecastRoleEnumSchema.nullable(),
    mirror_source_fg_slug: z.string().trim().min(1).max(150).nullable(),
    reference_distribution_percentage: z.number().min(0).max(200).nullable(),
    distribution_percentage: z.number().min(0).max(200),
    safety_percentage: z.number().min(0).max(200),
  })
  .strict();
export type RequestForecastGroupMemberDTO = z.input<typeof RequestForecastGroupMemberSchema>;

const ResponseForecastGroupMemberSchema = z.object({
  fg_slug: z.string().min(1).max(150),
  fg_code: z.string().nullable(),
  fg_name: z.string(),
  role: ForecastRoleEnumSchema.nullable(),
  mirror_source_fg_slug: z.string().min(1).max(150).nullable(),
  reference_distribution_percentage: z.number().min(0).max(200).nullable(),
  distribution_percentage: z.number().min(0).max(200),
  safety_percentage: z.number().min(0).max(200),
  is_forecast_eligible: z.boolean(),
});
export type ResponseForecastGroupMemberDTO = z.infer<typeof ResponseForecastGroupMemberSchema>;

export const RequestForecastGroupSchema = z.object({
  name: z.string().trim().min(1).max(100),
  version: z.number().int().positive().optional(),
  members: z.array(RequestForecastGroupMemberSchema),
  reason: z.string().trim().max(500).optional(),
});
export type RequestForecastGroupDTO = z.input<typeof RequestForecastGroupSchema>;

export const ResponseForecastDiagnosticSchema = z.object({
  code: ForecastDiagnosticCodeEnumSchema,
  severity: ForecastDiagnosticSeverityEnumSchema,
  fg_slug: z.string().min(1).max(150).optional(),
  field: z.string().min(1).optional(),
  details: z.string(),
});
export type ResponseForecastDiagnosticDTO = z.infer<typeof ResponseForecastDiagnosticSchema>;

const ResponseForecastGroupTotalsSchema = z.object({
  edar: z.number(),
  acuan: z.number(),
});
export const ResponseForecastGroupSummarySchema = z.object({
  id: z.guid(),
  name: z.string(),
  version: z.number().int().positive(),
  member_count: z.number().int().nonnegative(),
  warning_count: z.number().int().nonnegative(),
  totals: ResponseForecastGroupTotalsSchema,
  updated_at: zDate,
});
export type ResponseForecastGroupSummaryDTO = z.infer<typeof ResponseForecastGroupSummarySchema>;

export const ResponseForecastGroupSchema = z.object({
  id: z.guid(),
  name: z.string(),
  version: z.number().int().positive(),
  members: z.array(ResponseForecastGroupMemberSchema),
  diagnostics: z.array(ResponseForecastDiagnosticSchema),
  totals: ResponseForecastGroupTotalsSchema,
  created_at: zDate,
  updated_at: zDate,
});
export type ResponseForecastGroupDTO = z.infer<typeof ResponseForecastGroupSchema>;

export const QueryForecastGroupSchema = z.object({
  search: z.string().trim().max(100).transform((value) => value || undefined).optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1),
  take: zQueryNumber.pipe(z.number().int().min(1).max(100)).default(25),
});
export type QueryForecastGroupDTO = z.infer<typeof QueryForecastGroupSchema>;

export const ParamForecastGroupSchema = z.object({ id: z.guid() });
export type ParamForecastGroupDTO = z.infer<typeof ParamForecastGroupSchema>;

export const FORECAST_GROUP_REPORT_COLUMN_KEYS = ["name", "version", "member_count", "warning_count", "edar", "acuan", "updated_at"] as const;
const groupReportColumn = z.enum(FORECAST_GROUP_REPORT_COLUMN_KEYS);
const groupReportQuery = z.object({ search: QueryForecastGroupSchema.shape.search }).strict();
export const RequestForecastGroupReportSchema = createReportRequestSchema(z.guid(), groupReportQuery, groupReportColumn);
export type RequestForecastGroupReportDTO = z.input<typeof RequestForecastGroupReportSchema>;
export const ResponseForecastGroupReportSchema = ResponseTableReportSchema.safeExtend({
  columns: z.array(z.object({ key: groupReportColumn, label: z.string().min(1).max(150) }).strict()).min(1),
});
export type ResponseForecastGroupReportDTO = z.infer<typeof ResponseForecastGroupReportSchema>;
