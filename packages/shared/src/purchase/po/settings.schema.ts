import { z } from "zod";

// GET /po/settings: the server flag PURCHASE_PO_APPROVAL_ENABLED, read-only (BR9).
export const ResponsePurchaseSettingsSchema = z.object({
  po_approval_enabled: z.boolean(),
}).strict();
export type ResponsePurchaseSettingsDTO = z.infer<typeof ResponsePurchaseSettingsSchema>;
