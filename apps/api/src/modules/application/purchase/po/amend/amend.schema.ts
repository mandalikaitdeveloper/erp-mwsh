import { z } from "zod";
import { RequestPurchaseOrderAmendSchema } from "@erp/shared/purchase/po/amend/amend.schema";

export * from "@erp/shared/purchase/po/amend/amend.schema";

/**
 * BR12 (AC25): a blank reason is a business rule, so the route lets it through and the service
 * answers 422 on the `reason` field. The shared schema keeps the wording for the web form.
 * `safeExtend` keeps the strict shape and the "minimal one change" refinement.
 */
export const RequestPurchaseOrderAmendBodySchema = RequestPurchaseOrderAmendSchema.safeExtend({
    reason: z.string().trim().max(500),
});
export type RequestPurchaseOrderAmendBodyDTO = z.input<typeof RequestPurchaseOrderAmendBodySchema>;
