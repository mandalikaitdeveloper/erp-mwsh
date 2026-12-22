import { z } from "zod";
import { GENDER, ITEM_STATUS, ITEM_TYPE } from "../enums.js";
import { withListWindow, zDate, zListTake, zQueryBool, zQueryNumber } from "../lib/boundary.js";
import { startsWithSpreadsheetFormula } from "../lib/spreadsheet-formula.js";
import {
  PRODUCTION_RECIPE_MAX_LINES, ProductionRecipeDescriptionSchema, ProductionRecipeLineInputSchema, ProductionRecipeQuantitySchema,
} from "../production/recipe/recipe.schema.js";
import { createReportRequestSchema, ResponseTableReportSchema } from "../report/report.schema.js";
import { RequestForecastGroupAssignmentSchema, ResponseForecastGroupMembershipSchema } from "../forecast/settings/group.schema.js";
import { RequestItemSuppliersSchema, ResponseItemSupplierSchema } from "./item-supplier.schema.js";

export const ITEM_SKU_MAX_LENGTH = 100;
export const ITEM_BULK_STATUS_MAX_IDS = 500;
export const ITEM_VIEW = ["main", "discontinue", "trash"] as const;
export const ITEM_SORT_KEYS = ["sku", "name", "category", "status", "updated_at", "created_at"] as const;
// N7, N8, BR6: the report keys split by type. Order = the import column order (BR11).
// S2B BR1, BR10: the purchase keys come after the slice 1 keys; the supplier keys show the preferred row.
export const ITEM_FG_REPORT_COLUMN_KEYS = [
  "sku", "name", "category", "unit", "status", "size", "gender", "is_others",
  "plan_purchase", "special_test_required", "supplier_code", "supplier_name", "unit_price", "currency", "min_buy", "lead_time",
  "forecast_group",
] as const;
export const ITEM_RM_REPORT_COLUMN_KEYS = [
  "sku", "name", "category", "unit", "status", "min_stock", "is_others", "special_test_required",
  "supplier_code", "supplier_name", "unit_price", "currency", "min_buy", "lead_time",
] as const;
// BR5: the report keys of `ITEM_CSV_REQUIRED_COLUMNS` (`import/import.schema.ts`). A report always holds them.
export const ITEM_REQUIRED_REPORT_COLUMN_KEYS = {
  FG: ["sku", "name", "category", "unit", "size", "gender"],
  RM: ["sku", "name", "category", "unit"],
} as const;

// BR4: required, at most 100 characters, trimmed, no spreadsheet formula prefix.
// The guard runs before and after the trim: trim alone would hide a leading tab or CR.
// One refine checks the raw and the trimmed value, so a bad SKU gives one issue.
const SKU_FORMULA_MESSAGE = "SKU tidak boleh diawali ', =, +, -, @, tab, atau CR";
export const ItemSkuSchema = z.string()
  .refine((value) => !startsWithSpreadsheetFormula(value) && !startsWithSpreadsheetFormula(value.trim()), SKU_FORMULA_MESSAGE)
  .trim()
  .min(1, "SKU wajib diisi")
  .max(ITEM_SKU_MAX_LENGTH, `SKU tidak boleh lebih dari ${ITEM_SKU_MAX_LENGTH} karakter`);

export type ItemSkuDTO = z.infer<typeof ItemSkuSchema>;

const itemName =z.string().trim().min(1, "Nama item wajib diisi").max(255, "Nama item tidak boleh lebih dari 255 karakter");
const itemCategoryName = z.string().trim().min(1, "Kategori wajib diisi").max(100, "Kategori tidak boleh lebih dari 100 karakter");
const itemUnitName = z.string().trim().min(1, "Unit wajib diisi").max(100);
const itemStatus = z.enum(ITEM_STATUS);
const itemDescription = z.string().trim().max(2000).nullable().optional();
const itemVersion = z.number().int().min(1);
// Unit conversion (unit-conversion BR7, N3): create default null; edit omitted keeps the stored value, null clears it.
const itemUnitConversionId = z.number().int().positive().nullable().optional();

// Fields every item holds (BR5, BR6, N8). The type comes from the path, never from the body (BR1).
// The SKU is not here: it is a create field only (BR20).
const commonFields = {
  name: itemName,
  category: itemCategoryName,
  unit: itemUnitName,
  status: itemStatus.default("ACTIVE"),
  is_others: z.boolean().default(false),
  description: itemDescription,
  unit_conversion_id: itemUnitConversionId,
};

// BR6: an FG item holds a size and a gender; an RM item holds a min stock.
// `.strict()` refuses a field of the other type (AC2).
const fgFields = {
  size: z.number().int().positive("Ukuran harus lebih dari 0"),
  gender: z.enum(GENDER),
};
const rmFields = {
  min_stock: z.number().min(0, "Stok minimum tidak boleh negatif").nullable().optional(),
};

// qc special-test-required BR1: the flag "Wajib uji khusus". No default: the create service writes false, the edit
// keeps the stored value. The service refuses `true` on an FG item without plan_purchase (AB2).
const specialTestRequired = { special_test_required: z.boolean().optional() };

// BR1, BR2: an FG item holds the setting "Rencanakan Pembelian" (plan_purchase). An RM item never does:
// `.strict()` on the RM bodies refuses it (AC2). Both types hold optional supplier rows (BR2, BR3).
const PLAN_PURCHASE_OFF_MESSAGE = "Aktifkan Rencanakan Pembelian sebelum mengisi supplier";
const supplierFields = { suppliers: RequestItemSuppliersSchema.optional() };

// BR6: rows need the setting on. The create default (false) counts; the edit checks only a body
// that sends both fields: the service checks the stored value when the edit omits plan_purchase.
const needsPlanPurchase = (body: { plan_purchase?: boolean | undefined; suppliers?: unknown[] | undefined }): boolean =>
  (body.suppliers?.length ?? 0) === 0 || body.plan_purchase !== false;
const planPurchaseRefinement = { message: PLAN_PURCHASE_OFF_MESSAGE, path: ["suppliers"] };

// S8 BR6, BR12: an FG item holds its Forecast Group and forecast parameters (the old FG master held them). The ranges
// are the old FG ranges. The defaults of the create are the old FG defaults: z value 1.65, lead time 30, safety 0.
// An RM item never holds them: `.strict()` on the RM bodies refuses the fields (AC2).
const forecastZValue = z.number({ message: "Z value wajib berupa angka" }).positive("Z value harus lebih dari 0");
const forecastLeadTime = z.number({ message: "Lead time wajib berupa angka" }).int("Lead time harus bilangan bulat").min(0, "Lead time tidak boleh negatif");
const forecastSafetyPercentage = z.number({ message: "Persentase safety wajib berupa angka" })
  .min(0, "Persentase safety tidak boleh negatif").max(200, "Persentase safety maksimal 200");

export const FORECAST_Z_VALUE_DEFAULT = 1.65;
export const FORECAST_LEAD_TIME_DEFAULT = 30;
export const FORECAST_SAFETY_PERCENTAGE_DEFAULT = 0;

export const RequestItemForecastSchema = z.object({
  group: RequestForecastGroupAssignmentSchema.nullable(),
  z_value: forecastZValue.default(FORECAST_Z_VALUE_DEFAULT),
  lead_time: forecastLeadTime.default(FORECAST_LEAD_TIME_DEFAULT),
  safety_percentage: forecastSafetyPercentage.default(FORECAST_SAFETY_PERCENTAGE_DEFAULT),
}).strict();
export type RequestItemForecastDTO = z.input<typeof RequestItemForecastSchema>;

// Same shape as the `forecast_group_change` of the old FG master: `current` is the group the screen loaded, `next` the
// group to set. An absent `forecast_change` on the edit means no change.
export const RequestItemForecastChangeSchema = z.object({
  current: z.object({
    id: z.guid({ message: "Grup awal tidak valid" }),
    version: z.number({ message: "Versi grup wajib berupa angka" })
      .int("Versi grup harus bilangan bulat")
      .positive("Versi grup harus lebih dari 0"),
  }, { message: "Grup awal tidak valid; isi objek grup atau null" }).strict().nullable(),
  next: RequestForecastGroupAssignmentSchema.nullable(),
}, { message: "Perubahan grup tidak valid" }).strict().refine((value) => !value.current || !value.next
  || value.current.id !== value.next.id
  || value.current.version === value.next.version, {
  message: "Versi grup yang sama harus konsisten",
  path: ["next", "version"],
});
export type RequestItemForecastChangeDTO = z.input<typeof RequestItemForecastChangeSchema>;

export const RequestCreateRmItemSchema = z.object({ sku: ItemSkuSchema, ...commonFields, ...rmFields, ...specialTestRequired, ...supplierFields }).strict();
export type RequestCreateRmItemDTO = z.input<typeof RequestCreateRmItemSchema>;

// F2 BR51: an inline new RM item holds the four fields of the RM create form only. `.strict()` refuses suppliers,
// a conversion, Others, a status, and a min stock (AB25, S10).
export const RequestFgRecipeNewItemSchema = RequestCreateRmItemSchema.pick({ sku: true, name: true, category: true, unit: true }).strict();
export type RequestFgRecipeNewItemDTO = z.input<typeof RequestFgRecipeNewItemSchema>;

// F2 BR51: the line unit is the unit of the new item, so this line has no `unit_id` and no `component_item_id` (AC113).
export const RequestFgRecipeNewItemLineSchema = z.object({
  new_item: RequestFgRecipeNewItemSchema,
  quantity: ProductionRecipeQuantitySchema,
  use_size_calc: z.boolean().optional().default(false),
}).strict();
export type RequestFgRecipeNewItemLineDTO = z.input<typeof RequestFgRecipeNewItemLineSchema>;

// F2 BR27, BR50: the recipe of the FG item request replaces the description and all lines (BR9). It has no `version`:
// the item `version` of the edit covers it (BR53). The cross-field checks live in the Body schemas below (L397).
export const RequestFgRecipeSchema = z.object({
  description: ProductionRecipeDescriptionSchema,
  items: z.array(z.union([ProductionRecipeLineInputSchema, RequestFgRecipeNewItemLineSchema]), { message: "Item resep tidak boleh kosong" })
    .min(1, "Resep minimal punya 1 bahan baku")
    .max(PRODUCTION_RECIPE_MAX_LINES, `Resep maksimal ${PRODUCTION_RECIPE_MAX_LINES} bahan`),
}).strict();
export type RequestFgRecipeDTO = z.input<typeof RequestFgRecipeSchema>;

export const RequestCreateFgItemSchema = z.object({
  sku: ItemSkuSchema, ...commonFields, ...fgFields, plan_purchase: z.boolean().default(false), ...specialTestRequired, ...supplierFields, recipe: RequestFgRecipeSchema.optional(),
  // S8 BR12: without `forecast` the service writes the parameter row with the defaults (AC19b).
  forecast: RequestItemForecastSchema.optional(),
}).strict();
export type RequestCreateFgItemDTO = z.input<typeof RequestCreateFgItemSchema>;

// D12: the edit carries the version it read. BR20: the body has no `sku`; `.strict()` refuses it.
// plan_purchase has no default on the edit: an omitted field keeps the stored value.
export const RequestUpdateFgItemSchema = z.object({
  ...commonFields, ...fgFields, plan_purchase: z.boolean().optional(), ...specialTestRequired, ...supplierFields, recipe: RequestFgRecipeSchema.optional(), version: itemVersion,
  // S8 BR12: no default on the edit; an absent field keeps the stored value.
  forecast_change: RequestItemForecastChangeSchema.optional(),
  z_value: forecastZValue.optional(),
  lead_time: forecastLeadTime.optional(),
  safety_percentage: forecastSafetyPercentage.optional(),
}).strict();
export type RequestUpdateFgItemDTO = z.input<typeof RequestUpdateFgItemSchema>;

// F2 BR51, BR55: the checks that read more than one field. The base schemas stay plain objects, so the web form can
// extend them and override `recipe` (L397, FF02). A repeat answers at the path of the second line (AC112).
const RECIPE_NEW_LAUNCHING_MESSAGE = "Resep hanya untuk item berstatus Active atau Discontinue";
const refineFgRecipe = (
  body: { sku?: string; status?: string; recipe?: RequestFgRecipeDTO | undefined },
  ctx: z.RefinementCtx,
): void => {
  if (!body.recipe) return;
  if (body.status === "NEW_LAUNCHING") ctx.addIssue({ code: "custom", message: RECIPE_NEW_LAUNCHING_MESSAGE, path: ["recipe"] });
  const skus = new Set<string>(body.sku === undefined ? [] : [body.sku.trim()]);
  const names = new Set<string>();
  body.recipe.items.forEach((line, index) => {
    if (!("new_item" in line)) return;
    const sku = line.new_item.sku.trim();
    const name = line.new_item.name.trim().toLowerCase();
    if (skus.has(sku)) ctx.addIssue({ code: "custom", message: "SKU sudah dipakai di simpanan ini", path: ["recipe", "items", index, "new_item", "sku"] });
    if (names.has(name)) ctx.addIssue({ code: "custom", message: "Nama sudah dipakai di simpanan ini", path: ["recipe", "items", index, "new_item", "name"] });
    skus.add(sku);
    names.add(name);
  });
};

// The server validates with the Body schemas (BR6); the plain objects stay extendable for the web form (L212).
export const RequestCreateFgItemBodySchema = RequestCreateFgItemSchema.refine(needsPlanPurchase, planPurchaseRefinement).superRefine(refineFgRecipe);
export type RequestCreateFgItemBodyDTO = z.input<typeof RequestCreateFgItemBodySchema>;
export const RequestUpdateFgItemBodySchema = RequestUpdateFgItemSchema.refine(
  (body) => body.plan_purchase === undefined || needsPlanPurchase(body),
  planPurchaseRefinement,
).superRefine(refineFgRecipe);
export type RequestUpdateFgItemBodyDTO = z.input<typeof RequestUpdateFgItemBodySchema>;

export const RequestUpdateRmItemSchema = z.object({ ...commonFields, ...rmFields, ...specialTestRequired, ...supplierFields, version: itemVersion }).strict();
export type RequestUpdateRmItemDTO = z.input<typeof RequestUpdateRmItemSchema>;

export const ResponseItemSchema = z.object({
  id: z.guid(),
  sku: z.string(),
  type: z.enum(ITEM_TYPE),
  name: z.string(),
  category: z.object({ id: z.number().int(), slug: z.string(), name: z.string() }),
  unit: z.string(),
  status: itemStatus,
  description: z.string().nullable(),
  size: z.number().nullable(),
  gender: z.enum(GENDER).nullable(),
  min_stock: z.number().nullable(),
  is_others: z.boolean(),
  // Unit conversion (BR16): optional so the lock stays additive (L212, H06); the service fills it (T10).
  unit_conversion: z.object({ id: z.number().int(), name: z.string() }).nullable().optional(),
  // Purchase data (S2). Optional so the API compiles before the service fills them (N3, L212).
  // A reader treats an absent plan_purchase as false, suppliers as [], can_edit_suppliers as true.
  plan_purchase: z.boolean().optional(),
  // qc special-test-required BR1: optional so the lock stays additive (L212, H06); the service always sends it.
  special_test_required: z.boolean().optional(),
  suppliers: z.array(ResponseItemSupplierSchema).optional(),
  can_edit_suppliers: z.boolean().optional(),
  // Production recipe (BR36): the number of lines of the FG recipe, 0 without a recipe, null for an actor
  // without `production:recipe:read`. Optional so the lock stays additive (L212, H06); absent for RM items.
  recipe_line_count: z.number().int().min(0).nullable().optional(),
  // S8 BR12: the Forecast Group and the forecast parameters of an FG item. Optional so the lock stays additive
  // (L212, H06); absent for RM items.
  forecast: z.object({
    group: ResponseForecastGroupMembershipSchema.nullable(),
    z_value: z.number(),
    lead_time: z.number(),
    safety_percentage: z.number(),
  }).optional(),
  // S9a BR14, N2: the OPEN Prodev Projection that manages this FG item, null when none. Optional so the lock stays
  // additive (L212, H06); absent for RM items.
  prodev_projection: z.object({ id: z.guid(), name: z.string() }).nullable().optional(),
  version: z.number().int(),
  updated_by: z.string().nullable(),
  created_at: zDate,
  updated_at: zDate,
  deleted_at: zDate.nullable(),
}).refine((item) => item.type !== "RM" || item.forecast === undefined, {
  path: ["forecast"],
  message: "Item RM tidak memiliki parameter forecast",
});
export type ResponseItemDTO = z.infer<typeof ResponseItemSchema>;

// BR27: filters category, status, unit, Others; FG adds size and gender (the RM query refuses them).
const queryItemFields = {
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1),
  take: zListTake,
  view: z.enum(ITEM_VIEW).default("main"),
  // S22: the longest searched column is the SKU, 100 characters.
  search: z.string().trim().max(100).optional(),
  category_id: zQueryNumber.pipe(z.number().int().positive()).optional(),
  status: itemStatus.optional(),
  unit_id: zQueryNumber.pipe(z.number().int().positive()).optional(),
  is_others: zQueryBool.optional(),
  sortBy: z.enum(ITEM_SORT_KEYS).default("updated_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
};
// BR12: both types filter by one supplier slug (255 characters, the longest slug of the supplier master).
const queryItemSupplierFields = {
  supplier_slug: z.string().trim().max(255).optional(),
};
const queryFgItemFields = {
  // A size VALUE: `finish_good_sizes.size` is unique and the size lookup returns values without ids.
  size: zQueryNumber.pipe(z.number().int().min(1)).optional(),
  gender: z.enum(GENDER).optional(),
  // BR11: FG only. The RM query refuses it.
  plan_purchase: zQueryBool.optional(),
  // S8 BR12: FG only. A group id, or `none` for the FG items without a group.
  forecast_group_id: z.union([z.guid(), z.literal("none")]).optional(),
};

export const QueryItemSchema = withListWindow(z.object(queryItemFields), { defaultTake: 25 });
export type QueryItemDTO = z.input<typeof QueryItemSchema>;

export const QueryFgItemSchema = withListWindow(z.object({ ...queryItemFields, ...queryItemSupplierFields, ...queryFgItemFields }).strict(), { defaultTake: 25 });
export type QueryFgItemDTO = z.input<typeof QueryFgItemSchema>;

export const QueryRmItemSchema = withListWindow(z.object({ ...queryItemFields, ...queryItemSupplierFields }).strict(), { defaultTake: 25 });
export type QueryRmItemDTO = z.input<typeof QueryRmItemSchema>;

export const ParamItemSchema = z.object({ id: z.guid() });
export type ParamItemDTO = z.infer<typeof ParamItemSchema>;

// BR36, AC82: the Trash of an FG item may also delete its recipe. `version` is the item version the screen
// loaded; it is required with `delete_recipe` and refused without it. An RM item takes no query.
export const QueryTrashFgItemSchema = z.object({
  delete_recipe: zQueryBool.default(false),
  version: zQueryNumber.pipe(z.number().int().min(1)).optional(),
}).strict().superRefine((query, context) => {
  if (query.delete_recipe && query.version === undefined) {
    context.addIssue({ code: "custom", path: ["version"], message: "Versi wajib diisi saat resep ikut dihapus" });
  }
  if (!query.delete_recipe && query.version !== undefined) {
    context.addIssue({ code: "custom", path: ["version"], message: "Versi hanya dipakai saat resep ikut dihapus" });
  }
});
export type QueryTrashFgItemDTO = z.input<typeof QueryTrashFgItemSchema>;

export const BulkStatusItemSchema = z.object({
  ids: z.array(z.guid()).min(1).max(ITEM_BULK_STATUS_MAX_IDS)
    .refine((values) => new Set(values).size === values.length, "ID item harus unik"),
  status: itemStatus,
}).strict();
export type BulkStatusItemDTO = z.input<typeof BulkStatusItemSchema>;

// BR22: bulk Others on or off for up to 500 selected items of the screen's type.
export const BulkOthersItemSchema = z.object({
  ids: z.array(z.guid()).min(1).max(ITEM_BULK_STATUS_MAX_IDS)
    .refine((values) => new Set(values).size === values.length, "ID item harus unik"),
  is_others: z.boolean(),
}).strict();
export type BulkOthersItemDTO = z.input<typeof BulkOthersItemSchema>;

// BR10: bulk "Rencanakan Pembelian" on or off for up to 500 selected FG items.
export const BulkPlanPurchaseItemSchema = z.object({
  ids: z.array(z.guid()).min(1).max(ITEM_BULK_STATUS_MAX_IDS)
    .refine((values) => new Set(values).size === values.length, "ID item harus unik"),
  plan_purchase: z.boolean(),
}).strict();
export type BulkPlanPurchaseItemDTO = z.input<typeof BulkPlanPurchaseItemSchema>;

// Plan 1 N7: the response data of `DELETE /trash` and `PATCH /status` is the number of items changed.
// `DELETE /:id` and `PATCH /:id/restore` answer with `ResponseItemSchema`.
const itemChangedCount = z.object({ count: z.number().int().min(0) });

// BR13, N4: `skipped` counts the Trash items that Clean Trash keeps because they have issuance.
// Optional on the wire type so the lock stays additive for existing readers; T10 always sends it.
export const ResponseCleanTrashItemSchema = itemChangedCount.extend({ skipped: z.number().int().min(0).optional() });
export type ResponseCleanTrashItemDTO = z.infer<typeof ResponseCleanTrashItemSchema>;

export const ResponseBulkStatusItemSchema = itemChangedCount;
export type ResponseBulkStatusItemDTO = z.infer<typeof ResponseBulkStatusItemSchema>;

export const ResponseBulkOthersItemSchema = itemChangedCount;
export type ResponseBulkOthersItemDTO = z.infer<typeof ResponseBulkOthersItemSchema>;

export const ResponseBulkPlanPurchaseItemSchema = itemChangedCount;
export type ResponseBulkPlanPurchaseItemDTO = z.infer<typeof ResponseBulkPlanPurchaseItemSchema>;

// The report filters are the list filters without paging (BR27). FG adds size and gender.
const itemReportQueryFields = {
  view: queryItemFields.view,
  search: queryItemFields.search,
  category_id: queryItemFields.category_id,
  status: queryItemFields.status,
  unit_id: queryItemFields.unit_id,
  is_others: queryItemFields.is_others,
  // BR25, BR12: an export of "all results of the filter" holds what the list shows, supplier filter included.
  supplier_slug: queryItemSupplierFields.supplier_slug,
  sortBy: queryItemFields.sortBy,
  sortOrder: queryItemFields.sortOrder,
};
const itemReportQuery = z.object(itemReportQueryFields).strict();
const itemFgReportQuery = z.object({ ...itemReportQueryFields, ...queryFgItemFields }).strict();

const createItemReportResponseSchema = (keys: readonly [string, ...string[]]) => {
  const allowed = z.enum(keys);
  return ResponseTableReportSchema.superRefine((report, context) => {
    report.columns.forEach((column, index) => {
      if (!allowed.safeParse(column.key).success) {
        context.addIssue({ code: "custom", path: ["columns", index, "key"], message: "Unknown item report column" });
      }
    });
  });
};

export const RequestReportFgItemSchema = createReportRequestSchema(z.guid(), itemFgReportQuery, z.enum(ITEM_FG_REPORT_COLUMN_KEYS));
export type RequestReportFgItemDTO = z.input<typeof RequestReportFgItemSchema>;
export const RequestReportRmItemSchema = createReportRequestSchema(z.guid(), itemReportQuery, z.enum(ITEM_RM_REPORT_COLUMN_KEYS));
export type RequestReportRmItemDTO = z.input<typeof RequestReportRmItemSchema>;

export const ResponseReportFgItemSchema = createItemReportResponseSchema(ITEM_FG_REPORT_COLUMN_KEYS);
export type ResponseReportFgItemDTO = z.infer<typeof ResponseReportFgItemSchema>;
export const ResponseReportRmItemSchema = createItemReportResponseSchema(ITEM_RM_REPORT_COLUMN_KEYS);
export type ResponseReportRmItemDTO = z.infer<typeof ResponseReportRmItemSchema>;

// BR25: `POST /report/print` takes the same request and returns the same table report as the CSV report.
export const RequestPrintFgItemSchema = RequestReportFgItemSchema;
export type RequestPrintFgItemDTO = z.input<typeof RequestPrintFgItemSchema>;
export const RequestPrintRmItemSchema = RequestReportRmItemSchema;
export type RequestPrintRmItemDTO = z.input<typeof RequestPrintRmItemSchema>;

export const ResponsePrintFgItemSchema = ResponseReportFgItemSchema;
export type ResponsePrintFgItemDTO = z.infer<typeof ResponsePrintFgItemSchema>;
export const ResponsePrintRmItemSchema = ResponseReportRmItemSchema;
export type ResponsePrintRmItemDTO = z.infer<typeof ResponsePrintRmItemSchema>;
