import { RequestUnitConversionBaseSchema, RequestUpdateUnitConversionBaseSchema, refineUnitConversionLevels, type RequestCreateUnitConversionDTO, type RequestUpdateUnitConversionDTO } from "@erp/shared/master/unit-conversion/unit-conversion.schema";
import { z } from "zod";

export const createUnitConversionFormSchema = RequestUnitConversionBaseSchema.extend({ version: z.number().int().min(1) }).superRefine(refineUnitConversionLevels);
export const updateUnitConversionFormSchema = RequestUpdateUnitConversionBaseSchema.extend({}).superRefine(refineUnitConversionLevels);
export type UnitConversionFormValues = z.input<typeof updateUnitConversionFormSchema>;
export function toCreateUnitConversion(values: z.input<typeof createUnitConversionFormSchema>): RequestCreateUnitConversionDTO {
    return { name: values.name, base_unit_id: values.base_unit_id, levels: values.levels };
}
export function toUpdateUnitConversion(values: UnitConversionFormValues): RequestUpdateUnitConversionDTO {
    return { ...toCreateUnitConversion(values), version: values.version };
}
