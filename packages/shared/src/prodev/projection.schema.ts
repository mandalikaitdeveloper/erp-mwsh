import { z } from "zod";
import { zPaginated } from "../lib/paginated.js";
import { zDate, withListWindow } from "../lib/boundary.js";
import { GenderEnumSchema, ProdevProjectionStatusEnumSchema } from "../enums.js";
import {
  MAX_PRODEV_BOM_ITEMS, MAX_PRODEV_MEMBERS, prodevBomItemRequest, prodevBomItemResponse, prodevFgCode, prodevFgRef, prodevFgSlug,
  prodevGroupAbbreviation, prodevPageFields, prodevRole, prodevSalesMonth, prodevSearch, prodevVersion,
} from "./prodev.fields.js";

export const ParamProdevProjectionSchema = z.object({ id: z.guid("Proyeksi tidak valid") });
export type ParamProdevProjectionDTO = z.infer<typeof ParamProdevProjectionSchema>;

export const QueryProdevProjectionSchema = withListWindow(z.object({
  ...prodevPageFields,
  search: prodevSearch.optional(),
  status: ProdevProjectionStatusEnumSchema.optional(),
  sortBy: z.enum(["created_at", "launch"]).default("created_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
}));
export type QueryProdevProjectionDTO = z.infer<typeof QueryProdevProjectionSchema>;

const prodevMemberBom = z.array(prodevBomItemRequest, { message: "BOM wajib berupa daftar bahan" })
  .min(1, "BOM minimal punya 1 bahan baku")
  .max(MAX_PRODEV_BOM_ITEMS, "BOM maksimal 200 bahan baku per FG");

// A member never carries its role: the server resolves it from the FG (BR1, S10). An adopted FG is named by
// `fg_slug`; a new FG by `code` only, and the server copies every other attribute (BR23, AB15). No `fg_created` (AB19).
export const RequestProdevProjectionMemberSchema = z.union([
  z.object({
    fg_slug: prodevFgSlug,
    reference_fg_slug: prodevFgSlug,
    bom: prodevMemberBom,
  }).strict(),
  z.object({
    code: prodevFgCode,
    reference_fg_slug: prodevFgSlug,
    bom: prodevMemberBom,
  }).strict(),
]);
export type RequestProdevProjectionMemberDTO = z.input<typeof RequestProdevProjectionMemberSchema>;

// Group mode (BR1, BR25): a new group, or the adoption of a NEW_LAUNCHING group by its id. Both carry the step-1 gender (BR23).
export const RequestProdevProjectionGroupSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("NEW"),
    name: z.string().trim().min(1, "Nama grup wajib diisi").max(100, "Nama grup maksimal 100 karakter"),
    abbreviation: prodevGroupAbbreviation,
    gender: GenderEnumSchema,
  }).strict(),
  z.object({
    mode: z.literal("ADOPT"),
    group_id: z.guid("Grup tidak valid"),
    gender: GenderEnumSchema,
  }).strict(),
]);
export type RequestProdevProjectionGroupDTO = z.input<typeof RequestProdevProjectionGroupSchema>;

const requestProjectionShape = {
  group: RequestProdevProjectionGroupSchema,
  reference_group_id: z.guid("Grup referensi tidak valid"),
  launch_month: z.number().int().min(1, "Bulan launching 1-12").max(12, "Bulan launching 1-12"),
  launch_year: z.number().int().min(2000, "Tahun launching 2000-2100").max(2100, "Tahun launching 2000-2100"),
  horizon: z.number().int().min(1, "Horizon 1-12 bulan").max(12, "Horizon 1-12 bulan"),
  members: z.array(RequestProdevProjectionMemberSchema)
    .min(1, "Minimal 1 FG")
    .max(MAX_PRODEV_MEMBERS, "Maksimal 20 FG per Proyeksi"),
};

// Two new FG with one code: an issue on every row that shares it (BR24).
const refuseEqualCodes = (body: { members: RequestProdevProjectionMemberDTO[] }, ctx: z.RefinementCtx) => {
  const rows = new Map<string, number[]>();
  body.members.forEach((member, index) => {
    if (!("code" in member)) return;
    rows.set(member.code, [...(rows.get(member.code) ?? []), index]);
  });
  for (const indexes of rows.values()) {
    if (indexes.length < 2) continue;
    for (const index of indexes) ctx.addIssue({ code: "custom", path: ["members", index, "code"], message: "Kode FG sama dengan baris lain" });
  }
};

export const RequestProdevProjectionSchema = z.object(requestProjectionShape).strict().superRefine(refuseEqualCodes);
export type RequestProdevProjectionDTO = z.input<typeof RequestProdevProjectionSchema>;

export const RequestUpdateProdevProjectionSchema = z.object({ ...requestProjectionShape, version: prodevVersion })
  .strict()
  .superRefine(refuseEqualCodes);
export type RequestUpdateProdevProjectionDTO = z.input<typeof RequestUpdateProdevProjectionSchema>;

export const ResponseProdevProjectionMemberSchema = z.object({
  ...prodevFgRef,
  role: prodevRole,
  reference_fg_slug: z.string(),
  reference_fg_code: z.string().nullable(),
  reference_fg_name: z.string(),
  fg_created: z.boolean(),
});
export type ResponseProdevProjectionMemberDTO = z.infer<typeof ResponseProdevProjectionMemberSchema>;

// One schema for the list item and the detail (H01). `members`, `default_abbreviation`, and `gender` are detail only.
// `default_abbreviation`: the text after the first `-` in the lowest member code, null without a `-` (BR24).
// `gender`: the majority gender of the members; a tie is UNISEX (BR24).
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
  group_adopted: z.boolean(),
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
  default_abbreviation: z.string().nullable().optional(),
  gender: GenderEnumSchema.optional(),
});
export type ResponseProdevProjectionDTO = z.infer<typeof ResponseProdevProjectionSchema>;

// The list endpoint returns PaginatedResponse<ResponseProdevProjectionDTO, QueryProdevProjectionDTO>.
export const ResponseProdevProjectionListSchema = zPaginated(ResponseProdevProjectionSchema, QueryProdevProjectionSchema);
export type ResponseProdevProjectionListDTO = z.infer<typeof ResponseProdevProjectionListSchema>;
// Temporary alias until #537 T12.
export const ResponseListProdevProjectionSchema = ResponseProdevProjectionListSchema;
export type ResponseListProdevProjectionDTO = ResponseProdevProjectionListDTO;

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
