import { z } from "zod";
import { ITEM_TYPE } from "../../../enums.js";
import { LIST_TAKE_MAX, zDate, zListTake, zQueryBool, zQueryNumber, withListWindow } from "../../../lib/boundary.js";
import { zPaginated } from "../../../lib/paginated.js";

// Detail Gudang tab "Stok" for item stock (docs/modules/warehouse/item-stock/api.md → Tab).
// Route: GET /api/app/warehouse/:slug/item-stock. It lists the items of both types of one Warehouse from
// the live balance (item-stock-live api.md). The old tab (`warehouse/stock/stock.schema.ts`) stays unchanged (BR30, AC23).

// D05: the service maps each key to a column; no other sort value reaches SQL.
// `group` is the default row order of the Forecast FG list (S7c1 decision k).
export const ITEM_STOCK_TAB_SORT_KEYS = ["group", "sku", "name", "good_qty", "hold_qty", "reject_qty", "total_qty", "updated_at"] as const;

const page = zQueryNumber.pipe(z.number().int("Halaman harus bilangan bulat").min(1, "Halaman minimal 1")).default(1);
const search = z
  .string()
  .trim()
  .max(100, "Pencarian maksimal 100 karakter")
  .transform((value) => value || undefined)
  .optional();

export const ParamItemStockTabSchema = z.object({
  slug: z.string().trim().min(1, "Slug gudang tidak valid"),
});
export type ParamItemStockTabDTO = z.infer<typeof ParamItemStockTabSchema>;

// Both item types show when item_type is omitted. A query ignores an unknown key, so an old link with
// period_month still loads (item-stock-live api.md → Request rules).
export const QueryItemStockTabSchema = withListWindow(z.object({
  item_type: z.enum(ITEM_TYPE, { message: "Tipe item harus FG atau RM" }).optional(),
  search,
  include_zero: zQueryBool.default(false),
  page,
  take: zListTake,
  sortBy: z.enum(ITEM_STOCK_TAB_SORT_KEYS).default("group"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
}));
export type QueryItemStockTabDTO = z.infer<typeof QueryItemStockTabSchema>;

// FG quantities are whole numbers and RM quantities have two decimals, so rows use `number`.
// FG has no HOLD condition: its hold_qty is 0.
const qty = z.number().finite().min(0);

export const ResponseItemStockTabItemSchema = z.object({
  item_id: z.string(),
  sku: z.string(),
  name: z.string(),
  item_type: z.enum(ITEM_TYPE),
  good_qty: qty,
  hold_qty: qty,
  reject_qty: qty,
  total_qty: qty,
  // S7c1 (BR55): Dipesan, Tersedia, and Kurang of GOOD stock in this Warehouse. Optional in the lock (L212).
  good_reserved_qty: qty.optional(),
  good_available_qty: qty.optional(),
  good_shortage_qty: qty.optional(),
  // S7e (ADR 0027): Return stock and the reserved and available values of REJECT and RETURN. Optional in the lock (L212).
  return_qty: qty.optional(),
  reject_reserved_qty: qty.optional(),
  reject_available_qty: qty.optional(),
  return_reserved_qty: qty.optional(),
  return_available_qty: qty.optional(),
  updated_at: zDate,
});
export type ResponseItemStockTabItemDTO = z.infer<typeof ResponseItemStockTabItemSchema>;

export const ResponseItemStockTabSchema = zPaginated(ResponseItemStockTabItemSchema).extend({
  warehouse: z.object({ slug: z.string(), name: z.string() }),
  // Totals of the filtered set, not of the page.
  totals: z.object({ total_good: qty, total_hold: qty, total_reject: qty, total_return: qty.optional() }),
  take: z.number().int().min(1).max(LIST_TAKE_MAX),
});
export type ResponseItemStockTabDTO = z.infer<typeof ResponseItemStockTabSchema>;
