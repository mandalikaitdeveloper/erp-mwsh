import { z } from "zod";
import { hasMaxDecimals } from "../../lib/decimal.js";
import { withListWindow, zDate, zQueryNumber } from "../../lib/boundary.js";

// BR18: a level number is above 0, at most 1,000,000,000, with at most 6 decimals.
// A conversion holds at most 20 units, the base unit included: at most 19 levels.
export const UNIT_CONVERSION_MAX_QUANTITY = 1_000_000_000;
export const UNIT_CONVERSION_MAX_DECIMALS = 6;
export const UNIT_CONVERSION_MAX_UNITS = 20;
export const UNIT_CONVERSION_MAX_LEVELS = UNIT_CONVERSION_MAX_UNITS - 1;

const quantityRules = (schema: z.ZodNumber) => schema
  .gt(0, "Angka harus lebih dari 0")
  .max(UNIT_CONVERSION_MAX_QUANTITY, "Angka tidak boleh lebih dari 1.000.000.000")
  .refine(hasMaxDecimals(UNIT_CONVERSION_MAX_DECIMALS), "Angka maksimal 6 angka desimal");

// A body number: the JSON value is a number. NaN and Infinity fail `z.number()`.
const levelQuantity = quantityRules(z.number("Angka harus berupa angka"));
const unitId = z.number("Satuan wajib diisi").int().positive("Satuan wajib diisi");

// A computed value on the wire: a decimal string with at most 6 decimals (BR5, BR16).
export const DecimalStringSchema = z.string().regex(/^-?\d+(\.\d{1,6})?$/, "Nilai harus berupa angka desimal");
export type DecimalStringDTO = z.infer<typeof DecimalStringSchema>;

const unitRef = z.object({ id: z.number().int().positive(), name: z.string() });

export const QueryUnitConversionSchema = withListWindow(z.object({
  search: z.string().trim().max(100).optional(),
  base_unit_id: zQueryNumber.pipe(z.number().int().positive()).optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(100)).default(20).optional(),
}));
export type QueryUnitConversionDTO = z.infer<typeof QueryUnitConversionSchema>;

export const RequestUnitConversionParamSchema = z.object({
  id: zQueryNumber.pipe(z.number().int().positive()),
});
export type RequestUnitConversionParamDTO = z.infer<typeof RequestUnitConversionParamSchema>;

// One level: `parent_quantity` of the parent unit = `child_quantity` of the child unit (BR2).
// The server computes every factor and value (S10): the strict objects refuse a computed field (AB7).
export const RequestUnitConversionLevelSchema = z.object({
  parent_unit_id: unitId,
  parent_quantity: levelQuantity,
  child_unit_id: unitId,
  child_quantity: levelQuantity,
}).strict();
export type RequestUnitConversionLevelDTO = z.input<typeof RequestUnitConversionLevelSchema>;

const conversionFields = {
  name: z.string().trim().min(1, "Nama konversi wajib diisi").max(100, "Nama konversi tidak boleh lebih dari 100 karakter"),
  base_unit_id: unitId,
  levels: z.array(RequestUnitConversionLevelSchema).max(UNIT_CONVERSION_MAX_LEVELS, "Konversi maksimal berisi 20 satuan"),
};

// The smallest shape the refinement reads: any extended form schema that keeps these fields fits it.
export type UnitConversionLevelsBody = {
  base_unit_id: number;
  levels: ReadonlyArray<{ parent_unit_id: number; child_unit_id: number }>;
};

// BR3: a unit appears at most once, the base unit included, and a level never links a unit to itself.
// The tree check "the parent is the base unit or an earlier child" belongs to the service.
export const refineUnitConversionLevels = (body: UnitConversionLevelsBody, context: z.RefinementCtx): void => {
  const seen = new Set<number>([body.base_unit_id]);
  body.levels.forEach((row, index) => {
    const path = ["levels", index, "child_unit_id"];
    if (row.child_unit_id === row.parent_unit_id) {
      context.addIssue({ code: "custom", path, message: "Satuan anak tidak boleh sama dengan satuan induk" });
    } else if (row.child_unit_id === body.base_unit_id) {
      context.addIssue({ code: "custom", path, message: "Satuan dasar tidak boleh menjadi satuan anak" });
    } else if (seen.has(row.child_unit_id)) {
      context.addIssue({ code: "custom", path, message: "Satuan sudah ada di konversi ini" });
    }
    seen.add(row.child_unit_id);
  });
};

// The base objects carry no refinement: Zod 4 refuses `.extend()` on a refined schema, and the web form
// extends these (FF02, L212). The server validates with the refined schemas below.
export const RequestUnitConversionBaseSchema = z.object(conversionFields).strict();
export type RequestUnitConversionBaseDTO = z.input<typeof RequestUnitConversionBaseSchema>;

// D12: the edit carries the version it read.
export const RequestUpdateUnitConversionBaseSchema = z.object({
  ...conversionFields,
  version: z.number().int().min(1),
}).strict();
export type RequestUpdateUnitConversionBaseDTO = z.input<typeof RequestUpdateUnitConversionBaseSchema>;

export const RequestCreateUnitConversionSchema = RequestUnitConversionBaseSchema.superRefine(refineUnitConversionLevels);
export type RequestCreateUnitConversionDTO = z.input<typeof RequestCreateUnitConversionSchema>;

export const RequestUpdateUnitConversionSchema = RequestUpdateUnitConversionBaseSchema.superRefine(refineUnitConversionLevels);
export type RequestUpdateUnitConversionDTO = z.input<typeof RequestUpdateUnitConversionSchema>;

// "Cek hitung" (BR5, BR6, BR15).
export const QueryConvertUnitSchema = z.object({
  quantity: zQueryNumber.pipe(quantityRules(z.number())),
  from_unit_id: zQueryNumber.pipe(z.number().int().positive()),
  to_unit_id: zQueryNumber.pipe(z.number().int().positive()),
});
export type QueryConvertUnitDTO = z.infer<typeof QueryConvertUnitSchema>;

export const ResponseUnitConversionListItemSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  base_unit: unitRef,
  unit_count: z.number().int().min(0),
  item_count: z.number().int().min(0),
  updated_at: zDate,
});
export type ResponseUnitConversionListItemDTO = z.infer<typeof ResponseUnitConversionListItemSchema>;

export const ResponseUnitConversionSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  base_unit: unitRef,
  levels: z.array(z.object({
    parent_unit: unitRef,
    parent_quantity: z.number(),
    child_unit: unitRef,
    child_quantity: z.number(),
  })),
  units: z.array(z.object({ unit: unitRef, value_in_base: DecimalStringSchema })),
  item_count: z.number().int().min(0),
  version: z.number().int().min(1),
  updated_by: z.string().nullable(),
  updated_at: zDate,
});
export type ResponseUnitConversionDTO = z.infer<typeof ResponseUnitConversionSchema>;

export const ResponseConvertUnitSchema = z.object({
  quantity: z.number(),
  from_unit: unitRef,
  to_unit: unitRef,
  value: DecimalStringSchema,
});
export type ResponseConvertUnitDTO = z.infer<typeof ResponseConvertUnitSchema>;
