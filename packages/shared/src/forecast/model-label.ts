import { ForecastModelEnumSchema, type ForecastMethodDTO, type ForecastModelDTO, type ForecastStatusDTO } from "../enums.js";
import type { ResponseTableReportDTO } from "../report/report.schema.js";
import type { z } from "zod";

export const ForecastDisplayModelSchema = ForecastModelEnumSchema.exclude(["AUTO", "PERCENTAGE"]);
export type ForecastDisplayModelDTO = z.infer<typeof ForecastDisplayModelSchema>;

type ForecastModelSettings = { forecast_method: ForecastMethodDTO; fg_forecast_active: boolean };
type ForecastModelMonth = { model_used: ForecastModelDTO | null; status: ForecastStatusDTO | null };

export function canShowForecastModel(
    kind: "FG" | "RM",
    settings: ForecastModelSettings | null | undefined,
): boolean {
    return settings?.forecast_method === "MODEL" && settings.fg_forecast_active === (kind === "FG");
}

export function resolveForecastModel(months: readonly ForecastModelMonth[]): ForecastDisplayModelDTO | null {
    let model: ForecastDisplayModelDTO | null = null;
    for (const { model_used, status } of months) {
        if (model_used === null && status === null) continue;
        if (model_used === null || model_used === "AUTO" || model_used === "PERCENTAGE") return null;
        if (model !== null && model !== model_used) return null;
        model = model_used;
    }
    return model;
}

export function validateForecastModelProjection(report: ResponseTableReportDTO, context: z.RefinementCtx): void {
    if (!report.columns.some(column => column.key === "model_used")) return;
    report.rows.forEach((row, index) => {
        if (row.model_used !== null && !ForecastDisplayModelSchema.safeParse(row.model_used).success) {
            context.addIssue({ code: "custom", path: ["rows", index, "model_used"], message: "Invalid forecast model" });
        }
    });
}
