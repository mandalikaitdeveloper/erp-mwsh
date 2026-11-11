import {
  FG_CODE_SCHEMA,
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
  code: FG_CODE_SCHEMA.regex(/^\S+$/, "Gunakan '_' (underscore) untuk spasi"),
});

export const FGBulkOthersFormSchema = RequestFGBulkForecastSchema.extend({
  is_others: z.enum(["KEEP", "ACTIVE", "INACTIVE"], { message: "Pilih nilai Others." }),
});
export type FGBulkOthersFormValues = z.input<typeof FGBulkOthersFormSchema>;

export const FG_EXPORT_COLUMN_KEYS = [
  "slug",
  "code",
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
  code: "CODE",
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
