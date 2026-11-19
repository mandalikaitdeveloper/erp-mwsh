import { describe, expect, test } from "vitest";
import {
    WIZARD_STEPS,
    nextWizardStep,
    previousWizardStep,
    wizardStepForIncompleteKey,
    wizardStepForPath,
    wizardStepFromSearch,
} from "@/features/purchase/po/components/form/po-wizard-steps";

describe("wizard steps (DS-F05)", () => {
    test("has the four steps in design order", () => {
        expect(WIZARD_STEPS.map((step) => step.label)).toEqual(["Supplier dan Tujuan", "Material", "Biaya dan Termin", "Ringkasan"]);
    });

    test("moves forward and back, and stops at both ends", () => {
        expect(nextWizardStep("supplier")).toBe("material");
        expect(nextWizardStep("charges")).toBe("summary");
        expect(nextWizardStep("summary")).toBe("summary");
        expect(previousWizardStep("summary")).toBe("charges");
        expect(previousWizardStep("supplier")).toBeNull();
    });

    test.each([
        ["supplier_slug", "supplier"], ["currency", "supplier"], ["po_date", "supplier"], ["expected_delivery_date", "supplier"],
        ["destination_warehouse_slug", "supplier"], ["exchange_rate", "supplier"], ["exchange_rate_date", "supplier"],
        ["items", "material"], ["items.0.ordered_qty", "material"], ["items.2.rm_slug", "material"],
        ["charges", "charges"], ["charges.1.label", "charges"], ["payment_terms", "charges"], ["payment_terms.0.due_date", "charges"],
        ["notes", "charges"], ["no_additional_charges", "charges"], ["vat_exempt", "charges"],
        ["something_new", "supplier"],
    ] as const)("path %s belongs to the %s step", (path, step) => {
        expect(wizardStepForPath(path)).toBe(step);
    });

    test.each([
        ["supplier", "supplier"], ["destination_warehouse", "supplier"], ["expected_delivery_date", "supplier"], ["exchange_rate", "supplier"],
        ["items", "material"], ["items[poi-1].manual_reason", "material"], ["items[poi-1].override_reason", "material"],
        ["payment_terms", "charges"], ["charges", "charges"], ["vat", "charges"],
        ["a_key_the_web_does_not_know", "summary"],
    ] as const)("server completeness key %s opens the %s step (AC27)", (key, step) => {
        expect(wizardStepForIncompleteKey(key)).toBe(step);
    });

    test("reads the step from a URL value and falls back to the first step", () => {
        expect(wizardStepFromSearch("charges")).toBe("charges");
        expect(wizardStepFromSearch("summary")).toBe("summary");
        expect(wizardStepFromSearch("bogus")).toBe("supplier");
        expect(wizardStepFromSearch(undefined)).toBe("supplier");
    });
});
