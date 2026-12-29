import { z } from "zod";
import { PurchaseOrderCategory } from "@erp/shared/enums";
import { PURCHASE_ORDER_BLOCKER_ACTION } from "@erp/shared/purchase/po/po.schema";

// An old link may carry `step=...` of the removed wizard (BR7). The page has no step, so the value is accepted and ignored:
// an old bookmark opens the page, not an error page.
const LegacyStepSchema = z.string().max(40).optional();

/** URL search of the manual draft route. FE-only state. */
export const ManualDraftSearchSchema = z.object({
    category: z.enum(PurchaseOrderCategory).optional(),
    step: LegacyStepSchema,
}).strict();
export type ManualDraftSearchDTO = z.infer<typeof ManualDraftSearchSchema>;

/** URL search of the draft edit route. */
export const EditDraftSearchSchema = z.object({
    step: LegacyStepSchema,
    // A blocker action of the detail strip opens the edit page on its field. An unknown value is dropped by `parseListSearch`.
    focus: z.enum(PURCHASE_ORDER_BLOCKER_ACTION).optional(),
    line: z.string().min(1).max(120).optional(),
}).strict();
