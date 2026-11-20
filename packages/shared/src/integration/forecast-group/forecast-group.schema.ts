import { z } from "zod";
import { zQueryNumber } from "../../lib/boundary.js";
import { FG_STATUS, FORECAST_ROLE } from "../../enums.js";

// Read-only forecast group sections for integration clients (DRP FG Grouping). No issuance figure,
// forecast percentage, warning, eligibility, version, deleted_at, or actor on the wire (BR5, AC7).
const INT32_MAX = 2147483647;
export const INTEGRATION_FORECAST_GROUP_PAGE_MAX_TAKE = 100;
export const INTEGRATION_FORECAST_GROUP_MEMBERS_MAX = 500;
export const FORECAST_GROUP_SECTION_KIND = ["GROUP", "UNGROUPED"] as const;

const rejectUnknownKey = (issue: { code: string }): string | undefined =>
  issue.code === "unrecognized_keys" ? "Parameter tidak dikenal" : undefined;

export const QueryIntegrationForecastGroupPageSchema = z.strictObject({
  page: zQueryNumber
    .pipe(z.number().int("Halaman harus bilangan bulat").min(1, "Halaman minimal 1").max(INT32_MAX, "Halaman terlalu besar"))
    .default(1),
  take: zQueryNumber
    .pipe(z.number().int("Jumlah data harus bilangan bulat")
      .min(1, "Jumlah data minimal 1")
      .max(INTEGRATION_FORECAST_GROUP_PAGE_MAX_TAKE, `Jumlah data maksimal ${INTEGRATION_FORECAST_GROUP_PAGE_MAX_TAKE}`))
    .default(25),
  search: z.string({ message: "Pencarian wajib berupa teks" }).trim()
    .max(100, "Pencarian maksimal 100 karakter")
    .transform((value) => (value === "" ? undefined : value))
    .optional(),
}, { error: rejectUnknownKey }).superRefine((query, ctx) => {
  if ((query.page - 1) * query.take > INT32_MAX) {
    ctx.addIssue({ code: "custom", path: ["page"], message: "Halaman melebihi batas data" });
  }
});
export type QueryIntegrationForecastGroupPageDTO = z.infer<typeof QueryIntegrationForecastGroupPageSchema>;

export const ResponseIntegrationForecastGroupMemberSchema = z.object({
  slug: z.string(),
  code: z.string(),
  name: z.string(),
  role: z.enum(FORECAST_ROLE).nullable(),
  status: z.enum(FG_STATUS),
}).strict();
export type ResponseIntegrationForecastGroupMemberDTO = z.infer<typeof ResponseIntegrationForecastGroupMemberSchema>;

// One section of the grouped table: a forecast group, or the UNGROUPED section (id and name null).
// member_count counts the members before the cap; members may be empty after the page budget (BR14).
export const ResponseIntegrationForecastGroupSectionSchema = z.object({
  kind: z.enum(FORECAST_GROUP_SECTION_KIND),
  id: z.uuid().nullable(),
  name: z.string().nullable(),
  member_count: z.number().int().min(0).max(INT32_MAX),
  members: z.array(ResponseIntegrationForecastGroupMemberSchema).max(INTEGRATION_FORECAST_GROUP_MEMBERS_MAX),
}).strict().superRefine((section, ctx) => {
  if (section.kind === "GROUP" && (section.id === null || section.name === null)) {
    ctx.addIssue({ code: "custom", path: ["id"], message: "GROUP section needs id and name" });
  }
  if (section.kind === "UNGROUPED" && (section.id !== null || section.name !== null)) {
    ctx.addIssue({ code: "custom", path: ["id"], message: "UNGROUPED section has null id and name" });
  }
  if (section.members.length > section.member_count) {
    ctx.addIssue({ code: "custom", path: ["members"], message: "members must not exceed member_count" });
  }
});
export type ResponseIntegrationForecastGroupSectionDTO = z.infer<typeof ResponseIntegrationForecastGroupSectionSchema>;

export const ResponseIntegrationForecastGroupPageSchema = z.object({
  items: z.array(ResponseIntegrationForecastGroupSectionSchema).max(INTEGRATION_FORECAST_GROUP_PAGE_MAX_TAKE),
  total: z.number().int().min(0).max(INT32_MAX),
  page: z.number().int().min(1).max(INT32_MAX),
  take: z.number().int().min(1).max(INTEGRATION_FORECAST_GROUP_PAGE_MAX_TAKE),
}).strict().superRefine((data, ctx) => {
  if (data.items.length > data.take) {
    ctx.addIssue({ code: "custom", path: ["items"], message: "items must not exceed take" });
  }
  if (data.items.length > data.total) {
    ctx.addIssue({ code: "custom", path: ["items"], message: "items must not exceed total" });
  }
});
export type ResponseIntegrationForecastGroupPageDTO = z.infer<typeof ResponseIntegrationForecastGroupPageSchema>;
