import { z } from "zod";
import { ItemRoleEnumSchema } from "../../enums.js";

// Field primitives of the item master. They live outside item.schema.ts so that fg.schema.ts and
// rm.schema.ts can import them while item.schema.ts imports the RM supplier rows (no import cycle).

// IM1, IM1b: one SKU per item (items.sku VarChar(100), non-blank CHECK). A leading formula
// character is refused because the SKU goes into CSV exports and sheets.
export const ItemSkuSchema = z.string({ message: "SKU wajib berupa teks" })
  .trim()
  .min(1, "SKU wajib diisi")
  .max(100, "SKU maksimal 100 karakter")
  .refine((value) => !/^['=+\-@\t\r]/.test(value), "SKU tidak boleh diawali ', =, +, -, @, tab, atau CR");
export type ItemSkuDTO = z.infer<typeof ItemSkuSchema>;

// IM2: the active roles of an item. An empty list is a general item.
export const ItemRolesSchema = z.array(ItemRoleEnumSchema)
  .max(2)
  .refine((roles) => new Set(roles).size === roles.length, "Peran tidak boleh duplikat");
export type ItemRolesDTO = z.infer<typeof ItemRolesSchema>;

// IM1b: the importers read the column "SKU" and accept these old headers as aliases.
export const SKU_HEADER_ALIASES = ["CODE", "BARCODE"] as const;
