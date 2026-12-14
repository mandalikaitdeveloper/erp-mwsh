import { z } from "zod";
import { PurchaseOrderCategory } from "@erp/shared/enums";
import { WIZARD_STEPS } from "./components/form/po-wizard-steps";

// An old link may carry `step=charges`. The wizard has no such step now (BR1), so the link opens the first step, not an error page.
const StepSchema = z.preprocess(
    (value) => (value === "charges" ? "supplier" : value),
    z.enum(WIZARD_STEPS.map((step) => step.id) as [string, ...string[]]),
);

/** URL search of the manual draft route. FE-only state. */
export const ManualDraftSearchSchema = z.object({
    category: z.enum(PurchaseOrderCategory).optional(),
    step: StepSchema.optional(),
}).strict();
export type ManualDraftSearchDTO = z.infer<typeof ManualDraftSearchSchema>;

/** URL search of the draft edit route. */
export const EditDraftSearchSchema = z.object({ step: StepSchema.optional() }).strict();
