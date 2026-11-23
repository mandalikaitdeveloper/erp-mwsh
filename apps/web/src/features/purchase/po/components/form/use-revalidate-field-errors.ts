import { useEffect } from "react";
import type { UseFormReturn } from "react-hook-form";
import type { PurchaseOrderFormValues } from "./po.form.schema";

/**
 * Re-validate a field when its value changes while it holds an error.
 *
 * react-hook-form re-validates on change only after `handleSubmit` (`reValidateMode`). The wizard checks a step with
 * `form.trigger(...)`, which never sets `isSubmitted`, so an error from a failed "Lanjut" would stay after the value
 * becomes valid. `watch` also reports `setValue` (the master price fill), not only typing. A field without an error is
 * never validated here, so nothing shows before the first "Lanjut". `trigger` sends no watch event, so there is no loop.
 */
export function useRevalidateFieldErrors(form: UseFormReturn<PurchaseOrderFormValues>): void {
    useEffect(() => {
        const subscription = form.watch((_values, { name }) => {
            // `getFieldState` reads the live errors. A leaf error has a `type`; a parent path (a field array change) has none.
            if (name && form.getFieldState(name).error?.type) void form.trigger(name);
        });
        return () => subscription.unsubscribe();
    }, [form]);
}
