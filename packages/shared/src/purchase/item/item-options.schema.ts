import { z } from "zod";
import { zQueryNumber } from "../../lib/boundary.js";
import { ItemKindEnumSchema, SupplierCurrency } from "../../enums.js";
import { ItemRolesSchema } from "../../inventory/item/item.fields.js";

// PO line picker (IM15, IM26): one list of the items a PO line can take, whatever their kind
// (RM, FG, both, or general). GET /api/app/purchase/items/options. Read-only; the route key is a
// PO read key of any category (api.md). A DISCONTINUE item is listed (a PO save refuses it, IM15); an item in Trash is not.

export const ITEM_OPTIONS_MAX_TAKE = 100;

export const QueryItemOptionsSchema = z.object({
  // With a supplier, the list holds the items that have a price row for that supplier (as the old RM picker).
  supplier_slug: z.string().trim().min(1).max(255).optional(),
  search: z.string().trim().max(100, "Pencarian maksimal 100 karakter").transform((value) => value || undefined).optional(),
  page: zQueryNumber.pipe(z.number().int().min(1, "Halaman minimal 1")).default(1),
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

// The list returns PaginatedResponse<ResponseItemOptionDTO, QueryItemOptionsDTO>.
export const ResponseItemOptionsSchema = z.object({
  items: z.array(ResponseItemOptionSchema),
  total: z.number().int().min(0),
  page: z.number().int().min(1),
  take: z.number().int().min(1),
  query: QueryItemOptionsSchema,
}).strict();
export type ResponseItemOptionsDTO = z.infer<typeof ResponseItemOptionsSchema>;
