import { z } from "zod";
import { RequestChargeCategoryBaseSchema, type RequestChargeCategoryDTO } from "@erp/shared/master/charge-category/charge-category.schema";

export const ChargeCategoryFormSchema = RequestChargeCategoryBaseSchema.extend({
    default_charge_type: z.enum(["", "PERCENT", "FIXED"]),
    default_percent_value: z.string().trim(),
}).superRefine((value, ctx) => {
    // Only PERCENT validates the percent text; a stale hidden value under FIXED/"" is ignored by the converter.
    if (value.default_charge_type === "PERCENT") {
        const percent = Number(value.default_percent_value.replace(",", "."));
        if (value.default_percent_value === "" || !Number.isFinite(percent) || percent < 0.01 || percent > 100) {
            ctx.addIssue({ code: "custom", path: ["default_percent_value"], message: "Persentase 0,01–100" });
        }
    }
});
export type ChargeCategoryFormValues = z.input<typeof ChargeCategoryFormSchema>;

// Form (strings) → wire body (strict numbers/null). Called after the form schema validated the input.
export function toChargeCategoryRequest(values: ChargeCategoryFormValues): RequestChargeCategoryDTO {
    return {
        // A discount is always billed by the supplier (po-discount BR1); the server refuses any other pair.
        name: values.name, treatment: values.treatment, billed_by: values.treatment === "DISCOUNT" ? "SUPPLIER" : values.billed_by, is_active: values.is_active ?? true,
        default_charge_type: values.default_charge_type === "" ? null : values.default_charge_type,
        default_percent_value: values.default_charge_type === "PERCENT" ? Number(values.default_percent_value.replace(",", ".")) : null,
    };
}
