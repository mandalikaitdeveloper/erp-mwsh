import { z } from "zod";
export * from "@erp/shared/inventory/issuance/rm/import/import.schema";

export const RMIssuanceImportJobPayloadSchema = z.object({
    import_id: z.string().guid(),
    actorEmail: z.string().email(),
    year: z.number().int().min(2020).max(2099),
    month: z.number().int().min(1).max(12),
    channel_code: z.string().trim().min(1).max(40),
});
export type RMIssuanceImportJobPayloadDTO = z.input<typeof RMIssuanceImportJobPayloadSchema>;
export type RMIssuanceImportJobPayload = z.infer<typeof RMIssuanceImportJobPayloadSchema>;
