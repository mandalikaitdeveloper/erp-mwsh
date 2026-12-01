import { RequestUnitConversionBaseSchema, RequestUpdateUnitConversionBaseSchema, refineUnitConversionLevels, type RequestCreateUnitConversionDTO, type RequestUpdateUnitConversionDTO } from "@erp/shared/master/unit-conversion/unit-conversion.schema";
import { z } from "zod";

export const createUnitConversionFormSchema = RequestUnitConversionBaseSchema.superRefine(refineUnitConversionLevels);
export const updateUnitConversionFormSchema = RequestUpdateUnitConversionBaseSchema.superRefine(refineUnitConversionLevels);
export type UnitConversionFormValues = z.input<typeof createUnitConversionFormSchema> | z.input<typeof updateUnitConversionFormSchema>;
export function toCreateUnitConversion(values: UnitConversionFormValues): RequestCreateUnitConversionDTO {
    return { name: values.name, base_unit_id: values.base_unit_id, levels: values.levels };
}
export function toUpdateUnitConversion(values: UnitConversionFormValues): RequestUpdateUnitConversionDTO {
    if (!("version" in values)) throw new Error("Missing conversion version");
    return { ...toCreateUnitConversion(values), version: values.version };
}
const validationIssueSchema = z.object({ path: z.union([z.string(), z.array(z.union([z.string(), z.number()]))]), message: z.string() });
export function conversionErrorIssues(body: unknown) {
    const parsed = z.object({ details: z.array(validationIssueSchema) }).safeParse(body);
    return parsed.success ? parsed.data.details : [];
}
