import { useCallback, useEffect, useState } from "react";
import { useWatch, type UseFormReturn } from "react-hook-form";
import { answeredByChoice, incompleteKeyMessage, incompleteKeyToFormPath } from "@/features/purchase/po/po-incomplete";
import { purchaseOrderFormPath } from "./po-form-path";
import type { PurchaseOrderFormValues } from "./po.form.schema";

/**
 * The completeness gate of a PO: the keys the server reports as missing, shown as field errors or as form notes.
 * `completenessMissing` is the server list of the loaded PO; the notes follow it.
 */
export function useIncompleteKeys(
    form: UseFormReturn<PurchaseOrderFormValues>,
    completenessMissing: readonly string[] | null | undefined,
    watchedCharges: NonNullable<PurchaseOrderFormValues["charges"]>,
) {
    // Gate keys without a field of their own (vat, charges, unknown). The messages shown are these minus the keys the
    // current choices already answer, derived at render so a switch clears its own message (whole-branch w6b F1).
    const [incompleteKeys, setIncompleteKeys] = useState<string[]>([]);
    const watchedNoCharges = useWatch({ control: form.control, name: "no_additional_charges" }) === true;
    const watchedVatExempt = useWatch({ control: form.control, name: "vat_exempt" }) === true;
    const incompleteNotes = [...new Set(incompleteKeys
        .filter((key) => !answeredByChoice(key, { noAdditionalCharges: watchedNoCharges, vatExempt: watchedVatExempt }, watchedCharges))
        .map((key) => incompleteKeyMessage(key)))];

    // Gate keys name an item by slug, never by index: the detail, the gate, and the form can order items differently (AC35).
    const markIncomplete = useCallback((keys: readonly string[]) => {
        const items = form.getValues("items");
        const withoutField: string[] = [];
        for (const key of keys) {
            const path = incompleteKeyToFormPath(key, items);
            const formPath = path === null ? null : purchaseOrderFormPath(path);
            if (formPath) form.setError(formPath, { type: "server", message: incompleteKeyMessage(key, { destinationWarehouseChosen: Boolean(form.getValues("destination_warehouse_slug")) }) });
            else withoutField.push(key);
        }
        // Keys without a field of their own (vat, charges, unknown) still reach the user as a form message (s1-F4).
        setIncompleteKeys([...new Set(withoutField)]);
    }, [form]);

    const missingKey = (completenessMissing ?? []).join("|");
    useEffect(() => {
        // The messages follow the server list: a reload that brings a complete PO empties it and clears them (w6b F1).
        if (missingKey) markIncomplete(missingKey.split("|"));
        else setIncompleteKeys([]);
    }, [missingKey, markIncomplete]);

    return { incompleteNotes, markIncomplete };
}
