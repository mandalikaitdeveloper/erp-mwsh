import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PoWizardSummary } from "./po-wizard-summary";
import { PurchaseOrderFormSchema, type PurchaseOrderFormValues } from "./po.form.schema";
import { serverGapsStillOpen, type PurchaseOrderWizardStep } from "./po-wizard-steps";

type PoWizardSummaryStepProps = {
    values: PurchaseOrderFormValues;
    initial: ResponsePurchaseOrderDTO | undefined;
    supplierLabel: string;
    itemLabels: Readonly<Record<string, string>>;
    totals: { total: string; supplierPayable: string; totalIdr: string | null };
    onEditStep: (step: PurchaseOrderWizardStep) => void;
};

/** Step 3: checks the current values, and lists only the gaps of the last save that those values still have. */
export function PoWizardSummaryStep({ values, initial, supplierLabel, itemLabels, totals, onEditStep }: PoWizardSummaryStepProps) {
    const check = PurchaseOrderFormSchema.safeParse(values);
    return (
        <PoWizardSummary
            supplierLabel={supplierLabel}
            values={values}
            itemLabels={itemLabels}
            totals={totals}
            issues={check.success ? [] : check.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message }))}
            serverMissing={serverGapsStillOpen(initial?.completeness_missing ?? [], values)}
            onEditStep={onEditStep}
        />
    );
}
