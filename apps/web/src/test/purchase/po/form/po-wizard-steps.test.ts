import { describe, expect, test } from "vitest";
import {
    WIZARD_STEPS,
    WIZARD_STEP_FIELDS,
    nextWizardStep,
    previousWizardStep,
    wizardStepForIncompleteKey,
    wizardStepForPath,
    wizardStepFromSearch,
} from "@/features/purchase/po/components/form/po-wizard-steps";
import { purchaseOrderFormPath } from "@/features/purchase/po/components/form/po-form-path";

describe("wizard steps (DS-F05)", () => {
    test("has the three steps in design order, without charges and terms (BR1)", () => {
        expect(WIZARD_STEPS.map((step) => step.label)).toEqual(["Supplier dan Tujuan", "Item", "Ringkasan"]);
    });

    test("the supplier step checks the notes, and no step checks charges or terms", () => {
        expect(WIZARD_STEP_FIELDS.supplier).toContain("notes");
        expect(Object.keys(WIZARD_STEP_FIELDS).sort()).toEqual(["material", "supplier"]);
    });

    test("the PO date is not a form field (po-date-lock BR2)", () => {
        expect(WIZARD_STEP_FIELDS.supplier).not.toContain("po_date");
        expect(purchaseOrderFormPath("po_date")).toBeNull();
    });

    test("moves forward and back, and stops at both ends", () => {
        expect(nextWizardStep("supplier")).toBe("material");
        expect(nextWizardStep("material")).toBe("summary");
        expect(nextWizardStep("summary")).toBe("summary");
        expect(previousWizardStep("summary")).toBe("material");
        expect(previousWizardStep("supplier")).toBeNull();
    });

    test.each([
        ["supplier_slug", "supplier"], ["currency", "supplier"], ["expected_delivery_date", "supplier"],
        ["exchange_rate", "supplier"], ["exchange_rate_date", "supplier"],
        ["items", "material"], ["items.0.ordered_qty", "material"], ["items.2.item_id", "material"],
        ["notes", "supplier"],
        // The saved charges and terms ride along in a wizard save; an error on them has no step, so the summary shows it.
        ["charges", "summary"], ["charges.1.label", "summary"], ["payment_terms", "summary"], ["payment_terms.0.due_date", "summary"],
        ["no_additional_charges", "summary"], ["vat_exempt", "summary"],
        ["something_new", "supplier"],
    ] as const)("path %s belongs to the %s step", (path, step) => {
        expect(wizardStepForPath(path)).toBe(step);
    });

    test.each([
        ["supplier", "supplier"], ["expected_delivery_date", "supplier"], ["exchange_rate", "supplier"],
        ["items", "material"], ["items[poi-1].manual_reason", "material"], ["items[poi-1].override_reason", "material"],
        // Charges and terms are filled in the financials sheet now (BR3), so the wizard has no step for them.
        ["payment_terms", "summary"], ["charges", "summary"], ["vat", "summary"],
        // A key of the removed destination gate (BR7) is unknown now: the summary lists every issue.
        ["destination_warehouse", "summary"], ["a_key_the_web_does_not_know", "summary"],
    ] as const)("server completeness key %s opens the %s step (AC27)", (key, step) => {
        expect(wizardStepForIncompleteKey(key)).toBe(step);
    });

    test("reads the step from a URL value and falls back to the first step", () => {
        // An old link with `step=charges` falls back to the first step.
        expect(wizardStepFromSearch("charges")).toBe("supplier");
        expect(wizardStepFromSearch("summary")).toBe("summary");
        expect(wizardStepFromSearch("bogus")).toBe("supplier");
        expect(wizardStepFromSearch(undefined)).toBe("supplier");
    });
});

import { serverGapsStillOpen } from "@/features/purchase/po/components/form/po-wizard-steps";
import type { PurchaseOrderFormValues } from "@/features/purchase/po/components/form/po.form.schema";

describe("serverGapsStillOpen: the last saved gaps that the current form still has", () => {
    const form = (over: Partial<PurchaseOrderFormValues>) => ({ supplier_slug: "sup-a", items: [], charges: [], payment_terms: [], ...over }) as PurchaseOrderFormValues;

    test("a gap that the form now answers is dropped; one it does not answer stays", () => {
        const keys = ["expected_delivery_date", "payment_terms", "charges", "vat", "supplier"];
        expect(serverGapsStillOpen(keys, form({ expected_delivery_date: "2026-12-01", payment_terms: [{ percent_of_total: "100", due_date: "2026-12-15" }], no_additional_charges: true, vat_exempt: true })))
            .toEqual([]);
        expect(serverGapsStillOpen(keys, form({}))).toEqual(["expected_delivery_date", "payment_terms", "charges", "vat"]);
    });

    test("a key the form cannot answer by itself stays until the server answers", () => {
        expect(serverGapsStillOpen(["items[poi-1].manual_reason", "something_new"], form({}))).toEqual(["items[poi-1].manual_reason", "something_new"]);
    });

    test("items and the rate drop out once the form answers them", () => {
        const line = { item_id: "item-kertas", unit_id: 11, ordered_qty: "1", manual_qty: "0", unit_price: "1", sync_master_price: false, allocations: [] };
        expect(serverGapsStillOpen(["items", "exchange_rate"], form({ items: [line], currency: "USD", exchange_rate: "16000" } as Partial<PurchaseOrderFormValues>))).toEqual([]);
        expect(serverGapsStillOpen(["items", "exchange_rate"], form({ items: [{ ...line, item_id: "" }], currency: "USD" } as Partial<PurchaseOrderFormValues>))).toEqual(["items", "exchange_rate"]);
        expect(serverGapsStillOpen(["exchange_rate"], form({ currency: "IDR" } as Partial<PurchaseOrderFormValues>))).toEqual([]);
    });
});
