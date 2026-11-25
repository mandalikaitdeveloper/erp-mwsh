import { z } from "zod";
import { zDate, zQueryBool, zQueryNumber, withListWindow } from "../../lib/boundary.js";
import { PeriodMonthSchema } from "../../lib/period-month.js";
import { OUTLET_TYPE } from "../../enums.js";
import { FGStockBalanceQuantitySchema, FGStockSignedBalanceQuantitySchema } from "../../inventory/stock-condition/stock-condition.schema.js";

const page = zQueryNumber.pipe(z.number().int("Halaman harus bilangan bulat").min(1, "Halaman minimal 1")).default(1);
const take = zQueryNumber.pipe(z.number().int("Jumlah per halaman harus bilangan bulat").min(1, "Jumlah per halaman minimal 1").max(100, "Jumlah per halaman maksimal 100")).default(25);
const search = z.string().trim().max(100, "Pencarian maksimal 100 karakter").transform((value) => value || undefined).optional();
const sortOrder = z.enum(["asc", "desc"]).default("asc");

// Outlet FG balances: physical = GOOD + REJECT; available = GOOD. total_qty and qty stay physical.
const fgBalances = {
  good_qty: FGStockSignedBalanceQuantitySchema,
  reject_qty: FGStockBalanceQuantitySchema,
  physical_qty: FGStockSignedBalanceQuantitySchema,
  available_qty: FGStockSignedBalanceQuantitySchema,
};

export const OUTLET_STOCK_SORT_KEYS = ["code", "name", "sku_count", "total_qty", "last_updated_at"] as const;
export const OUTLET_STOCK_DETAIL_SORT_KEYS = ["code", "name", "qty", "updated_at"] as const;

// ─── Summary: all outlets ─────────────────────────────────────────────
export const QueryOutletStockSchema = withListWindow(z.object({
  search,
  type: z.enum(OUTLET_TYPE).optional(),
  period_month: PeriodMonthSchema.optional(),
  page,
  take,
  sortBy: z.enum(OUTLET_STOCK_SORT_KEYS).default("code"),
  sortOrder,
}));
export type QueryOutletStockDTO = z.infer<typeof QueryOutletStockSchema>;

export const ResponseOutletStockSchema = z.object({
  slug: z.string(),
  code: z.string(),
  name: z.string(),
  type: z.enum(OUTLET_TYPE),
  sku_count: z.number().int().nonnegative(),
  total_qty: z.number().int(),
  ...fgBalances,
  last_updated_at: zDate.nullable(),
});
export type ResponseOutletStockDTO = z.infer<typeof ResponseOutletStockSchema>;

// ─── Detail: one outlet ───────────────────────────────────────────────
export const ParamOutletStockSchema = z.object({
  slug: z.string().trim().min(1, "Slug outlet tidak valid"),
});
export type ParamOutletStockDTO = z.infer<typeof ParamOutletStockSchema>;

export const QueryOutletStockDetailSchema = withListWindow(z.object({
  search,
  period_month: PeriodMonthSchema.optional(),
  include_zero: zQueryBool.default(false),
  page,
  take,
  sortBy: z.enum(OUTLET_STOCK_DETAIL_SORT_KEYS).default("code"),
  sortOrder,
}));
export type QueryOutletStockDetailDTO = z.infer<typeof QueryOutletStockDetailSchema>;

const OutletStockSummarySchema = z.object({
  sku_count: z.number().int().nonnegative(),
  total_qty: z.number().int(),
  ...fgBalances,
  last_updated_at: zDate.nullable(),
});

export const ResponseOutletStockDetailSchema = z.object({
  outlet: z.object({
    slug: z.string(),
    code: z.string(),
    name: z.string(),
    type: z.enum(OUTLET_TYPE),
  }),
  period_month: PeriodMonthSchema,
  summary: OutletStockSummarySchema,
  items: z.array(z.object({
    fg_slug: z.string(),
    fg_code: z.string(),
    fg_name: z.string(),
    category_name: z.string().nullable(),
    size: z.number().int().nullable(),
    unit_name: z.string().nullable(),
    qty: z.number().int(),
    ...fgBalances,
    updated_at: zDate,
  })),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().min(1).max(100),
});
export type ResponseOutletStockDetailDTO = z.infer<typeof ResponseOutletStockDetailSchema>;
