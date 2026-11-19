import { useEffect, useRef } from "react";
import { useWatch, type UseFormReturn } from "react-hook-form";
import type { PurchaseOrderFormValues } from "./po.form.schema";

/** A server error on the warehouse belongs to the saved value; choosing another warehouse answers it. */
export function useClearWarehouseError(form: UseFormReturn<PurchaseOrderFormValues>): void {
    const slug = useWatch({ control: form.control, name: "destination_warehouse_slug" });
    const last = useRef(slug);
    useEffect(() => {
        if (last.current !== slug) form.clearErrors("destination_warehouse_slug");
        last.current = slug;
    }, [form, slug]);
}
