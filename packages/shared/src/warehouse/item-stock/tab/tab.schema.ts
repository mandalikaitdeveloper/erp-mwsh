import { z } from "zod";
import { ITEM_TYPE } from "../../../enums.js";
import { zDate, zQueryBool, zQueryNumber, withListWindow } from "../../../lib/boundary.js";
import { zPaginated } from "../../../lib/paginated.js";
import { PeriodMonthSchema } from "../../../lib/period-month.js";

// Detail Gudang tab "Stok" for item stock (docs/modules/warehouse/item-stock/api.md → Tab).
// Route: GET /api/app/warehouse/:slug/item-stock. It lists the items of both types of one Warehouse for
// one month. The old tab (`warehouse/stock/stock.schema.ts`) stays unchanged (BR30, AC23).

// D05: the service maps each key to a column; no other sort value reaches SQL.
export const ITEM_STOCK_TAB_SORT_KEYS = ["sku", "name", "good_qty", "hold_qty", "reject_qty", "total_qty", "updated_at"] as const;

const page = zQueryNumber.pipe(z.number().int("Halaman harus bilangan bulat").min(1, "Halaman minimal 1")).default(1);
const take = zQueryNumber
  .pipe(z.number().int("Jumlah per halaman harus bilangan bulat").min(1, "Jumlah per halaman minimal 1").max(100, "Jumlah per halaman maksimal 100"))
  .default(25);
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

// Both item types show when item_type is omitted. period_month defaults to the current Asia/Jakarta month.
export const QueryItemStockTabSchema = withListWindow(z.object({
  item_type: z.enum(ITEM_TYPE, { message: "Tipe item harus FG atau RM" }).optional(),
  search,
  period_month: PeriodMonthSchema.optional(),
  include_zero: zQueryBool.default(false),
  page,
  take,
  sortBy: z.enum(ITEM_STOCK_TAB_SORT_KEYS).default("sku"),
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
  updated_at: zDate,
});
export type ResponseItemStockTabItemDTO = z.infer<typeof ResponseItemStockTabItemSchema>;

export const ResponseItemStockTabSchema = zPaginated(ResponseItemStockTabItemSchema).extend({
  warehouse: z.object({ slug: z.string(), name: z.string() }),
  // Totals of the filtered set, not of the page.
  totals: z.object({ total_good: qty, total_hold: qty, total_reject: qty }),
  period_month: PeriodMonthSchema,
  take: z.number().int().min(1).max(100),
});
export type ResponseItemStockTabDTO = z.infer<typeof ResponseItemStockTabSchema>;
