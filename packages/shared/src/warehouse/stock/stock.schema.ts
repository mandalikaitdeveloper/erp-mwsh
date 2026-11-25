import { z } from "zod";
import { zDate, zQueryBool, zQueryNumber, withListWindow } from "../../lib/boundary.js";
import { PeriodMonthSchema } from "../../lib/period-month.js";
import { WAREHOUSE_TYPE } from "../../enums.js";

// Warehouse stock read (docs/modules/warehouse/access-scope/api.md → Stock query).
// item_type and period_month stay optional here: the service defaults them (first Warehouse type,
// current business month).
export const WAREHOUSE_STOCK_ITEM_TYPE = ["FG", "RM"] as const;
export type WarehouseStockItemType = (typeof WAREHOUSE_STOCK_ITEM_TYPE)[number];

// D05: the service maps each key to a column; no other sort value reaches SQL.
export const WAREHOUSE_STOCK_SORT_KEYS = ["code", "name", "good_qty", "hold_qty", "reject_qty", "total_qty", "updated_at"] as const;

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

export const ParamWarehouseStockSchema = z.object({
  slug: z.string().trim().min(1, "Slug gudang tidak valid"),
});
export type ParamWarehouseStockDTO = z.infer<typeof ParamWarehouseStockSchema>;

export const QueryWarehouseStockSchema = withListWindow(z.object({
  item_type: z.enum(WAREHOUSE_STOCK_ITEM_TYPE, { message: "Tipe item harus FG atau RM" }).optional(),
  period_month: PeriodMonthSchema.optional(),
  search,
  include_zero: zQueryBool.default(false),
  page,
  take,
  sortBy: z.enum(WAREHOUSE_STOCK_SORT_KEYS).default("code"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
}));
export type QueryWarehouseStockDTO = z.infer<typeof QueryWarehouseStockSchema>;

// FG quantities are integers and RM quantities have two decimals, so rows use `number`.
// hold_qty and total_hold are null for FG: only RM has a HOLD condition.
export const ResponseWarehouseStockItemSchema = z.object({
  code: z.string(),
  name: z.string(),
  good_qty: z.number(),
  hold_qty: z.number().nullable(),
  reject_qty: z.number(),
  total_qty: z.number(),
  updated_at: zDate,
});
export type ResponseWarehouseStockItemDTO = z.infer<typeof ResponseWarehouseStockItemSchema>;

export const ResponseWarehouseStockSchema = z.object({
  warehouse: z.object({
    slug: z.string(),
    name: z.string(),
    type: z.array(z.enum(WAREHOUSE_TYPE)),
  }),
  item_type: z.enum(WAREHOUSE_STOCK_ITEM_TYPE),
  period_month: PeriodMonthSchema,
  // Totals of the filtered set, not of the page.
  totals: z.object({
    total_good: z.number(),
    total_hold: z.number().nullable(),
    total_reject: z.number(),
  }),
  items: z.array(ResponseWarehouseStockItemSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().min(1).max(100),
});
export type ResponseWarehouseStockDTO = z.infer<typeof ResponseWarehouseStockSchema>;
