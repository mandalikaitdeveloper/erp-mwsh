import { z } from "zod";
import { zDate, zQueryBool, zQueryNumber, withListWindow } from "../../lib/boundary.js";
import { hasMaxDecimals } from "../../lib/decimal.js";
import { zPaginated } from "../../lib/paginated.js";

// Bounds mirror the CHECK rm_forecast_buffers_percentage_check of migration
// 20261103081732_rm_forecast_buffers (column DECIMAL(5,2)).
const MIN_PERCENTAGE = 0.01;
const MAX_PERCENTAGE = 999.99;

/**
 * Applies the buffer percentage to one monthly final forecast: final + base × percentage ÷ 100,
 * rounded half up to a whole unit. Mirrors `roundForecastQuantity` in apps/api
 * `forecast.formula.utils.ts`. It is the single source for the backend mapper and `sourceMonthly`
 * (plan N1). A null percentage, a zero base, or a non-finite result leaves the final unchanged.
 */
export function applyRmForecastBuffer(
  final: number,
  base: number,
  percentage: number | null,
): { final: number; buffer_quantity: number } {
  if (percentage === null || base === 0) return { final, buffer_quantity: 0 };
  const buffered = Math.round(final + (base * percentage) / 100);
  if (!Number.isFinite(buffered)) return { final, buffer_quantity: 0 };
  return { final: buffered, buffer_quantity: buffered - final };
}

const bufferName = z.string().trim().min(1, "Nama buffer wajib diisi").max(100, "Nama buffer maksimal 100 karakter");

const bufferPercentage = z.number("Persentase harus berupa angka")
  .finite("Persentase harus berupa angka")
  .min(MIN_PERCENTAGE, "Persentase minimal 0,01")
  .max(MAX_PERCENTAGE, "Persentase maksimal 999,99")
  .refine(hasMaxDecimals(2), "Persentase maksimal 2 angka desimal");

export const RequestRmForecastBufferSchema = z.object({
  name: bufferName,
  percentage: bufferPercentage,
  is_active: z.boolean("Status aktif harus berupa boolean").default(false),
}).strict();
export type RequestRmForecastBufferDTO = z.input<typeof RequestRmForecastBufferSchema>;

export const RequestUpdateRmForecastBufferSchema = z.object({
  name: bufferName,
  percentage: bufferPercentage,
  is_active: z.boolean("Status aktif harus berupa boolean"),
}).partial().strict().refine(
  (body) => Object.keys(body).length > 0,
  "Minimal satu field wajib diisi",
);
export type RequestUpdateRmForecastBufferDTO = z.input<typeof RequestUpdateRmForecastBufferSchema>;

export const ParamRmForecastBufferSchema = z.object({
  id: zQueryNumber.pipe(z.number().int().positive()),
});
export type ParamRmForecastBufferDTO = z.infer<typeof ParamRmForecastBufferSchema>;

export const QueryRmForecastBufferSchema = withListWindow(z.object({
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(100)).default(20).optional(),
  search: z.string().trim().max(100).optional(),
  is_active: zQueryBool.optional(),
}));
export type QueryRmForecastBufferDTO = z.infer<typeof QueryRmForecastBufferSchema>;

export const ResponseRmForecastBufferSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  percentage: z.number().finite(),
  is_active: z.boolean(),
  created_by: z.string().nullable(),
  updated_by: z.string().nullable(),
  created_at: zDate,
  updated_at: zDate,
});
export type ResponseRmForecastBufferDTO = z.infer<typeof ResponseRmForecastBufferSchema>;

// The list endpoint returns PaginatedResponse<ResponseRmForecastBufferDTO, QueryRmForecastBufferDTO>.
export const ResponseRmForecastBufferListSchema = zPaginated(ResponseRmForecastBufferSchema, QueryRmForecastBufferSchema);
export type ResponseRmForecastBufferListDTO = z.infer<typeof ResponseRmForecastBufferListSchema>;
// Temporary alias until #537 T12.
export const ResponseListRmForecastBufferSchema = ResponseRmForecastBufferListSchema;
export type ResponseListRmForecastBufferDTO = ResponseRmForecastBufferListDTO;

export const ResponseActiveRmForecastBufferSchema = ResponseRmForecastBufferSchema.nullable();
export type ResponseActiveRmForecastBufferDTO = z.infer<typeof ResponseActiveRmForecastBufferSchema>;
