import { z } from "zod";
import { zPaginated } from "../lib/paginated.js";
import { withListWindow } from "../lib/boundary.js";
import { ForecastRoleEnumSchema, GenderEnumSchema } from "../enums.js";
import { ResponseProductionRecipeLookupItemSchema } from "../production/recipe/recipe.schema.js";
import {
  prodevBomItemResponse, prodevGroupAbbreviation, prodevItemId, prodevItemRef, prodevPageFields,
  prodevRole, prodevSalesMonth, prodevSearch, prodevSku,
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
  ...prodevItemRef,
  suggested_role: prodevRole,
});
export type ResponseProdevFgOptionDTO = z.infer<typeof ResponseProdevFgOptionSchema>;

// One row of step 2 (BR1). `NEW_FG`: a reference item that offers a new FG item; its reference fields are set, `fg` is
// null, and `suggested_sku` holds the SKU (S9a BR4). `reference_size` feeds the copied-data preview; optional so the lock
// stays additive for the API (L212, N2). `ADOPTED`: an FG item of the adopted group; the reference fields are null only
// when no reference member has its role (BR2). `is_extra` marks another FG item of a role that already has a row.
export const ResponseProdevFgOptionRowSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("NEW_FG"),
    reference_item_id: z.guid(),
    reference_sku: z.string(),
    reference_name: z.string(),
    reference_role: ForecastRoleEnumSchema,
    reference_size: z.number().int().positive().nullable().optional(),
    fg: z.null(),
    suggested_sku: prodevSku,
    is_extra: z.boolean(),
  }),
  z.object({
    kind: z.literal("ADOPTED"),
    reference_item_id: z.guid().nullable(),
    reference_sku: z.string().nullable(),
    reference_name: z.string().nullable(),
    reference_role: prodevRole,
    fg: ResponseProdevFgOptionSchema,
    suggested_sku: z.null(),
    is_extra: z.boolean(),
  }),
]);
export type ResponseProdevFgOptionRowDTO = z.infer<typeof ResponseProdevFgOptionRowSchema>;

export const ResponseProdevFgOptionListSchema = zPaginated(ResponseProdevFgOptionRowSchema, QueryProdevFgOptionSchema);
export type ResponseProdevFgOptionListDTO = z.infer<typeof ResponseProdevFgOptionListSchema>;

export const QueryProdevAdoptableGroupSchema = withListWindow(z.object({
  ...prodevPageFields,
  search: prodevSearch.optional(),
}));
export type QueryProdevAdoptableGroupDTO = z.infer<typeof QueryProdevAdoptableGroupSchema>;

// `default_abbreviation`: the text after the first `-` in the lowest member SKU of the group; null when that SKU has no `-` (BR4).
export const ResponseProdevAdoptableGroupSchema = z.object({
  id: z.guid(),
  name: z.string(),
  member_count: z.number().int().nonnegative(),
  default_abbreviation: z.string().nullable(),
});
export type ResponseProdevAdoptableGroupDTO = z.infer<typeof ResponseProdevAdoptableGroupSchema>;

export const ResponseProdevAdoptableGroupListSchema = zPaginated(ResponseProdevAdoptableGroupSchema, QueryProdevAdoptableGroupSchema);
export type ResponseProdevAdoptableGroupListDTO = z.infer<typeof ResponseProdevAdoptableGroupListSchema>;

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

export const ParamProdevReferenceGroupSchema = z.object({ id: z.guid("Grup referensi tidak valid") });
export type ParamProdevReferenceGroupDTO = z.infer<typeof ParamProdevReferenceGroupSchema>;

export const QueryProdevReferenceMemberSchema = withListWindow(z.object({ ...prodevPageFields }));
export type QueryProdevReferenceMemberDTO = z.infer<typeof QueryProdevReferenceMemberSchema>;

// Item issuance of the last `sales_history_months` closed months, for the step-1 preview (S9a BR6). `gender` feeds the
// Step 1 default gender (BR3). A reference member is an ACTIVE FG item (BR2, ID1). `size` is optional for the additive lock (N2).
export const ResponseProdevReferenceMemberSchema = z.object({
  ...prodevItemRef,
  role: prodevRole,
  status: z.literal("ACTIVE"),
  gender: GenderEnumSchema,
  size: z.number().int().positive().nullable().optional(),
  sales: z.array(prodevSalesMonth).max(12),
});
export type ResponseProdevReferenceMemberDTO = z.infer<typeof ResponseProdevReferenceMemberSchema>;

export const ResponseProdevReferenceMemberListSchema = zPaginated(ResponseProdevReferenceMemberSchema, QueryProdevReferenceMemberSchema);
export type ResponseProdevReferenceMemberListDTO = z.infer<typeof ResponseProdevReferenceMemberListSchema>;

// `GET /reference-items/:item_id/recipe` (renamed from `/reference-fg/:fg_slug/bom`).
export const ParamProdevReferenceRecipeSchema = z.object({ item_id: prodevItemId });
export type ParamProdevReferenceRecipeDTO = z.infer<typeof ParamProdevReferenceRecipeSchema>;

// A reference recipe over 100 lines is a 400 with the line count; nothing is cut (BR7, ID7).
export const ResponseProdevReferenceRecipeSchema = z.object({
  ...prodevItemRef,
  items: z.array(prodevBomItemResponse),
  item_count: z.number().int().nonnegative(),
});
export type ResponseProdevReferenceRecipeDTO = z.infer<typeof ResponseProdevReferenceRecipeSchema>;

// `GET /component-options` (renamed from `/rm-options`): the items the item recipe accepts as a component.
export const QueryProdevComponentOptionSchema = withListWindow(z.object({
  ...prodevPageFields,
  search: prodevSearch.optional(),
}));
export type QueryProdevComponentOptionDTO = z.infer<typeof QueryProdevComponentOptionSchema>;

export const ResponseProdevComponentOptionSchema = ResponseProductionRecipeLookupItemSchema;
export type ResponseProdevComponentOptionDTO = z.infer<typeof ResponseProdevComponentOptionSchema>;

export const ResponseProdevComponentOptionListSchema = zPaginated(ResponseProdevComponentOptionSchema, QueryProdevComponentOptionSchema);
export type ResponseProdevComponentOptionListDTO = z.infer<typeof ResponseProdevComponentOptionListSchema>;
