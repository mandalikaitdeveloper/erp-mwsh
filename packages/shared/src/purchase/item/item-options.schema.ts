import { z } from "zod";
import { zQueryNumber } from "../../lib/boundary.js";
import { ItemKindEnumSchema, SupplierCurrency } from "../../enums.js";
import { ItemRolesSchema } from "../../inventory/item/item.fields.js";

// PO line picker (IM15, IM26): one list of the items a PO line can take, whatever their kind
// (RM, FG, both, or general). GET /api/app/purchase/items/options. Read-only; the route key is a
// PO write key. A DISCONTINUE item and an item in Trash never appear (IM15).

export const ITEM_OPTIONS_MAX_TAKE = 50;

export const QueryItemOptionsSchema = z.object({
  // With a supplier, the list holds the items that have a price row for that supplier (as the old RM picker).
  supplier_slug: z.string().trim().min(1).max(255).optional(),
  search: z.string().trim().max(100, "Pencarian maksimal 100 karakter").transform((value) => value || undefined).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(ITEM_OPTIONS_MAX_TAKE, `Jumlah maksimal ${ITEM_OPTIONS_MAX_TAKE}`)).default(25),
}).strict();
export type QueryItemOptionsDTO = z.infer<typeof QueryItemOptionsSchema>;

// IM19: supplier rows follow the supplier read access of the caller, as on the RM list.
export const ResponseItemOptionSchema = z.object({
  slug: z.string(),
  sku: z.string(),
  name: z.string(),
  unit: z.string().nullable(),
  item_kind: ItemKindEnumSchema,
  roles: ItemRolesSchema,
  suppliers: z.array(z.object({
    supplier_slug: z.string(),
    supplier_name: z.string(),
    currency: z.enum(SupplierCurrency),
    unit_price: z.number().nonnegative(),
    is_preferred: z.boolean(),
    lead_time: z.number().int().nullable(),
  }).strict()),
}).strict();
export type ResponseItemOptionDTO = z.infer<typeof ResponseItemOptionSchema>;

export const ResponseItemOptionsSchema = z.array(ResponseItemOptionSchema);
export type ResponseItemOptionsDTO = z.infer<typeof ResponseItemOptionsSchema>;
