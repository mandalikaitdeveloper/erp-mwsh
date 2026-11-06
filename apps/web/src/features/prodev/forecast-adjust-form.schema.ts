import { z } from "zod";
import {
    RequestProdevForecastAdjustSchema,
    type RequestProdevForecastAdjustDTO,
} from "@erp/shared/prodev/forecast.schema";

// The text field takes a decimal comma or point; the wire body takes a number.
const toNumber = (text: string) => Number(text.trim().replace(",", "."));

const FinalForecastRule = RequestProdevForecastAdjustSchema.shape.final_forecast;

export const ForecastAdjustFormSchema = RequestProdevForecastAdjustSchema.omit({ final_forecast: true })
    .extend({ final_forecast: z.string() })
    .superRefine((value, ctx) => {
        if (value.final_forecast.trim() === "") {
            ctx.addIssue({ code: "custom", path: ["final_forecast"], message: "Forecast akhir wajib diisi" });
            return;
        }
        const number = toNumber(value.final_forecast);
        if (!Number.isFinite(number)) {
            ctx.addIssue({ code: "custom", path: ["final_forecast"], message: "Forecast akhir harus berupa angka" });
            return;
        }
        const rule = FinalForecastRule.safeParse(number);
        if (!rule.success) {
            for (const issue of rule.error.issues) {
                ctx.addIssue({ code: "custom", path: ["final_forecast"], message: issue.message });
            }
        }
    });

export type ForecastAdjustFormValues = z.input<typeof ForecastAdjustFormSchema>;

/** Form values → body. Call after `ForecastAdjustFormSchema` accepted the values. */
export function toForecastAdjustRequest(values: ForecastAdjustFormValues): RequestProdevForecastAdjustDTO {
    return {
        fg_slug: values.fg_slug,
        month: values.month,
        year: values.year,
        final_forecast: toNumber(values.final_forecast),
        version: values.version,
    };
}
