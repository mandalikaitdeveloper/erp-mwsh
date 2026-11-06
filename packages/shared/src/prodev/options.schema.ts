import { z } from "zod";
import {
  prodevBomItemResponse, prodevFgRef, prodevFgSlug, prodevListShape, prodevPageFields, prodevRole, prodevSalesMonth, prodevSearch,
} from "./prodev.fields.js";

// Step 2 input (BR1): the group name and the reference group go together, or neither is sent.
export const QueryProdevFgOptionSchema = z.object({
  ...prodevPageFields,
  search: prodevSearch.optional(),
  group_name: z.string().trim().min(1).max(100).optional(),
  reference_group_id: z.guid("Grup referensi tidak valid").optional(),
}).superRefine((query, ctx) => {
  if ((query.group_name === undefined) !== (query.reference_group_id === undefined)) {
    ctx.addIssue({ code: "custom", path: ["group_name"], message: "Nama grup dan grup referensi harus diisi bersama" });
  }
});
export type QueryProdevFgOptionDTO = z.infer<typeof QueryProdevFgOptionSchema>;

export const ResponseProdevFgOptionSchema = z.object({
  ...prodevFgRef,
  suggested_role: prodevRole,
});
export type ResponseProdevFgOptionDTO = z.infer<typeof ResponseProdevFgOptionSchema>;

// One row of step 2: a reference member with its matching FG, or none (BR1). `is_extra` marks another match of the same reference FG.
export const ResponseProdevFgOptionRowSchema = z.object({
  reference_fg_slug: z.string(),
  reference_fg_code: z.string().nullable(),
  reference_fg_name: z.string(),
  reference_role: prodevRole,
  fg: ResponseProdevFgOptionSchema.nullable(),
  is_extra: z.boolean(),
});
export type ResponseProdevFgOptionRowDTO = z.infer<typeof ResponseProdevFgOptionRowSchema>;

export const ResponseListProdevFgOptionSchema = z.object({
  ...prodevListShape(ResponseProdevFgOptionSchema, QueryProdevFgOptionSchema),
  // Only with group_name and reference_group_id.
  rows: z.array(ResponseProdevFgOptionRowSchema).optional(),
});
export type ResponseListProdevFgOptionDTO = z.infer<typeof ResponseListProdevFgOptionSchema>;

export const QueryProdevReferenceGroupSchema = z.object({
  ...prodevPageFields,
  search: prodevSearch.optional(),
});
export type QueryProdevReferenceGroupDTO = z.infer<typeof QueryProdevReferenceGroupSchema>;

export const ResponseProdevReferenceGroupSchema = z.object({
  id: z.guid(),
  name: z.string(),
  member_count: z.number().int().nonnegative(),
});
export type ResponseProdevReferenceGroupDTO = z.infer<typeof ResponseProdevReferenceGroupSchema>;

export const ResponseListProdevReferenceGroupSchema = z.object(prodevListShape(ResponseProdevReferenceGroupSchema, QueryProdevReferenceGroupSchema));
export type ResponseListProdevReferenceGroupDTO = z.infer<typeof ResponseListProdevReferenceGroupSchema>;

export const ParamProdevReferenceGroupSchema = z.object({ id: z.guid("Grup referensi tidak valid") });
export type ParamProdevReferenceGroupDTO = z.infer<typeof ParamProdevReferenceGroupSchema>;

export const QueryProdevReferenceMemberSchema = z.object({ ...prodevPageFields });
export type QueryProdevReferenceMemberDTO = z.infer<typeof QueryProdevReferenceMemberSchema>;

// Sales of the last `sales_history_months` closed months, for the step-1 preview (BR1).
export const ResponseProdevReferenceMemberSchema = z.object({
  ...prodevFgRef,
  role: prodevRole,
  status: z.enum(["ACTIVE", "FAVOURITE"]),
  sales: z.array(prodevSalesMonth).max(12),
});
export type ResponseProdevReferenceMemberDTO = z.infer<typeof ResponseProdevReferenceMemberSchema>;

export const ResponseListProdevReferenceMemberSchema = z.object(prodevListShape(ResponseProdevReferenceMemberSchema, QueryProdevReferenceMemberSchema));
export type ResponseListProdevReferenceMemberDTO = z.infer<typeof ResponseListProdevReferenceMemberSchema>;

export const ParamProdevReferenceBomSchema = z.object({ fg_slug: prodevFgSlug });
export type ParamProdevReferenceBomDTO = z.infer<typeof ParamProdevReferenceBomSchema>;

// A reference BOM over 200 lines is a 400 with the line count; nothing is cut (BR15).
export const ResponseProdevReferenceBomSchema = z.object({
  ...prodevFgRef,
  items: z.array(prodevBomItemResponse),
  item_count: z.number().int().nonnegative(),
});
export type ResponseProdevReferenceBomDTO = z.infer<typeof ResponseProdevReferenceBomSchema>;

export const QueryProdevRmOptionSchema = z.object({
  ...prodevPageFields,
  search: prodevSearch.optional(),
});
export type QueryProdevRmOptionDTO = z.infer<typeof QueryProdevRmOptionSchema>;

export const ResponseProdevRmOptionSchema = z.object({
  slug: z.string(),
  name: z.string(),
  barcode: z.string().nullable(),
  unit: z.string().nullable(),
});
export type ResponseProdevRmOptionDTO = z.infer<typeof ResponseProdevRmOptionSchema>;

export const ResponseListProdevRmOptionSchema = z.object(prodevListShape(ResponseProdevRmOptionSchema, QueryProdevRmOptionSchema));
export type ResponseListProdevRmOptionDTO = z.infer<typeof ResponseListProdevRmOptionSchema>;
