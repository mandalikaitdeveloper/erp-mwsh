import { z } from "zod";
import { zDate } from "../lib/boundary.js";
import { ProdevProjectionStatusEnumSchema } from "../enums.js";
import {
  MAX_PRODEV_BOM_ITEMS, MAX_PRODEV_MEMBERS, prodevBomItemRequest, prodevBomItemResponse, prodevFgRef, prodevFgSlug,
  prodevListShape, prodevPageFields, prodevRole, prodevSalesMonth, prodevSearch, prodevVersion,
} from "./prodev.fields.js";

export const ParamProdevProjectionSchema = z.object({ id: z.guid("Proyeksi tidak valid") });
export type ParamProdevProjectionDTO = z.infer<typeof ParamProdevProjectionSchema>;

export const QueryProdevProjectionSchema = z.object({
  ...prodevPageFields,
  search: prodevSearch.optional(),
  status: ProdevProjectionStatusEnumSchema.optional(),
  sortBy: z.enum(["created_at", "launch"]).default("created_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
export type QueryProdevProjectionDTO = z.infer<typeof QueryProdevProjectionSchema>;

// A member never carries its role: the server resolves it from the FG (BR1, S10).
export const RequestProdevProjectionMemberSchema = z.object({
  fg_slug: prodevFgSlug,
  reference_fg_slug: prodevFgSlug,
  bom: z.array(prodevBomItemRequest, { message: "BOM wajib berupa daftar bahan" })
    .min(1, "BOM minimal punya 1 bahan baku")
    .max(MAX_PRODEV_BOM_ITEMS, "BOM maksimal 200 bahan baku per FG"),
}).strict();
export type RequestProdevProjectionMemberDTO = z.input<typeof RequestProdevProjectionMemberSchema>;

export const RequestProdevProjectionSchema = z.object({
  group_name: z.string().trim().min(1, "Nama grup wajib diisi").max(100, "Nama grup maksimal 100 karakter"),
  reference_group_id: z.guid("Grup referensi tidak valid"),
  launch_month: z.number().int().min(1, "Bulan launching 1-12").max(12, "Bulan launching 1-12"),
  launch_year: z.number().int().min(2000, "Tahun launching 2000-2100").max(2100, "Tahun launching 2000-2100"),
  horizon: z.number().int().min(1, "Horizon 1-12 bulan").max(12, "Horizon 1-12 bulan"),
  members: z.array(RequestProdevProjectionMemberSchema)
    .min(1, "Minimal 1 FG")
    .max(MAX_PRODEV_MEMBERS, "Maksimal 20 FG per Proyeksi"),
}).strict();
export type RequestProdevProjectionDTO = z.input<typeof RequestProdevProjectionSchema>;

export const RequestUpdateProdevProjectionSchema = RequestProdevProjectionSchema.extend({
  version: prodevVersion,
});
export type RequestUpdateProdevProjectionDTO = z.input<typeof RequestUpdateProdevProjectionSchema>;

export const ResponseProdevProjectionMemberSchema = z.object({
  ...prodevFgRef,
  role: prodevRole,
  reference_fg_slug: z.string(),
  reference_fg_code: z.string().nullable(),
  reference_fg_name: z.string(),
});
export type ResponseProdevProjectionMemberDTO = z.infer<typeof ResponseProdevProjectionMemberSchema>;

// One schema for the list item and the detail (H01). `members` is detail only.
export const ResponseProdevProjectionSchema = z.object({
  id: z.guid(),
  group_id: z.guid(),
  group_name: z.string(),
  reference_group_id: z.guid(),
  reference_group_name: z.string(),
  launch_month: z.number().int().min(1).max(12),
  launch_year: z.number().int(),
  horizon: z.number().int().min(1).max(12),
  status: ProdevProjectionStatusEnumSchema,
  version: prodevVersion,
  member_count: z.number().int().nonnegative(),
  work_order_count: z.number().int().nonnegative(),
  draft_work_order_count: z.number().int().nonnegative(),
  has_forecast: z.boolean(),
  finished_at: zDate.nullable(),
  finished_by: z.string().nullable(),
  created_by: z.string(),
  updated_by: z.string().nullable(),
  created_at: zDate,
  updated_at: zDate,
  members: z.array(ResponseProdevProjectionMemberSchema).optional(),
});
export type ResponseProdevProjectionDTO = z.infer<typeof ResponseProdevProjectionSchema>;

// The list endpoint returns PaginatedResponse<ResponseProdevProjectionDTO, QueryProdevProjectionDTO>.
export const ResponseListProdevProjectionSchema = z.object(prodevListShape(ResponseProdevProjectionSchema, QueryProdevProjectionSchema));
export type ResponseListProdevProjectionDTO = z.infer<typeof ResponseListProdevProjectionSchema>;

export const ResponseProdevProjectionDeleteSchema = z.object({ message: z.string() });
export type ResponseProdevProjectionDeleteDTO = z.infer<typeof ResponseProdevProjectionDeleteSchema>;

export const ResponseProdevSalesSchema = z.object({
  members: z.array(z.object({
    ...prodevFgRef,
    months: z.array(prodevSalesMonth).max(12),
  })),
});
export type ResponseProdevSalesDTO = z.infer<typeof ResponseProdevSalesSchema>;

export const ResponseProdevBomSchema = z.object({
  members: z.array(z.object({
    ...prodevFgRef,
    items: z.array(prodevBomItemResponse),
  })),
});
export type ResponseProdevBomDTO = z.infer<typeof ResponseProdevBomSchema>;
