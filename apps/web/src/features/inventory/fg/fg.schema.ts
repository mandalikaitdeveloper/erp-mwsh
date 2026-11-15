import { ItemSkuSchema } from "@erp/shared/inventory/item/item.fields";
import {
  RequestFGSchema,
  RequestFGBulkForecastSchema,
  QueryFGSchema,
  ResponseFGSchema,
  type RequestFGDTO,
  type QueryFGDTO,
  type ResponseFGDTO,
} from "@erp/shared/inventory/fg/fg.schema";
import { z } from "zod";

export { RequestFGSchema, QueryFGSchema, ResponseFGSchema };
export type { RequestFGDTO, QueryFGDTO, ResponseFGDTO };

export const RequestFGSchemaForm = RequestFGSchema.extend({
  name: z
    .string()
    .trim()
    .min(1, "Nama produk minimal 1 karakter")
    .max(100, "Nama produk tidak boleh melebihi 100 karakter"),
  // IM1b: sku replaces code. The shared SKU rules stay; the form adds the no-space rule.
  sku: ItemSkuSchema.regex(/^\S+$/, "Gunakan '_' (underscore) untuk spasi"),
});

// Edit FG form values from the stored FG. Planning fields fall back to defaults when the
// response has no forecast_param.
// A legacy FG without a size loads an empty size, so the form asks for it on save.
export function toFGFormValues(fg: ResponseFGDTO): Omit<RequestFGDTO, "size"> & Partial<Pick<RequestFGDTO, "size">> {
  return {
    sku: fg.sku,
    name: fg.name,
    gender: fg.gender,
    status: fg.status,
    size: fg.size ?? undefined,
    category: fg.category,
    unit: fg.unit,
    description: fg.description ?? "",
    is_others: fg.is_others ?? false,
    z_value: fg.forecast_param?.z_value ?? 1.65,
    lead_time: fg.forecast_param?.lead_time ?? 30,
    distribution_percentage: fg.forecast_param?.distribution_percentage ?? 0,
    safety_percentage: fg.forecast_param?.safety_percentage ?? 0,
  };
}

export const FGBulkOthersFormSchema = RequestFGBulkForecastSchema.extend({
  is_others: z.enum(["KEEP", "ACTIVE", "INACTIVE"], { message: "Pilih nilai Others." }),
});

export const FG_EXPORT_COLUMN_KEYS = [
  "slug",
  "sku",
  "safety",
  "name",
  "category",
  "gender",
  "size",
  "uom",
  "distribution",
  "others",
  "zValue",
  "leadTime",
  "status",
  "updatedBy",
] as const;
export type FGExportColumnKey = (typeof FG_EXPORT_COLUMN_KEYS)[number];

export const FG_EXPORT_COLUMN_LABELS: Record<FGExportColumnKey, string> = {
  slug: "SLUG",
  sku: "SKU",
  safety: "SAFETY",
  name: "NAME",
  category: "CATEGORY",
  gender: "GENDER",
  size: "SIZE",
  uom: "UOM",
  distribution: "DISTRIBUTION",
  others: "OTHERS",
  zValue: "Z VALUE",
  leadTime: "LEAD TIME",
  status: "STATUS",
  updatedBy: "UPDATED BY",
};
