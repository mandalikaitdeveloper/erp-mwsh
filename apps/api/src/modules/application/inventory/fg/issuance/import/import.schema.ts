import { z } from "zod";
export * from "@erp/shared/inventory/fg/issuance/import/import.schema";

export const FGIssuanceImportJobPayloadSchema = z.object({
    import_id: z.string().guid(),
    actorEmail: z.string().email(),
    year: z.number().int().min(2020).max(2099),
    month: z.number().int().min(1).max(12),
    channel_code: z.string().min(1).max(40),
});
export type FGIssuanceImportJobPayload = z.infer<typeof FGIssuanceImportJobPayloadSchema>;
export type FGIssuanceImportJobPayloadDTO = z.input<typeof FGIssuanceImportJobPayloadSchema>;

export type FGIssuanceImportPreviewRow = {
    code: string;
    qty: number;
    errors: string[];
};
