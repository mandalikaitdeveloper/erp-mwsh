import { useEffect, useRef } from "react";
import type { UseFormReturn } from "react-hook-form";
import type { PurchaseOrderBlockerActionDTO } from "@erp/shared/purchase/po/po.schema";
import { focusPoField } from "@/features/purchase/po/po-field-focus";
import type { PurchaseOrderFormValues } from "./po.form.schema";

export type InitialBlockerFocus = { action: PurchaseOrderBlockerActionDTO; line?: string };

/** A blocker action moves focus to the field itself. The same call serves the alert button and the opening focus of the page. */
export function useBlockerFocus(
    form: UseFormReturn<PurchaseOrderFormValues>,
    initialFocus: InitialBlockerFocus | undefined,
    onInitialFocusDone: (() => void) | undefined,
) {
    const focusField = (action: PurchaseOrderBlockerActionDTO, line: string | undefined): boolean =>
        focusPoField(action, line, form.getValues("items").map((item) => item.item_slug), form.getValues("payment_terms"));
    // The page opened with `focus`: focus the field once after the form has mounted, then tell the page to clear the param.
    const focusDone = useRef(false);
    useEffect(() => {
        if (!initialFocus || focusDone.current) return;
        focusDone.current = true;
        focusField(initialFocus.action, initialFocus.line);
        onInitialFocusDone?.();
        // Runs once on mount: later renders must never refocus.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return focusField;
}
