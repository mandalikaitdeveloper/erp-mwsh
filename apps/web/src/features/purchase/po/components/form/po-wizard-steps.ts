import type { PurchaseOrderFormValues as FormValues } from "./po.form.schema";

/**
 * The three steps of the draft wizard (DS-F05). One form state spans all of them. Charges and terms have no step: the
 * financials sheet fills them at "Ajukan Persetujuan" or on the draft detail (BR1, BR3).
 */
export const WIZARD_STEPS = [
    { id: "supplier", label: "Supplier dan Tujuan" },
    { id: "material", label: "Material" },
    { id: "summary", label: "Ringkasan" },
] as const;

export type PurchaseOrderWizardStep = (typeof WIZARD_STEPS)[number]["id"];

const IDS = WIZARD_STEPS.map((step) => step.id);

export const wizardStepFromSearch = (value: unknown): PurchaseOrderWizardStep =>
    IDS.find((id) => id === value) ?? "supplier";

export const nextWizardStep = (step: PurchaseOrderWizardStep): PurchaseOrderWizardStep =>
    IDS[Math.min(IDS.indexOf(step) + 1, IDS.length - 1)] ?? step;

export const previousWizardStep = (step: PurchaseOrderWizardStep): PurchaseOrderWizardStep | null =>
    IDS[IDS.indexOf(step) - 1] ?? null;

/** Form fields that the "Lanjut" check covers per step. The summary step owns none. */
export const WIZARD_STEP_FIELDS = {
    supplier: ["supplier_slug", "currency", "po_date", "expected_delivery_date", "exchange_rate", "exchange_rate_date", "notes"],
    material: ["items"],
} as const;

// The saved charges, terms, and flags ride along in a wizard save. An error on them has no step, so the summary shows it.
const FINANCIAL_ROOTS = new Set(["charges", "payment_terms", "no_additional_charges", "vat_exempt"]);

/** The step that owns a form field path, so an error on it can open the right step. */
export function wizardStepForPath(path: string): PurchaseOrderWizardStep {
    const root = path.split(".")[0] ?? "";
    if (root === "items") return "material";
    if (FINANCIAL_ROOTS.has(root)) return "summary";
    return "supplier";
}

const HEADER_KEYS = new Set(["supplier", "expected_delivery_date", "exchange_rate"]);
const FINANCIAL_KEYS = new Set(["payment_terms", "charges", "vat"]);

/** A completeness key that the financials sheet answers (charges, terms, VAT choice), not a wizard step. */
export const isFinancialIncompleteKey = (key: string): boolean => FINANCIAL_KEYS.has(key);

/** The step that owns a server completeness key (AC27). A key the web does not know opens the summary, which lists all issues. */
export function wizardStepForIncompleteKey(key: string): PurchaseOrderWizardStep {
    if (key === "items" || key.startsWith("items[")) return "material";
    if (HEADER_KEYS.has(key)) return "supplier";
    if (FINANCIAL_KEYS.has(key)) return "summary";
    return "summary";
}

/**
 * The completeness gaps of the last save that the current form values still have. A gap the buyer has since answered
 * is dropped, so the summary does not repeat what is fixed. A key the form cannot answer itself stays.
 */
export function serverGapsStillOpen(keys: readonly string[], values: FormValues): string[] {
    const answered: Record<string, boolean> = {
        supplier: Boolean(values.supplier_slug),
        expected_delivery_date: Boolean(values.expected_delivery_date),
        items: (values.items ?? []).length > 0 && (values.items ?? []).every((line) => line.rm_slug !== ""),
        exchange_rate: (values.currency ?? "IDR") === "IDR" || Boolean(values.exchange_rate),
        payment_terms: (values.payment_terms ?? []).length > 0,
        charges: values.no_additional_charges === true || (values.charges ?? []).length > 0,
        vat: values.vat_exempt === true || (values.charges ?? []).some((charge) => charge.treatment === "INPUT_VAT"),
    };
    return [...new Set(keys)].filter((key) => answered[key] !== true);
}
