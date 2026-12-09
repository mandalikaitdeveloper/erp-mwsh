import { z } from "zod";
import {
  ForecastRoleEnumSchema,
  ForecastDiagnosticCodeEnumSchema,
  ForecastDiagnosticSeverityEnumSchema,
  FORECAST_ROLE,
} from "../../enums.js";
import { zDate, zListTake, zQueryNumber, withListWindow } from "../../lib/boundary.js";

// Same size as the integration page cap (INTEGRATION_FORECAST_GROUP_MEMBERS_MAX); the request side owns this one.
export const FORECAST_GROUP_MEMBERS_MAX = 500;

// A member percentage fits the Decimal(5,2) column of finish_good_forecast_params. Forecast
// Others already stores safety up to this value, so the group contract accepts it too.
export const FORECAST_MEMBER_PERCENTAGE_MAX = 999.99;
export const ForecastMemberPercentageSchema = z.number().min(0).max(FORECAST_MEMBER_PERCENTAGE_MAX);
export type ForecastMemberPercentageDTO = z.infer<typeof ForecastMemberPercentageSchema>;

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
}, { message: "Pilihan grup forecast tidak valid" }).strict();
export type RequestForecastGroupAssignmentDTO = z.input<typeof RequestForecastGroupAssignmentSchema>;

export const RequestForecastGroupMemberSchema = z
  .object({
    item_id: z.guid({ message: "Item FG tidak valid" }),
    role: ForecastRoleEnumSchema.nullable(),
    reference_distribution_percentage: ForecastMemberPercentageSchema.nullable(),
    distribution_percentage: ForecastMemberPercentageSchema,
    safety_percentage: ForecastMemberPercentageSchema,
  })
  .strict();
export type RequestForecastGroupMemberDTO = z.input<typeof RequestForecastGroupMemberSchema>;

const ResponseForecastGroupMemberSchema = z.object({
  item_id: z.guid(),
  sku: z.string().min(1),
  name: z.string(),
  role: ForecastRoleEnumSchema.nullable(),
  reference_distribution_percentage: ForecastMemberPercentageSchema.nullable(),
  distribution_percentage: ForecastMemberPercentageSchema,
  safety_percentage: ForecastMemberPercentageSchema,
  is_forecast_eligible: z.boolean(),
});
export type ResponseForecastGroupMemberDTO = z.infer<typeof ResponseForecastGroupMemberSchema>;

export const RequestForecastGroupSchema = z.object({
  name: z.string().trim().min(1).max(100),
  version: z.number().int().positive().optional(),
  members: z.array(RequestForecastGroupMemberSchema)
    .max(FORECAST_GROUP_MEMBERS_MAX, `Maksimal ${FORECAST_GROUP_MEMBERS_MAX} anggota per grup forecast`),
  reason: z.string().trim().max(500).optional(),
});
export type RequestForecastGroupDTO = z.input<typeof RequestForecastGroupSchema>;

export const ResponseForecastDiagnosticSchema = z.object({
  code: ForecastDiagnosticCodeEnumSchema,
  severity: ForecastDiagnosticSeverityEnumSchema,
  item_id: z.guid().optional(),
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

export const QueryForecastGroupSchema = withListWindow(z.object({
  search: z.string().trim().max(100).transform((value) => value || undefined).optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1),
  take: zListTake,
}));
export type QueryForecastGroupDTO = z.infer<typeof QueryForecastGroupSchema>;

export const ParamForecastGroupSchema = z.object({ id: z.guid() });
export type ParamForecastGroupDTO = z.infer<typeof ParamForecastGroupSchema>;
