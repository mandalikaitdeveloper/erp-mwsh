import { z } from "zod";
import { zDate, zQueryBool, zQueryNumber } from "../../lib/boundary.js";
import { ItemSkuSchema } from "../../inventory/item/item.fields.js";
import { RequestItemSuppliersSchema, ResponseItemSuppliersSchema } from "../../inventory/item/item.schema.js";

// General items (IM24, IM27): items without a role, in the Purchase menu "Barang Umum", with the keys
// inventory:item:read|write|delete. Base path /api/app/purchase/general-items.

// IM27: a general item is ACTIVE or DISCONTINUE, never NEW_LAUNCHING.
export const GENERAL_ITEM_STATUS = ["ACTIVE", "DISCONTINUE"] as const;
const generalItemStatus = z.enum(GENERAL_ITEM_STATUS, { error: "Status harus ACTIVE atau DISCONTINUE" });

export const RequestGeneralItemSchema = z.object({
  sku: ItemSkuSchema,
  name: z.string({ message: "Nama wajib berupa teks" }).trim()
    .min(1, "Nama wajib diisi").max(255, "Nama maksimal 255 karakter"),
  unit: z.string({ message: "Satuan wajib berupa teks" }).trim()
    .min(1, "Satuan wajib diisi").max(100, "Satuan maksimal 100 karakter"),
  category: z.string({ message: "Kategori wajib berupa teks" }).trim()
    .max(255, "Kategori maksimal 255 karakter").nullable().optional(),
  status: generalItemStatus.default("ACTIVE"),
}).strict();
export type RequestGeneralItemDTO = z.input<typeof RequestGeneralItemSchema>;

// PATCH /status/:slug (IM5: inventory:item:write).
export const RequestGeneralItemStatusSchema = z.object({
  status: generalItemStatus,
}).strict();
export type RequestGeneralItemStatusDTO = z.input<typeof RequestGeneralItemStatusSchema>;

// GET/PUT /:slug/suppliers (IM26): the body reuses the RM supplier rows.
export const RequestGeneralItemSuppliersSchema = RequestItemSuppliersSchema;
export type RequestGeneralItemSuppliersDTO = z.input<typeof RequestGeneralItemSuppliersSchema>;
export const ResponseGeneralItemSuppliersSchema = ResponseItemSuppliersSchema;
export type ResponseGeneralItemSuppliersDTO = z.infer<typeof ResponseGeneralItemSuppliersSchema>;

export const ResponseGeneralItemSchema = z.object({
  slug: z.string(),
  sku: z.string(),
  name: z.string(),
  status: generalItemStatus,
  unit: z.string().nullable(),
  category: z.object({ slug: z.string(), name: z.string() }).nullable(),
  updated_by: z.string().nullable(),
  created_at: zDate,
  updated_at: zDate,
  deleted_at: zDate.nullable(),
});
export type ResponseGeneralItemDTO = z.infer<typeof ResponseGeneralItemSchema>;

export const GENERAL_ITEM_SORT_KEYS = ["sku", "name", "created_at", "updated_at"] as const;

// Paged list, 25 per page (ui.md "Barang Umum", decided 2026-11-15).
export const QueryGeneralItemSchema = z.object({
  search: z.string().trim().max(100, "Pencarian maksimal 100 karakter").transform((value) => value || undefined).optional(),
  status: generalItemStatus.optional(),
  category_slug: z.string().trim().min(1).max(255).optional(),
  trash: zQueryBool.default(false),
  page: zQueryNumber.pipe(z.number().int().min(1, "Halaman minimal 1")).default(1),
  take: zQueryNumber.pipe(z.number().int().min(1).max(100, "Jumlah per halaman maksimal 100")).default(25),
  sortBy: z.enum(GENERAL_ITEM_SORT_KEYS, { error: "Kolom urut tidak valid" }).default("updated_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
export type QueryGeneralItemDTO = z.infer<typeof QueryGeneralItemSchema>;

export const ParamGeneralItemSchema = z.object({
  slug: z.string().trim().min(1, "Slug barang tidak valid").max(255, "Slug barang tidak valid"),
});
export type ParamGeneralItemDTO = z.infer<typeof ParamGeneralItemSchema>;
