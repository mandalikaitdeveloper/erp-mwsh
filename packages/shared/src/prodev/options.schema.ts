import { z } from "zod";
import { zPaginated } from "../lib/paginated.js";
import { withListWindow } from "../lib/boundary.js";
import { ForecastRoleEnumSchema, GenderEnumSchema } from "../enums.js";
import {
  prodevBomItemResponse, prodevFgCode, prodevFgRef, prodevFgSlug, prodevGroupAbbreviation, prodevPageFields,
  prodevRole, prodevSalesMonth, prodevSearch,
} from "./prodev.fields.js";

// Step 2 input (BR1, BR24): the reference group and the code abbreviation; `adopt_group_id` adds the adoption of a group (BR25).
export const QueryProdevFgOptionSchema = withListWindow(z.object({
  ...prodevPageFields,
  search: prodevSearch.optional(),
  reference_group_id: z.guid("Grup referensi tidak valid"),
  abbreviation: prodevGroupAbbreviation,
  adopt_group_id: z.guid("Grup tidak valid").optional(),
}));
export type QueryProdevFgOptionDTO = z.infer<typeof QueryProdevFgOptionSchema>;

export const ResponseProdevFgOptionSchema = z.object({
  ...prodevFgRef,
  suggested_role: prodevRole,
});
export type ResponseProdevFgOptionDTO = z.infer<typeof ResponseProdevFgOptionSchema>;

// One row of step 2 (BR1). `NEW_FG`: a reference member that offers a new FG; its reference fields are set, `fg` is null,
// and `suggested_code` holds the code (BR24). `ADOPTED`: an FG of the adopted group; the reference fields are null only
// when no reference member has its role (BR2, AC29). `is_extra` marks another FG of a role that already has a row.
export const ResponseProdevFgOptionRowSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("NEW_FG"),
    reference_fg_slug: z.string(),
    reference_fg_code: z.string().nullable(),
    reference_fg_name: z.string(),
    reference_role: ForecastRoleEnumSchema,
    fg: z.null(),
    suggested_code: prodevFgCode,
    is_extra: z.boolean(),
  }),
  z.object({
    kind: z.literal("ADOPTED"),
    reference_fg_slug: z.string().nullable(),
    reference_fg_code: z.string().nullable(),
    reference_fg_name: z.string().nullable(),
    reference_role: prodevRole,
    fg: ResponseProdevFgOptionSchema,
    suggested_code: z.null(),
    is_extra: z.boolean(),
  }),
]);
export type ResponseProdevFgOptionRowDTO = z.infer<typeof ResponseProdevFgOptionRowSchema>;

export const ResponseProdevFgOptionListSchema = zPaginated(ResponseProdevFgOptionRowSchema, QueryProdevFgOptionSchema);
export type ResponseProdevFgOptionListDTO = z.infer<typeof ResponseProdevFgOptionListSchema>;
// Temporary alias until #537 T12.
export const ResponseListProdevFgOptionSchema = ResponseProdevFgOptionListSchema;
export type ResponseListProdevFgOptionDTO = ResponseProdevFgOptionListDTO;

export const QueryProdevAdoptableGroupSchema = withListWindow(z.object({
  ...prodevPageFields,
  search: prodevSearch.optional(),
}));
export type QueryProdevAdoptableGroupDTO = z.infer<typeof QueryProdevAdoptableGroupSchema>;

// `default_abbreviation`: the text after the first `-` in the lowest FG code of the group; null when that code has no `-` (BR24).
export const ResponseProdevAdoptableGroupSchema = z.object({
  id: z.guid(),
  name: z.string(),
  member_count: z.number().int().nonnegative(),
  default_abbreviation: z.string().nullable(),
});
export type ResponseProdevAdoptableGroupDTO = z.infer<typeof ResponseProdevAdoptableGroupSchema>;

export const ResponseProdevAdoptableGroupListSchema = zPaginated(ResponseProdevAdoptableGroupSchema, QueryProdevAdoptableGroupSchema);
export type ResponseProdevAdoptableGroupListDTO = z.infer<typeof ResponseProdevAdoptableGroupListSchema>;
// Temporary alias until #537 T12.
export const ResponseListProdevAdoptableGroupSchema = ResponseProdevAdoptableGroupListSchema;
export type ResponseListProdevAdoptableGroupDTO = ResponseProdevAdoptableGroupListDTO;

export const QueryProdevReferenceGroupSchema = withListWindow(z.object({
  ...prodevPageFields,
  search: prodevSearch.optional(),
}));
export type QueryProdevReferenceGroupDTO = z.infer<typeof QueryProdevReferenceGroupSchema>;

export const ResponseProdevReferenceGroupSchema = z.object({
  id: z.guid(),
  name: z.string(),
  member_count: z.number().int().nonnegative(),
});
export type ResponseProdevReferenceGroupDTO = z.infer<typeof ResponseProdevReferenceGroupSchema>;

export const ResponseProdevReferenceGroupListSchema = zPaginated(ResponseProdevReferenceGroupSchema, QueryProdevReferenceGroupSchema);
export type ResponseProdevReferenceGroupListDTO = z.infer<typeof ResponseProdevReferenceGroupListSchema>;
// Temporary alias until #537 T12.
export const ResponseListProdevReferenceGroupSchema = ResponseProdevReferenceGroupListSchema;
export type ResponseListProdevReferenceGroupDTO = ResponseProdevReferenceGroupListDTO;

export const ParamProdevReferenceGroupSchema = z.object({ id: z.guid("Grup referensi tidak valid") });
export type ParamProdevReferenceGroupDTO = z.infer<typeof ParamProdevReferenceGroupSchema>;

export const QueryProdevReferenceMemberSchema = withListWindow(z.object({ ...prodevPageFields }));
export type QueryProdevReferenceMemberDTO = z.infer<typeof QueryProdevReferenceMemberSchema>;

// Sales of the last `sales_history_months` closed months, for the step-1 preview (BR1). `gender` feeds the default gender (BR24).
export const ResponseProdevReferenceMemberSchema = z.object({
  ...prodevFgRef,
  role: prodevRole,
  status: z.enum(["ACTIVE", "FAVOURITE"]),
  gender: GenderEnumSchema,
  sales: z.array(prodevSalesMonth).max(12),
});
export type ResponseProdevReferenceMemberDTO = z.infer<typeof ResponseProdevReferenceMemberSchema>;

export const ResponseProdevReferenceMemberListSchema = zPaginated(ResponseProdevReferenceMemberSchema, QueryProdevReferenceMemberSchema);
export type ResponseProdevReferenceMemberListDTO = z.infer<typeof ResponseProdevReferenceMemberListSchema>;
// Temporary alias until #537 T12.
export const ResponseListProdevReferenceMemberSchema = ResponseProdevReferenceMemberListSchema;
export type ResponseListProdevReferenceMemberDTO = ResponseProdevReferenceMemberListDTO;

export const ParamProdevReferenceBomSchema = z.object({ fg_slug: prodevFgSlug });
export type ParamProdevReferenceBomDTO = z.infer<typeof ParamProdevReferenceBomSchema>;

// A reference BOM over 200 lines is a 400 with the line count; nothing is cut (BR15).
export const ResponseProdevReferenceBomSchema = z.object({
  ...prodevFgRef,
  items: z.array(prodevBomItemResponse),
  item_count: z.number().int().nonnegative(),
});
export type ResponseProdevReferenceBomDTO = z.infer<typeof ResponseProdevReferenceBomSchema>;

export const QueryProdevRmOptionSchema = withListWindow(z.object({
  ...prodevPageFields,
  search: prodevSearch.optional(),
}));
export type QueryProdevRmOptionDTO = z.infer<typeof QueryProdevRmOptionSchema>;

export const ResponseProdevRmOptionSchema = z.object({
  slug: z.string(),
  name: z.string(),
  barcode: z.string().nullable(),
  unit: z.string().nullable(),
});
export type ResponseProdevRmOptionDTO = z.infer<typeof ResponseProdevRmOptionSchema>;

export const ResponseProdevRmOptionListSchema = zPaginated(ResponseProdevRmOptionSchema, QueryProdevRmOptionSchema);
export type ResponseProdevRmOptionListDTO = z.infer<typeof ResponseProdevRmOptionListSchema>;
// Temporary alias until #537 T12.
export const ResponseListProdevRmOptionSchema = ResponseProdevRmOptionListSchema;
export type ResponseListProdevRmOptionDTO = ResponseProdevRmOptionListDTO;
