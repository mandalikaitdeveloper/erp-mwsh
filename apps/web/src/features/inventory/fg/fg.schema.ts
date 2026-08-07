import { z } from "zod";
import {
    RequestFGSchema,
    QueryFGSchema,
    ResponseFGSchema,
    type RequestFGDTO,
    type QueryFGDTO,
    type ResponseFGDTO,
} from "@erp/shared/inventory/fg/fg.schema";

export { RequestFGSchema, QueryFGSchema, ResponseFGSchema };
export type { RequestFGDTO, QueryFGDTO, ResponseFGDTO };

export const RequestFGSchemaForm = RequestFGSchema.extend({
    name: z.string().trim().min(5, "Nama produk minimal 5 karakter").max(100, "Nama produk tidak boleh melebihi 100 karakter"),
    code: z.string().trim().max(100, "Kode produk tidak boleh lebih dari 100 karakter").regex(/^\S+$/, "Gunakan '_' (underscore) untuk spasi"),
});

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
