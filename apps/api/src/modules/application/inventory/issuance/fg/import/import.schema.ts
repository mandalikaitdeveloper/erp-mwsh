import { z } from "zod";
export * from "@erp/shared/inventory/issuance/fg/import/import.schema";

export const FGIssuanceImportJobPayloadSchema = z.object({
    import_id: z.string().guid(),
    actorEmail: z.string().email(),
    year: z.number().int().min(2020).max(2099),
    month: z.number().int().min(1).max(12),
    channel_code: z.string().trim().min(1).max(40).optional(),
    mode: z.enum(["single", "multi"]).optional(),
}).superRefine((data, ctx) => {
    if (data.mode === "multi" ? data.channel_code !== undefined : !data.channel_code) {
        ctx.addIssue({ code: "custom", path: ["channel_code"], message: "Channel job tidak sesuai mode import" });
    }
});
export type FGIssuanceImportJobPayload = z.infer<typeof FGIssuanceImportJobPayloadSchema>;
export type FGIssuanceImportJobPayloadDTO = z.input<typeof FGIssuanceImportJobPayloadSchema>;

export type FGIssuanceImportPreviewRow = {
    code: string;
    qty: number;
    errors: string[];
};
