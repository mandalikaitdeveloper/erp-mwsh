import { z } from "zod";
import { GENDER, ItemStatusEnumSchema } from "../../enums.js";
import { RequestSupplierMaterialsSchema, ResponseSupplierMaterialSchema } from "../rm/rm.schema.js";
import { ItemRolesSchema } from "./item.fields.js";

// Role endpoints (docs/modules/inventory/item-master/api.md "New endpoints"):
// POST/DELETE /inventory/fg/:slug/rm-role and POST/DELETE /inventory/rm/:slug/fg-role.
export const ParamItemRoleSchema = z.object({
  slug: z.string().trim().min(1, "Slug barang tidak valid").max(255, "Slug barang tidak valid"),
});
export type ParamItemRoleDTO = z.infer<typeof ParamItemRoleSchema>;

// Add or re-activate the RM role: the RM role fields only ("Tambah peran RM" dialog).
export const RequestAddRMRoleSchema = z.object({
  min_stock: z.number({ message: "Stok minimum wajib berupa angka" })
    .min(0, "Stok minimum tidak boleh negatif")
    .refine((value) => Number(value.toFixed(2)) === value, "Stok minimum maksimal 2 angka desimal")
    .nullable()
    .optional(),
}).strict();
export type RequestAddRMRoleDTO = z.input<typeof RequestAddRMRoleSchema>;

// Add or re-activate the FG role: the FG role fields ("Tambah peran FG" dialog: Ukuran, Gender).
export const RequestAddFGRoleSchema = z.object({
  size: z.number({ message: "Ukuran wajib berupa angka" }).int("Ukuran harus bilangan bulat").min(1, "Ukuran minimal 1"),
  gender: z.enum(GENDER, { message: "Gender tidak valid" }).default("UNISEX"),
  description: z.string({ message: "Deskripsi wajib berupa teks" }).trim().max(2000, "Deskripsi maksimal 2.000 karakter").optional(),
}).strict();
export type RequestAddFGRoleDTO = z.input<typeof RequestAddFGRoleSchema>;

// Answer of an add or a remove: the item and its active roles after the change (IM20 refresh).
export const ResponseItemRoleSchema = z.object({
  slug: z.string(),
  sku: z.string(),
  name: z.string(),
  status: ItemStatusEnumSchema,
  roles: ItemRolesSchema,
});
export type ResponseItemRoleDTO = z.infer<typeof ResponseItemRoleSchema>;

// Supplier rows of an FG-only or a general item (IM26). The body reuses the RM supplier rows.
export const RequestItemSuppliersSchema = z.object({
  suppliers: RequestSupplierMaterialsSchema,
}).strict();
export type RequestItemSuppliersDTO = z.input<typeof RequestItemSuppliersSchema>;

export const ResponseItemSuppliersSchema = z.object({
  slug: z.string(),
  suppliers: z.array(ResponseSupplierMaterialSchema),
});
export type ResponseItemSuppliersDTO = z.infer<typeof ResponseItemSuppliersSchema>;

// Error codes fixed in the plan (N7, api.md "codes fixed in the plan", L062).
export const ITEM_ERROR_CODE = {
  ITEM_NOT_FOUND: "ITEM_NOT_FOUND",
  ITEM_ROLE_ACTIVE: "ITEM_ROLE_ACTIVE",
  ITEM_LAST_ROLE: "ITEM_LAST_ROLE",
  ITEM_ROLE_IN_USE: "ITEM_ROLE_IN_USE",
  ITEM_FRACTIONAL_OBLIGATION: "ITEM_FRACTIONAL_OBLIGATION",
  ITEM_ROLE_FORBIDDEN: "ITEM_ROLE_FORBIDDEN",
  ITEM_SKU_TAKEN: "ITEM_SKU_TAKEN",
  ITEM_SKU_LOCKED: "ITEM_SKU_LOCKED",
  ITEM_DISCONTINUED: "ITEM_DISCONTINUED",
  STOCK_QTY_NOT_WHOLE: "STOCK_QTY_NOT_WHOLE",
  STOCK_HOLD_NOT_ALLOWED: "STOCK_HOLD_NOT_ALLOWED",
} as const;
export type ItemErrorCode = (typeof ITEM_ERROR_CODE)[keyof typeof ITEM_ERROR_CODE];

// details of ITEM_ROLE_IN_USE: the removal guard that refused (flow.md#roles).
export const ITEM_ROLE_IN_USE_REASON = [
  "HOLD_BALANCE", "OPEN_QC", "OPEN_PO", "OPEN_WORK_ORDER", "RECIPE_COMPONENT", "FG_DESTINATION_OPEN",
] as const;
export const ItemRoleInUseDetailsSchema = z.object({
  reason: z.enum(ITEM_ROLE_IN_USE_REASON),
}).strict();
export type ItemRoleInUseDetailsDTO = z.infer<typeof ItemRoleInUseDetailsSchema>;
