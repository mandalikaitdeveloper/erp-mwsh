import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PoWizardSummary } from "./po-wizard-summary";
import { PurchaseOrderFormSchema, type PurchaseOrderFormValues } from "./po.form.schema";
import { serverGapsStillOpen, type PurchaseOrderWizardStep } from "./po-wizard-steps";

type PoWizardSummaryStepProps = {
    values: PurchaseOrderFormValues;
    initial: ResponsePurchaseOrderDTO | undefined;
    supplierLabel: string;
    warehouseOptions: readonly { value: string; label: string }[];
    rmLabels: Readonly<Record<string, string>>;
    totals: { total: string; supplierPayable: string; totalIdr: string | null };
    onEditStep: (step: PurchaseOrderWizardStep) => void;
};

/** Step 4: checks the current values, and lists only the gaps of the last save that those values still have. */
export function PoWizardSummaryStep({ values, initial, supplierLabel, warehouseOptions, rmLabels, totals, onEditStep }: PoWizardSummaryStepProps) {
    const check = PurchaseOrderFormSchema.safeParse(values);
    const slug = values.destination_warehouse_slug ?? "";
    // A cleared warehouse shows nothing; the saved name shows only while the saved warehouse is still chosen.
    const warehouseLabel = slug === "" ? "" : warehouseOptions.find((option) => option.value === slug)?.label
        ?? (slug === initial?.destination_warehouse?.slug ? initial.destination_warehouse.name : slug);
    return (
        <PoWizardSummary
            supplierLabel={supplierLabel}
            warehouseLabel={warehouseLabel}
            values={values}
            rmLabels={rmLabels}
            totals={totals}
            issues={check.success ? [] : check.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message }))}
            serverMissing={serverGapsStillOpen(initial?.completeness_missing ?? [], values)}
            onEditStep={onEditStep}
        />
    );
}
