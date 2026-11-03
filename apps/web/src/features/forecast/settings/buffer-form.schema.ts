import { z } from "zod";
import {
    RequestRmForecastBufferSchema,
    type RequestRmForecastBufferDTO,
} from "@erp/shared/forecast/rm/buffer.schema";

/** Accepts "25,5" and "25.5". Any other text becomes NaN and fails the shared schema. */
export const parseBufferPercentage = (value: string): number => {
    const normalized = value.trim().replace(",", ".");
    return normalized === "" ? Number.NaN : Number(normalized);
};

// The input holds text so the user can type a decimal comma; the wire body holds a number.
export const BufferFormSchema = z
    .object({
        name: RequestRmForecastBufferSchema.shape.name,
        percentage: z.string().trim().min(1, "Persentase wajib diisi"),
        is_active: z.boolean(),
    })
    .superRefine((values, ctx) => {
        const parsed = RequestRmForecastBufferSchema.shape.percentage.safeParse(
            parseBufferPercentage(values.percentage),
        );
        if (parsed.success) return;
        for (const issue of parsed.error.issues) {
            ctx.addIssue({ code: "custom", path: ["percentage"], message: issue.message });
        }
    });
export type BufferFormValues = z.input<typeof BufferFormSchema>;

export function toBufferRequest(values: BufferFormValues): RequestRmForecastBufferDTO {
    return {
        name: values.name.trim(),
        percentage: parseBufferPercentage(values.percentage),
        is_active: values.is_active,
    };
}
